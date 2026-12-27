import assert from "node:assert/strict";
import test from "node:test";
import { mealInput, pgOnly, reviewFixture } from "./review-fixture.js";

const day = "2026-09-10";
const mail = (card = "1234", time = "19:17:23") => ({
  entry_type: "expense",
  amount: "32.80",
  currency: "CNY",
  payment_method: "bank_card",
  occurred_on: day,
  occurred_at: `${day}T${time}+08:00`,
  time_zone: "Asia/Shanghai",
  counterparty: "支付宝-示例配送平台",
  note: `招行信用卡尾号${card}，来源：每日信用管家邮件（${day}明细）`,
  source: {
    kind: "import",
    captured_on: "2026-09-11",
    external_id: `cmb-mail:example:${card}:${time}`,
    original_text: `每日信用管家：${day} ${time} CNY 32.80 尾号${card} 消费 支付宝-示例配送平台`,
  },
});
const shake = (
  id: string,
  method = "招商银行信用卡（1234）",
  order = "SYNTHETIC-ORDER-A",
  time = "19:17:23",
) => ({
  device_id: "device_example",
  record_expenses: true,
  items: [
    {
      source_id: id,
      kind: "screen_text",
      title: "账单详情",
      app_package: "com.eg.android.AlipayGphone",
      started_at: "2026-09-11T04:00:00Z",
      ended_at: "2026-09-11T04:00:00Z",
      time_zone: "Asia/Shanghai",
      text: `示例面馆\n支出32.80元\n交易成功\n支付时间\n${day} ${time}\n付款方式\n${method}\n商品说明\n示例面条两份\n订单号\n${order}\n商家订单号\nEXAMPLE-01\n账单详情`,
    },
  ],
});

test(
  "mail first: a later wallet capture reuses the payment, its meal and both sources",
  pgOnly,
  async (t) => {
    const f = await reviewFixture(t);
    const payment = await f.run("money.record_entry", mail());
    const record = String(payment.actual_values.record_id);
    const meal = await f.run("life.record_meal", mealInput);
    await f.run("life.link_meal_consumption", {
      meal_id: meal.actual_values.meal_id,
      consumption_record_id: record,
      evidence: "user_confirmed",
    });
    const receipt = await f.run("life.ingest_activity", shake("example_first"));
    assert.equal(JSON.parse(String(receipt.actual_values.payment_results))[0].outcome, "linked");
    assert.equal(receipt.resources.find((r) => r.type === "consumption_record")?.id, record);
    assert.equal(
      receipt.resources.find((r) => r.type === "money_entry")?.id,
      payment.actual_values.money_entry_id,
    );
    const capture = receipt.resources.find((r) => r.type === "activity_capture")!.id;
    const retry = await f.run("life.record_captured_expenses", { capture_ids: [capture] });
    assert.equal(retry.actual_values.linked_records, 1);
    assert.equal((await f.queries.activityOrder(f.context, { id: capture })).consumption_record_id, record);
    const detail = await f.queries.lifeRecord(f.context, record);
    assert.ok(detail.kind === "record");
    assert.equal(detail.meals?.[0]?.id, meal.actual_values.meal_id);
    assert.equal(detail.money_entry?.note, mail().note);
    const sources = await f.queries.consumptionSources(f.context, { record_id: record });
    assert.deepEqual(
      sources.items.map((s) => [s.kind, s.relation]),
      [
        ["android_order", "linked"],
        ["import_candidate", "linked"],
        ["mail", "linked"],
      ],
    );
    const batch = receipt.resources.find((r) => r.type === "money_import_batch")!.id;
    const review = await f.queries.moneyImportReview(f.context, batch);
    assert.equal(review.batch.status, "completed");
    assert.equal(review.candidates[0]?.linked_record_id, record);
    const file = await f.run("money.stage_import", {
      format: "json",
      source_name: "合成账单",
      platform: "alipay",
      time_zone: "Asia/Shanghai",
      content: JSON.stringify([
        {
          交易号: "SYNTHETIC-ORDER-A",
          交易时间: `${day} 19:17:23`,
          交易状态: "交易成功",
          "收/支": "支出",
          金额: "32.80",
        },
      ]),
    });
    const imported = await f.queries.moneyImportReview(f.context, String(file.actual_values.batch_id));
    assert.equal(imported.candidates[0]?.duplicate_of_record_id, record);
    assert.equal((await f.pool.query("select count(*)::int n from money_entries")).rows[0].n, 1);
  },
);

