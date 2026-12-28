import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { captureWorkspaceResultSchema } from "@shadow/contracts";
import { PaymentCaptureList } from "../src/PaymentCaptures.js";
import { RecordDetailContent } from "../src/RecordDetailContent.js";
import { detailEndpoint, loadRecordDetail, selectionFromLocation } from "../src/record-detail.js";

const order = {
  id: "capture_order_100",
  platform: "wechat",
  source_account: "default",
  external_id: "test_tx_100",
  status: "paid",
  source_count: 1,
  fields: JSON.stringify({ merchant: "小店", paid_amount: "12.50" }),
  record_id: null,
  related_record_id: "record_weak",
  conflict: false,
};
const capabilities = new Set([
  "life.capture_record",
  "life.activity_source",
  "money.records",
  "money.correct_entry",
]);
function render(data: object, reviewOnly = false, access = capabilities) {
  const workspace = captureWorkspaceResultSchema.parse({
    recordings: [],
    orders: [],
    rules: [],
    reviews: [],
    recordings_next_before_id: null,
    truncated: false,
    transcription_available: false,
    ...data,
  });
  return renderToStaticMarkup(
    createElement(PaymentCaptureList, {
      workspace,
      reviewOnly,
      capabilities: access,
      headers: {},
      day: "2026-10-30",
    }),
  );
}

test("an older capture workspace cannot turn a paid page or a weak match into a ledger result", () => {
  const html = render({ orders: [order] });
  assert.match(html, /微信支付/);
  assert.match(html, /入账状态未确认/);
  assert.doesNotMatch(html, /已新增支出|已关联原账|record_weak/);
  const linked = render({ orders: [{ ...order, record_id: "record_existing" }] });
  assert.doesNotMatch(linked, /已新增支出/);
  const href = linked.match(/href="([^"]*record_existing[^"]*)"/u)?.[1]?.replaceAll("&amp;", "&") ?? "";
  assert.equal(detailEndpoint(selectionFromLocation(href)!), "/api/life/records/record_existing");
  assert.equal(new URLSearchParams(href).get("capture_day"), "2026-10-30");
});

test("conflict takes precedence over old links, even with an unreadable legacy snapshot", () => {
  const html = render(
    { orders: [{ ...order, conflict: true, record_id: "record_existing", fields: "?" }] },
    true,
  );
  assert.match(html, /待核对/);
  assert.match(html, /record_existing/);
  assert.doesNotMatch(html, /已新增支出|已关联原账/);
});

const payment = {
  source_id: "synthetic_P3_1",
  capture_id: "capture_100",
  platform: "wechat",
  outcome: "unrecorded",
  reason: "缺少付款币种，请打开完整单笔详情补录",
  record_id: null,
  record_revision: null,
  amount: "12.50",
  record_amount: null,
  payment_method: null,
  category: null,
  refund_observed: null,
};

test("review includes paid and ungrouped materials with missing facts, excluding save-only items", () => {
  const html = render(
    {
      orders: [{ ...order, payment_result: payment }],
      ungrouped_payments: [
        {
          ...payment,
          capture_id: "capture_101",
          source_id: "synthetic_P4_1",
          platform: "alipay",
          reason: "缺交易号",
        },
        {
          ...payment,
          capture_id: "capture_102",
          source_id: "save_only",
          outcome: "saved",
          reason: "主动保存",
        },
      ],
    },
    true,
  );
  assert.match(html, /尚未入账/);
  assert.match(html, /缺少付款币种/);
  assert.match(html, /支付宝/);
  assert.match(html, /缺交易号/);
  assert.match(html, /完整.*详情/);
  assert.doesNotMatch(html, /主动保存|record_weak|CNY/);
  const href = html.match(/href="([^"]*capture_101[^"]*)"/u)?.[1]?.replaceAll("&amp;", "&") ?? "";
  assert.equal(detailEndpoint(selectionFromLocation(href)!), "/api/life/activities/capture_101");
});

test("show server differences, explicit payment method and refund observation separately from cash flow", () => {
  const linked = {
    ...payment,
    amount: "38.00",
    record_id: "record_existing",
    record_revision: 3,
    record_amount: "6.00",
    payment_method: "bank_card",
    category: "食品",
    refund_observed: "3.00",
    outcome: "conflict",
    reason: "实付金额与原账不一致",
  };
  const html = render({ orders: [{ ...order, payment_result: linked }] }, true);
  for (const label of ["实付金额与原账不一致", "38.00", "6.00", "银行卡", "食品", "累计已退", "3.00", "更正"])
    assert.ok(html.includes(label), label);
  assert.doesNotMatch(html, /已新增支出|已关联原账|已到账|record_weak/);
  const resolved = {
    orders: [
      {
        ...order,
        payment_result: { ...linked, outcome: "linked", reason: "已核对", record_amount: "38.00" },
      },
    ],
  };
  assert.match(render(resolved), /已关联原账/);
  const conflicting = render(
    {
      orders: [
        { ...order, conflict: true, payment_result: { ...linked, outcome: "linked", reason: "已关联原账" } },
      ],
    },
    true,
  );
  assert.match(conflicting, /待核对/);
  assert.doesNotMatch(conflicting, /已关联原账/);
  assert.doesNotMatch(render(resolved, true), /record_existing|已关联原账/);
  assert.doesNotMatch(render(resolved, false, new Set()), /href=|更正|record_existing|食品/);
});

