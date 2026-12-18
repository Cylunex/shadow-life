import test from "node:test";
import assert from "node:assert/strict";
import { maintenanceCosts, calendarDayDiff, cardExpiryNotice, dueStatusLabel, estimateReadingSummary, formatSleepDuration, summarizeMorningWindow, summarizeRecurringPlans } from "../src/household-helpers.js";

test("calendarDayDiff and dueStatusLabel handle overdue, due today, and upcoming dates", () => {
  assert.equal(calendarDayDiff("2026-12-10", "2026-12-10"), 0);
  assert.equal(calendarDayDiff("2026-12-10", "2026-12-15"), 5);
  assert.equal(calendarDayDiff("2026-12-15", "2026-12-10"), -5);
  assert.equal(calendarDayDiff("2026-02-28", "2026-03-01"), 1);
  assert.equal(calendarDayDiff("2024-02-28", "2024-03-01"), 2);
  assert.equal(calendarDayDiff("2026-02-30", "2026-03-01"), null);

  assert.equal(dueStatusLabel("2026-12-08", "2026-12-10"), "已逾期 2 天");
  assert.equal(dueStatusLabel("2026-12-10", "2026-12-10"), "今天到期");
  assert.equal(dueStatusLabel("2026-12-14", "2026-12-10"), "还有 4 天");
});

test("cardExpiryNotice highlights active cards expiring within 30 days", () => {
  assert.equal(cardExpiryNotice(null, "2026-12-10"), null);
  assert.equal(cardExpiryNotice("2026-12-09", "2026-12-10"), null);
  assert.equal(cardExpiryNotice("2026-12-10", "2026-12-10"), "今天到期");
  assert.equal(cardExpiryNotice("2026-12-25", "2026-12-10"), "剩 15 天到期");
  assert.equal(cardExpiryNotice("2027-01-15", "2026-12-10"), null);
});

test("summarizeRecurringPlans aggregates active monthly and yearly plans per currency without treating unknown as zero", () => {
  const summaries = summarizeRecurringPlans([
    { amount: "30.00", currency: "CNY", cadence: "monthly", state: "active" },
    { amount: "120.00", currency: "CNY", cadence: "yearly", state: "active" },
    { amount: null, currency: "CNY", cadence: "monthly", state: "active" },
    { amount: "15.00", currency: "CNY", cadence: "weekly", state: "active" },
    { amount: "99.00", currency: "CNY", cadence: "monthly", state: "paused" },
    { amount: "12.00", currency: "USD", cadence: "monthly", state: "active" }
  ]);
  assert.deepEqual(summaries, [
    {
      currency: "CNY",
      activeCount: 4,
      monthlyCount: 1,
      yearlyCount: 1,
      otherCadenceCount: 1,
      unknownAmountCount: 1,
      monthlyEquivalent: "40",
      yearlyEquivalent: "480"
    },
    {
      currency: "USD",
      activeCount: 1,
      monthlyCount: 1,
      yearlyCount: 0,
      otherCadenceCount: 0,
      unknownAmountCount: 0,
      monthlyEquivalent: "12",
      yearlyEquivalent: "144"
    }
  ]);
});

test("summarizeRecurringPlans returns null totals when all active plans have unknown amount", () => {
  const summaries = summarizeRecurringPlans([
    { amount: null, currency: "CNY", cadence: "monthly", state: "active" }
  ]);
  assert.equal(summaries.length, 1);
  assert.equal(summaries[0]!.monthlyEquivalent, null);
  assert.equal(summaries[0]!.yearlyEquivalent, null);
  assert.equal(summaries[0]!.unknownAmountCount, 1);
});

test("legacy monthly pages exclude quarterly plans from monthly cost",()=>{
  const [result]=summarizeRecurringPlans([{amount:"300.00",currency:"CNY",cadence:"monthly",state:"active",recurrence_rule:"FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=-1"}]);
  assert.equal(result?.otherCadenceCount,1);
  assert.equal(result?.monthlyEquivalent,null);
});

test("maintenance cost deduplicates linked payments per item and never fills in hidden amounts",()=>{
  const payment={event_kind:"repair",cost_entry_id:"first",cost_amount:"0.100000",cost_currency:"CNY"};
  assert.deepEqual(maintenanceCosts([payment,{...payment,event_kind:"maintenance"},
    {...payment,cost_entry_id:"second",cost_amount:"0.20"},{...payment,cost_entry_id:"third",cost_currency:"USD"},
    {...payment,cost_entry_id:"other",event_kind:"return"},{event_kind:"repair"}]),
    [{currency:"CNY",amount:"0.3"},{currency:"USD",amount:"0.1"}]);
  assert.deepEqual(maintenanceCosts([{event_kind:"repair"},{...payment,cost_amount:null}]),[]);
});

test("formatSleepDuration and summarizeMorningWindow compute averages over recorded days only", () => {
  assert.equal(formatSleepDuration(45), "45 分钟");
  assert.equal(formatSleepDuration(480), "8 小时（480 分钟）");
  assert.equal(formatSleepDuration(435), "7 小时 15 分钟（435 分钟）");
  const summary = summarizeMorningWindow([
    { sleep: { minutes: 420 }, checkin: { energy_level: 8, sleep_quality: 7 } },
    { sleep: { minutes: 480 }, checkin: { energy_level: null, sleep_quality: 9 } },
    { sleep: null, checkin: null }
  ]);
  assert.deepEqual(summary, {
    totalDays: 3,
    sleepDays: 2,
    avgSleepMinutes: 450,
    energyDays: 1,
    avgEnergy: "8.0",
    qualityDays: 2,
    avgQuality: "8.0"
  });
  const empty = summarizeMorningWindow([{ sleep: null, checkin: null }]);
  assert.equal(empty.avgSleepMinutes, null);
  assert.equal(empty.avgEnergy, null);
  assert.equal(empty.avgQuality, null);
});

test("estimateReadingSummary estimates CJK and Latin reading length", () => {
  assert.equal(estimateReadingSummary(""), null);
  assert.equal(estimateReadingSummary("   "), null);
  const short = estimateReadingSummary("这是一份简短的 HomeBox 说明 note");
  assert.ok(short);
  assert.equal(short.minutes, 1);
  assert.equal(short.units, 11);
  const long = estimateReadingSummary("字".repeat(1050));
  assert.ok(long);
  assert.equal(long.units, 1050);
  assert.equal(long.minutes, 3);
});
