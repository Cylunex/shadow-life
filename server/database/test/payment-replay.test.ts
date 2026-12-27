import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { pgOnly, reviewFixture } from "./review-fixture.js";
import type { ExecutionResult, PaymentResult } from "@shadow/contracts";

const { defaults, cases } = JSON.parse(
  readFileSync(new URL("../../kernel/test/fixtures/payment-cases.json", import.meta.url), "utf8"),
) as {
  defaults: {
    packages: Record<string, string>;
    started_at: string;
    ended_at: string;
    time_zone: string;
    device_id: string;
  };
  cases: Array<{
    id: string;
    platform: string;
    frames: Array<{ text: string; mode: string; source_id: string }>;
  }>;
};
const day = { date: "2026-10-30", time_zone: defaults.time_zone };
function frame(n: number, index = 0) {
  const { frames, platform } = cases[n - 1]!,
    { text, source_id, mode } = frames[index]!;
  return {
    source_id,
    text,
    kind: "screen_text",
    title: "合成付款",
    app_package: defaults.packages[platform],
    started_at: defaults.started_at,
    ended_at: defaults.ended_at,
    time_zone: defaults.time_zone,
    ...(mode === "auto"
      ? { payment_context: { platform, trigger: "payment_success", source_account: "default" } }
      : {}),
  };
}
function batch(...items: ReturnType<typeof frame>[]) {
  return { device_id: defaults.device_id, record_expenses: true, items };
}
function results(r: ExecutionResult): PaymentResult[] {
  assert.equal(typeof r.actual_values.payment_results, "string");
  return JSON.parse(String(r.actual_values.payment_results));
}
test(
  "18 frames through the Executor separate evidence, immutable receipts and current money",
  pgOnly,
  async (t) => {
    const f = await reviewFixture(t);
    const actions = [
      ["unrecorded", "created"],
      ["unrecorded", "conflict"],
      ["unrecorded", "created", "linked"],
      ["unrecorded", "created"],
      ["created", "linked"],
      ["created"],
      ["created", "linked", "linked", "linked"],
      ["created"],
      ["saved"],
    ];
    const ids = new Map<string, string>();
    for (const [i, c] of cases.entries())
      for (const [j, { source_id }] of c.frames.entries()) {
        const command = f.command("life.ingest_activity", batch(frame(i + 1, j)));
        const receipt = await f.executor.execute(f.context, command);
        const [result] = results(receipt);
        assert.equal(result?.source_id, source_id);
        assert.equal(result!.outcome, actions[i]![j], source_id);
        ids.set(source_id, result!.capture_id);
        if (i === 1 && j === 1) assert.match(result!.reason, /方向/);
        if ((i === 2 || i === 3) && !j) {
          assert.match(result!.reason, i === 2 ? /币种/ : /交易号/);
          const p = await f.queries.captureWorkspace(f.context, day);
          assert.ok(
            p.orders.some(
              (row) =>
                row.payment_result?.capture_id === result!.capture_id &&
                row.payment_result.outcome === "unrecorded",
            ),
          );
        }
        assert.deepEqual(results(await f.executor.execute(f.context, command)), [result]);
      }
    const rows = (
      await f.pool.query(
        "select round(amount,2)::text amount,entry_type,payment_method from money_entries m order by m.amount",
      )
    ).rows;
    assert.deepEqual(
      rows.map((r) => r.amount),
      ["7.00", "12.50", "15.00", "32.90", "36.60", "38.00", "100.00"],
    );
    assert.ok(rows.every((r) => r.entry_type === "expense"));
    assert.equal(rows[3].payment_method, "bank_card");
    const p = await f.queries.captureWorkspace(f.context, day);
    const refund = p.orders.find((o) => o.external_id === "WX-TEST-C001")!;
    assert.equal(refund.source_count, 4);
    assert.equal(refund.conflict, false);
    assert.equal(refund.payment_result?.refund_observed, "30.00");
    const id = ids.get("synthetic_P3_1")!;
    assert.equal((await f.queries.activityOrder(f.context, { id })).payment_result?.outcome, "linked");
    assert.equal((await f.queries.activitySource(f.context, { id })).payment_result?.outcome, "linked");
    const limited = { ...f.context, effects: new Set(["library.item.read"] as const) };
    assert.equal((await f.queries.activitySource(limited, { id })).payment_result, undefined);
    assert.ok((await f.queries.captureWorkspace(limited, day)).orders.every((o) => !o.payment_result));
    const replay = await f.run("life.record_captured_expenses", {
      capture_ids: [ids.get("synthetic_P2_2"), id],
    });
    assert.deepEqual(
      results(replay)
        .map((r) => r.outcome)
        .sort(),
      ["conflict", "linked"],
    );
    const credit = frame(2, 1);
    const [automatic] = results(
      await f.run(
        "life.ingest_activity",
        batch({ ...credit, source_id: "auto_credit", payment_context: frame(1).payment_context! }),
      ),
    );
    assert.equal(automatic!.outcome, "conflict");
    assert.equal((await f.pool.query("select * from money_entries")).rowCount, 7);
    const entry = (await f.pool.query("select id from money_entries where amount=100")).rows[0];
    await f.run("money.record_refund", {
      original_entry_id: entry.id,
      amount: "20.00",
      currency: "CNY",
      occurred_on: "2026-11-12",
      time_zone: day.time_zone,
    });
    const later = "2026-11-12T01:20:00Z";
    await f.run(
      "life.ingest_activity",
      batch({ ...frame(7, 2), source_id: "repeat_after_refund", started_at: later, ended_at: later }),
    );
    const nextMonth = await f.queries.captureWorkspace(f.context, { ...day, date: "2026-11-12" });
    assert.equal(nextMonth.orders[0]?.payment_result?.refund_observed, "30.00");
    assert.equal(JSON.parse(nextMonth.orders[0]!.fields).paid_amount, "100.00");
    assert.deepEqual(
      (
        await f.pool.query(
          "select occurred_on::text as payment_day,round(amount,2)::text amount from money_entries where entry_type='refund'",
        )
      ).rows,
      [{ payment_day: "2026-11-12", amount: "20.00" }],
    );
  },
);

