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

export function cadenceText(cadence:RecurringPlanLike["cadence"],rule:string,days?:number|null){
  const every=Number(rule.match(/;INTERVAL=(\d+)/u)?.[1]??1);
  if(cadence==="interval")return `每 ${days??every} 天`;
  const unit={daily:"天",weekly:"周",monthly:"月",yearly:"年"}[cadence];
  return every===1?"每"+unit:`每 ${every} ${cadence==="monthly"?"个月":unit}`;
}

export type RecurringPlanLike = {
  recurrence_rule?:string;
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
    } else if (Number(plan.recurrence_rule?.match(/;INTERVAL=(\d+)/u)?.[1]??1)>1) {
      bucket.otherCadenceCount += 1;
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

type ItemCost={event_kind:string;cost_entry_id?:string|null|undefined;cost_currency?:string|null|undefined;cost_amount?:string|null|undefined};
export function maintenanceCosts(events:ReadonlyArray<ItemCost>){
  const seen=new Set<string>(),totals=new Map<string,bigint>();
  for(const event of events){
    const {event_kind,cost_entry_id:id,cost_currency:currency,cost_amount:amount}=event;
    if((event_kind!=="maintenance"&&event_kind!=="repair")||!id||!currency||!amount||seen.has(id))continue;
    seen.add(id);
    totals.set(currency,(totals.get(currency)??0n)+micros(amount));
  }
  return [...totals.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([currency,amount])=>({currency,amount:formatMicros(amount)}));
}

export function formatSleepDuration(minutes: number, showTotal=true): string {
  const safe = Math.max(0, Math.round(minutes));
  if (safe < 60) return `${safe} 分钟`;
  const hours = Math.floor(safe / 60);
  const rem = safe % 60;
  const label=rem===0?`${hours} 小时`:`${hours} 小时 ${rem} 分钟`;
  return showTotal?`${label}（${safe} 分钟）`:label;
}

export type MorningDayLike = {
  sleep: { minutes: number } | null;
  checkin: { energy_level: number | null; sleep_quality: number | null } | null;
};

export type MorningWindowSummary = {
  totalDays: number;
  sleepDays: number;
  avgSleepMinutes: number | null;
  energyDays: number;
  avgEnergy: string | null;
  qualityDays: number;
  avgQuality: string | null;
};

/** Summarizes a morning window over recorded days only; missing days are never treated as zero. */
export function summarizeMorningWindow(days: ReadonlyArray<MorningDayLike>): MorningWindowSummary {
  let sleepDays = 0, sleepSum = 0;
  let energyDays = 0, energySum = 0;
  let qualityDays = 0, qualitySum = 0;
  for (const row of days) {
    if (row.sleep && Number.isFinite(row.sleep.minutes)) {
      sleepDays += 1;
      sleepSum += row.sleep.minutes;
    }
    if (row.checkin?.energy_level !== null && row.checkin?.energy_level !== undefined) {
      energyDays += 1;
      energySum += row.checkin.energy_level;
    }
    if (row.checkin?.sleep_quality !== null && row.checkin?.sleep_quality !== undefined) {
      qualityDays += 1;
      qualitySum += row.checkin.sleep_quality;
    }
  }
  return {
    totalDays: days.length,
    sleepDays,
    avgSleepMinutes: sleepDays > 0 ? Math.round(sleepSum / sleepDays) : null,
    energyDays,
    avgEnergy: energyDays > 0 ? (energySum / energyDays).toFixed(1) : null,
    qualityDays,
    avgQuality: qualityDays > 0 ? (qualitySum / qualityDays).toFixed(1) : null
  };
}

// Treat one CJK character as a unit. Elsewhere keep apostrophes and hyphens inside words only.
const ideograph = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu;
const word = /[\p{L}\p{N}][\p{L}\p{N}\p{M}]*(?:['’_-][\p{L}\p{N}][\p{L}\p{N}\p{M}]*)*/gu;

export function estimateReadingSummary(text: string | null | undefined) {
  if (!text) return null;
  let cjk = 0;
  const rest = text.replace(ideograph, () => { cjk++; return " "; });
  const units = cjk + (rest.match(word)?.length ?? 0);
  if (!units) return null;
  // Keep the unrounded duration for the remaining-time calculation.
  const duration = (cjk * 4 + (units - cjk) * 7) / 1400;
  const minutes = Math.ceil(duration);
  return { units, minutes, duration, label: `约 ${units.toLocaleString("zh-CN")} 字词 · 预计 ${minutes} 分钟` };
}

export function readingTimeLeft(duration: number, progress: number) {
  if (progress <= 0 || progress >= 1) return "";
  return ` · 还需约 ${Math.max(1,Math.ceil(duration * (1 - progress) - 1e-9))} 分钟`;
}

export function morningWeeks(days: ReadonlyArray<MorningDayLike & {wake_date:string}>, end:string) {
  function week(first:number) {
    return summarizeMorningWindow(days.filter(row=>{
      const age=calendarDayDiff(row.wake_date,end);
      return age!==null&&age>=first&&age<first+7;
    }));
  }
  return [week(0),week(7)] as const;
}

export function consumableRemainingPercent(initial: string | null | undefined, remaining: string | null | undefined): number | null {
  if (!initial || remaining === null || remaining === undefined) return null;
  try {
    const total = micros(initial);
    const left = micros(remaining);
    if (total <= 0n) return null;
    if (left <= 0n) return 0;
    const pct = Number((left * 100n) / total);
    return Math.min(100, Math.max(0, pct));
  } catch {
    return null;
  }
}

export function depletionStatusLabel(projectedOn: string | null | undefined, asOf: string): string | null {
  if (!projectedOn) return null;
  const diff = calendarDayDiff(asOf, projectedOn);
  if (diff === null) return null;
  if (diff < 0) return `已过预计耗尽日 ${Math.abs(diff)} 天`;
  if (diff === 0) return "预计今天耗尽";
  return `还有 ${diff} 天耗尽`;
}

const weekdayShort = ["", "周一", "周二", "周三", "周四", "周五", "周六", "周日"];

export function nextPlannedTraining(
  plans: ReadonlyArray<{ title: string; weekdays: ReadonlyArray<number> }>,
  todayWeekday: number
): { title: string; weekday: number; weekdayLabel: string; daysAhead: number } | null {
  let best: { title: string; weekday: number; weekdayLabel: string; daysAhead: number } | null = null;
  for (const plan of plans) {
    for (const day of plan.weekdays) {
      if (day < 1 || day > 7 || day === todayWeekday) continue;
      const daysAhead = (day - todayWeekday + 7) % 7;
      if (!best || daysAhead < best.daysAhead) {
        best = { title: plan.title, weekday: day, weekdayLabel: weekdayShort[day] ?? `周${day}`, daysAhead };
      }
    }
  }
  return best;
}

export function summarizeStatsCurrencies(
  monthly: ReadonlyArray<{ spend: ReadonlyArray<{ currency: string; gross: string; refund: string; net: string }> }>
): Array<{ currency: string; gross: string; refund: string; net: string }> {
  const buckets = new Map<string, { gross: bigint; refund: bigint; net: bigint }>();
  for (const month of monthly) {
    for (const row of month.spend) {
      const current = buckets.get(row.currency) ?? { gross: 0n, refund: 0n, net: 0n };
      current.gross += micros(row.gross);
      current.refund += micros(row.refund);
      const netSigned = row.net.startsWith("-") ? -micros(row.net.slice(1)) : micros(row.net);
      current.net += netSigned;
      buckets.set(row.currency, current);
    }
  }
  return [...buckets.entries()]
    .sort(([a], [b]) => (a === "CNY" ? -1 : b === "CNY" ? 1 : a.localeCompare(b)))
    .map(([currency, value]) => ({
      currency,
      gross: formatMicros(value.gross),
      refund: formatMicros(value.refund),
      net: formatMicros(value.net)
    }));
}
