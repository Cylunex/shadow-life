import { walletCard } from "./cross-channel-payment.js";
import { inspectTakeoutOrder } from "./takeout-order.js";
export const screenOrderParserVersion = "screen-order-v9";

const paidLabels = ["实付金额", "实付", "实付款", "实际支付", "实际付款", "支付金额", "付款金额"];
const cumulativeLabels = [
  "已退金额",
  "已退款金额",
  "累计已退",
  "累计已退金额",
  "累计退款",
  "累计退款金额",
  "累计已退款",
  "累计已退款金额",
  "退款总额",
];
const singleLabels = ["本次退款金额", "本次退款", "本次已退", "单次退款金额", "本笔退款金额"];
const refundLabels = [...singleLabels, ...cumulativeLabels, "退款金额"];
const transactionLabels = ["交易单号", "交易号", "微信支付单号", "支付宝交易号", "原交易单号", "原交易号"];
const orderLabels = ["订单号", "订单编号"];
const methodLabels = ["付款方式", "支付方式", "扣款方式"];
const refundHelp = "商家可扫码退款或查询交易";
const statusMap = new Map([
  ["支付成功", "paid"],
  ["付款成功", "paid"],
  ["交易成功", "paid"],
  ["待付款", "pending"],
  ["等待付款", "pending"],
  ["已取消", "cancelled"],
  ["交易关闭", "cancelled"],
  ["退款成功", "refunded"],
  ["已退款", "refunded"],
  ["退款处理中", "refund_pending"],
  ["退款申请中", "refund_pending"],
  ["退款中", "refund_pending"],
]);
const fieldBoundary = new Set([
  ...paidLabels,
  ...refundLabels,
  ...transactionLabels,
  ...methodLabels,
  ...statusMap.keys(),
  "商品说明",
  "商品名称",
  "商品描述",
  "交易对方",
  "商户名称",
  "商家名称",
  "商户",
  "收款方",
  "收款方全称",
  "收单机构",
  "支付时间",
  "付款时间",
  "交易时间",
  "下单时间",
  "订单创建时间",
  "创建时间",
  "退款方式",
  "退款进度",
  ...orderLabels,
  "订单金额",
  "订单总额",
  "商家订单号",
  "退款单号",
  "退款交易号",
  "退款号",
  "币种",
  "货币",
  "交易币种",
  "交易货币",
  "当前状态",
  "交易状态",
  "完成",
  "返回",
  "复制",
]);
const interference =
  /优惠|折扣|抵扣|立减|满减|红包|返现|返利|积分|券|奖励|原价|总价|订单金额|订单总额|余额|手续费|运费|配送费|退款|已退/u;
const foreignCurrency =
  /(?:\b(?:USD|HKD|JPY|EUR|GBP|AUD|CAD|SGD|KRW)\b|美元|港元|港币|日元|欧元|英镑|韩元|新加坡元|澳元|加元|\$)/iu;
const normalizeMethod = (value: string) => value.normalize("NFKC").replace(/\s+/gu, "");
const bankCard =
  /^(?:[\p{Script=Han}]{1,16}银行|招行)?(?:银行卡|信用卡|借记卡|储蓄卡)(?:\((?:尾号)?\d{4}\)|尾号\d{4})?$/u;

function amountToken(raw: string) {
  const found = /^([-−+＋]?)\s*([¥￥]?)\s*(\d{1,12})(?:\.(\d{1,2}))?\s*(元?)$/u.exec(raw);
  if (!found) return null;
  return {
    value: String(BigInt(found[3]!)) + "." + (found[4] ?? "").padEnd(2, "0"),
    currency: Boolean(found[2] || found[5]),
    sign: found[1],
  };
}

// A label with no value must not consume the next label/status as a transaction ID.
// Keep the original field name and sign until direction and currency have been checked.
function readFields(lines: string[], issues: string[]) {
  const rows = lines.flatMap((line, i) => {
    const colon = line.search(/[:：]/u),
      label = (colon < 0 ? line : line.slice(0, colon)).trim();
    if (!fieldBoundary.has(label)) return [];
    const inline = colon < 0 ? "" : line.slice(colon + 1).trim(),
      next = lines[i + 1] ?? "";
    const raw = inline || (fieldBoundary.has(next.split(/[:：]/u, 1)[0]!.trim()) ? "" : next);
    return [{ label, raw }];
  });
  function field(labels: string[]) {
    const values = new Set(rows.filter((row) => labels.includes(row.label) && row.raw).map((row) => row.raw));
    if (values.size > 1) {
      issues.push(labels[0] + "存在多个不同值");
      return null;
    }
    return [...values][0] ?? null;
  }
  function amount(labels: string[]) {
    const selected = rows.filter((row) => labels.includes(row.label));
    const tokens = selected.filter((row) => row.raw).map((row) => amountToken(row.raw));
    const values = new Set(tokens.map((t) => t?.value));
    if (values.size > 1) issues.push(labels[0] + "存在多个不同值");
    if (tokens.includes(null)) issues.push(labels[0] + "格式无法明确识别");
    return {
      labels: selected.map((row) => row.label),
      value: values.size === 1 ? (tokens[0]?.value ?? null) : null,
      currency: tokens.some((t) => t?.currency),
      positive: tokens.some((t) => t?.sign === "+" || t?.sign === "＋"),
    };
  }
  return { field, amount };
}

