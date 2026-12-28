import { inspectActivityOrder } from "./activity-order.js";

export type PaymentCaptureGroupSource = {
  id: string;
  device_id: string;
  app_package: string;
  text: string;
  started_at: string;
  time_zone: string;
  platform: string;
  source_account: string;
};
export type PaymentCaptureGroupDetail = PaymentCaptureGroupSource & { record_id: string; conflict: boolean };

function method(observation: ReturnType<typeof inspectActivityOrder>): string | null {
  const value =
    "payment_method_label" in observation
      ? observation.payment_method_label?.normalize("NFKC").replace(/\s+/gu, "")
      : null;
  return value && /^(?:零钱通?|余额|余额宝|花呗|.+(?:银行|信用卡|储蓄卡|借记卡).*)$/u.test(value)
    ? value
    : null;
}

function localClock(zone: string) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  return (at: number) => {
    const parts = formatter.formatToParts(at);
    const p = (key: string) => parts.find((v) => v.type === key)!.value;
    return `${p("year")}-${p("month")}-${p("day")} ${p("hour")}:${p("minute")}:${p("second")}`;
  };
}

/** Presentation-only correlation. Never supplies a missing transaction ID or authorizes accounting.
 * Recompute on every read so a later competing transaction withdraws the grouping. */
export function relatedPaymentRecord(
  source: PaymentCaptureGroupSource,
  details: readonly PaymentCaptureGroupDetail[],
): string | null {
  if (!["alipay", "wechat"].includes(source.platform) || source.device_id.startsWith("restore_")) return null;
  if (/退款|待付款|支付失败|交易关闭|收款成功/u.test(source.text.replaceAll("商家可扫码退款或查询交易", "")))
    return null;
  const observed = inspectActivityOrder(source.text, source.platform, true),
    payMethod = method(observed);
  if (
    observed.order_id ||
    observed.transaction_id ||
    observed.status !== "paid" ||
    !observed.paid_amount ||
    !payMethod ||
    !("direction" in observed) ||
    observed.direction !== "expense" ||
    observed.payment_currency !== "CNY"
  )
    return null;
  if (observed.issues.some((v) => /多个|不同值/u.test(v))) return null;
  const started = Date.parse(source.started_at);
  if (!Number.isFinite(started)) return null;
  // Only a result observed 0–15 seconds after the explicit second-resolution payment time.
  const clocks = new Set(
    Array.from({ length: 16 }, (_, i) => Math.floor(started / 1000) * 1000 - i * 1000)
      .filter((at) => started - at <= 15000)
      .map(localClock(source.time_zone)),
  );
  const matches = new Set<string>();
  for (const detail of details) {
    if (
      detail.device_id !== source.device_id ||
      detail.platform !== source.platform ||
      detail.source_account !== source.source_account ||
      detail.time_zone !== source.time_zone
    )
      continue;
    const parsed = inspectActivityOrder(detail.text, detail.platform);
    if (
      parsed.status !== "paid" ||
      parsed.paid_amount !== observed.paid_amount ||
      !parsed.payment_time ||
      !clocks.has(parsed.payment_time) ||
      method(parsed) !== payMethod
    )
      continue;
    if (
      (observed.payment_time && observed.payment_time !== parsed.payment_time) ||
      (observed.merchant && parsed.merchant && observed.merchant !== parsed.merchant)
    )
      continue;
    // Conflicted evidence must prevent choosing another apparently clean match.
    if (detail.conflict || parsed.issues.some((v) => /多个|不同值/u.test(v))) return null;
    if (
      !parsed.transaction_id ||
      !("direction" in parsed) ||
      parsed.direction !== "expense" ||
      parsed.payment_currency !== "CNY"
    )
      continue;
    matches.add(detail.record_id);
  }
  return matches.size === 1 ? [...matches][0]! : null;
}
