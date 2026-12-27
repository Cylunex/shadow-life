import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { processPendingHealth } from "../src/index.js";
import { reviewFixture, pgOnly } from "./review-fixture.js";

const base = {
  source_type: "health_connect",
  source_instance_key: "review-health-device",
  source_fingerprint: "permission-review",
  device_id: "review-health-device",
  record_type: "steps_interval",
  permission_fingerprint: "permission-review",
  sync_epoch: 1,
  previous_cursor: null,
  next_cursor: "cursor-1",
  parse_version: "health-connect-2",
};
function steps(
  id: string,
  start: string,
  end: string,
  count: number,
  origin = "example.provider",
  version = 1,
) {
  return {
    client_record_id: id,
    provider_record_id: id,
    record_version: version,
    change_kind: "upsert",
    payload: {
      occurred_on: start.slice(0, 10),
      time_zone: "UTC",
      steps: count,
      step_interval: { started_at: start, ended_at: end, data_origin: origin },
      field_sources: { steps: `health_connect:${origin}` },
    },
  };
}
const window = {
  generation: "hcscan_regression_0001",
  window_start: "2026-09-01T00:00:00Z",
  window_end: "2026-09-11T00:00:00Z",
  complete: true,
};

test(
  "health queue recovers expired leases and counts completion failures exactly once",
  pgOnly,
  async (t) => {
    const { pool, run } = await reviewFixture(t);
    const migration = "0089_health_running_queue.sql";
    for (const prefix of ["down/", ""]) {
      await pool.query(
        await readFile(new URL(`../migrations/${prefix}${migration}`, import.meta.url), "utf8"),
      );
      const index = await pool.query("select to_regclass('health_normalization_queue_running_idx') as name");
      assert.equal(index.rows[0].name, prefix ? null : "health_normalization_queue_running_idx");
    }
    const record = {
      source_type: "samsung",
      source_instance_key: "test-queue",
      source_fingerprint: "test-permissions",
      record_type: "archive",
      record_version: 1,
      sync_epoch: 1,
      change_kind: "upsert",
      parse_version: "samsung-test",
      payload: { value: "test" },
    };
    const ids = [];
    for (const id of ["expired", "active", "failed", "pending"]) {
      const saved = await run("health.ingest_raw", { ...record, client_record_id: id });
      ids.push(saved.actual_values.raw_id);
    }
    await pool.query(
      `update health_normalization_queue set state='running',
    updated_at=case when raw_id=$1 then now()-interval '6 minutes' else now() end
    where raw_id in ($1,$2)`,
      ids.slice(0, 2),
    );
    await pool.query("update health_normalization_queue set state='failed' where raw_id=$1", [ids[2]]);
    // Simulate a failure after the projection commits, while the claim is being completed.
    await pool.query(
      "alter table health_normalization_queue add constraint block_completion check (state <> 'completed')",
    );
    const attempts = await processPendingHealth(pool);
    assert.deepEqual(attempts.map((r) => r.raw_id).sort(), [ids[0], ids[2], ids[3]].sort());
    assert.ok(attempts.every((r) => r.state === "failed"));
    await pool.query("alter table health_normalization_queue drop constraint block_completion");
    const retried = await processPendingHealth(pool);
    assert.equal(retried.length, 3);
    assert.ok(retried.every((r) => r.state === "completed"));
    assert.deepEqual(await processPendingHealth(pool), []);
    assert.deepEqual(
      (await pool.query("select raw_id,attempts from health_normalization_queue where state='running'")).rows,
      [{ raw_id: ids[1], attempts: 0 }],
    );
  },
);

test(
  "device sources can refresh volatile fingerprints without stranding a same-epoch queue",
  pgOnly,
  async (t) => {
    const { pool, run } = await reviewFixture(t);
    const record = {
      source_type: "samsung",
      source_instance_key: "android-samsung-device",
      source_fingerprint: "permission-snapshot-a",
      record_type: "body",
      client_record_id: "samsung-heart-2026-09-10",
      record_version: 1,
      sync_epoch: 1,
      change_kind: "upsert",
      parse_version: "samsung-data-1",
      payload: {
        occurred_on: "2026-09-10",
        time_zone: "UTC",
        group_kind: "measurement",
        observations: [{ metric_key: "heart_rate", value: "60", unit: "bpm" }],
      },
    };
    await run("health.ingest_raw", record);
    await run("health.ingest_raw", {
      ...record,
      source_fingerprint: "permission-snapshot-b",
      record_version: 2,
      payload: { ...record.payload, observations: [{ metric_key: "heart_rate", value: "61", unit: "bpm" }] },
    });
    assert.deepEqual(
      (
        await pool.query(
          "select fingerprint,sync_epoch,current_version::text from health_source_instances source join health_raw_records raw on raw.source_instance_id=source.id",
        )
      ).rows[0],
      { fingerprint: "permission-snapshot-b", sync_epoch: 1, current_version: "2" },
    );

    const strict = {
      ...record,
      source_type: "health_connect",
      source_instance_key: "strict-health-connect",
      client_record_id: "strict-record",
    };
    await run("health.ingest_raw", strict);
    await assert.rejects(
      () =>
        run("health.ingest_raw", {
          ...strict,
          source_fingerprint: "permission-snapshot-b",
          record_version: 2,
        }),
      /newer sync epoch/,
    );
  },
);

test(
  "an unchanged raw version retains its receipt without a second normalization event",
  pgOnly,
  async (t) => {
    const { pool, run } = await reviewFixture(t);
    const record = {
      source_type: "samsung",
      source_instance_key: "test-history",
      source_fingerprint: "test-permissions",
      record_type: "archive",
      client_record_id: "test-record",
      record_version: 1,
      sync_epoch: 1,
      change_kind: "upsert",
      parse_version: "samsung-test",
      payload: { value: "same" },
    };
    const first = await run("health.ingest_raw", record);
    const replay = await run("health.ingest_raw", record);
    assert.equal(replay.actual_values.raw_id, first.actual_values.raw_id);
    assert.equal(replay.actual_values.changed, false);
    const count = (
      await pool.query(`select (select count(*) from operations where capability='health.ingest_raw') commands,
      (select count(*) from outbox where event_type='health.ingest_raw.committed') events,
      (select count(*) from health_raw_revisions) versions`)
    ).rows[0];
    assert.deepEqual(count, { commands: "2", events: "1", versions: "1" });
  },
);