function pageCurrency(lines: string[]) {
  let currency: "CNY" | null = null;
  for (const [i, line] of lines.entries()) {
    if (foreignCurrency.test(line)) return "other";
    const label = /^(?:交易)?(?:币种|货币)\s*[:：]?\s*(.*)$/u.exec(line);
    if (!label) continue;
    if (!/^(?:CNY|RMB|人民币)$/iu.test((label[1] || lines[i + 1] || "").trim())) return "other";
    currency = "CNY";
  }
  return currency;
}

function resultAmount(lines: string[]) {
  // Accessibility traversal need not follow the visual order. A detached coupon,
  // fee or order total anywhere on the page makes an unlabelled number ambiguous.
  const identityLabels = new Set([...transactionLabels, ...orderLabels, "商家订单号"]);
  const amounts = lines
    .map((line, i) =>
      identityLabels.has(lines[i - 1]?.replace(/[:：]$/u, "") ?? "") ? null : amountToken(line),
    )
    .filter((value) => value !== null);
  if (new Set(amounts.map((token) => token.value)).size !== 1 || amounts.some((token) => token.sign))
    return null;
  const main = amounts.find((token) => token.currency);
  if (!main) return null;
  // Some result screens repeat the actual amount in the success heading and
  // include an empty order-amount control. Require that independent confirmation.
  const heading = lines.some(
    (line) => /^支付成功[¥￥]/u.test(line) && amountToken(line.slice(4))?.value === main.value,
  );
  if (
    lines.some(
      (line, i) =>
        line !== refundHelp &&
        interference.test(line) &&
        !(heading && line === "订单金额" && fieldBoundary.has(lines[i + 1] ?? "")),
    )
  )
    return null;
  return main.value;
}

