import type { RecurringSuggestion } from "@shadow/contracts";

export type RecurringPayment = {
  record_id: string;
  merchant: string;
  channel: string;
  occurred_on: string;
  amount: string;
  planned: boolean;
};
const month = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
function monthlyDate(index: number, day: number) {
  const date = new Date("2000-01-01T00:00:00Z");
  date.setUTCFullYear(Math.floor(index / 12), (index % 12) + 1, 0);
  date.setUTCDate(Math.min(day, date.getUTCDate()));
  return date.toISOString().slice(0, 10);
}

export function recurringSuggestions(rows: RecurringPayment[], period: string) {
  const groups = new Map<string, RecurringPayment[]>();
  for (const row of rows) {
    const key = JSON.stringify([row.channel, row.merchant.trim().toLowerCase()]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(row);
  }
  const result: RecurringSuggestion[] = [];
  for (const group of groups.values()) {
    if (group.length < 3 || group.some((row) => row.planned)) continue;
    group.sort((a, b) => a.occurred_on.localeCompare(b.occurred_on));
    const last = group.at(-1)!,
      lastMonth = month(last.occurred_on);
    if (lastMonth < month(period) - 1 || lastMonth > month(period) || lastMonth >= 9999 * 12 + 11) continue;
    // Use the most recent uninterrupted series. Multiple charges in any of these months are ambiguous.
    const series = group.slice();
    const gap = series.findLastIndex(
      (row, i) => i > 0 && month(row.occurred_on) - month(series[i - 1]!.occurred_on) > 1,
    );
    if (gap > 0) series.splice(0, gap);
    if (series.length < 3 || new Set(series.map((row) => month(row.occurred_on))).size !== series.length)
      continue;
    const days = series.map((row) => Number(row.occurred_on.slice(-2))).sort((a, b) => a - b);
    const anchor = series.every((row) => monthlyDate(month(row.occurred_on), 31) === row.occurred_on)
      ? 31
      : days[Math.floor(days.length / 2)]!;
    if (
      series.some(
        (row) =>
          Math.abs(
            Number(row.occurred_on.slice(-2)) - Number(monthlyDate(month(row.occurred_on), anchor).slice(-2)),
          ) > 2,
      )
    )
      continue;
    const change = series.findIndex((row) => row.amount !== series[0]!.amount);
    if (
      change !== -1 &&
      (change < 2 ||
        series.length - change < 2 ||
        !series.slice(change).every((row) => row.amount === last.amount))
    )
      continue;
    const anchorOn = series.find((row) => Number(row.occurred_on.slice(-2)) === anchor)!.occurred_on;
    result.push({
      anchor_on: anchorOn,
      title: last.merchant,
      amount: last.amount,
      previous_amount: change < 0 ? null : series[0]!.amount,
      next_due_on: monthlyDate(lastMonth + 1, anchor),
      evidence: series.map(({ record_id, occurred_on, amount }) => ({ record_id, occurred_on, amount })),
    });
  }
  return result.sort((a, b) => a.next_due_on.localeCompare(b.next_due_on) || a.title.localeCompare(b.title));
}
