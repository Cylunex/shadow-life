import assert from "node:assert/strict";
import test from "node:test";
import { decimalChange, precedingPeriod, quickPeriods } from "../src/period-comparison.js";

test("whole months compare against a calendar month and custom periods retain inclusive length", () => {
  const p = quickPeriods("2024-03-03");
  assert.deepEqual(p.上月, { from_on: "2024-02-01", to_on: "2024-02-29" });
  assert.deepEqual(p.本周, { from_on: "2024-02-26", to_on: "2024-03-03" });
  assert.deepEqual(precedingPeriod(p.本周), p.上周);
  assert.deepEqual(precedingPeriod(p.上月), { from_on: "2024-01-01", to_on: "2024-01-31" });
  assert.deepEqual(precedingPeriod(p.本月), { from_on: "2024-02-27", to_on: "2024-02-29" });
  assert.equal(precedingPeriod({ from_on: "0001-01-01", to_on: "0001-01-10" }), undefined);
});
test("differences keep negative cash flow and six-place amounts exact", () => {
  assert.equal(decimalChange("-1.199999", "-1.200000"), "+0.000001");
  assert.equal(decimalChange("-15", "27.02"), "-42.02");
  assert.equal(decimalChange("100000000000000000.01", "100000000000000000"), "+0.01");
  assert.equal(decimalChange("0.000000", "0"), "0");
  assert.equal(decimalChange("", "1"), undefined);
});