test(
  "same source concurrency, missing ID, competing same-price transactions and deletion",
  pgOnly,
  async (t) => {
    const f = await reviewFixture(t);
    const a = frame(6);
    a.text += "\n商户名称：合成早餐店";
    const b = { ...a, source_id: "other_payment", text: a.text.replace("D001", "D002") };
    const anon = {
      ...a,
      source_id: "missing_id",
      text: a.text.replace("交易单号：WX-TEST-D001\n", ""),
      started_at: "2026-10-30T01:14:02Z",
      ended_at: "2026-10-30T01:14:02Z",
    };
    const replies = await Promise.all([1, 2].map(() => f.run("life.ingest_activity", batch(a))));
    assert.deepEqual(
      replies
        .flatMap(results)
        .map((r) => r.outcome)
        .sort(),
      ["created", "linked"],
    );
    const [missing] = results(await f.run("life.ingest_activity", batch(anon)));
    assert.equal(missing!.outcome, "unrecorded");
    const id = missing!.capture_id;
    assert.equal((await f.queries.captureWorkspace(f.context, day)).ungrouped_payments?.[0]?.capture_id, id);
    assert.ok((await f.queries.activitySource(f.context, { id })).related_consumption_record_id);
    const mixed = results(await f.run("life.ingest_activity", batch(a, b)));
    assert.equal(mixed.find((r) => r.source_id === b.source_id)?.outcome, "created");
    assert.equal(mixed.find((r) => r.source_id === a.source_id)?.outcome, "linked");
    assert.equal((await f.queries.activitySource(f.context, { id })).related_consumption_record_id, null);
    await f.run("life.delete_activity", { id });
    assert.equal((await f.queries.captureWorkspace(f.context, day)).ungrouped_payments?.length, 0);
    await assert.rejects(() => f.queries.activityOrder(f.context, { id }));
    assert.equal((await f.pool.query("select * from money_entries")).rowCount, 2);
  },
);

test(
  "order numbers do not claim wallet transactions or bridge distinct customer accounts",
  pgOnly,
  async (t) => {
    const f = await reviewFixture(t);
    const order = frame(4),
      trade = frame(4, 1);
    const [weak] = results(
      await f.run("life.ingest_activity", batch({ ...order, text: order.text.replace("15.00", "8.00") })),
    );
    const [complete] = results(await f.run("life.ingest_activity", batch(trade)));
    assert.equal(complete!.outcome, "created");
    assert.equal(
      (await f.queries.activitySource(f.context, { id: weak!.capture_id })).payment_result?.outcome,
      "unrecorded",
    );
    const other = {
      ...trade,
      source_id: "other_account",
      payment_context: { ...trade.payment_context!, source_account: "different" },
    };
    const [second] = results(await f.run("life.ingest_activity", batch(other)));
    assert.equal(second!.outcome, "created");
    assert.notEqual(second!.record_id, complete!.record_id);
    assert.equal((await f.pool.query("select * from money_entries")).rowCount, 2);
  },
);

