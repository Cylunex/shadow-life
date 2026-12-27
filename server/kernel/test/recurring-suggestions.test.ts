import assert from "node:assert/strict";
import test from "node:test";
import { recurringSuggestions, type RecurringPayment } from "../src/recurring-suggestions.js";

function payments(dates: string[]): RecurringPayment[] {
  return dates.map((occurred_on, i) => ({
    occurred_on,
    channel: "alipay",
    record_id: "record_" + i,
    amount: "18.00",
    merchant: "示例月刊",
    planned: false,
  }));
}
test("monthly fees use civil months, including leap-day and December rollover", () => {
  const fees = payments(["2024-01-31", "2024-02-29", "2024-03-31"]);
  assert.equal(recurringSuggestions(fees.reverse(), "2024-03")[0]?.next_due_on, "2024-04-30");
  assert.equal(recurringSuggestions(fees, "2024-03")[0]?.anchor_on, "2024-01-31");
  const renewed = payments(["2026-09-13", "2026-10-14", "2026-11-15", "2026-12-14"]);
  renewed[2]!.amount = renewed[3]!.amount = "20.00";
  const [candidate] = recurringSuggestions(renewed, "2026-12");
  assert.equal(candidate?.previous_amount, "18.00");
  assert.equal(candidate?.next_due_on, "2027-01-14");
  assert.deepEqual(
    candidate?.evidence.map((row) => row.amount),
    ["18.00", "18.00", "20.00", "20.00"],
  );
  assert.ok(!JSON.stringify(candidate).includes("alipay"));
});
test("misses, duplicate monthly debits, one-off discounts and ambiguous identities give no suggestion", () => {
  const fees = payments(["2026-10-05", "2026-11-05", "2026-12-05"]);
  for (const patch of [
    { amount: "3.00" },
    { channel: "wechat" },
    { planned: true },
    { merchant: "其他月刊" },
    { occurred_on: "2026-11-30" },
    { occurred_on: "2026-12-12" },
  ]) {
    assert.deepEqual(recurringSuggestions([...fees.slice(0, 2), { ...fees[2]!, ...patch }], "2026-12"), []);
  }
  assert.deepEqual(recurringSuggestions([...fees, fees[0]!], "2026-12"), []);
  assert.deepEqual(recurringSuggestions(fees, "2027-02"), []);
  assert.deepEqual(recurringSuggestions(payments(["2026-09-05", "2026-11-05", "2026-12-05"]), "2026-12"), []);
});
