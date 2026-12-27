import { positiveDecimal, type KitchenDay } from "@shadow/contracts";
import { quantityMicros } from "./consumable-usage.js";

export type KitchenEntry = {
  entry_id: string;
  plan_revision: number;
  title: string;
  meal_type: string;
  servings: string;
  ingredients: Array<{ name: string; unit?: string; planned_quantity?: string }>;
};
export type KitchenLot = {
  lot_id: string;
  name: string;
  unit: string;
  revision: number;
  quantity: string;
  expires_on: string | null;
};

export const foodKey = (name: string, unit?: string | null) =>
  JSON.stringify([name.trim().toLowerCase(), unit ?? null]);
const decimal = (amount: bigint) =>
  `${amount / 1_000_000n}.${String(amount % 1_000_000n).padStart(6, "0")}`.replace(/\.?0+$/u, "");

// A meal is an independent cooking option. The daily list counts a shared lot only once.
export function kitchenNeeds(entries: KitchenEntry[], lots: KitchenLot[]) {
  const inventory = new Map<string, KitchenLot[]>();
  for (const lot of lots) {
    const key = foodKey(lot.name, lot.unit);
    if (!inventory.has(key)) inventory.set(key, []);
    inventory.get(key)!.push(lot);
  }
  function combine(items: KitchenEntry["ingredients"], allocate: boolean) {
    const lines = new Map<string, { name: string; unit: string | null; amount: bigint | null }>();
    for (const item of items) {
      const key = foodKey(item.name, item.unit);
      const line = lines.get(key) ?? { name: item.name, unit: item.unit ?? null, amount: 0n };
      line.amount =
        line.amount === null ||
        !item.planned_quantity ||
        !positiveDecimal.safeParse(item.planned_quantity).success ||
        !item.unit
          ? null
          : line.amount + quantityMicros(item.planned_quantity);
      lines.set(key, line);
    }
    return [...lines].map(([key, line]) => {
      const batches = inventory.get(key);
      const have = batches?.reduce((sum, b) => sum + quantityMicros(b.quantity), 0n);
      const need = line.amount;
      let remaining = need ?? 0n;
      const options = allocate
        ? (batches ?? [])
            .filter((b) => quantityMicros(b.quantity) > 0n)
            .map(({ name, unit, ...batch }) => {
              const available = quantityMicros(batch.quantity);
              const amount = available < remaining ? available : remaining;
              remaining -= amount;
              return { ...batch, suggested: decimal(amount) };
            })
        : [];
      return {
        name: line.name,
        unit: line.unit,
        required: need === null ? null : decimal(need),
        available: have === undefined ? null : decimal(have),
        missing: need === null || have === undefined ? null : decimal(need > have ? need - have : 0n),
        lots: options,
      };
    });
  }
  const meals = entries.map(({ ingredients, ...meal }) => ({
    ...meal,
    ingredients: combine(ingredients, true),
  }));
  const needs: KitchenDay["needs"] = combine(
    entries.flatMap((e) => e.ingredients),
    false,
  ).map(({ lots, ...line }) => line);
  return { meals, needs };
}

export function estimateTotals(
  needs: KitchenDay["needs"],
  budgets: Map<string, { budget: string; spent: string }>,
) {
  const totals = new Map<string, bigint>();
  for (const { quote } of needs)
    if (quote) totals.set(quote.currency, (totals.get(quote.currency) ?? 0n) + quantityMicros(quote.amount));
  return Array.from(totals, ([currency, amount]) => ({
    currency,
    amount: decimal(amount),
    ...(budgets.get(currency) ?? { budget: null, spent: null }),
  }));
}
