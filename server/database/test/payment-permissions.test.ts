import assert from "node:assert/strict";
import test from "node:test";
import { executionResultSchema, type ExecutionResult } from "@shadow/contracts";
import { pgOnly, reviewFixture } from "./review-fixture.js";

const input = {
  device_id: "device_example",
  record_expenses: true,
  items: [
    {
      source_id: "payment_permission",
      kind: "screen_text",
      title: "合成付款",
      app_package: "com.tencent.mm",
      started_at: "2026-10-30T01:15:00Z",
      ended_at: "2026-10-30T01:15:00Z",
      time_zone: "Asia/Shanghai",
      text: "账单详情\n支付成功\n实付金额：￥32.90\n交易单号：SYNTHETIC-PERMISSION\n支付时间：2026-10-30 09:14:00",
    },
  ],
};

function captureOnly(receipt: ExecutionResult) {
  executionResultSchema.parse(receipt);
  assert.deepEqual(
    receipt.resources.map((r) => r.type),
    ["activity_capture"],
  );
  assert.deepEqual(
    receipt.actual_values,
    receipt.capability === "life.ingest_activity" ? { inserted: 1, duplicates: 0 } : { processed: 1 },
  );
}

test(
  "capture replay and receipt recovery apply current read grants without changing stored results",
  pgOnly,
  async (t) => {
    const { context, command, executor, pool } = await reviewFixture(t);
    const ingest = command("life.ingest_activity", input);
    const original = await executor.execute(context, ingest);
    const capture = original.resources.find((r) => r.type === "activity_capture")!;
    const backfill = command("life.record_captured_expenses", { capture_ids: [capture.id] });
    const linked = await executor.execute(context, backfill);
    const reduced = (effect: string) => ({
      ...context,
      effects: new Set([...context.effects].filter((e) => e !== effect)),
    });
    const operations = { ...context, effects: new Set(["operations.read"]) };
    for (const [request, full] of [
      [ingest, original],
      [backfill, linked],
    ] as const) {
      assert.equal(typeof full.actual_values.payment_results, "string");
      assert.ok(full.resources.some((r) => r.type === "consumption_record"));
      for (const actor of [operations, reduced("money.entry.read"), reduced("library.item.read")]) {
        captureOnly(await executor.getOperation(actor, full.execution_id));
        captureOnly(await executor.findOperationByCommand(actor, full.command_id));
      }
      const replay = await executor.execute(reduced("money.entry.read"), request);
      assert.equal(replay.replayed, true);
      captureOnly(replay);
      assert.deepEqual(await executor.getOperation(context, full.execution_id), full);
      assert.deepEqual(await executor.findOperationByCommand(context, full.command_id), full);
      await assert.rejects(
        executor.getOperation(reduced("operations.read"), full.execution_id),
        /permission/i,
      );
      await assert.rejects(
        executor.findOperationByCommand({ ...context, subjectId: "another_subject" }, full.command_id),
        /not found/i,
      );
    }
    captureOnly(await executor.execute(reduced("library.item.read"), ingest));
    await assert.rejects(executor.execute(reduced("library.item.read"), backfill), /permission/i);
    assert.equal((await pool.query("select count(*)::int n from money_entries")).rows[0].n, 1);
  },
);

test(
  "a capture writer without read access can acknowledge the write but cannot read the ledger",
  pgOnly,
  async (t) => {
    const { context, run, pool } = await reviewFixture(t);
    const writer = {
      ...context,
      effects: new Set(["library.item.write", "life.purchase.write", "money.entry.write"]),
    };
    captureOnly(await run("life.ingest_activity", input, writer));
    assert.equal((await pool.query("select count(*)::int n from money_entries")).rows[0].n, 1);
  },
);
