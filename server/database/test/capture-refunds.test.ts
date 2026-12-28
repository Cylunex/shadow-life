import assert from "node:assert/strict";
import test from "node:test";
import { pgOnly, reviewFixture } from "./review-fixture.js";
import type { PaymentResult, ExecutionResult } from "@shadow/contracts";

const bill =
  "返回\n全部账单\n账单详情\n-101.97\n已退款(￥0.44)\n支付时间\n2026-01-10 12:00:00\n付款方式\n招商银行信用卡(1234)\n商品说明\n收款方全称\n示例商店有限公司\n订单号\nALI-EXAMPLE-01\n商家订单号\nMERCHANT-01\n美团订单-EXAMPLE";
const refund =
  "返回\n全部账单\n账单详情\n+\n0.44\n退款成功\n查看原账单\n创建时间\n2026-01-10 12:20:00\n退款方式\n招商银行信用卡(1234)\n退款进度\n银行处理成功\n商品说明\n退款-美团订单-EXAMPLE\n订单号\nALI-EXAMPLE-01\n商家订单号\nMERCHANT-01\n账单管理\n账单分类\n退款";
function shake(...texts: string[]) {
  return {
    device_id: "device_test_refund",
    record_expenses: true,
    items: texts.map((text, i) => ({
      source_id: "source_" + crypto.randomUUID(),
      title: "摇一摇补记 · 支付宝",
      kind: "screen_text",
      app_package: "com.eg.android.AlipayGphone",
      text,
      started_at: "2026-01-11T01:00:0" + i + "Z",
      ended_at: "2026-01-11T01:00:0" + i + "Z",
      time_zone: "Asia/Shanghai",
    })),
  };
}
const results = (r: ExecutionResult): PaymentResult[] => JSON.parse(String(r.actual_values.payment_results));

test(
  "Alipay standalone credit reuses both original IDs without changing the gross expense; retries are idempotent",
  pgOnly,
  async (t) => {
    const f = await reviewFixture(t);
    const pay = results(await f.run("life.ingest_activity", shake(bill)))[0]!;
    assert.equal(pay.outcome, "created");
    const cmd = f.command("life.ingest_activity", shake(refund));
    const first = results(await f.executor.execute(f.context, cmd))[0]!;
    assert.equal(first.outcome, "created", JSON.stringify(first));
    assert.equal(first.entry_type, "refund");
    assert.equal(first.amount, "0.44");
    assert.equal(first.related_record_id, pay.record_id);
    assert.notEqual(first.record_id, pay.record_id);
    assert.equal((await f.executor.execute(f.context, cmd)).replayed, true);
    const repeated = await Promise.all(
      [refund, refund.replace("+\n0.44", "+￥0.44"), bill].map((text) =>
        f.run("life.ingest_activity", shake(text)),
      ),
    );
    assert.deepEqual(
      repeated.map((r) => results(r)[0]!.outcome),
      ["linked", "linked", "linked"],
    );
    const source = await f.queries.activitySource(f.context, { id: first.capture_id });
    assert.equal(source.payment_result?.record_id, first.record_id);
    assert.equal(source.payment_result?.related_record_id, pay.record_id);
    assert.equal(source.payment_result?.outcome, "linked");
    const detail = await f.queries.activityOrder(f.context, { id: first.capture_id });
    assert.equal(detail.refund_amount, "0.44");
    assert.equal(detail.refund_id, null);
    assert.equal(detail.direction, "refund");
    const backfill = await f.run("life.record_captured_expenses", { capture_ids: [first.capture_id] });
    assert.equal(backfill.actual_values.linked_records, 1);
    const again = results(backfill)[0]!;
    assert.equal(again.record_id, first.record_id);
    const rows = await f.pool.query(
      "select a.record_id original,b.record_id refund,a.amount::float gross,b.amount::float amount,b.occurred_at from refunds f join money_entries a on a.id=f.original_entry_id join money_entries b on b.id=f.refund_entry_id",
    );
    assert.deepEqual(rows.rows, [
      {
        original: pay.record_id,
        refund: first.record_id,
        gross: 101.97,
        amount: 0.44,
        occurred_at: new Date("2026-01-10T04:20:00Z"),
      },
    ]);
    assert.equal((await f.pool.query("select * from money_entries")).rowCount, 2);
  },
);

