export function searchKey(text: string) {
  return text.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();
}

type SupplyLine = {
  name: string;
  quantity?: string | null;
  unit?: string | null;
  state: string;
  stock_check?: { missing: string } | null | undefined;
};
type Basis = { required_on?: string | null | undefined; shortfall_on?: string | null | undefined };

// A shortfall list already subtracts available lots. Never subtract a second time.
export function shoppingNeed(item: SupplyLine, list: Basis) {
  if (item.state !== "needed") return null;
  const amount = list.shortfall_on ? item.quantity : list.required_on ? item.stock_check?.missing : null;
  if (amount && /^0(?:\.0+)?$/u.test(amount)) return null;
  const suffix = item.unit ? ` ${item.unit}` : "";
  if (amount) return `${item.name} · ${amount}${suffix}`;
  return item.quantity
    ? `${item.name} · 计划 ${item.quantity}${suffix}，待核对库存`
    : `${item.name} · 待核对数量`;
}

export function packingTitle(raw: string) {
  // Accept pasted Markdown tasks, including checked tasks, as fresh preparation items.
  return raw
    .trim()
    .replace(/^(?:[-*+•]\s+)?\[[ xX]\]\s+|^[-*+•☐☑✓]\s+/u, "")
    .trim();
}

// Collect offsets only. Render one active hit even for very long, repetitive documents.
export function literalMatches(text: string, query: string) {
  const term = query.trim();
  if (!term) return [];
  const escaped = term.replace(/[.*+?^$\{\}()|[\]\\]/gu, "\\$&");
  return Array.from(text.matchAll(new RegExp(escaped, "giu")), (match) => match.index);
}
