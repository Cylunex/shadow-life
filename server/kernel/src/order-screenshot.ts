import { inspectLibraryOrder } from "./library-order.js";

const orderTitle = /^订单(?:长截图|逐屏截图)(?:\s|$)/u;
const privateLabel =
  /(?:收[货件](?:人|姓名|信息|资料|地址|电话|手机号)?|(?:配送|送货|送达|门牌|详细|联系)地址|配送信息|联系(?:人|方式|电话)|(?:手机|电)话(?:号码)?|手机(?:号|号码)|骑[手士]|楼栋|门牌|(?:用户|顾客)姓名|备注)/u;
const privateValue =
  /(?:(?<![\d])1[3-9](?:[\s-]*[\d*＊•·×]){9}(?![\d])|\d{3,4}[- ]\d{7,8}(?!\d)|\d+\s*(?:栋|幢|单元|室|号楼)|[省市区县]\/[^/]+\/|(?:小区|街道|路|巷|弄)[^¥￥\n]{0,45}\d+\s*号)/u;
const privateHeading =
  /收货|收件|配送信息|送达信息|联系|骑[手士]|地址|推荐|广告|福利|权益|常见问题|逐字|原始文字/u;
const itemHeading = /^(?:商品明细|商品列表|购买商品|订单商品)[:：]?$/u;
const sectionHeading =
  /^(?:订单与商户|订单信息|商户信息|其他费用|费用明细|价格明细(?:与合计)?|订单合计|支付信息|交易信息)[:：]?$/u;
const merchantField = /^(?:订单商户|商家|店铺|门店|商户|店家|超市)(?:名称|名)?$/u;
const placeholderValue =
  /^(?:(?:截图|图|图片|画面|本段|本页)(?:中|内|上)?\s*)?(?:未知|不详|无|无信息|不可见|未显示|未识别|未提供|不明确|无法识别|未见|看不清|未露出|unknown|null|n\/a|[-—?？]+)(?:[（(/、].*)?$/iu;
const nameField = /^(?:商品名称|商品说明|商品描述|商品|交易对方|收款方(?:全称)?|规格|商品规格|规格[/]型号)$/u;
const identityField = /^(?:订单号|订单编号|商家订单号|交易单号|交易号|微信支付单号|支付宝交易号)$/u;
const timeField = /^(?:下单时间|订单时间|订单创建时间|付款时间|支付时间|交易时间)$/u;
const statusField = /^(?:状态|订单状态|当前状态|交易状态|配送状态)$/u;
const statusValue =
  /^(?:已完成|交易完成|订单已完成|已送达|订单已送达|配送完成|已签收|配送中|已支付|支付成功|付款成功|交易成功|待付款|等待付款|已取消|订单已取消|交易关闭|退款成功|退款处理中)$/u;
const moneyField =
  /^(?:实付(?:金额|款)?|行实付|该行小计|小计|行小计|实付小计|金额|实际支付|实际付款|支付金额|付款金额|整单实付|订单实付|合计实付|订单金额|订单总额|订单总价|商品总额|总价|总优惠|优惠合计|商品优惠|配送费优惠|红包[／/]抵用券|店铺活动[／/]券|配送费|运费|打包费|包装费|餐盒费|退款金额|已退金额|单价|每件单价|商品单价)$/u;
const moneyValue = /^[+−-]?\s*[¥￥]?\s*\d{1,12}(?:\.\d{1,2})?\s*(?:元)?$/u;
const quantityField = /^(?:商品数量|数量|购买数量)$/u;
const paymentValue = /^(?:支付宝|微信(?:支付)?|银行卡|余额|现金|京东支付|美团支付|云闪付|花呗)$/u;
const clean = (line: string) =>
  line
    .normalize("NFKC")
    .replace(/\*\*|\x60/gu, "")
    .trim();
const withoutNumber = (line: string) => line.replace(/^[-*]\s+|^\d{1,3}[.)、]\s*/u, "");
const terminalAnnotation =
  /\s*(?:\[复制\]|[（(](?:右侧有)?[“"]?复制[”"]?(?:按钮)?[)）]|[（(](?:后有|右侧有)?[“"]?明细\s*>?[”"]?(?:按钮)?[)）])\s*$/u;

