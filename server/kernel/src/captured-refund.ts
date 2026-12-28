import type { alipayRefundDetail } from "./activity-order.js";
import { statementAmount } from "./statement-policy.js";
export type AlipayReceipt = NonNullable<NonNullable<ReturnType<typeof alipayRefundDetail>>["receipt"]>;
export type ExistingRefund = {
  record_id: string;
  amount: string;
  currency: string;
  state: string;
  external_id: string | null;
  same_time: boolean | null;
  same_day: boolean;
};

// A later statement can carry an ID the screen did not expose. A match
// requires the same original payment, timestamp, currency and amount.
export function decideCapturedRefund(
  r: AlipayReceipt,
  existing: readonly ExistingRefund[],
  linked: string | null,
  gross: string,
  cumulative: bigint | null,
): { action: "conflict" | "create" } | { action: "link"; recordId: string } {
  const amount = statementAmount(r.amount);
  const matches = existing.filter(
    (row) => row.record_id === linked || row.external_id === r.key || row.same_time,
  );
  if (matches.length || linked) {
    const row = matches[0];
    if (
      matches.length !== 1 ||
      !row ||
      !row.same_time ||
      row.state !== "confirmed" ||
      row.currency !== "CNY" ||
      statementAmount(row.amount) !== amount ||
      (linked && linked !== row.record_id) ||
      (r.refundId && row.external_id && row.external_id !== r.refundId)
    )
      return { action: "conflict" };
    return { action: "link", recordId: row.record_id };
  }
  const total = existing
    .filter((row) => row.state === "confirmed")
    .reduce((sum, row) => sum + statementAmount(row.amount), amount);
  if (
    total > statementAmount(gross) ||
    (cumulative !== null && total > cumulative) ||
    existing.some(
      (row) =>
        row.same_day &&
        statementAmount(row.amount) === amount &&
        (!row.external_id || row.same_time === null),
    )
  )
    return { action: "conflict" };

  return { action: "create" };
}