test(
  "uncertain cards, ambiguous mail and a second wallet identity never silently claim a payment",
  pgOnly,
  async (t) => {
    const f = await reviewFixture(t);
    await f.run("money.record_entry", mail());
    const uncertain = await f.run("life.ingest_activity", shake("example_unknown", "信用卡"));
    assert.equal(JSON.parse(String(uncertain.actual_values.payment_results))[0].outcome, "conflict");
    assert.ok(!uncertain.resources.some((r) => r.type === "money_entry"));
    const batch = uncertain.resources.find((r) => r.type === "money_import_batch")!.id;
    assert.ok(
      (await f.queries.moneyImportReview(f.context, batch)).candidates[0]?.issues.includes(
        "possible_existing_payment",
      ),
    );
    const resolved = await f.run("life.ingest_activity", shake("example_evidence"));
    assert.ok(resolved.resources.some((r) => r.type === "money_entry"));
    const second = await f.run(
      "life.ingest_activity",
      shake("example_another", undefined, "SYNTHETIC-ORDER-B"),
    );
    assert.ok(!second.resources.some((r) => r.type === "money_entry"));
    assert.equal((await f.pool.query("select count(*)::int n from money_entries")).rows[0].n, 1);
    await f.run("money.record_entry", mail("1234", "19:18:23"));
    const other = mail("1234", "19:18:23");
    other.source.external_id += "-other";
    await f.run("money.record_entry", other);
    const ambiguous = await f.run(
      "life.ingest_activity",
      shake("example_ambiguous", undefined, "SYNTHETIC-ORDER-C", "19:18:23"),
    );
    assert.ok(!ambiguous.resources.some((r) => r.type === "money_entry"));
  },
);

test("an absent card can be supplied later without losing the pending mail check", pgOnly, async (t) => {
  const f = await reviewFixture(t);
  const mailFirst = await f.run("money.record_entry", mail());
  const weak = shake("missing_method");
  weak.items[0]!.text = weak.items[0]!.text.replace("付款方式\n招商银行信用卡（1234）\n", "").replace(
    "商品说明\n示例面条两份\n",
    "",
  );
  const initial = await f.run("life.ingest_activity", weak);
  assert.equal(JSON.parse(String(initial.actual_values.payment_results))[0].outcome, "conflict");
  const complete = await f.run("life.ingest_activity", shake("later_method"));
  const [result] = JSON.parse(String(complete.actual_values.payment_results));
  assert.equal(result.outcome, "linked");
  assert.equal(result.record_id, mailFirst.actual_values.record_id);
  assert.equal((await f.pool.query("select * from money_entries")).rowCount, 1);
});

test(
  "distinct cards and seconds stay separate, and payment-like manual notes are not mail",
  pgOnly,
  async (t) => {
    const f = await reviewFixture(t);
    await f.run("money.record_entry", mail());
    await f.run("life.ingest_activity", shake("example_card", "招行信用卡(9876)"));
    await f.run("life.ingest_activity", shake("example_clock", undefined, "SYNTHETIC-ORDER-B", "19:17:24"));
    await f.run("money.record_entry", { ...mail("1234", "19:17:25"), source: undefined });
    await f.run("life.ingest_activity", shake("example_manual", undefined, "SYNTHETIC-ORDER-C", "19:17:25"));
    assert.equal((await f.pool.query("select count(*)::int n from money_entries")).rows[0].n, 5);
  },
);

test("a stale mail preflight cannot double book a wallet payment", pgOnly, async (t) => {
  const f = await reviewFixture(t);
  const first = await f.run("life.ingest_activity", shake("example_wallet"));
  await assert.rejects(f.run("money.record_entry", mail()), /已有.*付款/u);
  const repeat = await f.run("life.ingest_activity", shake("example_repeat"));
  assert.equal(
    repeat.resources.find((r) => r.type === "money_entry")?.id,
    first.resources.find((r) => r.type === "money_entry")?.id,
  );
  assert.equal((await f.pool.query("select count(*)::int n from money_entries")).rows[0].n, 1);
});