export function isOrderScreenshot(title: string, batchId?: string | null): boolean {
  return orderTitle.test(title) || Boolean(batchId?.startsWith("order_"));
}

export function orderScreenshotSegment(title: string): { index: number; count: number } | null {
  title = title.normalize("NFKC");
  const match =
    /^订单(?:长截图|逐屏截图)\s*(?:·\s*)?(?:第\s*)?(\d{1,2})\s*\/\s*(\d{1,2})(?:\s*[段屏]|\s*$)/u.exec(title);
  if (!match) return orderTitle.test(title) && !/\d\s*[/／]/u.test(title) ? { index: 1, count: 1 } : null;
  const index = Number(match[1]),
    count = Number(match[2]);
  return index > 0 && index <= count && count <= 32 ? { index, count } : null;
}

function canonicalLabel(label: string): string {
  if (label === "订单编号") return "订单号";
  if (/^(?:订单总价|订单总额)$/u.test(label)) return "总价";
  if (/^(?:订单时间|订单创建时间)$/u.test(label)) return "下单时间";
  if (/^(?:行实付|该行小计|行小计|实付小计|小计)$/u.test(label)) return "行实付";
  return label;
}

const qualifiedOrderPayment = /^[^:()]{1,18}\(\s*整单实付\s*\)$/u;

export function readQualifiedOrderPayment(text: string): string | null {
  const lines = text.split(/\r?\n/u).filter((line) => {
    const label = withoutNumber(clean(line)).split(":", 1)[0]!.trim();
    return qualifiedOrderPayment.test(label) && !privateLabel.test(label);
  });
  return inspectLibraryOrder(redactOrderScreenshot(lines.join("\n"))).paid_amount;
}

function leavesPrivateText(text: string) {
  return (
    privateLabel.test(text) ||
    privateValue.test(text) ||
    /[，,;；|].*(?:先生|女士|同学)|(?:先生|女士)(?:\s|$)/u.test(text)
  );
}

