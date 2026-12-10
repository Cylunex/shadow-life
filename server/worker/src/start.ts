import { PgBoss } from "pg-boss";
import { Pool } from "pg";
import { materializeNotifications, materializeRecurringOccurrences, processPendingHealth, processPendingLibrary, processPendingRecordings, materializeCaptureReviews, maintainCaptureRetention, maintainAgentChanges } from "@shadow/database";

const connectionString = process.env.DATABASE_URL;
if (connectionString === undefined) throw new Error("DATABASE_URL is required");
const pool = new Pool({ connectionString });
const boss = new PgBoss(connectionString);
function logFailure(task: string, failure: unknown) {
  const cause = failure instanceof Error ? failure.cause ?? failure : failure;
  const code = typeof cause === "object" && cause !== null && "code" in cause ? cause.code : undefined;
  const safeCode = typeof code === "string" && /^(?:[0-9][A-Z0-9]{4}|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND)$/u.test(code);
  // PostgreSQL exceptions can include connection metadata and raw SQL parameters.
  console.error(JSON.stringify({ event: "worker.error", task, ...(safeCode ? { code } : {}) }));
}

pool.on("error", error => logFailure("database_pool", error));
boss.on("error", error => logFailure("job_queue", error));

async function dispatchOutbox(): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const rows = await client.query<{ id: string; event_type: string; payload: unknown }>("select id, event_type, payload from outbox where delivered_at is null order by created_at for update skip locked limit 50");
    for (const row of rows.rows) {
      await boss.send("shadow-events", { outbox_id: row.id, event_type: row.event_type, payload: row.payload }, { singletonKey: row.id });
      await client.query("update outbox set delivered_at = now() where id = $1 and delivered_at is null", [row.id]);
    }
    await client.query("commit");
  } catch (error) { await client.query("rollback"); throw error; }
  finally { client.release(); }
}

async function start() {
  await boss.start();
  await boss.createQueue("shadow-events");
  await boss.work("shadow-events", async (jobs) => {
    for (const job of jobs) {
      const data=job.data as {event_type?:string};
      if(data.event_type?.startsWith("health.")){const results=await processPendingHealth(pool);if(results.some(result=>result.state==="failed"))throw new Error("One or more health normalization jobs failed");console.log(JSON.stringify({event:"health.projections.updated",job_id:job.id,normalized:results.length}));}
      else console.log(JSON.stringify({ event: "shadow.event.observed", job_id: job.id }));
    }
  });
  const timer = setInterval(() => void dispatchOutbox().catch((error) => logFailure("dispatchOutbox", error)), 1_000);
  const recoveryTimer=setInterval(()=>void processPendingHealth(pool).catch(error=>logFailure("processPendingHealth", error)),30_000);
  const planningTimer=setInterval(()=>void materializeRecurringOccurrences(pool).catch(error=>logFailure("materializeRecurringOccurrences", error)),60_000);
  let recording=false;
  const updateRecordings=async()=>{if(recording)return;recording=true;try{await processPendingRecordings(pool,2);}finally{recording=false;}};
  const recordingTimer=setInterval(()=>void updateRecordings().catch(error=>logFailure("updateRecordings", error)),30_000);
  let reviewing=false;
  const updateReviews=async()=>{if(reviewing)return;reviewing=true;try{await materializeCaptureReviews(pool);}finally{reviewing=false;}};
  const reviewTimer=setInterval(()=>void updateReviews().catch(error=>logFailure("updateReviews", error)),300_000);
  let maintaining=false;
  const maintainCaptures=async()=>{if(maintaining)return;maintaining=true;try{await maintainCaptureRetention(pool);}finally{maintaining=false;}};
  const captureRetentionTimer=setInterval(()=>void maintainCaptures().catch(error=>logFailure("maintainCaptures", error)),900_000);
  const agentRetentionTimer = setInterval(() => void maintainAgentChanges(pool).catch(error => logFailure("maintainAgentChanges", error)), 900_000);
  const healthOutboxRetentionTimer = setInterval(() => {
    void pool.query(`delete from outbox where id in (
      select id from outbox where event_type='health.ingest_raw.committed'
        and delivered_at < now() - interval '30 days'
      order by delivered_at limit 5000 for update skip locked
    )`).catch(error => logFailure("pruneHealthOutbox", error));
  }, 900_000);
  let processingLibrary=false;
  const updateLibrary=async()=>{if(processingLibrary)return;processingLibrary=true;try{await processPendingLibrary(pool,4);}finally{processingLibrary=false;}};
  const libraryTimer=setInterval(()=>void updateLibrary().catch(error=>logFailure("updateLibrary", error)),30_000);
  const notificationTimer=setInterval(()=>void materializeNotifications(pool).catch(error=>logFailure("materializeNotifications", error)),60_000);
  await dispatchOutbox();
  await materializeRecurringOccurrences(pool);
  await updateLibrary();
  await updateRecordings();
  await updateReviews();
  await maintainCaptures();
  await materializeNotifications(pool);

  async function shutdown() { clearInterval(timer);clearInterval(recoveryTimer);clearInterval(planningTimer);clearInterval(libraryTimer);clearInterval(recordingTimer);clearInterval(reviewTimer);clearInterval(captureRetentionTimer);clearInterval(agentRetentionTimer);clearInterval(healthOutboxRetentionTimer);clearInterval(notificationTimer); await boss.stop(); await pool.end(); process.exit(0); }
  const stop = () => void shutdown().catch(error => {
    logFailure("shutdown", error);
    process.exit(1);
  });
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}
await start().catch(error => {
  logFailure("startup", error);
  process.exit(1);
});