test(
  "Alipay refunds wait for the correct account and confirmed original, reject conflicts and enforce cumulative balance",
  pgOnly,
  async (t) => {
    const f = await reviewFixture(t);
    const save = async (text: string) => results(await f.run("life.ingest_activity", shake(text)))[0]!;
    const early = await save(refund);
    assert.equal(early.outcome, "unrecorded");
    await save(bill);
    for (const text of [
      refund.replace("ALI-EXAMPLE-01", "ALI-OTHER"),
      refund.replace("12:20", "11:59"),
      refund.replace("12:20", "12:30").replace("MERCHANT-01", "OTHER-SHOP"),
      refund.replace("退款成功", "退款处理中"),
      refund.replace("0.44", "-0.44"),
      refund + "\n币种：USD",
      refund + "\n0.12",
    ]) {
      assert.ok(["unrecorded", "conflict"].includes((await save(text)).outcome));
    }
    await f.run("life.ingest_activity", { ...shake(refund), record_expenses: false });
    await f.run("life.set_order_capture", {
      app_package: "com.eg.android.AlipayGphone",
      platform: "alipay",
      source_account: "other",
      enabled: true,
      auto_accounting: true,
    });
    assert.equal((await save(refund)).outcome, "unrecorded");
    assert.equal((await f.pool.query("select * from refunds")).rowCount, 0);
    const retry = results(
      await f.run("life.record_captured_expenses", { capture_ids: [early.capture_id] }),
    )[0]!;
    assert.equal(retry.outcome, "created");
    assert.equal(
      (await f.run("life.record_captured_expenses", { capture_ids: [early.capture_id] })).actual_values
        .processed,
      1,
    );
    assert.equal((await f.pool.query("select * from refunds")).rowCount, 1);
  },
);

test("batch order, concurrent partial refunds, duplicate IDs and over-refunds", pgOnly, async (t) => {
  const f = await reviewFixture(t);
  const half = refund.replace("0.44", "0.22");
  const [first, payment] = results(await f.run("life.ingest_activity", shake(half, bill)));
  assert.equal(first?.outcome, "created");
  assert.equal(first?.related_record_id, payment?.record_id);
  const next = half.replace("12:20", "12:21") + "\n退款单号\nREF-222";
  const attempts = await Promise.all([next, next].map((s) => f.run("life.ingest_activity", shake(s))));
  assert.deepEqual(attempts.map((r) => results(r)[0]!.outcome).sort(), ["created", "linked"]);
  for (const changed of [next.replace("0.22", "0.23"), half.replace("12:20", "12:22")]) {
    assert.equal(results(await f.run("life.ingest_activity", shake(changed)))[0]!.outcome, "conflict");
  }
  assert.equal((await f.pool.query("select * from refunds")).rowCount, 2);
});

test(
  "Alipay statement and shake use the same credit regardless of arrival order or export-only ID",
  pgOnly,
  async (t) => {
    const f = await reviewFixture(t);
    for (const statementFirst of [false, true]) {
      const id = statementFirst ? "ALI-EXAMPLE-02" : "ALI-EXAMPLE-01";
      const payment = results(
        await f.run("life.ingest_activity", shake(bill.replace("ALI-EXAMPLE-01", id))),
      )[0]!;
      const original = (
        await f.pool.query("select id from money_entries where record_id=$1", [payment.record_id])
      ).rows[0].id;
      const stage = await f.run("money.stage_import", {
        format: "json",
        source_name: "支付宝账单",
        platform: "alipay",
        source_account: "default",
        time_zone: "Asia/Shanghai",
        content: JSON.stringify([
          {
            交易类型: "退款",
            交易状态: "退款成功",
            交易时间: "2026-01-10 12:20:00",
            金额: "0.44",
            交易单号: "EXPORT-" + id,
            商家订单号: "MERCHANT-01",
          },
        ]),
      });
      const candidate = (
        await f.pool.query("select id from money_import_candidates where batch_id=$1", [
          stage.actual_values.batch_id,
        ])
      ).rows[0].id;
      const confirm = () =>
        f.run("money.resolve_import_candidate", {
          candidate_id: candidate,
          expected_revision: 1,
          decision: "confirm",
          original_entry_id: original,
          remember_rule: false,
          reason: "核对原付款和退款凭证",
        });
      const prior = statementFirst ? await confirm() : null;
      const result = results(
        await f.run("life.ingest_activity", shake(refund.replace("ALI-EXAMPLE-01", id))),
      )[0]!;
      assert.equal(result.outcome, statementFirst ? "linked" : "created");
      if (prior) assert.equal(result.record_id, prior.actual_values.record_id);
      else await assert.rejects(confirm, /already recorded/);
      assert.equal(
        (await f.pool.query("select * from refunds where original_entry_id=$1", [original])).rowCount,
        1,
      );
    }
  },
);

test("conflicting amounts in one batch do not book either refund", pgOnly, async (t) => {
  const f = await reviewFixture(t);
  await f.run("life.ingest_activity", shake(bill));
  const pair = results(await f.run("life.ingest_activity", shake(refund, refund.replace("0.44", "0.40"))));
  assert.deepEqual(
    pair.map((r) => r.outcome),
    ["conflict", "conflict"],
  );
  assert.equal((await f.pool.query("select * from refunds")).rowCount, 0);
});