/** Only retain recognized order fields. A page may start halfway through a delivery block. */
export function redactOrderScreenshot(text: string): string {
  const output: string[] = [];
  let items = false,
    blocked = false,
    product = false;
  for (const line of text.split(/\r?\n/u)) {
    const raw = clean(line),
      numbered = /^\d{1,3}[.)、]\s*/u.test(raw);
    const fieldLine = withoutNumber(raw);
    const heading = /^#{1,6}\s+(.+)$/u.exec(fieldLine)?.[1];
    const labelLine = heading ?? fieldLine;
    if (
      privateHeading.test(labelLine) &&
      (heading ||
        !labelLine.includes(":") ||
        /^(?:收货|收件|配送信息|送达信息|联系人|地址|推荐|广告|逐字)/u.test(labelLine))
    ) {
      blocked = true;
      product = false;
      continue;
    }
    if (itemHeading.test(labelLine) || sectionHeading.test(labelLine)) {
      items = itemHeading.test(labelLine);
      blocked = false;
      product = false;
      output.push("### " + (items ? "商品明细" : labelLine.replace(/[:：]$/u, "")));
      continue;
    }
    const match = /^([^:：]{1,25})[:：]\s*(.*)$/u.exec(labelLine);
    if (!blocked && !items && /^(?:小象超市|小象超市订单详情)$/u.test(labelLine)) {
      output.push("商户名称：小象超市");
      continue;
    }
    if (!match && !heading && statusValue.test(fieldLine) && !blocked) {
      output.push("订单状态：" + fieldLine);
      continue;
    }
    if (!match || heading) continue;
    const originalLabel = match[1]!.trim();
    if (privateLabel.test(originalLabel)) {
      blocked = true;
      product = false;
      continue;
    }
    const label = qualifiedOrderPayment.test(originalLabel) ? "整单实付" : originalLabel;
    let value = match[2]!.replace(terminalAnnotation, "").trim();
    const itemName = /^(?:商品名称|商品)$/u.test(label);
    if (
      !value ||
      leavesPrivateText(value) ||
      ((merchantField.test(label) || nameField.test(label)) && placeholderValue.test(value))
    ) {
      // Discard the rest of a nameless row without attaching its quantity or
      // subtotal to the last visible product.
      if (itemName) product = false;
      continue;
    }
    const orderIdentity = identityField.test(label) && /^[A-Za-z0-9][A-Za-z0-9_-]{7,63}$/u.test(value);
    const orderTime =
      timeField.test(label) &&
      /^\d{4}[-年]\d{1,2}[-月]\d{1,2}日?\s+\d{1,2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?$/u.test(value);
    if (
      blocked &&
      !orderIdentity &&
      !orderTime &&
      !/^(?:整单实付|订单实付|合计实付|总价|总优惠)$/u.test(label) &&
      !(itemName && numbered)
    )
      continue;
    if (merchantField.test(label) || (/^(?:平台|平台名称|订单平台)$/u.test(label) && value === "小象超市")) {
      if (!blocked && !items && value.length <= 200) output.push("商户名称：" + value);
      continue;
    }
    if (itemName && (items || numbered)) {
      if (!items || blocked) output.push("### 商品明细");
      items = true;
      blocked = false;
      product = true;
      output.push("商品名称：" + value.slice(0, 200));
      continue;
    }
    if (orderIdentity || orderTime) {
      if (items || blocked) output.push("### 订单信息");
      items = false;
      blocked = false;
      product = false;
      output.push(canonicalLabel(label) + "：" + value);
      continue;
    }
    if (statusField.test(label) && statusValue.test(value)) output.push("订单状态：" + value);
    else if (/^(?:付款方式|支付方式)$/u.test(label) && paymentValue.test(value))
      output.push("支付方式：" + value);
    else if (nameField.test(label) && value.length <= 200 && (!items || (product && /规格/u.test(label))))
      output.push(canonicalLabel(label) + "：" + value);
    else if (
      items &&
      product &&
      quantityField.test(label) &&
      /^[x×]?\s*\d{1,3}(?:\.\d{1,3})?\s*(?:件|份|盒|袋|包|瓶|个|斤|公斤|千克|克|g|kg|ml|L)?$/iu.test(value)
    )
      output.push("数量：" + value);
    else if (moneyField.test(label)) {
      value = value.replace(/^实付\s*/u, "");
      if (!moneyValue.test(value)) continue;
      if (
        /^(?:整单实付|订单实付|合计实付|总价|订单总额|订单总价|总优惠)$/u.test(label) &&
        (items || blocked)
      ) {
        output.push("### 价格明细与合计");
        items = false;
        blocked = false;
        product = false;
      }
      if (items && product && /^(?:实付(?:金额|款)?|行实付|该行小计|行小计|小计|实付小计|金额)$/u.test(label))
        output.push("行实付：" + value);
      else if (!items || product) output.push(canonicalLabel(label) + "：" + value);
    }
  }
  return output.some((line) => !line.startsWith("#")) ? output.join("\n") : "";
}

type Item = {
  name: string;
  specification: string | null;
  quantity: string | null;
  paid_amount: string | null;
  unit_price: string | null;
};
type OrderEvidence = {
  delivery: Set<string>;
  methods: Set<string>;
  packingFees: Set<string | null>;
  deliveryFees: Set<string | null>;
};
const singleValue = (values: Set<string | null>) =>
  values.size === 1 ? (values.values().next().value ?? null) : null;

