import test from "node:test";
import assert from "node:assert/strict";
import { budgetUsage, formatMicros, micros } from "../src/decimal.js";

test("amounts and stock gaps keep six decimal places without floating point conversion", () => {
  assert.equal(
    formatMicros(micros("999999999999999999.999999") - micros("0.000001")),
    "999999999999999999.999998",
  );
  assert.equal(formatMicros(micros("1.3") - micros("0.1")), "1.2");
  assert.throws(() => micros("0.0000001"));
});
test("budget labels retain overspend when the bar is full", () => {
  assert.deepEqual(budgetUsage("10", "12.50"), { difference: "2.5", over: true, percent: "125", bar: 100 });
  assert.deepEqual(budgetUsage("10", "9.999999"), {
    difference: "0.000001",
    over: false,
    percent: "99",
    bar: 99,
  });
  assert.deepEqual(budgetUsage("0", "2"), { difference: "2", over: true, percent: null, bar: null });
});
