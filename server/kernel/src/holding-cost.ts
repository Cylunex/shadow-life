import type { ownedItemResultSchema } from "@shadow/contracts";
import { quantityMicros } from "./consumable-usage.js";

type Item = ReturnType<typeof ownedItemResultSchema.parse>;
type Estimate = Pick<Item, "holding_cost" | "cost_unavailable">;
const day = (value: string) => Date.parse(value + "T00:00:00Z") / 86400000;
const scale = 1_000_000n;
function amount(n: bigint) {
  const fraction = (n % scale).toString().padStart(6, "0").replace(/0+$/u, "");
  return String(n / scale) + (fraction ? "." + fraction : "");
}
const divide = (n: bigint, d: bigint) => (n + d / 2n) / d;

// Count calendar days once, including acquisition and disposal days. Pauses are
// explicit ownership transitions. A note or an edit timestamp cannot end a period.
function ownership(item: Item, start: string, on: string) {
  let open: string | null = start,
    end = on,
    days = 0;
  const events = item.events
    .filter((e) => e.occurred_on >= start && e.occurred_on <= on)
    .sort((a, b) => a.occurred_on.localeCompare(b.occurred_on) || a.created_at.localeCompare(b.created_at));
  for (const e of events) {
    if (e.event_kind === "restore" && !open) {
      open = e.occurred_on;
      if (open === end) days--;
    } else if (open && ["gift", "return", "dispose", "lost"].includes(e.event_kind)) {
      end = e.occurred_on;
      days += day(end) - day(open) + 1;
      open = null;
    }
  }
  if (open) {
    if (
      item.ownership_state !== "owned" &&
      !item.events.some(
        (e) => e.occurred_on > on && ["gift", "return", "dispose", "lost"].includes(e.event_kind),
      )
    )
      return null;
    days += day(on) - day(open) + 1;
    end = on;
  } else if (
    item.ownership_state === "owned" &&
    !item.events.some((e) => e.event_kind === "restore" && e.occurred_on > on)
  )
    return null;
  return { start, end, days };
}

export function holdingCost(item: Item, on: string, money: boolean): Estimate {
  const start = item.started_on ?? item.purchase?.occurred_on;
  if (!start) return { cost_unavailable: "start" };
  if (start > on) return { cost_unavailable: "future" };
  const period = ownership(item, start, on);
  if (!period) return { cost_unavailable: "end" };
  const manual = item.acquisition_cost;
  let currency: string,
    net: bigint,
    pieces = 1n;
  if (manual) {
    net = quantityMicros(manual.amount);
    currency = manual.currency;
  } else {
    const line = item.purchase,
      price = money ? line?.pricing : null;
    if (!line || !price) return { cost_unavailable: item.purchase_item_id ? "purchase" : "amount" };
    if (!line.line_amount) return { cost_unavailable: "amount" };
    const count = quantityMicros(price.pieces ?? "0");
    if (!count || count % scale) return { cost_unavailable: "quantity" };
    pieces = count / scale;
    currency = price.currency;
    net = quantityMicros(line.line_amount) - quantityMicros(price.discount) - quantityMicros(price.refund);
    if (price.unallocated || net < 0n) return { cost_unavailable: "refund" };
  }
  const costs = new Map([[currency, 0n]]),
    seen = new Set<string>();
  if (money)
    for (const e of item.events) {
      const { cost_entry_id: id, cost_amount: value, cost_currency: code } = e;
      if (
        !id ||
        !value ||
        !code ||
        seen.has(id) ||
        e.same_purchase ||
        e.occurred_on < start ||
        e.occurred_on > period.end ||
        (e.event_kind !== "maintenance" && e.event_kind !== "repair")
      )
        continue;
      seen.add(id);
      costs.set(code, (costs.get(code) ?? 0n) + quantityMicros(value));
    }
  // Round only at the API boundary so that a multi-piece line is divided once.
  const totals = [...costs].map(([code, maintenance]) => {
    const numerator = maintenance * pieces + (code === currency ? net : 0n);
    return {
      currency: code,
      maintenance: amount(maintenance),
      total: amount(divide(numerator, pieces)),
      daily: amount(divide(numerator, pieces * BigInt(period.days))),
    };
  });
  return {
    holding_cost: {
      ...period,
      basis: manual ? "manual" : "purchase",
      currency,
      acquisition: amount(divide(net, pieces)),
      pieces: String(pieces),
      maintenance_included: money,
      totals,
    },
  };
}