function itemRows(text: string, evidence: OrderEvidence): Item[] {
  const rows: Item[] = [];
  let current: Item | undefined;
  let inItems = false;
  for (const line of text.split("\n")) {
    if (line.startsWith("### ")) {
      inItems = itemHeading.test(line.slice(4));
      current = undefined;
      continue;
    }
    const [label, value] = line.split("：", 2);
    if (!value) continue;
    if (label === "订单状态") evidence.delivery.add(value);
    if (label === "支付方式") evidence.methods.add(value);
    if (label === "打包费" || label === "包装费" || label === "餐盒费")
      evidence.packingFees.add(amountText(value));
    if (label === "配送费" || label === "运费") evidence.deliveryFees.add(amountText(value));
    if (!inItems) continue;
    if (label === "商品名称") {
      current = { name: value, specification: null, quantity: null, paid_amount: null, unit_price: null };
      rows.push(current);
    } else if (current && /规格/u.test(label ?? "")) current.specification = value;
    else if (current && label === "数量") current.quantity = value;
    else if (current && label === "行实付") current.paid_amount = amountText(value);
    else if (current && /单价/u.test(label ?? "")) current.unit_price = amountText(value);
  }
  return rows;
}
function amountText(value: string) {
  const match = /^([+−-])?\s*[¥￥]?\s*(\d+)(?:\.(\d{1,2}))?\s*(?:元)?$/u.exec(value);
  return match
    ? `${match[1] === "-" || match[1] === "−" ? "-" : ""}${BigInt(match[2]!)}.${(match[3] ?? "").padEnd(2, "0")}`
    : null;
}
const itemValues = ["specification", "quantity", "paid_amount", "unit_price"] as const;
const key = (value: string) => value.replace(/\s+/gu, "").toLowerCase();
const sameItem = (a: Item, b: Item) =>
  key(a.name) === key(b.name) &&
  itemValues.every((k) => a[k] === null || b[k] === null || key(a[k]) === key(b[k])) &&
  itemValues.some((k) => a[k] !== null && b[k] !== null && key(a[k]) === key(b[k]));

export function mergeOrderScreenshots(
  parts: Array<{ index: number; text: string }>,
  complete: boolean,
  supplements: string[] = [],
) {
  return mergeTranscripts(
    parts
      .map((part) => ({ index: part.index, text: redactOrderScreenshot(part.text) }))
      .sort((a, b) => a.index - b.index),
    complete,
    supplements,
  );
}

type Transcript = { index: number | null; text: string };

function mergeTranscripts(parts: Transcript[], complete: boolean, supplements: string[]) {
  const items: Item[] = [];
  const documents: string[] = [];
  const evidence: OrderEvidence = {
    delivery: new Set(),
    methods: new Set(),
    packingFees: new Set(),
    deliveryFees: new Set(),
  };
  let previousIndex: number | null = null;
  let previousLength = 0;
  for (const part of parts) {
    const transcript = part.text;
    documents.push(transcript);
    const next = itemRows(transcript, evidence);
    let overlap =
      previousIndex !== null && part.index === previousIndex + 1 ? Math.min(previousLength, next.length) : 0;
    while (overlap > 0 && !overlapMatches(items, next, overlap)) overlap--;
    for (let i = 0; i < overlap; i++) {
      const old = items[items.length - overlap + i]!,
        incoming = next[i]!;
      for (const field of itemValues) old[field] ??= incoming[field];
    }
    items.push(...next.slice(overlap));
    previousIndex = part.index;
    previousLength = next.length;
  }
  // Explicit annotations are separate evidence. Do not infer a merchant from
  // a shared app, the item list, the payment amount or another capture batch.
  const merchantNotes = supplements.flatMap((tag) => {
    if (!/^订单商户[:：][^\r\n]+$/u.test(tag)) return [];
    const value = redactOrderScreenshot(tag);
    return value.startsWith("商户名称：") ? [value] : [];
  });
  const merchantVisible = documents.some((doc) => /^商户名称：/mu.test(doc));
  documents.push(...merchantNotes);
  const parsed = inspectLibraryOrder(documents.map((text) => "### 订单与商户\n" + text).join("\n"));
  const { accounting_created, parser_version, status, issues, ...fields } = parsed;
  return {
    fields: {
      ...fields,
      order_amount: fields.price_check?.total_amount ?? fields.order_amount,
      product: items.length ? items.map((item) => item.name).join("、") : fields.product,
      items,
      complete,
      merchant_source: fields.merchant
        ? !merchantVisible && merchantNotes.length
          ? "annotation"
          : "screenshot"
        : null,
      missing_fields: [
        ...(!fields.merchant ? ["merchant"] : []),
        ...(!fields.order_id && !fields.transaction_id ? ["order_id"] : []),
        ...(!fields.order_time ? ["order_time"] : []),
        ...(!fields.paid_amount ? ["paid_amount"] : []),
        ...(!items.length ? ["items"] : []),
      ],
      delivery_status: singleValue(evidence.delivery),
      payment_method: singleValue(evidence.methods),
      packing_fee: singleValue(evidence.packingFees),
      delivery_fee: singleValue(evidence.deliveryFees),
      issues,
    },
    status:
      status !== "unknown"
        ? status
        : [...evidence.delivery].some((v) => /已完成|已送达|已签收|配送完成/u.test(v))
          ? "completed"
          : status,
    conflict: issues.some((issue) => /多个|不同值|不一致/u.test(issue)) || evidence.methods.size > 1,
  };
}