test(
  "provider-native archive payloads are retained without creating duplicate projections",
  pgOnly,
  async (t) => {
    const { pool, run } = await reviewFixture(t);
    const payload = {
      samsung_data_type: "com.samsung.health.heart_rate",
      sdk_schema_version: "1.1.0",
      uid: "heart-archive-1",
      fields: {
        heart_rate: 72,
        series_data: [
          { heart_rate: 71, start_time: "2026-09-10T01:00:00Z", end_time: "2026-09-10T01:01:00Z" },
        ],
      },
    };
    await run("health.ingest_raw", {
      source_type: "samsung",
      source_instance_key: "android-samsung-archive",
      source_fingerprint: "permission-archive",
      record_type: "archive",
      client_record_id: "samsung-archive-heart-1",
      provider_record_id: "heart-archive-1",
      record_version: 1,
      sync_epoch: 1,
      change_kind: "upsert",
      parse_version: "samsung-data-4",
      payload,
    });
    const result = await processPendingHealth(pool);
    assert.equal(result[0]?.state, "completed");
    assert.deepEqual(
      (
        await pool.query(
          "select revision.payload from health_raw_records raw join health_raw_revisions revision on revision.raw_id=raw.id and revision.record_version=raw.current_version where raw.client_record_id='samsung-archive-heart-1'",
        )
      ).rows[0].payload,
      payload,
    );
    assert.equal(
      (
        await pool.query(
          "select (select count(*) from health_observations)+(select count(*) from health_daily_activity)+(select count(*) from health_workout_sessions) n",
        )
      ).rows[0].n,
      "0",
    );
  },
);

test("Samsung takeoff records become release habits and can move back to workouts", pgOnly, async (t) => {
  const { pool, run, queries, context } = await reviewFixture(t);
  const record = {
    source_type: "samsung",
    source_instance_key: "android-samsung-release",
    source_fingerprint: "permission-release",
    record_type: "workout",
    client_record_id: "samsung-exercise-release",
    record_version: 1,
    sync_epoch: 1,
    change_kind: "upsert",
    parse_version: "samsung-data-2",
    payload: {
      occurred_on: "2026-09-10",
      time_zone: "Asia/Shanghai",
      session_type: "release",
      started_at: "2026-09-10T10:00:00Z",
      duration_minutes: 5,
      detail: {
        source: "samsung_health",
        provider_type: "OTHER",
        custom_title: "起飞",
        excluded_from_activity: true,
      },
    },
  };
  await run("health.ingest_raw", record);
  await processPendingHealth(pool);
  assert.equal(
    (await pool.query("select count(*)::int n from health_workout_sessions where effective")).rows[0].n,
    0,
  );
  assert.deepEqual(
    (await pool.query("select habit_key,done_count,effective from health_habit_logs")).rows[0],
    { habit_key: "release", done_count: 1, effective: true },
  );
  const releaseId = (await pool.query("select id from health_habit_logs where effective")).rows[0].id;
  assert.equal(((await queries.healthRecord(context, releaseId)) as { kind: string }).kind, "habit_log");

  await run("health.ingest_raw", {
    ...record,
    record_version: 2,
    payload: {
      ...record.payload,
      session_type: "running",
      detail: { source: "samsung_health", provider_type: "RUNNING", excluded_from_activity: false },
    },
  });
  await processPendingHealth(pool);
  assert.equal(
    (
      await pool.query(
        "select count(*)::int n from health_workout_sessions where effective and session_type='running'",
      )
    ).rows[0].n,
    1,
  );
  assert.equal(
    (await pool.query("select count(*)::int n from health_habit_logs where effective")).rows[0].n,
    0,
  );
  assert.equal(
    ((await queries.healthRecord(context, releaseId)) as { kind: string }).kind,
    "workout_session",
  );
  const currentKinds = async () =>
    (await queries.listDomain(context, "health", { id: releaseId })).items.map((row) => row.kind);
  assert.deepEqual(await currentKinds(), ["workout_session"]);

  await run("health.ingest_raw", {
    ...record,
    record_version: 3,
    payload: {
      ...record.payload,
      session_type: "other",
      detail: { source: "samsung_health", provider_type: "OTHER", custom_title: "起飞" },
    },
  });
  await processPendingHealth(pool);
  assert.equal(
    (await pool.query("select count(*)::int n from health_workout_sessions where effective")).rows[0].n,
    0,
  );
  assert.deepEqual(await currentKinds(), ["habit_log"]);
  assert.equal(
    (
      await pool.query(
        "select count(*)::int n from health_habit_logs where effective and habit_key='release'",
      )
    ).rows[0].n,
    1,
  );
});

test("historical migration sources are not actionable sync issues", pgOnly, async (t) => {
  const { pool, queries, context } = await reviewFixture(t);
  await pool.query(
    "insert into health_source_instances(id,subject_id,source_type,instance_key,permission_state,sync_epoch) values('healthsource_historical_review',$1,'legacy_health','legacy-history','historical',1)",
    [context.subjectId],
  );
  const view = (await queries.lifeToday(context, { date: "2026-09-10", time_zone: "Asia/Shanghai" })) as {
    domains: { health: { sync_issues: Array<{ source_type: string }> } };
  };
  assert.deepEqual(view.domains.health.sync_issues, []);
});

