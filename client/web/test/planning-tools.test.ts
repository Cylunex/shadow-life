import assert from "node:assert/strict";
import test from "node:test";
import { budgetPace, cardSchedule, occurrenceDue } from "../src/planning-tools.js";

test("budget pace includes today, handles leap February, never budgets refunds or negative balances", () => {
  assert.deepEqual(budgetPace("2024-02", "2024-02-28", "290", "282"), { left: 2, daily: "4", ahead: "2" });
  assert.deepEqual(budgetPace("2024-02", "2024-02-29", "290", "289.000001"), {
    left: 1,
    daily: "0.999999",
    ahead: null,
  });
  assert.equal(budgetPace("2024-02", "2024-03-01", "290", "1"), null);
  assert.equal(budgetPace("2024-02", "2024-02-15", "1", "2"), null);
  assert.equal(budgetPace("2024-02", "2024-02-15", "1", "0.999999")?.daily, "< 0.000001");
});

test("card schedule includes the last day, excludes dates before activation and handles partial weeks", () => {
  assert.deepEqual(cardSchedule("2026-12-10", "2026-12-12", "2026-12-20", 4, [6, 7]), {
    first: "2026-12-12",
    days: 9,
    slots: 4,
    unused: 0,
    last: "2026-12-20",
  });
  assert.equal(cardSchedule("2026-12-13", "2026-12-12", "2026-12-20", 4, [6, 7])?.unused, 1);
  assert.equal(cardSchedule("2026-12-20", "2026-12-12", "2026-12-20", 1, [7])?.last, "2026-12-20");
  assert.equal(cardSchedule("2026-12-21", "2026-12-12", "2026-12-20", 1, [7]), null);
});

test("original month occurrences use the adjusted date and plan zone, excluding inactive plans", () => {
  const at = "2026-12-15T17:00:00Z",
    row = { state: "snoozed", effective_due_on: "2026-12-15" };
  const plan = { state: "active", time_zone: "Asia/Shanghai" };
  assert.deepEqual(occurrenceDue(row, plan, at), { group: "overdue", label: "已逾期 1 天" });
  assert.equal(occurrenceDue(row, { ...plan, time_zone: "America/Los_Angeles" }, at).label, "今天到期");
  assert.equal(occurrenceDue({ ...row, state: "handled" }, plan, at).group, "closed");
  assert.equal(occurrenceDue(row, { ...plan, state: "paused" }, at).group, "inactive");
  assert.equal(occurrenceDue(row, undefined, at).group, "inactive");
});
