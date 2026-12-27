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
