import { offerPrice } from "../src/decimal.js";
import assert from "node:assert/strict";
import test from "node:test";
import { literalMatches, shoppingNeed } from "../src/list-tools.js";
import { checklistAdditions } from "../src/trip-checklist.js";

test("shopping handoff separates required and available quantities without double counting", () => {
  const item = { state: "needed", name: "豆腐", quantity: "3", unit: "份", stock_check: { missing: "0.5" } };
  const list = { required_on: "2026-01-01" };
  assert.equal(shoppingNeed(item, list), "豆腐 · 0.5 份");
  assert.equal(shoppingNeed(item, { shortfall_on: list.required_on }), "豆腐 · 3 份");
  assert.equal(shoppingNeed({ ...item, stock_check: null }, list), "豆腐 · 计划 3 份，待核对库存");
  assert.equal(shoppingNeed({ ...item, stock_check: { missing: "0.000" } }, list), null);
  assert.equal(shoppingNeed({ ...item, state: "bought" }, list), null);
  assert.equal(shoppingNeed({ ...item, state: "skipped" }, list), null);
});
test("pasted tasks are fresh and deduplicated after removing their markers", () => {
  const result = checklistAdditions([], "- [x] USB 线\n* [ ] ＵＳＢ 线\n• 外套\n-10°C 睡袋");
  assert.deepEqual(
    result.added.map((r) => r.title),
    ["USB 线", "外套", "-10°C 睡袋"],
  );
  assert.equal(result.duplicates, 1);
  assert.ok(result.added.every((r) => r.state === "needed"));
});
test("document search uses literal offsets even for punctuation and surrogate pairs", () => {
  assert.deepEqual(literalMatches("🎒[A] . [a]", "[a]"), [2, 8]);
  assert.deepEqual(literalMatches("a.*a.*", ".*"), [1, 4]);
  assert.deepEqual(literalMatches("abc", " "), []);
});

test("shelf offers use the total pack price and round only the final comparable unit", () => {
  assert.equal(offerPrice("9.9", "500", "2", "L"), "9.9");
  assert.equal(offerPrice("1", "300", "1", "kg"), "3.333333");
  assert.equal(offerPrice("1", "6", "1", "件"), "0.166667");
  assert.equal(offerPrice("1", "0.5", "2", "件"), null);
  assert.equal(offerPrice("1", "200", "0", "kg"), null);
  assert.equal(offerPrice("1e6", "1", "1", "kg"), null);
});