test(
  "workout duration supplies active minutes and body detail returns the complete measurement",
  pgOnly,
  async (t) => {
    const { pool, run, queries, context } = await reviewFixture(t);
    await run("health.ingest_raw", {
      source_type: "samsung",
      source_instance_key: "android-samsung-complete",
      source_fingerprint: "permission-complete",
      record_type: "workout",
      client_record_id: "samsung-exercise-active",
      record_version: 1,
      sync_epoch: 1,
      change_kind: "upsert",
      parse_version: "samsung-data-3",
      payload: {
        occurred_on: "2026-09-10",
        time_zone: "Asia/Shanghai",
        session_type: "walking",
        started_at: "2026-09-10T02:00:00Z",
        duration_minutes: 42,
        detail: { source: "samsung_health" },
      },
    });
    await run("health.ingest_raw", {
      source_type: "scale",
      source_instance_key: "android-scale-complete",
      source_fingerprint: "scale-complete",
      record_type: "body",
      client_record_id: "scale-complete",
      record_version: 1,
      sync_epoch: 1,
      change_kind: "upsert",
      parse_version: "xiaomi-ble-2",
      payload: {
        occurred_on: "2026-09-10",
        occurred_at: "2026-09-10T02:30:00Z",
        time_zone: "Asia/Shanghai",
        group_kind: "measurement",
        observations: [
          {
            metric_key: "weight",
            value: "85.700000",
            unit: "kg",
            original_field: "S400:weight",
            autofilled: false,
          },
          {
            metric_key: "body_fat",
            value: "27.400000",
            unit: "%",
            original_field: "xiaomi-bia-v1",
            autofilled: true,
          },
          {
            metric_key: "impedance_low",
            value: "503.000000",
            unit: "ohm",
            original_field: "S400:impedance_low",
            autofilled: false,
          },
        ],
      },
    });
    await processPendingHealth(pool);
    const daily = (await queries.healthDaily(context, "2026-09-10")) as {
      result: { activity: { active_minutes: number }; workouts: Array<{ time_zone?: string }> };
    };
    assert.equal(daily.result.activity.active_minutes, 42);
    assert.equal(daily.result.workouts[0]?.time_zone, "Asia/Shanghai");
    const observationId = (
      await pool.query("select id from health_observations where metric_key='weight' and effective")
    ).rows[0].id;
    const detail = (await queries.healthRecord(context, observationId)) as {
      fact: { related_observations: Array<{ metric_key: string }> };
      source: { kind: string };
    };
    assert.deepEqual(
      detail.fact.related_observations.map((item) => item.metric_key),
      ["weight", "body_fat", "impedance_low"],
    );
    assert.equal(detail.source.kind, "scale");
  },
);

test("F07: interval steps sum without source duplication and rebuild on update/delete", pgOnly, async (t) => {
  const { pool, run, queries, context, executor, command } = await reviewFixture(t);
  const a = steps("steps_a", "2026-09-10T01:00:00Z", "2026-09-10T02:00:00Z", 100),
    b = steps("steps_b", "2026-09-10T02:00:00Z", "2026-09-10T03:00:00Z", 200);
  const cmd = command("health.ingest_batch", { ...base, records: [a, b] });
  await executor.execute(context, cmd);
  assert.equal((await executor.execute(context, cmd)).replayed, true);
  await processPendingHealth(pool);
  const daily = async (date = "2026-09-10") =>
    ((await queries.healthDaily(context, date)) as { result: { activity: { steps: number } } }).result
      .activity.steps;
  assert.equal(await daily(), 300);
  await run("health.ingest_batch", {
    ...base,
    previous_cursor: "cursor-1",
    next_cursor: "cursor-2",
    records: [
      { ...a, client_record_id: "steps_duplicate", provider_record_id: "steps_duplicate" },
      steps("other_source", "2026-09-10T01:00:00Z", "2026-09-10T03:00:00Z", 280, "another.provider"),
    ],
  });
  await processPendingHealth(pool);
  assert.equal(await daily(), 300);
  await run("health.ingest_batch", {
    ...base,
    previous_cursor: "cursor-2",
    next_cursor: "cursor-3",
    records: [
      { ...b, record_version: 2, payload: { ...b.payload, steps: 250 } },
      steps("midnight", "2026-09-10T23:50:00Z", "2026-09-11T00:10:00Z", 40),
    ],
  });
  await processPendingHealth(pool);
  assert.equal(await daily(), 390);
  const stored = (
    await pool.query(
      "select steps_started_at::text,steps_ended_at::text,steps_origin from health_daily_activity where steps=40",
    )
  ).rows[0];
  assert.equal(new Date(stored.steps_started_at).toISOString(), "2026-09-10T23:50:00.000Z");
  assert.equal(new Date(stored.steps_ended_at).toISOString(), "2026-09-11T00:10:00.000Z");
  await run("health.ingest_batch", {
    ...base,
    previous_cursor: "cursor-3",
    next_cursor: "cursor-4",
    records: [{ client_record_id: "steps_b", record_version: 3, change_kind: "delete" }],
  });
  await processPendingHealth(pool);
  assert.equal(await daily(), 280);
  await run("health.ingest_batch", {
    ...base,
    source_type: "samsung",
    source_instance_key: "legacy-device",
    device_id: "legacy-device",
    record_type: "daily_activity",
    records: [
      {
        client_record_id: "daily_total",
        record_version: 1,
        change_kind: "upsert",
        payload: { occurred_on: "2026-09-10", time_zone: "UTC", steps: 500 },
      },
      {
        client_record_id: "daily_total_copy",
        record_version: 1,
        change_kind: "upsert",
        payload: { occurred_on: "2026-09-10", time_zone: "UTC", steps: 450 },
      },
    ],
  });
  await processPendingHealth(pool);
  assert.equal(await daily(), 500);
});

