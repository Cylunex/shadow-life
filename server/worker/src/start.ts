import { PgBoss } from "pg-boss";
import { Pool } from "pg";
import { dispatchOutbox, outboxBatchSize, outboxQueue } from "./outbox.js";
import { logProcessingBatch } from "./processing.js";
import {
  materializeNotifications,
  materializeRecurringOccurrences,
  processPendingHealth,
  processPendingLibrary,
  processPendingRecordings,
  materializeCaptureReviews,
  maintainCaptureRetention,
  maintainAgentChanges,
} from "@shadow/database";

const connectionString = process.env.DATABASE_URL;
if (connectionString === undefined) throw new Error("DATABASE_URL is required");
const pool = new Pool({ connectionString });
const boss = new PgBoss(connectionString);
function logFailure(task: string, failure: unknown) {
  const cause = failure instanceof Error ? (failure.cause ?? failure) : failure;
  const code = typeof cause === "object" && cause !== null && "code" in cause ? cause.code : undefined;
  const safeCode =
    typeof code === "string" &&
    /^(?:[0-9][A-Z0-9]{4}|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND)$/u.test(code);
  // PostgreSQL exceptions can include connection metadata and raw SQL parameters.
  console.error(JSON.stringify({ event: "worker.error", task, ...(safeCode ? { code } : {}) }));
}

pool.on("error", (error) => logFailure("database_pool", error));
boss.on("error", (error) => logFailure("job_queue", error));

function singleFlight<T>(task: () => Promise<T>): () => Promise<T> {
  let pending: Promise<T> | undefined;
  return () =>
    (pending ??= task().finally(() => {
      pending = undefined;
    }));
}

function repeat(task: string, interval: number, work: () => Promise<unknown>) {
  let running = false;
  return setInterval(() => {
    if (running) return;
    running = true;
    void work()
      .catch((error) => logFailure(task, error))
      .finally(() => {
        running = false;
      });
  }, interval);
}

async function start() {
  await boss.start();
  await boss.createQueue(outboxQueue);

  const normalizeHealth = singleFlight(async () => {
    const limit = 50;
    let normalized = 0;
    let failed = 0;
    // A full batch may leave older raw records waiting. Bound the immediate drain
    // and let the recovery timer resume both backlogs and failed normalization rows.
    for (let pass = 0; pass < 4; pass++) {
      const results = await processPendingHealth(pool, limit);
      const failures = results.filter((result) => result.state === "failed").length;
      normalized += results.length - failures;
      failed += failures;
      if (results.length < limit || failures > 0) break;
    }
    return { normalized, failed };
  });
  await boss.work<{ event_type?: string }>(
    outboxQueue,
    {
      batchSize: outboxBatchSize,
      burstWhenBatchFull: true,
    },
    async (jobs) => {
      const healthEvents = jobs.filter((job) => job.data?.event_type?.startsWith("health.")).length;
      const health = healthEvents ? await normalizeHealth() : undefined;
      if (health?.normalized || health?.failed || jobs.length > healthEvents) {
        console.log(
          JSON.stringify({
            event: "outbox.batch.processed",
            events: jobs.length,
            health_events: healthEvents,
            ...health,
          }),
        );
      }
    },
  );
  const dispatch = () => dispatchOutbox(pool, boss);
  const updateRecordings = async () =>
    logProcessingBatch("updateRecordings", await processPendingRecordings(pool, 2));
  const updateReviews = () => materializeCaptureReviews(pool);
  const maintainCaptures = () => maintainCaptureRetention(pool);
  const updateLibrary = async () => logProcessingBatch("updateLibrary", await processPendingLibrary(pool, 4));
  await dispatch();
  await materializeRecurringOccurrences(pool);
  await updateLibrary();
  await updateRecordings();
  await updateReviews();
  await maintainCaptures();
  await materializeNotifications(pool, "startup");

  const timers = [
    repeat("dispatchOutbox", 1_000, dispatch),
    repeat("processPendingHealth", 30_000, async () => {
      const result = await normalizeHealth();
      if (result.normalized || result.failed) {
        console.log(JSON.stringify({ event: "health.recovery.processed", ...result }));
      }
    }),
    repeat("materializeRecurringOccurrences", 60_000, () => materializeRecurringOccurrences(pool)),
    repeat("updateRecordings", 30_000, updateRecordings),
    repeat("updateReviews", 300_000, updateReviews),
    repeat("maintainCaptures", 900_000, maintainCaptures),
    repeat("maintainAgentChanges", 900_000, () => maintainAgentChanges(pool)),
    repeat("pruneHealthOutbox", 900_000, () =>
      pool.query(`delete from outbox where id in (
      select id from outbox where event_type='health.ingest_raw.committed'
        and delivered_at < now() - interval '30 days'
      order by delivered_at limit 5000 for update skip locked
    )`),
    ),
    repeat("updateLibrary", 30_000, updateLibrary),
    repeat("materializeNotifications", 60_000, () => materializeNotifications(pool)),
  ];

  async function shutdown() {
    for (const timer of timers) clearInterval(timer);
    await boss.stop();
    await pool.end();
    process.exit(0);
  }
  const stop = () =>
    void shutdown().catch((error) => {
      logFailure("shutdown", error);
      process.exit(1);
    });
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}
await start().catch((error) => {
  logFailure("startup", error);
  process.exit(1);
});
