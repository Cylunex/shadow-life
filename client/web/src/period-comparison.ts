import { offsetDate, weekStart } from "./daily-navigation.js";
import { micros, formatMicros } from "./decimal.js";

export type Period = { from_on: string; to_on: string };
export function quickPeriods(today: string) {
  const week = weekStart(today),
    month = today.slice(0, 7) + "-01";
  const last = offsetDate(month, -1);
  return {
    今天: { from_on: today, to_on: today },
    近七天: { from_on: offsetDate(today, -6), to_on: today },
    本周: { from_on: week, to_on: today },
    上周: { from_on: offsetDate(week, -7), to_on: offsetDate(week, -1) },
    本月: { from_on: month, to_on: today },
    上月: { from_on: last.slice(0, 7) + "-01", to_on: last },
  };
}
export function periodLength({ from_on, to_on }: Period) {
  return (Date.parse(to_on) - Date.parse(from_on)) / 86_400_000 + 1;
}
export function precedingPeriod(period: Period): Period | undefined {
  const { from_on, to_on } = period;
  if (from_on <= "0001-01-01") return;
  const end = offsetDate(from_on, -1);
  const wholeMonth =
    from_on.endsWith("-01") &&
    from_on.slice(0, 7) === to_on.slice(0, 7) &&
    (to_on === "9999-12-31" || offsetDate(to_on, 1).endsWith("-01"));
  const start = wholeMonth ? end.slice(0, 7) + "-01" : offsetDate(from_on, -periodLength(period));
  if (start < "0001-01-01") return;
  return { from_on: start, to_on: end };
}

export function decimalChange(current: string, previous: string) {
  if (![current, previous].every((s) => /^-?\d+(?:\.\d{1,6})?$/u.test(s))) return;
  const signed = (s: string) => (s.startsWith("-") ? -micros(s.slice(1)) : micros(s));
  const delta = signed(current) - signed(previous);
  return (delta > 0n ? "+" : "") + formatMicros(delta);
}