test(
  "Samsung steps replace larger Health Connect totals and rebuild overlapping historical days",
  pgOnly,
  async (t) => {
    const { pool, run, queries, context } = await reviewFixture(t);
    const date = "2026-09-10",
      otherDate = "2026-09-11";
    await run("health.ingest_batch", {
      ...base,
      records: [
        steps("overlap", "2026-09-10T01:00:00Z", "2026-09-10T02:00:00Z", 8000),
        steps("connect_only", "2026-09-11T01:00:00Z", "2026-09-11T02:00:00Z", 7000),
      ],
    });
    await run("health.ingest_raw", {
      source_type: "health_connect",
      source_instance_key: "different-connect-device",
      source_fingerprint: "connect-legacy",
      record_type: "daily_activity",
      record_version: 1,
      sync_epoch: 1,
      change_kind: "upsert",
      client_record_id: "legacy_total",
      parse_version: "health-connect-1",
      payload: { occurred_on: date, time_zone: "UTC", steps: 9000 },
    });
    const samsung = {
      source_type: "samsung",
      source_instance_key: "samsung-priority-device",
      source_fingerprint: "samsung-priority",
      record_type: "daily_activity",
      record_version: 1,
      sync_epoch: 1,
      change_kind: "upsert",
      client_record_id: "samsung_total",
      parse_version: "samsung-data-4",
      payload: { occurred_on: date, time_zone: "UTC", steps: 6000 },
    };
    await run("health.ingest_raw", samsung);
    await processPendingHealth(pool);
    const activity = async (day: string) => (await queries.healthDaily(context, day)).result.activity;
    assert.equal((await activity(date))?.steps, 6000);
    assert.equal((await activity(date))?.steps_reconciliation?.selected_origin, "samsung_health");
    assert.equal((await activity(otherDate))?.steps, 7000);
    assert.equal((await queries.dailyRecordCheck(context, { date, time_zone: "UTC" })).health.steps, 6000);

    await pool.query(
      "update health_daily_summaries set result=jsonb_set(result, '{activity,steps}', '9000') where occurred_on=$1",
      [date],
    );
    await pool.query(
      await readFile(new URL("../migrations/0079_samsung_daily_steps_priority.sql", import.meta.url), "utf8"),
    );
    const pending = await pool.query(
      "select occurred_on::text from health_projection_invalidations where not valid",
    );
    assert.deepEqual(
      pending.rows.map((row) => row.occurred_on),
      [date],
    );
    await processPendingHealth(pool);
    assert.equal((await activity(date))?.steps, 6000);

    await run("health.ingest_raw", {
      ...samsung,
      record_version: 2,
      payload: { ...samsung.payload, steps: 0 },
    });
    await processPendingHealth(pool);
    assert.equal((await activity(date))?.steps, 0);
  },
);

test(
  "F08: only a complete, bounded generation reconciles absence and replays atomically",
  pgOnly,
  async (t) => {
    const { pool, run, context, executor, command } = await reviewFixture(t);
    const a = steps("scan_a", "2026-09-10T01:00:00Z", "2026-09-10T02:00:00Z", 100),
      b = steps("scan_b", "2026-09-10T02:00:00Z", "2026-09-10T03:00:00Z", 200),
      old = steps("scan_old", "2026-08-01T01:00:00Z", "2026-08-01T02:00:00Z", 300);
    await run("health.ingest_batch", { ...base, records: [a, b, old] });
    await processPendingHealth(pool);
    const state = async (epoch: number, permission_state = "rescan_required") =>
      run("health.set_source_state", {
        source_type: base.source_type,
        source_instance_key: base.source_instance_key,
        source_fingerprint: base.source_fingerprint,
        sync_epoch: epoch,
        permission_state,
      });
    await state(2);
    const scan = {
      ...base,
      sync_epoch: 2,
      previous_cursor: "cursor-1",
      next_cursor: "scan-2",
      rescan: window,
      records: [{ ...a, record_version: 2, payload: { ...a.payload, steps: 150 } }],
    };
    await assert.rejects(
      () => run("health.ingest_batch", { ...scan, rescan: undefined }),
      /complete bounded rescan/,
    );
    await assert.rejects(() =>
      run("health.ingest_batch", { ...scan, rescan: { ...window, complete: false } }),
    );
    await assert.rejects(
      () => run("health.ingest_batch", { ...scan, permission_fingerprint: "changed" }),
      /fingerprint/,
    );
    assert.equal(
      (await pool.query("select count(*)::int n from health_daily_activity where effective")).rows[0].n,
      3,
    );
    assert.equal(
      (await pool.query("select permission_state from health_source_instances")).rows[0].permission_state,
      "rescan_required",
    );
    const cmd = command("health.ingest_batch", scan);
    await executor.execute(context, cmd);
    assert.equal((await executor.execute(context, cmd)).replayed, true);
    await processPendingHealth(pool);
    assert.deepEqual(
      (await pool.query("select steps from health_daily_activity where effective order by steps")).rows.map(
        (x) => x.steps,
      ),
      [150, 300],
    );
    assert.equal(
      (await pool.query("select complete,jsonb_array_length(absent_ids) n from health_rescan_generations"))
        .rows[0].n,
      1,
    );
    await assert.rejects(
      () => run("health.ingest_batch", { ...scan, previous_cursor: "scan-2", next_cursor: "scan-reuse" }),
      /already completed/,
    );
    await state(3);
    await run("health.ingest_batch", {
      ...base,
      sync_epoch: 3,
      previous_cursor: "scan-2",
      next_cursor: "scan-3",
      records: [b],
      rescan: { ...window, generation: "hcscan_regression_0003" },
    });
    await processPendingHealth(pool);
    assert.deepEqual(
      (await pool.query("select steps from health_daily_activity where effective order by steps")).rows.map(
        (x) => x.steps,
      ),
      [200, 300],
    ); // unchanged provider version may reappear in a newer complete generation
    await state(4, "revoked");
    await assert.rejects(
      () =>
        run("health.ingest_batch", {
          ...base,
          sync_epoch: 4,
          previous_cursor: "scan-3",
          next_cursor: "scan-4",
          records: [],
          rescan: { ...window, generation: "hcscan_regression_0004" },
        }),
      /revoked permission/,
    );
    await run("health.ingest_batch", {
      ...base,
      sync_epoch: 5,
      previous_cursor: "scan-3",
      next_cursor: "scan-5",
      records: [],
      rescan: { ...window, generation: "hcscan_regression_0005" },
    });
    await processPendingHealth(pool);
    assert.deepEqual(
      (await pool.query("select steps from health_daily_activity where effective")).rows.map((x) => x.steps),
      [300],
    );
    await state(6);
    const reappeared = await run("health.ingest_raw", {
      source_type: base.source_type,
      source_instance_key: base.source_instance_key,
      source_fingerprint: base.source_fingerprint,
      record_type: base.record_type,
      sync_epoch: 6,
      parse_version: base.parse_version,
      ...b,
    });
    assert.equal(reappeared.actual_values.state, "pending");
    assert.equal(
      (await pool.query("select permission_state from health_source_instances")).rows[0].permission_state,
      "rescan_required",
    );
  },
);