function overlapMatches(items: Item[], next: Item[], overlap: number) {
  const start = items.length - overlap;
  for (let i = 0; i < overlap; i++) {
    if (!sameItem(items[start + i]!, next[i]!)) return false;
  }
  return true;
}

export interface OrderScreenshotPart {
  item_id: string;
  index: number | null;
  count: number | null;
  recognized: boolean;
  content: string | null;
  tags: string[];
}

// Retain every original. Only one unambiguous transcript per position can
// contribute items; never bridge missing or disputed pages when deduplicating.
export function projectOrderScreenshotBatch(parts: OrderScreenshotPart[]) {
  const counts = new Set<number>();
  const positions = new Map<number, { received: number; text: string; conflict: boolean }>();
  const transcripts: Transcript[] = [];
  // Keep identical retries cheap without retaining their raw text beyond this projection.
  const redacted = new Map<string, string>();
  let numbered = true;
  const segments = parts.map((part) => {
    if (part.count !== null) counts.add(part.count);
    if (part.index === null || part.count === null) numbered = false;
    let text = "";
    if (part.recognized && part.content) {
      text = redacted.get(part.content) ?? redactOrderScreenshot(part.content);
      redacted.set(part.content, text);
    }
    if (part.index === null) {
      if (text) transcripts.push({ index: null, text });
    } else {
      const page = positions.get(part.index) ?? { received: 0, text: "", conflict: false };
      page.received++;
      if (text && page.text && text !== page.text) page.conflict = true;
      if (text) page.text = text;
      positions.set(part.index, page);
    }
    return { item_id: part.item_id, part: part.index, readable: Boolean(text) };
  });
  const expected = counts.size === 1 ? [...counts][0]! : null;
  const aligned = numbered && expected !== null;
  const missing: number[] = [],
    unreadable: number[] = [],
    duplicates: number[] = [],
    conflicts: number[] = [];
  for (let n = 1; n <= (expected ?? 0); n++) {
    if (!positions.has(n)) missing.push(n);
  }
  // Inconsistent totals prevent alignment, but never erase a known page number.
  for (const [index, page] of [...positions].sort(([a], [b]) => a - b)) {
    if (page.received > 1) duplicates.push(index);
    if (page.conflict) conflicts.push(index);
    else if (!page.text) unreadable.push(index);
    else transcripts.push({ index: aligned ? index : null, text: page.text });
  }
  const coverage = {
    expected_parts: expected,
    received_parts: parts.length,
    readable_parts: transcripts.length,
    missing_parts: missing,
    unreadable_parts: unreadable,
    duplicate_parts: duplicates,
    conflicting_parts: conflicts,
    segments,
  };
  const complete = aligned && transcripts.length === expected && missing.length === 0;
  const merged = mergeTranscripts(
    transcripts,
    complete,
    parts.flatMap((p) => p.tags),
  );
  return {
    ...merged,
    fields: { ...merged.fields, coverage },
    conflict: merged.conflict || counts.size > 1 || coverage.conflicting_parts.length > 0,
  };
}