test("the source view shows original text and current status, never a stale result from another capture", () => {
  const selection = { domain: "library", kind: "activity_capture", id: payment.capture_id } as const;
  const value = {
    id: payment.capture_id,
    title: "付款记录",
    kind: "screen_text",
    text: "付款金额：12.50",
    payment_result: payment,
  };
  const view = (row: object) =>
    renderToStaticMarkup(createElement(RecordDetailContent, { selection, value: row, capabilities }));
  assert.match(view(value), /付款金额：12.50/);
  assert.match(view(value), /尚未入账/);
  assert.doesNotMatch(
    view({ ...value, payment_result: { ...payment, capture_id: "capture_101" } }),
    /尚未入账|缺少付款币种/,
  );
});

test("source links read the selected capture again and reject deleted or mismatched sources", async () => {
  const selection = { domain: "library", kind: "activity_capture", id: payment.capture_id } as const;
  const query = (status: number, id: string) =>
    loadRecordDetail(
      async (url, options) => {
        assert.equal(url, "/api/life/activities/capture_100");
        assert.equal(options?.cache, "no-store");
        return Response.json({ id }, { status });
      },
      {},
      selection,
    );
  await assert.rejects(() => query(404, selection.id), /不可见/);
  await assert.rejects(() => query(200, "capture_101"), /来源已经变化/);
  assert.equal((await query(200, selection.id)).id, selection.id);
});

test("read-side cards never claim the original creation and keep bank evidence distinct from corrections", () => {
  const entry = {
    ...payment,
    outcome: "created",
    reason: "已新增支出",
    payment_method: "cash",
    record_id: "record_existing",
    record_amount: "12.50",
    record_revision: 3,
  };
  const fields = JSON.stringify({ payment_method_label: "招商银行信用卡(1234)", payment_currency: "CNY" });
  const html = render({ orders: [{ ...order, payment_result: entry, fields }] });
  for (const label of ["招商银行信用卡(1234)", "现金", "已关联原账", "CNY"])
    assert.ok(html.includes(label), label);
  assert.doesNotMatch(html, /已新增支出/);
});

test("grocery screenshot cards show page coverage and product evidence without claiming settlement", () => {
  const html = render({
    orders: [
      {
        ...order,
        platform: "meituan",
        status: "unknown",
        fields: JSON.stringify({
          merchant: "小象超市",
          order_time: "2026-12-27 12:01",
          paid_amount: "101.97",
          product: "苹果、牛奶",
          coverage: { expected_parts: 7, readable_parts: 5, missing_parts: [3], unreadable_parts: [4] },
        }),
      },
    ],
  });
  for (const value of [
    "小象超市",
    "2026-12-27 12:01",
    "缺第 3 段",
    "第 4 段未识别",
    "苹果、牛奶",
    "页面实付 101.97",
  ])
    assert.ok(html.includes(value));
  assert.doesNotMatch(html, /已新增支出|已关联原账/);
});

test("a linked screenshot batch shows the exact ledger number and opens the same record", () => {
  const linked = {
    ...order,
    platform: "generic",
    status: "unknown",
    record_id: "record_order_123",
    fields: JSON.stringify({ coverage: { expected_parts: 7, readable_parts: 7 } }),
  };
  const html = render({ orders: [linked] });
  assert.match(html, /已关联原账/);
  assert.match(html.replace(/<[^>]*>/gu, ""), /账本编号\s*record_order_123/u);
  assert.match(html, /href="[^"]*record_order_123/u);
  assert.doesNotMatch(
    render({ orders: [linked] }, false, new Set(["life.capture_record"])),
    /record_order_123/,
  );
  assert.doesNotMatch(
    render({ orders: [{ ...linked, record_id: null, conflict: true }] }),
    /账本编号|record_weak|已关联原账/,
  );
});
test("current workspace links a revocable clue separately from a confirmed result", () => {
  const access = new Set([...capabilities, "life.capture_moments"]);
  const html = render(
    { ungrouped_payments: [{ ...payment, related_record_id: "record_candidate" }] },
    true,
    access,
  );
  assert.match(html, /查看相关消费线索/);
  assert.match(html, /record_candidate/);
  assert.doesNotMatch(html, /已关联原账/);
  assert.doesNotMatch(render({ orders: [{ ...order, conflict: true }] }, false, access), /record_weak/);
});
