import type { CaptureMomentsInput, CaptureMomentsResult } from "@shadow/contracts";
import { conflict } from "./errors.js";
import type { RequestContext } from "./ports.js";
export const assistantRequest = (c: RequestContext) =>
  !!c.agentRun || c.issuer === "shadow:trusted-proxy" || c.clientId === "client_companion";

type Summary = CaptureMomentsResult["items"][number];
type Source = Summary["sources"][number];
export type MomentFact = Source & {
  device: string;
  session: string | null;
  localDay: string;
  bucket: string;
  automatic: boolean;
  numbered: boolean;
  endDay?: string;
};

export function momentLabel(value: string) {
  // Keep identifiers in the protected original, not in search excerpts.
  return value
    .replace(
      /(?:一次性密码|验证码|动态码|取件码|取餐码|密码|收货地址|收件人|收货人|联系电话|身份证号|订单号|交易单号|订单编号|交易号)[ \t：:]*\n?[^\n]*/gu,
      "[已隐藏]",
    )
    .replace(/https?:\/\/[^\s]+|[\w.+-]+@[\w.-]+|(?:\d[ -]?){6,}/gu, "•••")
    .replace(/\b(?=[A-Za-z0-9_-]*\d)[A-Za-z0-9_-]{12,}\b/gu, "•••")
    .replace(/\s+/gu, " ")
    .trim()
    .slice(0, 180);
}

function visible(r: MomentFact): Source {
  return {
    id: r.id,
    at: r.at,
    kind: r.kind,
    app_package: r.app_package,
    label: r.label ? momentLabel(r.label) : "",
    matched: r.matched,
    payment: r.payment,
    after_sale: r.after_sale,
    after_sale_stage: r.after_sale_stage,
    order_id: r.order_id,
    record_id: r.record_id,
    related_record_id: r.related_record_id,
    conflict: r.conflict,
  };
}

function previews(rows: MomentFact[], filtered: boolean) {
  const choices = new Set<MomentFact>();
  const add = (r: MomentFact) => {
    if (choices.size < 3) choices.add(r);
  };
  // Prefer different confirmed records among actual hits, then add surrounding evidence.
  if (filtered) {
    const matches = rows.filter((r) => r.matched);
    const hits = new Set<string>();
    for (const r of matches)
      if (r.record_id && !hits.has(r.record_id)) {
        add(r);
        hits.add(r.record_id);
      }
    for (const r of matches) add(r);
  }
  const records = new Set<string>();
  for (const r of rows)
    if (r.record_id && !records.has(r.record_id)) {
      add(r);
      records.add(r.record_id);
    }
  for (const r of rows) if (r.automatic) add(r);
  for (const r of rows) if (r.numbered) add(r);
  add(rows[0]!);
  add(rows[rows.length - 1]!);
  for (const r of rows) {
    if (choices.size === 3) break;
    add(r);
  }
  return rows.filter((r) => choices.has(r));
}

function groupsFor(rows: MomentFact[], review: boolean) {
  const byDevice = new Map<string, MomentFact[]>();
  const result: MomentFact[][] = [];
  const windows = new Map<string, MomentFact[]>();
  for (const r of rows) {
    if (review) {
      const existing = windows.get(r.bucket);
      if (existing) existing.push(r);
      else {
        const group = [r];
        windows.set(r.bucket, group);
        result.push(group);
      }
      continue;
    }
    if (r.kind !== "screen_text" || !r.app_package) {
      if (r.kind === "screen_text") byDevice.delete(r.device);
      result.push([r]);
      continue;
    }
    const group = byDevice.get(r.device),
      prev = group?.[group.length - 1];
    if (
      group &&
      prev &&
      prev.app_package === r.app_package &&
      prev.session === r.session &&
      prev.localDay === r.localDay &&
      Date.parse(r.at) - Date.parse(prev.at) <= 120000 &&
      Date.parse(r.at) - Date.parse(group[0]!.at) < 300000
    )
      group.push(r);
    else {
      const next = [r];
      byDevice.set(r.device, next);
      result.push(next);
    }
  }
  return result.reverse();
}

export function captureMoments(rows: MomentFact[], input: CaptureMomentsInput): CaptureMomentsResult {
  const days = new Set<string>(),
    usage = new Set<string>();
  const filtered = !!(input.q || input.app_package || input.record_id || input.focus !== "all");
  const projected = rows.map((r) => {
    days.add(r.localDay);
    if (r.endDay) days.add(r.endDay);
    if (r.kind === "app_usage") {
      usage.add(r.localDay);
      if (r.endDay) usage.add(r.endDay);
    }
    const matched =
      r.matched &&
      (!input.app_package || input.app_package === r.app_package) &&
      (!input.record_id || input.record_id === r.record_id || input.record_id === r.related_record_id) &&
      (input.focus === "all" ||
        (input.focus === "payment" ? r.payment : input.focus === "order" ? !!r.order_id : r.after_sale));
    return matched === r.matched ? r : { ...r, matched };
  });
  const groups = groupsFor(projected, input.view === "review").filter((g) => g.some((r) => r.matched));
  const cursor = input.expand_id ?? input.before_id;
  const index = cursor ? groups.findIndex((g) => g[0]!.id === cursor) : 0;
  if (index < 0) throw conflict("片段已更新，请重新查询");
  const start = index + (input.before_id ? 1 : 0);
  const page = groups.slice(start, start + (input.expand_id ? 1 : input.limit));
  const items = page.map((g) => {
    const pos = input.after_source_id ? g.findIndex((r) => r.id === input.after_source_id) + 1 : 0;
    if (input.after_source_id && !pos) throw conflict("来源已更新，请重新展开");
    const selected = input.expand_id ? g.slice(pos, pos + 50) : previews(g, filtered);
    const hidden =
      g.reduce((n, r) => n + Number(r.payment), 0) - selected.reduce((n, r) => n + Number(r.payment), 0);
    return {
      id: g[0]!.id,
      first_at: g[0]!.at,
      last_at: g[g.length - 1]!.at,
      source_count: g.length,
      match_count: g.reduce((n, r) => n + Number(r.matched), 0),
      hidden_payments: hidden,
      sources: selected.map(visible),
      next_source_id: input.expand_id && pos + selected.length < g.length ? selected.at(-1)!.id : null,
    };
  });
  return {
    items,
    total: groups.length,
    source_count: rows.length,
    observed_days: [...days].sort(),
    usage_days: [...usage].sort(),
    coverage: "captured_intervals_only",
    next_before_id: !input.expand_id && start + page.length < groups.length ? items.at(-1)!.id : null,
  };
}