test(
  "concurrent wallet and mail writes leave one linked expense regardless of lock order",
  pgOnly,
  async (t) => {
    const f = await reviewFixture(t);
    const [capture, bank] = await Promise.allSettled([
      f.run("life.ingest_activity", shake("example_concurrent")),
      f.run("money.record_entry", mail()),
    ]);
    assert.ok(capture.status === "fulfilled");
    const record = capture.value.resources.find((r) => r.type === "consumption_record")?.id;
    assert.ok(record);
    if (bank.status === "fulfilled") assert.equal(bank.value.actual_values.record_id, record);
    else assert.match(bank.reason.message, /已有.*付款/u);
    assert.deepEqual((await f.pool.query("select record_id from money_entries")).rows, [
      { record_id: record },
    ]);
    assert.deepEqual((await f.pool.query("select record_id from capture_orders")).rows, [
      { record_id: record },
    ]);
  },
);

test(
  "voided payments do not block a new capture, and minute precision is insufficient to link",
  pgOnly,
  async (t) => {
    const f = await reviewFixture(t);
    const first = await f.run("money.record_entry", mail());
    await f.run("money.void_entry", {
      record_id: first.actual_values.record_id,
      expected_revision: 1,
      reason: "合成作废测试",
    });
    const captured = await f.run("life.ingest_activity", shake("example_after_void"));
    assert.ok(
      captured.resources.some(
        (r) => r.type === "consumption_record" && r.id !== first.actual_values.record_id,
      ),
    );
    await f.run("money.record_entry", mail("1234", "19:19:00"));
    const minute = await f.run(
      "life.ingest_activity",
      shake("example_minute", undefined, "SYNTHETIC-ORDER-D", "19:19"),
    );
    assert.ok(!minute.resources.some((r) => r.type === "money_entry"));
  },
);

test(
  "signed Alipay shake refreshes stale read models and reuses the matching mail on retry",
  pgOnly,
  async (t) => {
    const f = await reviewFixture(t);
    const payment = await f.run("money.record_entry", mail());
    const record = payment.actual_values.record_id;
    const input = shake("signed_reward");
    input.items[0]!.text = input.items[0]!.text.replace("示例面馆\n支出32.80元", "返回\n账单详情\n-32.80")
      .replace("示例面条两份", "支付奖励\n收款方全称\n示例餐饮有限公司")
      .replace(
        "EXAMPLE-01\n账单详情",
        "商家可扫码退款或查询交易\n账单管理\n美食惠\n自选餐123456\n立即领取3积分",
      );
    const receipt = await f.run("life.ingest_activity", input);
    assert.equal(receipt.resources.find((r) => r.type === "consumption_record")?.id, record);
    const capture = receipt.resources.find((r) => r.type === "activity_capture")!.id;
    await f.pool.query(
      `update capture_order_sources set fields=fields||'{"parser_version":"screen-order-v4","paid_amount":null,"transaction_id":null,"product":"支付奖励"}'::jsonb`,
    );
    const page = await f.queries.captureWorkspace(f.context, {
      date: "2026-09-11",
      time_zone: "Asia/Shanghai",
    });
    const order = page.orders[0]!;
    const detail = await f.queries.captureRecord(f.context, { kind: "capture_order", id: order.id });
    assert.ok(detail.kind === "capture_order");
    for (const row of [order, detail.record]) {
      const fields = JSON.parse(row.fields);
      assert.equal(fields.paid_amount, "32.80");
      assert.equal(fields.product, "自选餐123456");
      assert.equal(fields.transaction_id, "SYNTHETIC-ORDER-A");
      assert.equal(row.record_id, record);
      assert.equal(row.conflict, false);
    }
    assert.equal(
      (await f.pool.query("select fields->>'product' product from capture_order_sources")).rows[0].product,
      "支付奖励",
    );
    const retry = await f.run("life.record_captured_expenses", { capture_ids: [capture] });
    assert.equal(retry.resources.find((r) => r.type === "consumption_record")?.id, record);
    assert.equal((await f.pool.query("select count(*)::int n from money_entries")).rows[0].n, 1);
  },
);
