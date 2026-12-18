import { formatMicros, micros } from "./decimal.js";

const DAY_MS = 86_400_000;

function parseYmdUtc(value: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.UTC(year, month - 1, day);
  const check = new Date(ms);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() + 1 !== month || check.getUTCDate() !== day) return null;
  return ms;
}

/** Exact calendar day difference: positive when `toYmd` is after `fromYmd`. */
export function calendarDayDiff(fromYmd: string, toYmd: string): number | null {
  const from = parseYmdUtc(fromYmd);
  const to = parseYmdUtc(toYmd);
  if (from === null || to === null) return null;
  return Math.round((to - from) / DAY_MS);
}

export function dueStatusLabel(dueOn: string, asOf: string): string {
  const diff = calendarDayDiff(asOf, dueOn);
  if (diff === null) return `${dueOn} 到期`;
  if (diff < 0) return `已逾期 ${Math.abs(diff)} 天`;
  if (diff === 0) return "今天到期";
  return `还有 ${diff} 天`;
}

export function cardExpiryNotice(expiresOn: string | null | undefined, today: string, windowDays = 30): string | null {
  if (!expiresOn) return null;
  const diff = calendarDayDiff(today, expiresOn);
  if (diff === null || diff < 0 || diff > windowDays) return null;
  return diff === 0 ? "今天到期" : `剩 ${diff} 天到期`;
}

export type RecurringPlanLike = {
  amount: string | null;
  currency: string;
  cadence: "daily" | "weekly" | "monthly" | "yearly" | "interval";
  state: "active" | "paused" | "ended";
};

export type RecurringCurrencySummary = {
  currency: string;
  activeCount: number;
  monthlyCount: number;
  yearlyCount: number;
  otherCadenceCount: number;
  unknownAmountCount: number;
  monthlyEquivalent: string | null;
  yearlyEquivalent: string | null;
};

/**
 * Summarizes active recurring plans per currency using integer micros.
 * Monthly and yearly plans with known amounts contribute to the fixed-cost totals;
 * unknown amounts are never treated as zero, and daily/weekly/interval plans are counted separately.
 */
export function summarizeRecurringPlans(plans: ReadonlyArray<RecurringPlanLike>): RecurringCurrencySummary[] {
  const buckets = new Map<string, {
    activeCount: number;
    monthlyCount: number;
    yearlyCount: number;
    otherCadenceCount: number;
    unknownAmountCount: number;
    monthlyMicros: bigint;
    yearlyMicros: bigint;
  }>();

  for (const plan of plans) {
    if (plan.state !== "active") continue;
    const bucket = buckets.get(plan.currency) ?? {
      activeCount: 0,
      monthlyCount: 0,
      yearlyCount: 0,
      otherCadenceCount: 0,
      unknownAmountCount: 0,
      monthlyMicros: 0n,
      yearlyMicros: 0n
    };
    bucket.activeCount += 1;
    if (plan.amount === null) {
      bucket.unknownAmountCount += 1;
    } else if (plan.cadence === "monthly") {
      bucket.monthlyCount += 1;
      bucket.monthlyMicros += micros(plan.amount);
    } else if (plan.cadence === "yearly") {
      bucket.yearlyCount += 1;
      bucket.yearlyMicros += micros(plan.amount);
    } else {
      bucket.otherCadenceCount += 1;
    }
    buckets.set(plan.currency, bucket);
  }

  return [...buckets.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, bucket]) => {
      const hasFixed = bucket.monthlyCount > 0 || bucket.yearlyCount > 0;
      const monthlyEq = bucket.monthlyMicros + (bucket.yearlyMicros + 6n) / 12n;
      const yearlyEq = bucket.monthlyMicros * 12n + bucket.yearlyMicros;
      return {
        currency,
        activeCount: bucket.activeCount,
        monthlyCount: bucket.monthlyCount,
        yearlyCount: bucket.yearlyCount,
        otherCadenceCount: bucket.otherCadenceCount,
        unknownAmountCount: bucket.unknownAmountCount,
        monthlyEquivalent: hasFixed ? formatMicros(monthlyEq) : null,
        yearlyEquivalent: hasFixed ? formatMicros(yearlyEq) : null
      };
    });
}
