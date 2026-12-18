import test from "node:test";
import assert from "node:assert/strict";
import { reminderPresets, parseInTimeZone } from "../src/travel-time.js";
import { consumableRemainingPercent, depletionStatusLabel, nextPlannedTraining, summarizeStatsCurrencies, morningWeeks, readingTimeLeft, maintenanceCosts, calendarDayDiff, cardExpiryNotice, dueStatusLabel, estimateReadingSummary, formatSleepDuration, summarizeMorningWindow, summarizeRecurringPlans } from "../src/household-helpers.js";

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

test("morning weeks use wake dates and keep zero scores separate from missing values",()=>{
  const row=(wake_date:string,energy_level:number|null)=>({wake_date,sleep:null,checkin:{energy_level,sleep_quality:null}});
  const [recent,prior]=morningWeeks([row("2026-12-26",8),row("2027-01-02",0),row("2026-12-27",null),
    row("2026-12-20",6),row("2026-12-19",2),row("2027-01-03",2)],"2027-01-02");
  assert.equal(recent.avgEnergy,"0.0");
  assert.equal(recent.energyDays,1);
  assert.equal(prior.avgEnergy,"7.0");
  assert.equal(prior.avgQuality,null);
});

test("reading time weights scripts, ignores punctuation and rounds only after applying progress",()=>{
  assert.equal(estimateReadingSummary("— --- ___ '' 。。。"),null);
  assert.equal(estimateReadingSummary("François 中文 Санкт-Петербург don't")?.units,5);
  const mixed=estimateReadingSummary("字".repeat(175)+" word".repeat(100));
  assert.equal(mixed?.minutes,1);
  assert.equal(estimateReadingSummary("word ".repeat(201))?.minutes,2);
  assert.equal(readingTimeLeft(10,.7)," · 还需约 3 分钟");
  assert.equal(readingTimeLeft(1.2,.2)," · 还需约 1 分钟");
  assert.equal(readingTimeLeft(10,1),"");
});

test("snooze shortcuts expire at 20:00 and use the next local day even across DST",()=>{
  const zone="America/New_York";
  const before=reminderPresets(new Date("2026-03-08T00:59:59Z"),zone);
  assert.equal(before.tonight,"2026-03-07T20:00");
  assert.equal(parseInTimeZone(before.tomorrow,zone),"2026-03-08T13:00:00.000Z");
  assert.equal(reminderPresets(new Date("2026-03-08T01:00Z"),zone).tonight,null);
  assert.equal(reminderPresets(new Date("2026-12-31T15:59Z"),"Asia/Shanghai").tomorrow,"2027-01-01T09:00");
});

test("consumableRemainingPercent and depletionStatusLabel handle stock bounds and dates", () => {
  assert.equal(consumableRemainingPercent("100", "25"), 25);
  assert.equal(consumableRemainingPercent("10", "0"), 0);
  assert.equal(consumableRemainingPercent("10", "12"), 100);
  assert.equal(consumableRemainingPercent("0", "0"), null);
  assert.equal(consumableRemainingPercent(null, "5"), null);
  assert.equal(depletionStatusLabel("2026-12-18", "2026-12-18"), "预计今天耗尽");
  assert.equal(depletionStatusLabel("2026-12-22", "2026-12-18"), "还有 4 天耗尽");
  assert.equal(depletionStatusLabel("2026-12-15", "2026-12-18"), "已过预计耗尽日 3 天");
  assert.equal(depletionStatusLabel(null, "2026-12-18"), null);
});

test("nextPlannedTraining finds the nearest upcoming weekday training plan", () => {
  const plans = [
    { title: "上肢推拉", weekdays: [1, 4] },
    { title: "下肢核心", weekdays: [6] }
  ];
  assert.deepEqual(nextPlannedTraining(plans, 2), { title: "上肢推拉", weekday: 4, weekdayLabel: "周四", daysAhead: 2 });
  assert.deepEqual(nextPlannedTraining(plans, 7), { title: "上肢推拉", weekday: 1, weekdayLabel: "周一", daysAhead: 1 });
  assert.equal(nextPlannedTraining([{ title: "仅今天", weekdays: [2] }], 2), null);
});

test("summarizeStatsCurrencies aggregates monthly spend per currency using exact micros", () => {
  const result = summarizeStatsCurrencies([
    { spend: [{ currency: "CNY", gross: "100.50", refund: "10.00", net: "90.50" }, { currency: "USD", gross: "12.00", refund: "0", net: "12.00" }] },
    { spend: [{ currency: "CNY", gross: "50.25", refund: "0", net: "50.25" }] }
  ]);
  assert.deepEqual(result, [
    { currency: "CNY", gross: "150.75", refund: "10", net: "140.75" },
    { currency: "USD", gross: "12", refund: "0", net: "12" }
  ]);
});
