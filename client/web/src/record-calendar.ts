import { offsetDate } from "./daily-navigation.js";

export function shiftMonth(day: string, offset: number) {
  const first = new Date(day.slice(0, 7) + "-01T12:00:00Z");
  first.setUTCMonth(first.getUTCMonth() + offset);
  const last = new Date(first);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  first.setUTCDate(Math.min(last.getUTCDate(), Number(day.slice(8))));
  return first.toISOString().slice(0, 10);
}

export function calendarDays(day: string) {
  const start = day.slice(0, 7) + "-01";
  const leading = (new Date(start + "T12:00:00Z").getUTCDay() + 6) % 7;
  const end = new Date(start + "T12:00:00Z");
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  const length = end.getUTCDate();
  return { leading, dates: Array.from({ length }, (_, i) => offsetDate(start, i)) };
}