test("F07/F08: complete interval upgrade retires only covered legacy HC totals", pgOnly, async (t) => {
  const { pool, run } = await reviewFixture(t);
  const legacy = {
    ...base,
    record_type: "daily_activity",
    records: [
      {
        client_record_id: "old_encoding",
        record_version: 1,
        change_kind: "upsert",
        payload: { occurred_on: "2026-09-10", time_zone: "UTC", steps: 200 },
      },
    ],
  };
  await run("health.ingest_batch", legacy);
  await processPendingHealth(pool);
  await run("health.ingest_batch", {
    ...base,
    rescan: window,
    records: [steps("old_encoding", "2026-09-10T01:00:00Z", "2026-09-10T02:00:00Z", 100)],
  });
  await processPendingHealth(pool);
  assert.deepEqual(
    (await pool.query("select steps from health_daily_activity where effective")).rows.map((x) => x.steps),
    [100],
  );
  assert.equal((await pool.query("select count(*)::int n from health_raw_revisions")).rows[0].n, 2);
  await assert.rejects(
    () => run("health.ingest_batch", { ...legacy, previous_cursor: null, next_cursor: "old-return" }),
    /interval encoding/,
  );
});

test(
  "F08: unknown coverage and oversized or failed scans cannot mark a source complete",
  pgOnly,
  async (t) => {
    const { pool, run } = await reviewFixture(t);
    await run("health.ingest_batch", {
      ...base,
      records: [
        {
          client_record_id: "unknown_shape",
          record_version: 1,
          change_kind: "upsert",
          payload: { unrecognized: true },
        },
      ],
    });
    await run("health.set_source_state", {
      source_type: base.source_type,
      source_instance_key: base.source_instance_key,
      source_fingerprint: base.source_fingerprint,
      sync_epoch: 2,
      permission_state: "rescan_required",
    });
    const scan = {
      ...base,
      sync_epoch: 2,
      previous_cursor: "cursor-1",
      next_cursor: "scan-failed",
      rescan: window,
      records: [],
    };
    await assert.rejects(() => run("health.ingest_batch", scan), /cannot establish coverage/);
    await assert.rejects(
      () =>
        run("health.ingest_batch", {
          ...scan,
          records: [
            { client_record_id: "bad_new", record_version: 1, change_kind: "upsert", payload: { steps: 1 } },
          ],
        }),
      /unknown coverage/,
    );
    await assert.rejects(() =>
      run("health.ingest_batch", {
        ...scan,
        records: Array.from({ length: 1001 }, (_, i) =>
          steps(`too_many_${i}`, "2026-09-10T01:00:00Z", "2026-09-10T02:00:00Z", 1),
        ),
      }),
    );
    assert.equal((await pool.query("select count(*)::int n from health_rescan_generations")).rows[0].n, 0);
    assert.equal(
      (await pool.query("select permission_state from health_source_instances")).rows[0].permission_state,
      "rescan_required",
    );
    assert.equal((await pool.query("select cursor from health_sync_cursors")).rows[0].cursor, "cursor-1");
  },
);

test(
  "release history uses effective normalized facts, exact provider revision and subject bounds",
  pgOnly,
  async (t) => {
    const { pool, run, queries, context } = await reviewFixture(t);
    const base = {
      source_type: "samsung",
      source_instance_key: "release-display",
      source_fingerprint: "permission-display",
      record_type: "workout",
      record_version: 1,
      sync_epoch: 1,
      change_kind: "upsert",
      parse_version: "samsung-data-4",
    };
    const first = {
      ...base,
      client_record_id: "release-display-1",
      payload: {
        occurred_on: "2026-09-10",
        time_zone: "Asia/Shanghai",
        session_type: "release",
        started_at: "2026-09-10T10:00:00Z",
        duration_minutes: 5,
      },
    };
    await run("health.ingest_raw", first);
    await run("health.ingest_raw", {
      ...base,
      client_record_id: "release-display-2",
      payload: { ...first.payload, started_at: "2026-09-10T11:00:00Z" },
    });
    await run("health.ingest_raw", {
      ...base,
      client_record_id: "release-display-other-month",
      payload: { ...first.payload, occurred_on: "2026-08-10", started_at: "2026-08-10T11:00:00Z" },
    });
    await run("health.ingest_raw", {
      ...base,
      record_type: "habit",
      client_record_id: "release-display-denial",
      payload: {
        occurred_on: "2026-09-11",
        time_zone: "Asia/Shanghai",
        habit_key: "release",
        done_count: 0,
        explicit_denial: true,
      },
    });
    await processPendingHealth(pool);
    const input = { from: "2026-09-01", to: "2026-09-30", limit: 1000 };
    const history = await queries.healthReleaseHistory(context, input);
    assert.equal(history.total_count, 2);
    assert.equal(history.recorded_days, 1);
    assert.equal(history.latest_on, "2026-09-10");
    assert.equal(history.items.length, 3);
    assert.equal(history.items[0]?.started_at, null);
    assert.equal(history.items[0]?.explicit_denial, true);
    assert.equal(history.items[1]?.started_at, "2026-09-10T11:00:00Z");
    assert.equal(history.items[1]?.duration_minutes, 5);
    const limited = await queries.healthReleaseHistory(context, { ...input, limit: 1 });
    assert.equal(limited.total_count, 2);
    assert.equal(limited.items.length, 1);
    assert.equal(limited.truncated, true);
    await assert.rejects(
      () => queries.healthReleaseHistory({ ...context, effects: new Set() }, input),
      /permission|denied|effect/i,
    );
    assert.equal(
      (await queries.healthReleaseHistory({ ...context, subjectId: "other-subject" }, input)).items.length,
      0,
    );
    await assert.rejects(() => queries.healthReleaseHistory(context, { ...input, to: "2026-08-01" }));
    await assert.rejects(() => queries.healthReleaseHistory(context, { ...input, to: "2028-01-01" }));
    await run("health.ingest_raw", {
      ...first,
      record_version: 2,
      payload: { ...first.payload, duration_minutes: 50 },
    });
    assert.equal(
      (await queries.healthReleaseHistory(context, input)).items.find(
        (item) => item.started_at === first.payload.started_at,
      )?.duration_minutes,
      5,
    );
    await processPendingHealth(pool);
    assert.equal(
      (await queries.healthReleaseHistory(context, input)).items.find(
        (item) => item.started_at === first.payload.started_at,
      )?.duration_minutes,
      50,
    );
    await run("health.ingest_raw", {
      ...first,
      record_version: 3,
      payload: { ...first.payload, session_type: "running" },
    });
    await processPendingHealth(pool);
    assert.equal((await queries.healthReleaseHistory(context, input)).total_count, 1);
    await run("health.ingest_raw", {
      ...base,
      client_record_id: "release-display-2",
      record_version: 2,
      change_kind: "delete",
    });
    await processPendingHealth(pool);
    const remaining = await queries.healthReleaseHistory(context, input);
    assert.equal(remaining.total_count, 0);
    assert.equal(remaining.latest_on, null);
    assert.equal(remaining.items.length, 1);
  },
);