// A refund badge on the original Alipay bill is a cumulative observation.
// Only a separate, unambiguous debit can establish the gross payment.
function alipayRefundBadge(lines: string[]) {
  const badges = lines.filter((line) =>
    /^(?:(?:当前状态|交易状态)[:：]\s*)?(?:已退款|部分退款|已部分退款)\s*[(（]/u.test(line),
  );
  if (!badges.length) return null;
  const badge = badges[0]!;
  const match =
    /^(?:(?:当前状态|交易状态):\s*)?(?:已退款|部分退款|已部分退款)\s*\(\s*(¥\s*\d{1,12}(?:\.\d{1,2})?\s*元?|\d{1,12}(?:\.\d{1,2})?\s*元)\s*\)$/u.exec(
      badge.normalize("NFKC"),
    );
  const amount = match && amountToken(match[1]!);
  const body = lines
    .filter((line) => line !== badge)
    .flatMap((line) => {
      const field = /^(支付时间|商家订单号|订单号|支付宝交易号|交易号|交易单号)\s*[:：]\s*(.+)$/u.exec(line);
      return field ? [field[1]!, field[2]!] : [line];
    });
  const previous = lines[lines.indexOf(badge) - 1] ?? "";
  const debit =
    amount &&
    badges.length === 1 &&
    lines.filter((line) => line === "账单详情").length === 1 &&
    (!fieldBoundary.has(previous) || previous === "当前状态" || previous === "交易状态") &&
    !body.some((line) => line !== refundHelp && /退款|已退|撤销|撤回|关闭|取消/u.test(line)) &&
    !(
      body.some((line) => line.startsWith("支出")) &&
      body.some((line) => /^[-−]\s*[¥￥]?\s*\d+(?:\.\d+)?元?$/u.test(line))
    )
      ? alipayDetailDebit(body, false)
      : null;
  const partial =
    debit &&
    amount &&
    amount.value !== "0.00" &&
    BigInt(amount.value.replace(".", "")) < BigInt(debit.amount.replace(".", ""));
  return {
    amount: amount?.value ?? null,
    debit: partial ? debit : null,
    hasMerchantOrder: body.includes("商家订单号"),
  };
}

// On a standalone Alipay refund the two order numbers can be identical to
// those on the original debit. Neither is an independent refund number.
export function alipayRefundDetail(text: string) {
  const lines = text
    .split(/\r?\n/u)
    .map((s) => s.trim())
    .filter(Boolean);
  if (
    !lines.includes("账单详情") ||
    !lines.includes("查看原账单") ||
    !lines.some((l) => /^退款(?:成功|处理中|中|失败|申请中)$/u.test(l))
  )
    return null;
  const issues: string[] = [];
  const { field } = readFields(lines, issues);
  const original = field([...transactionLabels, ...orderLabels]);
  const merchantOrder = field(["商家订单号"]);
  const refundId = field(["退款单号", "退款交易号", "退款号"]);
  const clock = field(["创建时间"]);
  const validId = (s: string | null) => s && /^[a-zA-Z0-9][a-zA-Z0-9_-]{2,119}$/u.test(s);
  const amounts = lines.flatMap((line, i) => {
    if (
      [...transactionLabels, ...orderLabels, "商家订单号", "退款单号", "退款交易号", "退款号"].includes(
        lines[i - 1] ?? "",
      )
    )
      return [];
    const value = amountToken(line);
    return value ? [value] : [];
  });
  const credit = amounts.length === 1 ? amounts[0] : undefined;
  const currency = pageCurrency(lines);
  const success = lines.includes("退款成功");
  const clean =
    success &&
    lines.filter((l) => l === "退款成功").length === 1 &&
    lines.filter((l) => l === "查看原账单").length === 1 &&
    lines.includes("退款方式") &&
    lines.filter((l) => l === "账单详情").length === 1 &&
    !lines.some((l) =>
      /退款处理中|退款中|退款申请中|退款失败|银行处理失败|退款关闭|已关闭|撤销|交易关闭|支付成功|交易成功|付款成功|支付时间|付款时间|支出|实付|已退款|累计已退|优惠|红包|手续费|验证码|支付密码|^[-−]$/u.test(
        l,
      ),
    ) &&
    !issues.length &&
    validId(original) &&
    validId(merchantOrder) &&
    (!lines.some((l) => /^(退款单号|退款交易号|退款号)(?:[:：]|$)/u.test(l)) ||
      (validId(refundId) && refundId !== original)) &&
    clock &&
    /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/u.test(clock) &&
    currency !== "other" &&
    credit &&
    !["-", "−"].includes(credit.sign ?? "") &&
    credit.value !== "0.00" &&
    (credit.currency || lines.some((l) => /^[+＋]?\s*\d{1,12}\.\d{1,2}$/u.test(l)));
  return {
    original,
    merchantOrder,
    refundId,
    clock,
    amount: credit?.value ?? null,
    currency: currency ?? (credit?.currency ? ("CNY" as const) : null),
    success,
    receipt:
      clean && original && merchantOrder && clock && credit
        ? {
            original,
            merchantOrder,
            refundId,
            clock,
            amount: credit.value,
            explicitCurrency: !!(credit.currency || currency === "CNY"),
            // A stable local key is never shown as a platform-issued refund ID.
            key: refundId ?? [original, clock].join("@"),
          }
        : null,
  };
}

export function alipayMerchantOrder(text: string) {
  const lines = text
    .split(/\r?\n/u)
    .map((s) => s.trim())
    .filter((s) => s && s !== refundHelp);
  return readFields(lines, []).field(["商家订单号"]);
}

/** Deterministic field observations only; page text is untrusted and never executes commands. */
export function inspectActivityOrder(text: string, platform?: string, paymentResult = false) {
  const detailRefund = platform === "alipay" ? alipayRefundDetail(text) : null;
  if (detailRefund)
    return {
      parser_version: screenOrderParserVersion,
      order_id: detailRefund.original,
      transaction_id: detailRefund.original,
      merchant: null,
      product: null,
      paid_amount: null,
      order_amount: null,
      payment_time: null,
      order_time: detailRefund.clock,
      status: detailRefund.success ? "refunded" : "refund_pending",
      direction: "refund",
      issues: detailRefund.receipt ? [] : ["退款状态、金额或订单信息需核对"],
      payment_method: null,
      payment_method_label: null,
      payment_currency: null,
      refund_amount: detailRefund.amount,
      refund_currency: detailRefund.currency,
      refund_scope: "single",
      refund_id: detailRefund.refundId,
      accounting_created: false as const,
    };
  const takeout = inspectTakeoutOrder(text);
  if (takeout) return takeout;
  const lines = text
    .split(/\r?\n/u)
    .map((s) => s.trim())
    .filter(Boolean);
  const issues: string[] = [];
  const { field, amount } = readFields(lines, issues);
  const wallet = platform === "wechat" || platform === "alipay";
  function identity(labels: string[]) {
    const value = field(labels);
    // Do not promote a control, amount or truncated/masked wallet number to an identity.
    if (wallet && value && !/^[A-Za-z0-9][A-Za-z0-9_-]*$/u.test(value)) {
      issues.push(labels[0] + "格式无法明确识别");
      return null;
    }
    return value;
  }
  const order_id = identity(orderLabels);
  let product = field(["商品说明", "商品描述"]);
  const reward = platform === "alipay" && product === "支付奖励";
  if (reward) product = null;
  if (!product && !issues.some((issue) => issue.startsWith("商品说明"))) product = field(["商品名称"]);
  if (platform === "alipay" && product === "支付奖励") product = null;
  let transaction_id = identity(
    transactionLabels.filter(
      (label) =>
        !(
          (platform === "wechat" && label === "支付宝交易号") ||
          (platform === "alipay" && label === "微信支付单号")
        ),
    ),
  );
  let merchant = field(["商家名称", "商户名称", "商户", "交易对方", "收款方", "收款方全称"]);
  const payment_method_label = field(methodLabels);
  const payment_method =
    payment_method_label && bankCard.test(normalizeMethod(payment_method_label))
      ? ("bank_card" as const)
      : null;
  const payment = amount(paidLabels),
    refund = amount(refundLabels),
    order_amount = amount(["订单金额", "订单总额"]).value;
  const badge = platform === "alipay" ? alipayRefundBadge(lines) : null;
  if (badge && (refund.labels.length || !badge.debit)) issues.push("退款标记与原单支出需核对");
  const refund_amount = badge?.amount ?? refund.value,
    refund_id = identity(["退款单号", "退款交易号", "退款号"]);
  const scopes = new Set(
    refund.labels.map((label) =>
      cumulativeLabels.includes(label)
        ? "cumulative"
        : singleLabels.includes(label) || refund_id
          ? "single"
          : "unknown",
    ),
  );
  if (badge) scopes.add("cumulative");
  const refund_scope = scopes.size > 1 ? "unknown" : ([...scopes][0] ?? null);
  if (refund_scope === "unknown" || (refund_scope && !refund_amount))
    issues.push("退款金额或口径不明确，需核对");
  if (refund_scope === "cumulative" && /更正|修正|修订|撤回|撤销/u.test(text))
    issues.push("累计退款存在更正，需核对");
  const currency = pageCurrency(lines);
  const refund_currency = refund_amount
    ? (currency ?? (refund.currency || badge?.amount ? "CNY" : null))
    : null;
  const statusLines = lines.map((line) => line.replace(/^(?:当前状态|交易状态)[:：]\s*/u, ""));
  const statuses = new Set(
    statusLines.map((line) => statusMap.get(line)).filter((status) => status !== undefined),
  );
  const status =
    badge?.debit && !statuses.size ? "paid" : statuses.size === 1 ? [...statuses][0]! : "unknown";
  const detail = lines.some((line) => line === "账单详情" || line === "交易详情");
  const credit =
    payment.positive ||
    statusLines.some(
      (line, i) =>
        /^(?:(?:收\/?支|收支类型|收支方向|资金方向|交易类型|交易方向)[:：]\s*)?(?:收入(?:金额)?|收款(?:成功|金额)?|对方已?付款|本人收款|我?已收款)(?:$|[:：\s¥￥+\d])/u.test(
          line,
        ) ||
        (/^[+＋]$/u.test(line) && amountToken(lines[i + 1] ?? "") !== null) ||
        /^[+＋]\s*[¥￥]?\s*\d+(?:\.\d+)?\s*元?$/u.test(line),
    );
  const partialPayment = Boolean(
    badge?.debit && !credit && status === "paid" && !refund_id && !refund.labels.length,
  );
  if (badge?.debit && !partialPayment) issues.push("部分退款与交易状态需核对");
  const signed = detailDebit(lines);
  const expense =
    payment.labels.length > 0 ||
    signed !== null ||
    partialPayment ||
    statusLines.some((line) => /^(?:支付成功|付款成功|支出(?:$|[:：\s¥￥\d]))/u.test(line));
  const isRefund =
    status === "refunded" ||
    status === "refund_pending" ||
    (!partialPayment && Boolean(refund_scope || refund_id));
  const direction =
    credit && expense
      ? "conflict"
      : isRefund
        ? "refund"
        : credit
          ? "income"
          : expense
            ? "expense"
            : "unknown";
  if (direction === "conflict") issues.push("收支方向冲突，存在收入和支出证据");
  let paid_amount = payment.value,
    paidCurrency = payment.currency;
  // Only a settled single transaction may use its prominent signed debit or transaction time.
  // A list, credit, refund or unsigned total is never a substitute for a paid amount.
  const alipayDebit =
    platform === "alipay" && !credit ? (badge ? badge.debit : alipayDetailDebit(lines)) : null;
  // Alipay labels its payment identity as 订单号, separately from 商家订单号.
  if (alipayDebit && status === "paid" && order_id && (!badge || badge.hasMerchantOrder)) {
    if (issues.some((issue) => issue.startsWith("交易单号"))) issues.push("交易身份需核对");
    else if (transaction_id && transaction_id !== order_id) issues.push("交易号与支付宝订单号存在不同值");
    else transaction_id = order_id;
    merchant = alipayDebit.merchant ?? merchant;
    if (reward && !product && !issues.some((issue) => issue.startsWith("商品名称")))
      product = alipayRewardProduct(lines);
  }
  const debit = credit ? null : (alipayDebit ?? signed);
  if (detail && (transaction_id || partialPayment) && status === "paid" && debit) {
    if (paid_amount && paid_amount !== debit.amount) issues.push("实付与支出金额存在不同值");
    else if (!payment.labels.length || paid_amount === debit.amount) {
      paid_amount = debit.amount;
      // A bare debit in a domestic wallet needs corroborating, labelled evidence.
      // Personal QR payments can lack a corporate payee. An explicit transaction ID
      // also allows the same heading check without a separate merchant order number.
      const yuebao =
        platform === "alipay" &&
        !badge &&
        !isRefund &&
        payment_method_label === "余额宝" &&
        (alipayDebit ?? alipayDetailDebit(lines, false))?.amount === debit.amount;
      const domesticAlipay =
        alipayDebit &&
        walletCard([text]) &&
        lines.some(
          (line, i) =>
            line === "收款方全称" && /有限公司(?:[\p{Script=Han}]+分公司)?$/u.test(lines[i + 1] ?? ""),
        );
      const domesticWechat =
        platform === "wechat" &&
        lines.some((line, i) => line === "支付方式" && ["零钱", "零钱通"].includes(lines[i + 1] ?? "")) &&
        lines.includes("财付通支付科技有限公司");
      paidCurrency ||= debit.currency || yuebao || Boolean(domesticAlipay) || domesticWechat;
    }
  }
  if (paymentResult && status === "paid" && !credit && !payment.labels.length && !paid_amount && wallet) {
    paid_amount = resultAmount(lines);
    paidCurrency = paid_amount !== null;
  }
  const payment_currency = paid_amount ? (currency ?? (paidCurrency ? "CNY" : null)) : null;
  const timeLabels = ["付款时间", "支付时间"];
  if ((detail || paymentResult) && transaction_id && status === "paid") timeLabels.push("交易时间");
  const clock = field(timeLabels)?.replace(
    /^(\d{4})年(\d{1,2})月(\d{1,2})日/u,
    (_, y, m, d) => `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`,
  );
  const payment_time = clock && /[ T]\d{2}:\d{2}/u.test(clock) ? clock : null;
  const order_time = field(["下单时间", "订单创建时间"]);
  if (platform === "wechat" && detail && transaction_id && status === "paid" && debit && !merchant) {
    const title = lines.findIndex((line) => line === "交易详情" || line === "账单详情");
    if (title > 0 && lines[title - 1] === "主页") {
      // Accessibility traversal may put navigation and service buttons before the heading.
      const navigation = new Set([
        "返回",
        "联系",
        "交易服务",
        "对订单有疑惑",
        "发起群收款",
        "本服务由财付通提供",
      ]);
      const candidates = lines.slice(0, title - 1).filter((line) => !navigation.has(line));
      if (
        candidates.length === 1 &&
        candidates[0]!.length <= 200 &&
        !/[:：]|详情|金额|支付|交易|订单|退款|收入/u.test(candidates[0]!)
      )
        merchant = candidates[0]!;
    }
  }
  if (statuses.size > 1) issues.push("页面包含多个状态，需核对当前交易状态");
  if (!order_id && !transaction_id) issues.push("缺少明确订单或交易身份");
  if (!paid_amount) issues.push("没有明确实付金额");
  if (!payment_time) issues.push("没有明确付款时间");
  return {
    parser_version: screenOrderParserVersion,
    order_id,
    transaction_id,
    merchant,
    product,
    paid_amount,
    order_amount,
    refund_amount,
    payment_time,
    order_time,
    status,
    issues,
    direction: direction === "unknown" && paid_amount ? "expense" : direction,
    payment_method,
    payment_method_label,
    payment_currency,
    refund_scope,
    refund_currency,
    refund_id,
    accounting_created: false as const,
  };
}

type ScreenObservation = Exclude<ReturnType<typeof inspectActivityOrder>, { takeout: unknown }>;

// These are observations, never money entries. No inferred transaction date or
// cash-flow delta. Keep individual amounts in sources even when they disagree.
function mergeRefunds(sources: ScreenObservation[], fields: Record<string, unknown>) {
  const refunds = sources.filter((o) => o.refund_scope || o.refund_amount);
  if (!refunds.length) return false;
  // Only reconcile individual receipts against the original paid bill when
  // their distinct event IDs account for its exact cumulative amount.
  const bills = refunds.filter(
    (o) =>
      o.status === "paid" && o.direction === "expense" && o.refund_scope === "cumulative" && o.transaction_id,
  );
  const receipts = refunds.filter((o) => o.refund_scope === "single");
  if (bills.length && receipts.length && bills.length + receipts.length === refunds.length) {
    const bill = bills[0]!;
    const events = new Map<string, string>();
    for (const receipt of receipts) {
      if (
        receipt.status !== "refunded" ||
        receipt.transaction_id !== bill.transaction_id ||
        !receipt.refund_id ||
        receipt.refund_id === bill.transaction_id ||
        !receipt.refund_amount ||
        receipt.refund_currency !== "CNY" ||
        (receipt.order_id && receipt.order_id !== bill.order_id) ||
        (events.has(receipt.refund_id) && events.get(receipt.refund_id) !== receipt.refund_amount)
      )
        return true;
      events.set(receipt.refund_id, receipt.refund_amount);
    }
    if (
      mergeRefunds(
        sources.filter((o) => o.refund_scope !== "single"),
        fields,
      )
    )
      return true;
    const sum = [...events.values()].reduce((total, amount) => total + BigInt(amount.replace(".", "")), 0n);
    if (typeof fields.refund_amount !== "string" || sum !== BigInt(fields.refund_amount.replace(".", ""))) {
      delete fields.refund_amount;
      return true;
    }
    fields.refund_events = [...events].map(([refund_id, amount]) => ({ refund_id, amount }));
    return false;
  }
  const first = refunds[0]!;
  // The same standalone receipt can be captured repeatedly without an issued refund ID.
  // Its currency may still need verification against the original debit.
  if (
    first.order_time &&
    first.refund_scope === "single" &&
    first.order_id &&
    first.order_id === first.transaction_id &&
    sources.every(
      (o) => o.direction === "refund" && o.order_time === first.order_time && o.order_id === first.order_id,
    )
  ) {
    if (
      sources.some(
        (o) =>
          o.refund_amount !== first.refund_amount ||
          o.refund_id !== first.refund_id ||
          o.refund_currency === "other" ||
          o.issues.length,
      )
    )
      return true;
    fields.refund_scope = "single";
    fields.refund_amount = first.refund_amount;
    fields.refund_currency = first.refund_currency;
    fields.refund_id = first.refund_id;
    return false;
  }
  const original = sources.filter((o) => o.refund_scope || o.refund_amount || o.paid_amount);
  if (original.length === 1 && !first.transaction_id && !first.order_id) return false;
  const keys = ["transaction_id", "order_id"] as const;
  const sameIdentity =
    keys.some((key) => first[key] && original.every((r) => r[key] === first[key])) &&
    keys.every((key) => new Set(original.map((r) => r[key]).filter(Boolean)).size <= 1);
  if (
    !sameIdentity ||
    !first.refund_scope ||
    first.refund_scope === "unknown" ||
    refunds.some(
      (r) =>
        r.refund_scope !== first.refund_scope ||
        r.refund_currency !== "CNY" ||
        !r.refund_amount ||
        r.issues?.some((i) => i.includes("更正")),
    ) ||
    (fields.paid_amount && fields.payment_currency !== "CNY")
  )
    return true;
  const byId = new Map<string, string>();
  let highest = first.refund_amount!;
  const cents = (amount: string) => BigInt(amount.replace(".", ""));
  for (const r of refunds) {
    const amount = r.refund_amount!;
    if (r.refund_id) {
      if (byId.has(r.refund_id) && byId.get(r.refund_id) !== amount) return true;
      byId.set(r.refund_id, amount);
    } else if (first.refund_scope === "single" && refunds.length > 1) return true;
    if (cents(amount) > cents(highest)) highest = amount;
  }
  // For distinct single refund IDs, use the sum only to detect an over-refund.
  // A collection of individual observations is not a cumulative amount.
  const multiple = first.refund_scope === "single" && byId.size > 1;
  const observed = multiple ? [...byId.values()].reduce((sum, v) => sum + cents(v), 0n) : cents(highest);
  if (typeof fields.paid_amount === "string" && observed > cents(fields.paid_amount)) return true;
  fields.refund_scope = first.refund_scope;
  fields.refund_currency = first.refund_currency;
  if (!multiple) fields.refund_amount = highest;
  if (byId.size === 1 && first.refund_scope === "single") fields.refund_id = first.refund_id;
  return false;
}

export function mergeOrderObservations(observations: Array<ReturnType<typeof inspectActivityOrder>>) {
  const takeouts = observations.filter(
    (o): o is NonNullable<ReturnType<typeof inspectTakeoutOrder>> => "takeout" in o,
  );
  if (takeouts.length > 0 && takeouts.length === observations.length) {
    // Repeated OCR is a set of observations of one external order, not additive items.
    // Select one coherent snapshot; never splice quantities or prices across scans.
    const rank = (o: (typeof takeouts)[number]) => [
      Number(o.takeout.amounts_reconciled),
      Number(o.takeout.complete),
      -o.issues.length,
      o.takeout.items.length,
    ];
    let chosen = takeouts[0]!;
    for (const o of takeouts.slice(1)) {
      const a = rank(o),
        b = rank(chosen);
      const different = a.findIndex((v, i) => v !== b[i]);
      if (different < 0 || a[different]! > b[different]!) chosen = o;
    }
    const contradiction = ["order_id", "paid_amount", "order_amount", "order_time"] as const;
    let conflict = contradiction.some(
      (key) => new Set(takeouts.map((o) => o[key]).filter((v) => v !== null)).size > 1,
    );
    conflict =
      conflict || new Set(takeouts.map((o) => o.takeout.payment_method).filter((v) => v !== null)).size > 1;
    const withdrawn = takeouts.filter((o) => /取消|退款/u.test(o.takeout.delivery_status ?? ""));
    if (withdrawn.length) {
      chosen = withdrawn.at(-1)!;
      conflict = true;
    }
    const { parser_version, issues, accounting_created, status, ...fields } = chosen;
    return { fields: fields as Record<string, unknown>, status: "unknown", conflict };
  }
  const merged: Record<string, unknown> = {};
  let conflict = takeouts.length > 0;
  const statuses = new Set<string>(),
    directions = new Set<string>();
  const screens = observations.filter((o): o is ScreenObservation => !("takeout" in o));
  const methods = new Map<string, string>();
  for (const observation of screens) {
    if (observation.status !== "unknown") statuses.add(observation.status);
    directions.add(observation.direction);
    if (observation.payment_method_label)
      methods.set(normalizeMethod(observation.payment_method_label), observation.payment_method_label);
    for (const key of [
      "order_id",
      "transaction_id",
      "merchant",
      "product",
      "paid_amount",
      "order_amount",
      "payment_time",
      "order_time",
      "payment_currency",
      "payment_method",
    ] as const) {
      const value = observation[key];
      if (value == null) continue;
      if (merged[key] !== undefined && merged[key] !== value) conflict = true;
      else merged[key] = value;
    }
    if (observation.issues?.some((issue) => /多个|不同值|需核对/u.test(issue))) conflict = true;
  }
  // A generic card description can be enriched, but never choose between two cards.
  if (methods.size > 1 && [...methods.keys()].every((method) => bankCard.test(method))) {
    methods.delete("银行卡");
    if (methods.size > 1 && [...methods.keys()].every((method) => method.includes("信用卡")))
      methods.delete("信用卡");
  }
  if (methods.size === 1) merged.payment_method_label = [...methods.values()][0];
  if (methods.size > 1) conflict = true;
  if (directions.has("conflict") || (directions.has("income") && directions.has("expense"))) {
    conflict = true;
    merged.direction = "conflict";
  } else
    merged.direction =
      ["expense", "income", "refund"].find((direction) => directions.has(direction)) ?? "unknown";
  if (mergeRefunds(screens, merged)) {
    merged.refund_scope = "unknown";
    conflict = true;
  }
  // Settlement may progress; paid is never rolled backwards by a later pending page.
  const status =
    statuses.has("refunded") && !merged.refund_events
      ? "refunded"
      : statuses.has("refund_pending")
        ? "refund_pending"
        : statuses.has("paid")
          ? "paid"
          : statuses.has("cancelled")
            ? "cancelled"
            : statuses.has("pending")
              ? "pending"
              : "unknown";
  if (statuses.has("paid") && statuses.has("cancelled")) conflict = true;
  return { fields: merged, status, conflict };
}

/** The canonical payment identity follows the platform's statement import convention. */
export function capturedPaymentIdentity(
  platform: string,
  fields: Record<string, unknown>,
): string | undefined {
  const key = ["taobao", "jd", "meituan"].includes(platform) ? "order_id" : "transaction_id";
  return typeof fields[key] === "string" ? (fields[key] as string) : undefined;
}
// An unlabelled debit is usable only in the heading, before the detail fields.
function detailDebit(lines: string[], field?: RegExp) {
  const title = lines.findIndex((line) => line === "账单详情" || line === "交易详情");
  if (title < 0 || lines.some((line) => line !== refundHelp && /退款/u.test(line))) return null;
  const amounts = lines
    .map((line, i) => ({ i, m: /^([-−+])\s*([¥￥]?)\s*(\d{1,12})(?:\.(\d{1,2}))?(元?)$/u.exec(line) }))
    .filter((x) => x.m);
  if (amounts.length !== 1) return null;
  const { i, m } = amounts[0]!;
  if (
    !m ||
    m[1] === "+" ||
    i <= title ||
    i > title + 3 ||
    lines.slice(title + 1, i).some((l) => /金额|[:：]/u.test(l) || interference.test(l) || field?.test(l))
  )
    return null;
  return { amount: `${BigInt(m[3]!)}.${(m[4] ?? "").padEnd(2, "0")}`, currency: Boolean(m[2] || m[5]) };
}
/** Currency on an unrelated shipping fee is insufficient evidence for the paid amount. */
export function capturedPaymentHasCnyEvidence(
  text: string,
  platform?: string,
  paymentResult = false,
): boolean {
  const observation = inspectActivityOrder(text, platform, paymentResult);
  return (
    "payment_currency" in observation &&
    observation.payment_currency === "CNY" &&
    observation.direction === "expense"
  );
}

// In the reward layout the product may be traversed after the management
// controls. Only accept a unique order descriptor bounded by its app and points.
function alipayRewardProduct(lines: string[]) {
  const footer = lines.indexOf("账单管理");
  if (footer < 0) return null;
  const products = lines.filter((line, i) => {
    if (i <= footer || !/^(?:已|立即)领取\d+积分$/u.test(lines[i + 1] ?? "")) return false;
    return (
      (lines[i - 1] === "美团" && /^.+-美团App-\d+$/u.test(line)) ||
      (lines[i - 1] === "美食惠" && /^自选餐\d+$/u.test(line))
    );
  });
  return products.length === 1 ? products[0]! : null;
}

/** Alipay accessibility traversal can place navigation/title before or after the debit.
 * Discounts and the order total are separate fields and never replace the settled debit. */
function alipayDetailDebit(lines: string[], requireIdentity = true) {
  if (
    !lines.includes("账单详情") ||
    (requireIdentity && (!lines.includes("商家订单号") || !lines.includes("订单号"))) ||
    !lines.includes("支付时间")
  )
    return null;
  const debits = lines
    .map((line, index) => ({
      index,
      match: /^支出\s*(?:[¥￥]\s*)?(\d{1,12})(?:\.(\d{1,2}))?\s*元$/u.exec(line),
    }))
    .filter((x) => x.match);
  if (debits.length > 1 || lines.some((line) => /^(?:收入|退款金额|已退金额)/u.test(line))) return null;
  const title = lines.indexOf("账单详情");
  // Keep the legacy title-last layout, or anchor to the heading after navigation.
  // A debit inside product text, notes, discounts or later detail fields is not the heading.
  const detailField =
    /^(?:支付时间|付款时间|交易时间|付款方式|支付方式|商品说明|商品名称|订单号|商家订单号|收款方|收款方全称|收单机构|清算机构|备注|说明)(?:[:：]|$)|金额|优惠|折扣|手续费|余额/u;
  if (!debits.length) {
    // A merchant help button is not a refund. Keep all other refund guards.
    if (
      lines.some((line) => /^支出|已退/u.test(line)) ||
      lines.filter((line) => line === "账单详情").length !== 1
    )
      return null;
    const signed = detailDebit(
      lines.filter((line) => line !== refundHelp),
      detailField,
    );
    return signed ? { ...signed, merchant: null } : null;
  }
  const { match, index } = debits[0]!;
  if (!((title > index && index <= 2) || (index > title && index <= title + 3))) return null;
  if (lines.slice(title < index ? title + 1 : 0, index).some((line) => detailField.test(line))) return null;
  const merchant =
    index === 1 && !/[:：]|详情|金额|支付|交易|订单|返回|全部账单/u.test(lines[0]!) ? lines[0]! : null;
  return { amount: `${BigInt(match![1]!)}.${(match![2] ?? "").padEnd(2, "0")}`, currency: true, merchant };
}

export function capturedPaymentPlatform(appPackage: string): string | undefined {
  return ({ "com.tencent.mm": "wechat", "com.eg.android.AlipayGphone": "alipay" } as Record<string, string>)[
    appPackage
  ];
}
