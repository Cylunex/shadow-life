import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { PgBoss } from "pg-boss";
import { Pool } from "pg";
import { dispatchOutbox, outboxBatchSize, outboxQueue } from "../src/outbox.js";

test(
  "outbox delivery and queue insertion roll back together and can be retried in batches",
  {
    skip: !process.env.TEST_DATABASE_URL,
  },
  async (t) => {
    const url = new URL(process.env.TEST_DATABASE_URL!);
    const admin = new Pool({ connectionString: url.toString() });
    t.after(() => admin.end());
    const database = `worker_outbox_${randomUUID().replaceAll("-", "")}`;
    await admin.query(`create database "${database}"`);
    url.pathname = `/${database}`;
    const pool = new Pool({ connectionString: url.toString() });
    const boss = new PgBoss(url.toString());
    t.after(async () => {
      await boss.stop();
      await pool.end();
    });
    // This fixture uses a disposable test database, as do the other PostgreSQL suites.
    t.after(async () => {
      const cleanup = new Pool({ connectionString: process.env.TEST_DATABASE_URL! });
      try {
        await cleanup.query(`drop database "${database}" with (force)`);
      } finally {
        await cleanup.end();
      }
    });

    await boss.start();
    await boss.createQueue(outboxQueue);
    await pool.query(`create table outbox (
    id text primary key, event_type text not null, payload jsonb not null,
    created_at timestamptz not null default now(), delivered_at timestamptz,
    constraint block_delivery check (delivered_at is null)
  )`);
    const total = outboxBatchSize + 5;
    await pool.query(
      `insert into outbox (id,event_type,payload)
    select 'outbox_' || i,'health.ingest_raw.committed','{"private":"fixture"}'
    from generate_series(1,$1) i`,
      [total],
    );

    await assert.rejects(dispatchOutbox(pool, boss), /block_delivery/u);
    assert.deepEqual(await boss.fetch(outboxQueue, { batchSize: total }), []);
    const pending = async () =>
      (await pool.query("select count(*)::int n from outbox where delivered_at is null")).rows[0].n;
    assert.equal(await pending(), total);

    await pool.query("alter table outbox drop constraint block_delivery");
    await dispatchOutbox(pool, boss);
    assert.equal(await pending(), 5);
    await Promise.all([dispatchOutbox(pool, boss), dispatchOutbox(pool, boss)]);
    assert.equal(await pending(), 0);
    const jobs = await boss.fetch<{ outbox_id: string; event_type: string }>(outboxQueue, {
      batchSize: total + 1,
    });
    assert.equal(jobs.length, total);
    assert.equal(new Set(jobs.map((job) => job.data.outbox_id)).size, total);
    assert.deepEqual(Object.keys(jobs[0]!.data).sort(), ["event_type", "outbox_id"]);
  },
);