test("health trends preserve Samsung extrema and temperature measurement context", pgOnly, async (t) => {
  const { pool, run, queries, context } = await reviewFixture(t);
  await run("health.ingest_raw", {
    source_type: "samsung",
    source_instance_key: "context-display",
    source_fingerprint: "permission-context",
    record_type: "body",
    client_record_id: "context-body",
    parse_version: "samsung-data-4",
    record_version: 1,
    sync_epoch: 1,
    change_kind: "upsert",
    payload: {
      occurred_on: "2026-09-10",
      time_zone: "UTC",
      group_kind: "measurement",
      observations: [
        { metric_key: "heart_rate", value: "49", unit: "bpm", original_field: "samsung:daily_min" },
        { metric_key: "heart_rate", value: "158", unit: "bpm", original_field: "samsung:daily_max" },
        { metric_key: "temperature", value: "32.5", unit: "°C", original_field: "samsung:skin_temperature" },
      ],
    },
  });
  await processPendingHealth(pool);
  const heart = await queries.healthTrend(context, { metric_key: "heart_rate", limit: 100 });
  assert.deepEqual(heart.points.map((point) => point.original_field).sort(), [
    "samsung:daily_max",
    "samsung:daily_min",
  ]);
  const skin = await queries.healthTrend(context, { metric_key: "temperature", limit: 100 });
  assert.equal(skin.points[0]?.original_field, "samsung:skin_temperature");
  assert.deepEqual(
    (
      await queries.healthTrend(context, {
        metric_key: "temperature",
        original_field: "samsung:skin_temperature",
        limit: 100,
      })
    ).points,
    skin.points.filter((p) => p.original_field === "samsung:skin_temperature"),
  );
  assert.deepEqual(
    (
      await queries.healthTrend(context, {
        metric_key: "temperature",
        original_field: "not-this-source",
        limit: 100,
      })
    ).points,
    [],
  );
});

test("event view groups scale constituents before paging and searches child metrics", pgOnly, async (t) => {
  const { pool, run, queries, context } = await reviewFixture(t);
  const record = {
    source_type: "scale",
    source_instance_key: "scale-events",
    source_fingerprint: "scale-events",
    record_type: "body",
    client_record_id: "weigh-a",
    record_version: 1,
    sync_epoch: 1,
    change_kind: "upsert",
    parse_version: "xiaomi-ble-2",
    payload: {
      occurred_on: "2026-09-10",
      occurred_at: "2026-09-10T02:30:00Z",
      time_zone: "UTC",
      group_kind: "measurement",
      observations: [
        { metric_key: "weight", value: "68.399989", unit: "kg" },
        { metric_key: "body_fat", value: "21.8", unit: "%", autofilled: true },
        { metric_key: "muscle_mass", value: "50.2", unit: "kg", autofilled: true },
      ],
    },
  };
  await run("health.ingest_raw", record);
  await run("health.ingest_raw", {
    ...record,
    client_record_id: "weigh-b",
    payload: { ...record.payload, occurred_at: "2026-09-10T03:30:00Z" },
  });
  await processPendingHealth(pool);
  const facts = await queries.lifeTimeline(context, { domains: ["health"], view: "facts", limit: 100 });
  assert.equal(facts.items.length, 6);
  const healthList = await queries.listDomain(context, "health", { limit: 100 });
  for (const items of [facts.items, healthList.items]) {
    const batches = new Set(items.map((row) => row.batch_id));
    assert.equal(batches.size, 2);
    for (const batch of batches) {
      assert.ok(batch?.startsWith("scale:"));
      assert.equal(items.filter((row) => row.batch_id === batch).length, 3);
    }
  }
  const events = await queries.lifeTimeline(context, { domains: ["health"], view: "events", limit: 1 });
  assert.equal(events.items.length, 1);
  assert.ok(events.next_cursor);
  assert.equal(events.items[0]!.title, "身体测量 · 68.4 kg · 3 项指标");
  const next = await queries.lifeTimeline(context, {
    domains: ["health"],
    view: "events",
    limit: 1,
    cursor: events.next_cursor!,
  });
  assert.equal(next.items.length, 1);
  assert.notEqual(next.items[0]!.id, events.items[0]!.id);
  assert.equal(next.next_cursor, null);
  await assert.rejects(() =>
    queries.lifeTimeline(context, { domains: ["health"], view: "facts", cursor: events.next_cursor! }),
  );
  const detail = (await queries.healthRecord(context, events.items[0]!.id)) as {
    fact: { metric_key: string; value: string; related_observations: unknown[] };
  };
  assert.equal(detail.fact.metric_key, "weight");
  assert.equal(detail.fact.value, "68.399989");
  assert.equal(detail.fact.related_observations.length, 3);
  const found = await queries.lifeSearch(context, { q: "肌肉量", types: ["health"], view: "events" });
  assert.equal(found.items.length, 2);
  const rounded = await queries.lifeSearch(context, { q: "68.4 kg", types: ["health"], view: "events" });
  assert.equal(rounded.items.length, 2);
  assert.equal(rounded.items[0]!.title, "身体测量 · 68.4 kg");
  assert.match(rounded.items[0]!.supporting!, /weight 68\.4 kg/);
  assert.equal(
    (
      await queries.lifeSearch(
        { ...context, subjectId: "other-subject" },
        { q: "体脂率", types: ["health"], view: "events" },
      )
    ).items.length,
    0,
  );
  const id = events.items[0]!.id;
  await run("health.ingest_raw", {
    ...record,
    client_record_id: "weigh-b",
    record_version: 2,
    payload: {
      ...record.payload,
      occurred_at: "2026-09-10T03:30:00Z",
      observations: record.payload.observations.slice(0, 2),
    },
  });
  await processPendingHealth(pool);
  assert.equal(
    (await queries.lifeTimeline(context, { domains: ["health"], view: "events" })).items[0]!.id,
    id,
  );
});

