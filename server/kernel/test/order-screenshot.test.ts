import test from "node:test";
import assert from "node:assert/strict";
import {
  projectOrderScreenshotBatch,
  mergeOrderScreenshots,
  orderScreenshotSegment,
  redactOrderScreenshot,
} from "../src/order-screenshot.js";

test("storefront evidence survives redaction, uncertain merchants and unrelated sections never fill it", () => {
  for (const text of ["店铺：小象超市", "平台：小象超市", "### 小象超市", "门店名：小象超市"]) {
    const order = mergeOrderScreenshots(
      [
        { index: 2, text: "商家名称：未知/不可见" },
        { index: 1, text },
      ],
      true,
    );
    assert.equal(order.fields.merchant, "小象超市");
    assert.equal(order.conflict, false);
  }
  for (const text of [
    "### 推荐\n小象超市",
    "### 商品明细\n商品名称：小象超市",
    "配送信息\n店铺：小象超市",
    "平台：美团",
    "门店名：不可见",
  ]) {
    assert.equal(mergeOrderScreenshots([{ index: 1, text }], true).fields.merchant, null);
  }
  assert.equal(redactOrderScreenshot("店铺：小象超市 13800001111"), "");
  assert.equal(orderScreenshotSegment("订单长截图 · 第 99/77 段"), null);
  assert.deepEqual(orderScreenshotSegment("订单长截图 · 第 ３／７ 段"), { index: 3, count: 7 });
});

test("empty recognition cannot prove coverage; identical retransmissions and replacements count once", () => {
  const part = {
    index: 1,
    count: 1,
    recognized: true,
    item_id: "a",
    content: "### 商品明细\n商品名称：合成水果\n数量：1盒",
    tags: [],
  };
  const empty = { ...part, item_id: "b", content: "商户：未知" };
  const incomplete = projectOrderScreenshotBatch([empty]);
  assert.equal(incomplete.fields.complete, false);
  assert.deepEqual(incomplete.fields.coverage.unreadable_parts, [1]);
  const retried = projectOrderScreenshotBatch([part, empty, { ...part, item_id: "c" }]);
  assert.equal(retried.fields.complete, true);
  assert.equal(retried.fields.items.length, 1);
  assert.equal(retried.fields.coverage.segments.length, 3);
  assert.equal(retried.conflict, false);
  const disputed = projectOrderScreenshotBatch([
    part,
    { ...part, item_id: "c", content: part.content.replace("1盒", "2盒") },
  ]);
  assert.equal(disputed.conflict, true);
  assert.equal(disputed.fields.items.length, 0);
});

test("conflicting page totals and unnumbered pages cannot bypass duplicate detection", () => {
  const first = {
    item_id: "first",
    index: 1,
    count: 2,
    recognized: true,
    content: "### 商品明细\n商品名称：苹果\n数量：1盒",
    tags: [],
  };
  const disputed = { ...first, item_id: "retry", content: first.content.replace("1盒", "2盒") };
  const other = { ...first, item_id: "other", index: 2, content: first.content.replace("苹果", "梨") };
  for (const parts of [
    [other, { ...disputed, count: 3 }, first],
    [first, other, disputed, { ...first, index: null, count: null, item_id: "unknown", content: null }],
  ]) {
    const { fields, conflict } = projectOrderScreenshotBatch(parts);
    assert.equal(conflict, true);
    assert.equal(fields.complete, false);
    assert.deepEqual(fields.coverage.duplicate_parts, [1]);
    assert.deepEqual(fields.coverage.conflicting_parts, [1]);
    assert.equal(fields.coverage.segments.length, parts.length);
    assert.equal(fields.coverage.readable_parts, 1);
    assert.deepEqual(
      fields.items.map((row) => row.name),
      ["梨"],
    );
    assert.equal(fields.product, "梨");
  }
  const retry = projectOrderScreenshotBatch([first, { ...first, item_id: "retry", count: 3 }]);
  assert.equal(retry.conflict, true);
  assert.equal(retry.fields.coverage.expected_parts, null);
  assert.deepEqual(retry.fields.coverage.duplicate_parts, [1]);
  assert.equal(retry.fields.items.length, 1);
});

test("an incomplete or disputed page never lets overlap collapse separate items", () => {
  const first = {
    item_id: "first",
    index: 1,
    count: 3,
    recognized: true,
    content: "### 商品明细\n商品名称：苹果\n数量：1盒",
    tags: [],
  };
  const last = { ...first, item_id: "last", index: 3 };
  const gap = projectOrderScreenshotBatch([last, first]);
  assert.deepEqual(gap.fields.coverage.missing_parts, [2]);
  assert.equal(gap.fields.items.length, 2);
  const disputed = projectOrderScreenshotBatch([
    first,
    last,
    { ...first, item_id: "middle", index: 2 },
    { ...first, item_id: "retry", index: 2, content: first.content.replace("1盒", "2盒") },
  ]);
  assert.deepEqual(disputed.fields.coverage.conflicting_parts, [2]);
  assert.equal(disputed.fields.items.length, 2);
  const unnumbered = projectOrderScreenshotBatch([first, { ...last, index: null, count: null }]);
  assert.equal(unnumbered.fields.complete, false);
  assert.equal(unnumbered.fields.items.length, 2);
});

test("delivery, payment method and fees stay separate from items across pages", () => {
  const first = {
    index: 1,
    text: "订单状态：已送达\n支付方式：微信支付\n### 商品明细\n商品名称：苹果\n### 其他费用\n打包费：2.5\n配送费：0",
  };
  const same = mergeOrderScreenshots([first, { index: 2, text: "包装费：2.50\n运费：0.00" }], true);
  assert.equal(same.fields.delivery_status, "已送达");
  assert.equal(same.fields.payment_method, "微信支付");
  assert.equal(same.fields.packing_fee, "2.50");
  assert.equal(same.fields.delivery_fee, "0.00");
  const inconsistent = mergeOrderScreenshots(
    [first, { index: 2, text: "餐盒费：3.00\n运费：5.00\n支付方式：支付宝" }],
    true,
  );
  assert.equal(inconsistent.conflict, true);
  assert.equal(inconsistent.fields.payment_method, null);
  assert.equal(inconsistent.fields.packing_fee, null);
  assert.equal(inconsistent.fields.delivery_fee, null);
});

test("placeholder item rows and merchant captions cannot add products or contradict verified merchant evidence", () => {
  const pages = [
    {
      index: 1,
      text: "商户名称：图中未显示\n### 商品明细\n商品名称：未知星球饼干\n规格：未知\n数量：2盒\n商品名称：未知\n规格：未知\n数量：1份\n行实付：0.10",
    },
    {
      index: 2,
      text: "商户名称：图中不可见\n### 商品明细\n商品名称：未知星球饼干\n规格：80g\n数量：2盒\n整单实付：101.97元",
    },
  ];
  const order = mergeOrderScreenshots(pages, true);
  assert.equal(order.conflict, false);
  assert.equal(order.fields.merchant, null);
  assert.deepEqual(order.fields.items, [
    { name: "未知星球饼干", specification: "80g", quantity: "2盒", paid_amount: null, unit_price: null },
  ]);
  assert.equal(order.fields.paid_amount, "101.97");
  const supplemented = mergeOrderScreenshots(pages, true, ["订单商户：小象超市"]);
  assert.equal(supplemented.fields.merchant, "小象超市");
  assert.equal(supplemented.conflict, false);
});