test(
  "restored material stays out of automatic evidence and unrelated passive captures never become tasks",
  pgOnly,
  async (t) => {
    const f = await reviewFixture(t);
    const first = frame(3),
      complete = frame(3, 1);
    await f.run("life.set_order_capture", {
      app_package: first.app_package,
      platform: "wechat",
      source_account: "default",
      enabled: true,
      auto_accounting: true,
    });
    await f.run("life.restore_activities", { archive_id: "payment_replay", items: [complete] });
    const [result] = results(await f.run("life.ingest_activity", batch(first)));
    assert.equal(result!.outcome, "unrecorded");
    assert.equal((await f.pool.query("select * from money_entries")).rowCount, 0);
    await f.run("life.set_order_capture", {
      app_package: first.app_package,
      platform: "wechat",
      source_account: "default",
      enabled: true,
      auto_accounting: false,
    });
    const passive = { ...frame(8), payment_context: undefined };
    const [saved] = results(
      await f.run("life.ingest_activity", { device_id: defaults.device_id, items: [passive] }),
    );
    assert.equal(saved!.outcome, "saved");
    assert.equal((await f.pool.query("select * from money_entries")).rowCount, 0);
  },
);

test("old mistaken bill and manual edits survive read-only reparse, retries and voids", pgOnly, async (t) => {
  const f = await reviewFixture(t),
    a = frame(1, 1);
  const [r] = results(await f.run("life.ingest_activity", batch(a)));
  await f.run("money.correct_entry", {
    record_id: r!.record_id,
    expected_revision: r!.record_revision,
    amount: "6.00",
    currency: "CNY",
    occurred_on: day.date,
    time_zone: day.time_zone,
    payment_method: "cash",
    category: "人工分类",
    reason: "合成历史金额差异",
  });
  await f.pool.query(
    "update capture_order_sources set fields=jsonb_build_object('parser_version','screen-order-v1','paid_amount','6.00')",
  );
  const current = (await f.queries.captureWorkspace(f.context, day)).orders[0]!;
  assert.equal(current.payment_result?.outcome, "conflict");
  assert.equal(current.payment_result?.record_amount, "6.00");
  assert.equal(current.payment_result?.amount, "38.00");
  assert.equal(current.payment_result?.category, "人工分类");
  assert.equal(current.payment_result?.payment_method, "cash");
  assert.equal(
    (await f.pool.query("select fields->>'parser_version' v from capture_order_sources")).rows[0].v,
    "screen-order-v1",
  );
  assert.equal(
    results(await f.run("life.record_captured_expenses", { capture_ids: [r!.capture_id] }))[0]?.outcome,
    "conflict",
  );
  await f.run("money.void_entry", { record_id: r!.record_id, expected_revision: 2, reason: "合成作废测试" });
  const retry = results(await f.run("life.ingest_activity", batch({ ...a, source_id: "voided_again" })))[0]!;
  assert.equal(retry.outcome, "conflict");
  assert.equal(retry.record_id, null);
  assert.equal(
    (await f.pool.query("select round(amount,2)::text amount from money_entries")).rows[0].amount,
    "6.00",
  );
});

test(
  "a legacy coupon snapshot cannot attest a payment on read, later evidence exposes the discrepancy",
  pgOnly,
  async (t) => {
    const f = await reviewFixture(t),
      source = frame(1);
    // Build an old 6 CNY entry through the real write path, then simulate v5's detached coupon.
    const [created] = results(
      await f.run("life.ingest_activity", batch({ ...source, text: source.text.replace("优惠券", "实付") })),
    );
    await f.pool.query("update activity_captures set text=$1 where id=$2", [
      source.text,
      created!.capture_id,
    ]);
    await f.pool.query(
      "update capture_order_sources set fields=fields||jsonb_build_object('parser_version','screen-order-v5')",
    );
    const current = (await f.queries.activitySource(f.context, { id: created!.capture_id })).payment_result!;
    assert.equal(current.outcome, "conflict");
    assert.equal(current.amount, null);
    assert.equal(current.record_amount, "6.00");
    const [later] = results(await f.run("life.ingest_activity", batch(frame(1, 1))));
    assert.equal(later!.outcome, "conflict");
    assert.equal(later!.amount, "38.00");
    assert.equal(later!.record_amount, "6.00");
    assert.equal(later!.record_id, created!.record_id);
    assert.equal((await f.pool.query("select * from money_entries")).rowCount, 1);
    await f.run("money.correct_entry", {
      record_id: created!.record_id,
      expected_revision: 1,
      amount: "38.00",
      currency: "CNY",
      occurred_on: day.date,
      time_zone: day.time_zone,
      category: "人工核实",
      reason: "按原文更正合成旧账",
    });
    const id = created!.capture_id;
    assert.equal((await f.queries.activitySource(f.context, { id })).payment_result?.outcome, "linked");
    assert.equal((await f.queries.activityOrder(f.context, { id })).payment_result?.outcome, "linked");
    const order = (await f.queries.captureWorkspace(f.context, day)).orders[0]!;
    assert.equal(order.conflict, false);
    assert.equal(order.payment_result?.record_revision, 2);
    const detail = await f.queries.captureRecord(f.context, { kind: "capture_order", id: order.id });
    assert.equal(detail.kind, "capture_order");
    assert.equal(detail.record.conflict, false);
    assert.equal(detail.record.payment_result?.outcome, "linked");
    assert.equal(later!.outcome, "conflict");
  },
);