test("daily summary adds the exact main sleep interval to existing snapshots", pgOnly, async (t) => {
  const { pool, run, queries, context } = await reviewFixture(t);
  const main = {
    wake_date: "2026-09-10",
    time_zone: "Asia/Shanghai",
    started_at: "2026-09-09T15:00:00Z",
    ended_at: "2026-09-09T23:00:00Z",
    total_minutes: 480,
  };
  const record = {
    source_type: "samsung",
    source_instance_key: "sleep-fixture",
    source_fingerprint: "sleep-fixture",
    record_type: "sleep",
    record_version: 1,
    sync_epoch: 1,
    change_kind: "upsert",
    parse_version: "samsung-data-4",
  };
  await run("health.ingest_raw", {
    ...record,
    client_record_id: "main",
    payload: { ...main, light_minutes: 240, deep_minutes: 100, rem_minutes: 80 },
  });
  await run("health.ingest_raw", {
    ...record,
    client_record_id: "nap",
    payload: {
      ...main,
      light_minutes: 20,
      deep_minutes: 3,
      rem_minutes: 2,
      started_at: "2026-09-10T05:00:00Z",
      ended_at: "2026-09-10T05:30:00Z",
      total_minutes: 30,
    },
  });
  await processPendingHealth(pool);
  const stored = (
    await pool.query("select result from health_daily_summaries where occurred_on='2026-09-10'")
  ).rows[0].result;
  assert.equal(stored.sleep.window, undefined);
  assert.equal(stored.sleep.total_minutes, 420);
  assert.equal(stored.sleep.total_day_minutes, 445);
  const sleep = (await queries.healthDaily(context, main.wake_date)).result.sleep;
  assert.equal(sleep?.id, stored.sleep.id);
  assert.ok(sleep?.window);
  assert.equal(new Date(sleep.window.started_at!).toISOString(), new Date(main.started_at).toISOString());
  assert.equal(new Date(sleep.window.ended_at!).toISOString(), new Date(main.ended_at).toISOString());
  assert.equal(sleep.window.time_zone, main.time_zone);
  assert.equal(sleep.naps.length, 1);
});

