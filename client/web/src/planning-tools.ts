import { localDay } from "./travel-time.js";
import { dueStatusLabel } from "./household-helpers.js";
import { offsetDate } from "./daily-navigation.js";
import { micros, formatMicros } from "./decimal.js";

export function budgetPace(period: string, today: string, amount: string, spent: string) {
  if (today.slice(0, 7) !== period) return null;
  const date = new Date(today + "T12:00Z");
  const totalDays = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  const elapsed = date.getUTCDate(),
    left = totalDays - elapsed + 1;
  const limit = micros(amount),
    used = micros(spent);
  if (limit <= used) return null;
  const daily = (limit - used) / BigInt(left);
  const ahead = used - (limit * BigInt(elapsed)) / BigInt(totalDays);
  return {
    left,
    daily: daily ? formatMicros(daily) : "< 0.000001",
    ahead: ahead > 0n ? formatMicros(ahead) : null,
  };
}

// Count complete weeks arithmetically. Only the final partial week needs weekday checks.
export function cardSchedule(
  today: string,
  start: string,
  end: string,
  units: number,
  weekdays: readonly number[],
) {
  const first = today > start ? today : start;
  if (first > end || units <= 0) return null;
  const days = (Date.parse(end) - Date.parse(first)) / 86400000 + 1;
  const weekday = new Date(first + "T12:00Z").getUTCDay() || 7;
  const offsets = Array.from({ length: 7 }, (_, i) => i).filter((i) =>
    weekdays.includes(((weekday + i - 1) % 7) + 1),
  );
  const slots = Math.floor(days / 7) * offsets.length + offsets.filter((i) => i < days % 7).length;
  const last =
    slots >= units
      ? offsetDate(
          first,
          Math.floor((units - 1) / offsets.length) * 7 + offsets[(units - 1) % offsets.length]!,
        )
      : null;
  return { first, days, slots, unused: Math.max(0, units - slots), last };
}

export function occurrenceDue(
  row: { state: string; effective_due_on: string },
  plan: { state: string; time_zone: string } | undefined,
  asOf: string,
) {
  if (row.state === "handled" || row.state === "dismissed") return { group: "closed", label: "" };
  if (!plan || plan.state !== "active")
    return { group: "inactive", label: plan ? (plan.state === "paused" ? "计划已暂停" : "计划已结束") : "" };
  const today = localDay(plan.time_zone, new Date(asOf));
  const due = row.effective_due_on;
  return { group: due < today ? "overdue" : "open", label: dueStatusLabel(due, today) };
}
