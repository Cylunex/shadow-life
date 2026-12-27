import { intakeItemInputSchema } from "@shadow/contracts";

export type Food = ReturnType<typeof intakeItemInputSchema.parse>;
const foodFields = Object.keys(intakeItemInputSchema.shape);

export function reusableFoods(items: unknown[]): Food[] | undefined {
  const foods: Food[] = [];
  for (const row of items) {
    if (!row || typeof row !== "object") return;
    const values = Object.fromEntries(
      Object.entries(row).filter(([key, value]) => foodFields.includes(key) && value != null),
    );
    if (values.estimate && !values.evidence_note)
      values.evidence_note = "沿用历史餐次估算，原记录缺少估算说明";
    const parsed = intakeItemInputSchema.safeParse(values);
    if (!parsed.success) return;
    foods.push(parsed.data);
  }
  return foods;
}

export function repeatFood(food: Food, percent: string): Food {
  const { weight_basis, grouping_origin, ...copy } = food;
  const fraction = Number(percent) / 100;
  if (!percent.trim() || !(fraction > 0 && fraction <= 1)) throw new Error("实吃比例应大于 0 且不超过 100%");
  const consumed_fraction = String(Number(fraction.toFixed(6)));
  if (Number(consumed_fraction) === 0) throw new Error("实吃比例过小");
  const estimated =
    weight_basis ||
    copy.amount_g ||
    [
      copy.energy_kcal,
      copy.protein_g,
      copy.carb_g,
      copy.fat_g,
      copy.fiber_g,
      copy.sodium_mg,
      copy.iron_mg,
      copy.calcium_mg,
    ].some((v) => v != null) ||
    copy.estimate ||
    copy.quantity ||
    copy.provenance === "estimated";
  return intakeItemInputSchema.parse({
    ...copy,
    consumed_fraction,
    ...(estimated
      ? {
          provenance: "estimated",
          estimate: true,
          evidence_note: ("沿用历史餐次的份量或营养估算。" + (copy.evidence_note ?? "")).slice(0, 500),
        }
      : {}),
  });
}

export function foodSummary(food: Food) {
  const fraction = Number(food.consumed_fraction ?? 1);
  const trim = (value: string) =>
    value.includes(".") ? value.replace(/0+$/u, "").replace(/\.$/u, "") : value;
  return [
    food.quantity && trim(food.quantity) + " " + food.unit!,
    food.amount_g &&
      !(food.unit === "g" && Number(food.quantity) === Number(food.amount_g)) &&
      trim(food.amount_g) + " g",
    fraction !== 1 && "实吃 " + Number((fraction * 100).toFixed(4)) + "%",
    food.energy_kcal != null && Math.round(Number(food.energy_kcal) * fraction) + " kcal",
    food.estimate && "估算",
  ]
    .filter(Boolean)
    .join(" · ");
}