test(
  "session charts require a complete Samsung original from the same device and revision",
  pgOnly,
  async (t) => {
    const { pool, run, queries, context } = await reviewFixture(t);
    const base = {
      source_type: "samsung",
      source_instance_key: "watch-a",
      source_fingerprint: "watch-a-permissions",
      sync_epoch: 1,
      change_kind: "upsert",
      parse_version: "samsung-data-4",
    };
    const start = "2026-09-10T23:55:00Z",
      end = "2026-09-11T00:05:00Z";
    const raw = (record_type: string, client_record_id: string, payload: unknown, extra = {}) =>
      run("health.ingest_raw", {
        ...base,
        record_type,
        client_record_id,
        payload,
        record_version: 2,
        ...extra,
      });
    await raw("sleep", "samsung-sleep-one", {
      wake_date: "2026-09-11",
      time_zone: "UTC",
      started_at: start,
      ended_at: end,
      total_minutes: 10,
    });
    const original = {
      samsung_data_type: "sleep",
      uid: "one",
      fields: {
        sleep_score: 87,
        sessions: [
          {
            start_time: start,
            end_time: end,
            stages: [{ start_time: start, end_time: end, stage: "LIGHT" }],
          },
        ],
      },
    };
    await raw("archive", "samsung-archive-sleep-one", original, { source_instance_key: "watch-b" });
    await raw("archive", "samsung-archive-sleep-one", original, { record_version: 1 });
    await raw("workout", "samsung-exercise-two", {
      occurred_on: "2026-09-10",
      time_zone: "UTC",
      started_at: start,
      session_type: "walking",
      duration_minutes: 10,
    });
    const encoded = Buffer.from(
      JSON.stringify({
        samsung_data_type: "exercise",
        uid: "two",
        fields: {
          sessions: [
            {
              start_time: start,
              end_time: end,
              route: [
                { timestamp: start, latitude: 1, longitude: 2 },
                { timestamp: end, latitude: 91, longitude: 2 },
              ],
              log: [{ timestamp: end, heart_rate: 78, speed: 0 }],
              comment: "private",
            },
          ],
        },
      }),
    ).toString("base64");
    const part = (index: number, content: string) => ({
      samsung_data_type: "exercise",
      archive_encoding: "chunked-base64-json-utf8",
      archive_identity: "two",
      chunk_count: 2,
      chunk_index: index,
      content,
    });
    await raw("archive", "samsung-archive-exercise-two-part-2", part(1, encoded.slice(100)));
    await processPendingHealth(pool);
    const sleep = (await pool.query("select id from health_sleep_sessions")).rows[0].id;
    const exercise = (await pool.query("select id from health_workout_sessions")).rows[0].id;
    async function fact(id: string) {
      return ((await queries.healthRecord(context, id)) as { fact: Record<string, unknown> }).fact;
    }
    assert.equal((await fact(sleep)).stage_intervals, undefined);
    assert.equal((await fact(exercise)).route_points, undefined);
    await raw("archive", "samsung-archive-sleep-one", original);
    await raw("archive", "samsung-archive-exercise-two-part-1", part(0, encoded.slice(0, 100)));
    const night = await fact(sleep),
      workout = await fact(exercise);
    assert.equal(night.provider_sleep_score, 87);
    assert.deepEqual(night.stage_intervals, [
      { stage: "light", start: new Date(start).toISOString(), end: new Date(end).toISOString() },
    ]);
    assert.deepEqual(workout.route_points, [
      { at: new Date(start).toISOString(), latitude: 1, longitude: 2 },
    ]);
    assert.deepEqual(workout.exercise_samples, [
      { at: new Date(end).toISOString(), heart_rate: 78, speed_mps: 0 },
    ]);
    assert.equal(JSON.stringify(workout).includes("private"), false);

    const log = Array.from({ length: 1600 }, (_, i) => ({
      timestamp: new Date(Date.parse(start) + i * 300).toISOString(),
      speed: 1,
    }));
    const rareTime = log[37]!.timestamp;
    await raw(
      "archive",
      "samsung-archive-exercise-two",
      {
        samsung_data_type: "exercise",
        uid: "two",
        fields: {
          sessions: [
            { start_time: start, end_time: end, log: [...log, { timestamp: rareTime, heart_rate: 80 }] },
          ],
        },
      },
      { record_version: 3 },
    );
    await raw(
      "workout",
      "samsung-exercise-two",
      {
        occurred_on: "2026-09-10",
        time_zone: "UTC",
        started_at: start,
        session_type: "walking",
        duration_minutes: 10,
      },
      { record_version: 3 },
    );
    await processPendingHealth(pool);
    const sampled = (await fact(exercise)).exercise_samples as Array<{
      at: string;
      speed_mps?: number;
      heart_rate?: number;
    }>;
    assert.ok(sampled.length <= 1200);
    assert.deepEqual(
      sampled.find((p) => p.at === rareTime),
      { at: rareTime, speed_mps: 1, heart_rate: 80 },
    );
  },
);

test(
  "health transport upload links distinct raw observations and keeps the first receipt on replay",
  pgOnly,
  async (t) => {
    const f = await reviewFixture(t);
    const input = {
      source_type: "samsung",
      source_instance_key: "sample_device",
      source_fingerprint: "sample_permissions",
      record_type: "body",
      record_version: 1,
      sync_epoch: 1,
      change_kind: "upsert",
      parse_version: "samsung-data-1",
      payload: {
        occurred_on: "2026-09-10",
        time_zone: "UTC",
        group_kind: "measurement",
        observations: [{ metric_key: "weight", value: "70", unit: "kg" }],
      },
    };
    const commands = ["sample_one", "sample_two", "sample_three"].map((id) =>
      f.command("health.ingest_raw", { ...input, client_record_id: id }),
    );
    for (const [index, command] of commands.entries())
      await f.executor.execute(
        { ...f.context, uploadBatchId: index === 2 ? "upload_other" : "upload_same" },
        command,
      );
    await f.executor.execute({ ...f.context, uploadBatchId: "upload_retry" }, commands[0]);
    await processPendingHealth(f.pool);
    const page = await f.queries.lifeTimeline(f.context, { domains: ["health"], view: "facts" });
    assert.deepEqual(page.items.map((row) => row.batch_id).sort(), [
      "upload_other",
      "upload_same",
      "upload_same",
    ]);
  },
);

test(
  "one Samsung aggregate sync groups heart and activity across transport pages, separate from another sync",
  pgOnly,
  async (t) => {
    const f = await reviewFixture(t);
    const base = {
      source_type: "samsung",
      source_instance_key: "watch-batch",
      source_fingerprint: "watch-permissions",
      sync_epoch: 1,
      change_kind: "upsert",
      parse_version: "samsung-data-4",
    };
    const day = "2026-09-10";
    const body = {
      occurred_on: day,
      time_zone: "UTC",
      group_kind: "measurement",
      observations: [{ metric_key: "heart_rate", value: "78", unit: "bpm" }],
    };
    await f.run("health.ingest_raw", {
      ...base,
      record_type: "body",
      client_record_id: "samsung-heart-" + day,
      record_version: 100,
      payload: body,
    });
    await f.run("health.ingest_raw", {
      ...base,
      record_type: "daily_activity",
      client_record_id: "samsung-activity-" + day,
      record_version: 100,
      payload: { occurred_on: day, time_zone: "UTC", steps: 250 },
    });
    await f.run("health.ingest_raw", {
      ...base,
      record_type: "body",
      client_record_id: "samsung-heart-2026-09-11",
      record_version: 101,
      payload: { ...body, occurred_on: "2026-09-11" },
    });
    await processPendingHealth(f.pool);
    const timeline = await f.queries.lifeTimeline(f.context, { domains: ["health"], view: "facts" });
    const records = await f.queries.listDomain(f.context, "health", {});
    for (const rows of [timeline.items, records.items]) {
      assert.equal(rows.length, 3);
      assert.equal(
        rows.filter((row) => row.batch_id?.startsWith("samsung:") && row.batch_id.endsWith(":100")).length,
        2,
      );
      assert.equal(rows.filter((row) => row.batch_id?.endsWith(":101")).length, 1);
    }
  },
);
