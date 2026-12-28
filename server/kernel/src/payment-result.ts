import type { PaymentResult } from "@shadow/contracts";
import {
  type alipayRefundDetail,
  capturedPaymentIdentity,
  type mergeOrderObservations,
} from "./activity-order.js";

type Order = ReturnType<typeof mergeOrderObservations>;
type Ledger = {
  id: string;
  revision: number;
  amount: string;
  currency: string;
  entry_type: string;
  category: string | null;
  payment_method: string | null;
};

export function missingPaymentEvidence(platform: string, { fields, status }: Order): string | null {
  if (fields.direction === "income") return "页面显示收入，不能记为支出";
  if (status !== "paid") return "缺少支付成功状态";
  if (!capturedPaymentIdentity(platform, fields)) return "缺少付款平台交易号";
  if (!fields.paid_amount) return "缺少明确实付金额";
  if (fields.payment_currency !== "CNY")
    return fields.payment_currency === "other" ? "付款币种不是人民币或不明确" : "缺少付款币种";
  if (!fields.payment_time) return "缺少付款时间";
  if (fields.direction !== "expense") return "缺少明确支出方向";
  return null;
}

// Only an explicit creation in this command can claim "created". A source,
// a platform's paid status, and an existing link are all separate facts.
export function describePayment(
  source: Pick<PaymentResult, "source_id" | "capture_id" | "platform">,
  order: Order,
  ledger: Ledger | null,
  intent: { requested: boolean; created: boolean; missingRecord: boolean; sourceAmount: string | null },
): PaymentResult {
  const { fields, status } = order;
  const paid = typeof fields.paid_amount === "string" ? fields.paid_amount : null;
  const amount = order.conflict && intent.sourceAmount ? intent.sourceAmount : paid;
  const refund =
    fields.refund_scope === "cumulative" &&
    fields.refund_currency === "CNY" &&
    typeof fields.refund_amount === "string"
      ? fields.refund_amount
      : null;
  const result = (outcome: PaymentResult["outcome"], reason: string): PaymentResult => ({
    ...source,
    outcome,
    reason,
    amount,
    record_id: ledger?.id ?? null,
    record_revision: ledger?.revision ?? null,
    record_amount: ledger?.amount ?? null,
    category: ledger?.category ?? null,
    payment_method: ledger
      ? ledger.payment_method
      : typeof fields.payment_method === "string"
        ? fields.payment_method
        : null,
    refund_observed: refund,
  });
  if (!intent.requested && !ledger && !intent.missingRecord && !fields.takeout)
    return result("saved", "仅保存材料");
  if (fields.direction === "conflict" || (ledger && fields.direction === "income"))
    return result("conflict", "收支方向冲突，请核对原文和流水");
  if (intent.missingRecord) return result("conflict", "原账已作废或不可用，请核对原交易");
  if (ledger && status === "paid" && !paid)
    return result("conflict", "当前材料无法核实原账的实付金额，请核对原文");
  if (
    ledger &&
    (ledger.entry_type !== "expense" ||
      ledger.currency !== "CNY" ||
      fields.payment_currency === "other" ||
      (amount && ledger.amount !== amount))
  )
    return result("conflict", "实付与原账金额、币种或方向不一致，请核对原账");
  if (order.conflict)
    return result(
      "conflict",
      fields.refund_scope
        ? "退款口径、金额或币种有冲突，请核对到账流水"
        : "金额、交易身份或付款证据有冲突，请对照来源核对",
    );
  if (ledger)
    return intent.created
      ? result(
          "created",
          refund ? "已按原支付金额新增支出，累计已退仅为页面观察，请核对独立到账记录" : "已新增支出",
        )
      : result(
          "linked",
          refund ? "已关联原账，累计已退仅为页面观察，请核对独立到账记录" : "已关联原账，未新增支出",
        );
  if (!intent.requested || fields.takeout) return result("saved", "仅保存材料");
  if (status === "refunded" || status === "refund_pending" || fields.direction === "refund")
    return result("saved", "仅保存退款材料，未确认到账");
  const missing = missingPaymentEvidence(source.platform, order);
  return result(
    "unrecorded",
    missing ? missing + "，请打开完整单笔详情补录" : "尚未入账，请核对付款时间和导入候选",
  );
}

export function describeRefund(
  source: Pick<PaymentResult, "source_id" | "capture_id" | "platform">,
  refund: NonNullable<ReturnType<typeof alipayRefundDetail>>,
  ledger: Ledger | null,
  intent: {
    conflict: boolean;
    hasRecord: boolean;
    originalId: string | null;
    clock: string | null;
    issued: boolean;
    requested: boolean;
  },
): PaymentResult {
  const conflict =
    intent.conflict ||
    (intent.hasRecord &&
      (!ledger ||
        ledger.entry_type !== "refund" ||
        ledger.currency !== "CNY" ||
        !intent.originalId ||
        ledger.amount !== refund.amount ||
        intent.clock !== refund.clock));
  const { issued } = intent;
  return {
    ...source,
    entry_type: "refund",
    outcome: conflict
      ? "conflict"
      : ledger
        ? issued
          ? "created"
          : "linked"
        : intent.requested
          ? "unrecorded"
          : "saved",
    reason: conflict
      ? "退款凭证与原付款或已有退款不符，请核对"
      : ledger
        ? issued
          ? "已新增退款并关联原付款"
          : "已关联退款与原付款，未重复入账"
        : !refund.receipt
          ? "退款凭证不完整，未记账"
          : "请先采集含退款金额的原付款详情，再补记此退款",
    record_id: ledger?.id ?? null,
    record_revision: ledger?.revision ?? null,
    ...(intent.originalId && !conflict ? { related_record_id: intent.originalId } : {}),
    amount: refund.amount,
    record_amount: ledger?.amount ?? null,
    payment_method: null,
    category: ledger?.category ?? null,
    refund_observed: null,
  };
}
