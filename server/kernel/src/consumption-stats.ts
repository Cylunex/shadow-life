import {
  consumptionStatsResultSchema,
  type ConsumptionStatsInput,
  type ConsumptionStatsResult,
} from "@shadow/contracts";

export type ConsumptionScope =
  | "restaurant_delivery"
  | "grocery_delivery"
  | "dine_in"
  | "takeaway"
  | "physical_retail"
  | "drink_snack"
  | "other"
  | "unknown";
export type ConsumptionItemCategory =
  "dish" | "staple" | "snack" | "beverage" | "fresh_food" | "daily_goods" | "other" | "unknown";
type ClassificationSource = "explicit" | "meal_link" | "rule" | "scene" | "unknown";
type Normalization = "unicode_nfkc" | "whitespace" | "punctuation" | "personal_alias";

export interface ConsumptionStatsRawItem extends Record<string, unknown> {
  id: string;
  raw_name: string;
  quantity: string | null;
  unit: string | null;
  line_amount: string | null;
  category_key: string | null;
  detail_role: "item" | "folded_summary" | "supplemented_item";
}
export interface ConsumptionStatsRawPurchase extends Record<string, unknown> {
  id: string;
  record_id: string;
  merchant: string | null;
  category: string | null;
  scene: string | null;
  channel_name_raw: string | null;
  occurred_on: string;
  occurred_at: string | null;
  currency: string;
  purchase_amount: string | null;
  item_detail_state: "complete" | "folded" | "supplemented";
  items: ConsumptionStatsRawItem[];
  expense: { amount: string; currency: string } | null;
  refunds: Array<{ id: string; amount: string; currency: string }>;
  meal_ids: string[];
}
export interface ConsumptionStatsRawMeal extends Record<string, unknown> {
  id: string;
  occurred_on: string;
  occurred_at: string | null;
  linked_record_ids: string[];
}
export interface ConsumptionStatsRawIntake extends Record<string, unknown> {
  id: string;
  meal_id: string;
  name: string;
  quantity: string | null;
  unit: string | null;
  consumed_fraction: string | null;
}
export interface ConsumptionStatsRawData {
  purchases: ConsumptionStatsRawPurchase[];
  meals: ConsumptionStatsRawMeal[];
  intakes: ConsumptionStatsRawIntake[];
  aliases: Array<{ alias: string; target_kind: string; target_value: string }>;
  asOf: string;
}

const serviceRules: [string, RegExp][] = [
  ["service.delivery", /^(?:配送|运送|外送|跑腿|运)费$/u],
  ["service.package", /^(?:打包|包装|餐盒|保温袋)费$/u],
  ["service.tableware", /^(?:无需|不需要|不要|需要|环保)?餐具(?:选项|数量)?$|^(?:不要|无需|不需要)保温袋$/u],
  ["service.preference", /^(?:备注|口味|辣度|加辣|少辣|微辣|中辣|重辣|不辣|免辣|去冰|少冰|常温|少糖|无糖)$/u],
  ["service.specification", /^(?:规格|规格选择|商品规格|份量选择)(?:[:：]\s*.{1,30})?$/u],
  ["service.preference_detail", /^(?:口味|辣度|甜度|温度)[:：]\s*.{1,30}$/u],
  ["service.addon", /^(?:纯)?加料(?:选项|要求|说明)?(?:[:：]\s*.{1,30})?$/u],
];
const categoryRules: Array<[string, ConsumptionItemCategory, RegExp]> = [
  ["category.snack", "snack", /(?:薯片|饼干|曲奇|巧克力|糖果|果冻|辣条|坚果|瓜子|肉脯|海苔|零食)/u],
  ["category.beverage", "beverage", /(?:咖啡|奶茶|可乐|汽水|饮料|果汁|酸奶|纯牛奶|矿泉水|气泡水|椰子水)/u],
  ["category.fresh", "fresh_food", /(?:香蕉|苹果|橙子|柑橘|葡萄|草莓|蓝莓|蔬菜|水果|鲜肉|鸡蛋|生鲜)/u],
  ["category.daily", "daily_goods", /(?:纸巾|洗衣|清洁|牙膏|牙刷|洗发|沐浴|垃圾袋|保鲜膜|日用品)/u],
  ["category.staple", "staple", /(?:米饭|炒饭|盖饭|面条|米线|米粉|河粉|馒头|包子|饺子|馄饨|粥)/u],
  ["category.dish", "dish", /(?:套餐|汉堡|披萨|鸡翅|鸡腿|牛肉|猪肉|羊肉|鱼|虾|汤|沙拉|炒菜|小炒|烧烤|火锅)/u],
];
const groceryMerchantRule = /(?:盒马|叮咚买菜|朴朴|永辉|山姆|沃尔玛|麦德龙|华润万家|生鲜|超市|便利店)/u;

function normalized(value: string): { value: string; methods: Normalization[] } {
  const methods: Normalization[] = [];
  let next = value;
  const nfkc = next.normalize("NFKC");
  if (nfkc !== next) methods.push("unicode_nfkc");
  next = nfkc;
  const punctuation = next.replace(/[，、；：。！？【】「」『』]/gu, " ").replace(/[()]/gu, " ");
  if (punctuation !== next) methods.push("punctuation");
  next = punctuation;
  const whitespace = next.trim().replace(/\s+/gu, " ");
  if (whitespace !== next) methods.push("whitespace");
  return { value: whitespace, methods };
}
function aliasMap(data: ConsumptionStatsRawData, kind: "merchant" | "food"): Map<string, string> {
  return new Map(
    data.aliases
      .filter((item) => item.target_kind === kind)
      .map((item) => [normalized(item.alias).value.toLowerCase(), normalized(item.target_value).value]),
  );
}
function canonical(
  raw: string,
  aliases: ReadonlyMap<string, string>,
): { value: string; methods: Normalization[] } {
  const base = normalized(raw),
    target = aliases.get(base.value.toLowerCase());
  if (!target) return base;
  const resolved = normalized(target),
    methods: Normalization[] = [...base.methods, "personal_alias", ...resolved.methods];
  return { value: resolved.value, methods: [...new Set(methods)] };
}
export function isDiningOrderServiceLine(name: string): boolean {
  const value = normalized(name).value;
  return serviceRules.some(([, pattern]) => pattern.test(value));
}
const itemCategories: Readonly<Record<string, ConsumptionItemCategory>> = {
  dish: "dish",
  meal: "dish",
  food: "dish",
  菜品: "dish",
  staple: "staple",
  主食: "staple",
  snack: "snack",
  snacks: "snack",
  零食: "snack",
  beverage: "beverage",
  drink: "beverage",
  饮料: "beverage",
  fresh_food: "fresh_food",
  fresh: "fresh_food",
  生鲜: "fresh_food",
  daily_goods: "daily_goods",
  household: "daily_goods",
  日用品: "daily_goods",
  other: "other",
  其他: "other",
};
function explicitCategory(value: string | null): ConsumptionItemCategory | undefined {
  if (!value) return undefined;
  const key = normalized(value)
    .value.toLowerCase()
    .replace(/[\s-]+/gu, "_");
  return Object.hasOwn(itemCategories, key) ? itemCategories[key] : undefined;
}
function classifyItem(
  name: string,
  explicit: string | null,
): { category: ConsumptionItemCategory; source: ClassificationSource } {
  const direct = explicitCategory(explicit);
  if (direct) return { category: direct, source: "explicit" };
  const value = normalized(name).value;
  for (const [, category, pattern] of categoryRules)
    if (pattern.test(value)) return { category, source: "rule" };
  return { category: "unknown", source: "unknown" };
}
const purchaseScopes: Readonly<Record<string, ConsumptionScope>> = {
  restaurant_delivery: "restaurant_delivery",
  餐饮外卖: "restaurant_delivery",
  grocery_delivery: "grocery_delivery",
  生鲜配送: "grocery_delivery",
  dine_in: "dine_in",
  堂食: "dine_in",
  takeaway: "takeaway",
  到店自取: "takeaway",
  physical_retail: "physical_retail",
  实体零售: "physical_retail",
  drink_snack: "drink_snack",
  饮料零食: "drink_snack",
};
function classifyScope(
  purchase: ConsumptionStatsRawPurchase,
  categories: readonly ConsumptionItemCategory[],
): { scope: ConsumptionScope; source: ClassificationSource } {
  const explicit = normalized(purchase.category ?? "")
    .value.toLowerCase()
    .replace(/[\s-]+/gu, "_");
  if (Object.hasOwn(purchaseScopes, explicit))
    return { scope: purchaseScopes[explicit]!, source: "explicit" };
  if (purchase.meal_ids.length) {
    if (purchase.scene === "delivery") return { scope: "restaurant_delivery", source: "meal_link" };
    if (purchase.scene === "dine_in") return { scope: "dine_in", source: "meal_link" };
    if (purchase.scene === "takeaway") return { scope: "takeaway", source: "meal_link" };
  }
  const merchantAndChannel = `${purchase.merchant ?? ""} ${purchase.channel_name_raw ?? ""}`;
  if (purchase.scene === "delivery") {
    if (
      groceryMerchantRule.test(merchantAndChannel) ||
      categories.some((item) => item === "fresh_food" || item === "daily_goods")
    )
      return { scope: "grocery_delivery", source: "rule" };
    if (categories.some((item) => item === "dish" || item === "staple"))
      return { scope: "restaurant_delivery", source: "rule" };
    return { scope: "unknown", source: "unknown" };
  }
  if (purchase.scene === "dine_in") return { scope: "dine_in", source: "scene" };
  if (purchase.scene === "takeaway") return { scope: "takeaway", source: "scene" };
  if (purchase.scene === "offline_purchase") return { scope: "physical_retail", source: "scene" };
  if (purchase.scene === "drink") return { scope: "drink_snack", source: "scene" };
  if (purchase.scene === "other" || purchase.scene === "online_purchase")
    return { scope: "other", source: "scene" };
  return { scope: "unknown", source: "unknown" };
}
function localDateReader(timeZone: string) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  });
  return (row: { occurred_on: string; occurred_at: string | null }) => {
    if (!row.occurred_at) return { on: row.occurred_on, hour: null };
    const parts = formatter.formatToParts(new Date(row.occurred_at));
    const part = (type: string) => parts.find((item) => item.type === type)!.value;
    return { on: `${part("year")}-${part("month")}-${part("day")}`, hour: Number(part("hour")) };
  };
}

// Scope inference and category filters must see exactly the same products as the rankings.
function classifyPurchase(purchase: ConsumptionStatsRawPurchase) {
  let folded = 0,
    services = 0;
  const products = [];
  for (const item of purchase.items) {
    if (item.detail_role === "folded_summary") {
      folded++;
    } else if (isDiningOrderServiceLine(item.raw_name)) {
      services++;
    } else {
      products.push({ item, classification: classifyItem(item.raw_name, item.category_key) });
    }
  }
  const scope = classifyScope(
    purchase,
    products.map((product) => product.classification.category),
  );
  return { scope, products, folded, services };
}

export function diningTakeout(
  raw: Pick<ConsumptionStatsRawData, "purchases">,
  timeZone: string,
  merchant?: string,
) {
  const localDate = localDateReader(timeZone);
  const merchantKey = merchant?.toLowerCase();
  return raw.purchases
    .flatMap((purchase) => {
      const name = purchase.merchant?.trim();
      if (!name || (merchantKey && name.toLowerCase() !== merchantKey)) return [];
      const { products, scope } = classifyPurchase(purchase);
      if (scope.scope !== "restaurant_delivery") return [];
      return [
        {
          id: purchase.record_id,
          record_id: purchase.record_id,
          source_id: null,
          merchant: name,
          date: localDate(purchase).on,
          items: [...new Set(products.map(({ item }) => item.raw_name.trim()).filter(Boolean))],
          linked_meal: purchase.meal_ids.length > 0,
          time: purchase.occurred_at ?? "",
        },
      ];
    })
    .sort(
      (left, right) =>
        right.date.localeCompare(left.date) ||
        right.time.localeCompare(left.time) ||
        left.record_id.localeCompare(right.record_id),
    )
    .slice(0, 30)
    .map(({ time, ...order }) => order);
}

function bucket(
  hour: number | null,
): "morning" | "lunch" | "afternoon" | "dinner" | "late_night" | "unknown" {
  if (hour === null) return "unknown";
  if (hour < 10) return "morning";
  if (hour < 14) return "lunch";
  if (hour < 17) return "afternoon";
  if (hour < 22) return "dinner";
  return "late_night";
}
function decimal(value: string | null | undefined): bigint {
  if (!value) return 0n;
  const [whole = "0", fraction = ""] = value.split(".");
  return BigInt(whole) * 1_000_000n + BigInt(fraction.padEnd(6, "0").slice(0, 6));
}
function multiplyDecimal(left: bigint, right: bigint): bigint {
  return (left * right) / 1_000_000n;
}
function decimalText(value: bigint): string {
  const sign = value < 0n ? "-" : "",
    absolute = value < 0n ? -value : value,
    whole = absolute / 1_000_000n,
    fraction = (absolute % 1_000_000n).toString().padStart(6, "0").replace(/0+$/u, "");
  return `${sign}${whole}${fraction ? `.${fraction}` : ""}`;
}
function moneyRows(values: ReadonlyMap<string, { gross: bigint; refund: bigint }>) {
  return [...values.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, value]) => ({
      currency,
      gross: decimalText(value.gross),
      refund: decimalText(value.refund),
      net: decimalText(value.gross - value.refund),
    }));
}
function addMoney(
  values: Map<string, { gross: bigint; refund: bigint }>,
  currency: string,
  gross: bigint,
  refund: bigint,
) {
  const current = values.get(currency) ?? { gross: 0n, refund: 0n };
  current.gross += gross;
  current.refund += refund;
  values.set(currency, current);
}
function expenseFor(purchase: ConsumptionStatsRawPurchase): { amount: string; currency: string } | null {
  return (
    purchase.expense ??
    (purchase.purchase_amount ? { amount: purchase.purchase_amount, currency: purchase.currency } : null)
  );
}
function refundFor(purchase: ConsumptionStatsRawPurchase, currency: string): bigint {
  const seen = new Set<string>();
  return purchase.refunds.reduce((sum, item) => {
    if (item.currency !== currency || seen.has(item.id)) return sum;
    seen.add(item.id);
    return sum + decimal(item.amount);
  }, 0n);
}
function months(from: string, toExclusive: string): string[] {
  // Compare month numbers so advancing past December 9999 cannot wrap lexicographic ordering.
  const monthIndex = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
  const end = monthIndex(toExclusive) + (toExclusive.endsWith("-01") ? 0 : 1);
  const result: string[] = [];
  for (let index = monthIndex(from); index < end; index++) {
    const year = String(Math.floor(index / 12)).padStart(4, "0");
    const month = String((index % 12) + 1).padStart(2, "0");
    result.push(`${year}-${month}`);
  }
  return result;
}
function normalizedQuantity(
  quantity: string | null,
  unit: string | null,
): { unit: string; quantity: bigint } | null {
  if (!quantity || !unit) return null;
  const key = normalized(unit).value.toLowerCase();
  if (key === "kg" || key === "千克" || key === "公斤")
    return { unit: "g", quantity: decimal(quantity) * 1000n };
  if (key === "克" || key === "g") return { unit: "g", quantity: decimal(quantity) };
  if (key === "l" || key === "升") return { unit: "ml", quantity: decimal(quantity) * 1000n };
  if (key === "ml" || key === "毫升") return { unit: "ml", quantity: decimal(quantity) };
  if (["个", "件"].includes(key)) return { unit: "count", quantity: decimal(quantity) };
  if (["份", "包", "盒", "瓶", "杯", "袋", "串"].includes(key))
    return { unit: key, quantity: decimal(quantity) };
  return null;
}
function sourcePriority(value: ClassificationSource): number {
  return { explicit: 5, meal_link: 4, rule: 3, scene: 2, unknown: 1 }[value];
}

type Spend = Map<string, { gross: bigint; refund: bigint }>;
type MerchantGroup = {
  canonical_name: string;
  rawNames: Set<string>;
  methods: Set<Normalization>;
  scope: ConsumptionScope;
  source: ClassificationSource;
  orders: number;
  meals: Set<string>;
  money: Spend;
};
type ItemGroup = {
  canonical_name: string;
  rawNames: Set<string>;
  methods: Set<Normalization>;
  category: ConsumptionItemCategory;
  source: ClassificationSource;
  orders: Set<string>;
  meals: Set<string>;
  line: Map<string, bigint>;
  quantities: Map<
    string,
    { basis: "purchased" | "consumed"; unit: string; quantity: bigint; records: Set<string> }
  >;
};

function addQuantity(
  group: ItemGroup,
  basis: "purchased" | "consumed",
  id: string,
  item: ConsumptionStatsRawItem | ConsumptionStatsRawIntake,
  fraction = 1_000_000n,
) {
  const quantity = normalizedQuantity(item.quantity, item.unit);
  if (!quantity) return;
  const key = `${basis}:${quantity.unit}`;
  const current = group.quantities.get(key) ?? {
    basis,
    unit: quantity.unit,
    quantity: 0n,
    records: new Set<string>(),
  };
  current.quantity += multiplyDecimal(quantity.quantity, fraction);
  current.records.add(id);
  group.quantities.set(key, current);
}

function uniqueById<T extends { id: string }>(rows: T[]) {
  return new Map(rows.map((row) => [row.id, row])).values();
}

function descending(a: bigint, b: bigint) {
  return a === b ? 0 : a > b ? -1 : 1;
}

function rankMerchants(merchants: Map<string, MerchantGroup>, input: ConsumptionStatsInput) {
  const rank = (group: MerchantGroup) => {
    const value = group.money.get(input.currency ?? "");
    if (!value) return 0n;
    return input.merchant_rank_by === "gross_spend" ? value.gross : value.gross - value.refund;
  };
  return [...merchants.values()]
    .sort((a, b) => {
      const difference =
        input.merchant_rank_by === "orders"
          ? b.orders - a.orders || b.meals.size - a.meals.size
          : descending(rank(a), rank(b));
      return difference || a.canonical_name.localeCompare(b.canonical_name);
    })
    .slice(0, input.limit)
    .map((group) => ({
      canonical_name: group.canonical_name,
      raw_names: [...group.rawNames].sort(),
      normalization: [...group.methods].sort(),
      scope: group.scope,
      scope_source: group.source,
      orders: group.orders,
      confirmed_meals: group.meals.size,
      spend: moneyRows(group.money),
    }));
}

function rankItems(itemGroups: Map<string, ItemGroup>, input: ConsumptionStatsInput) {
  const currency = input.currency ?? "";
  return [...itemGroups.values()]
    .sort((a, b) => {
      const orders = b.orders.size - a.orders.size;
      const meals = b.meals.size - a.meals.size;
      const name = () => a.canonical_name.localeCompare(b.canonical_name);
      switch (input.item_rank_by) {
        case "purchased_orders":
          return orders || meals || name();
        case "confirmed_consumptions":
          return meals || orders || name();
        case "line_spend":
          return descending(a.line.get(currency) ?? 0n, b.line.get(currency) ?? 0n) || name();
      }
    })
    .slice(0, input.limit)
    .map((group) => ({
      canonical_name: group.canonical_name,
      raw_names: [...group.rawNames].sort(),
      normalization: [...group.methods].sort(),
      category: group.category,
      category_source: group.source,
      purchased_orders: group.orders.size,
      confirmed_consumptions: group.meals.size,
      line_spend: [...group.line.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([currency, amount]) => ({ currency, amount: decimalText(amount) })),
      quantities: [...group.quantities.values()]
        .sort((a, b) => a.basis.localeCompare(b.basis) || a.unit.localeCompare(b.unit))
        .map((value) => ({
          basis: value.basis,
          unit: value.unit,
          quantity: decimalText(value.quantity),
          records: value.records.size,
        })),
    }));
}

export function buildConsumptionStats(
  raw: ConsumptionStatsRawData,
  input: ConsumptionStatsInput,
  includeMoney: boolean,
): ConsumptionStatsResult {
  const merchantAliases = aliasMap(raw, "merchant"),
    foodAliases = aliasMap(raw, "food");
  const scopeFilter = new Set(input.scopes ?? []),
    categoryFilter = new Set(input.categories ?? []);
  const localDate = localDateReader(input.time_zone);
  const inWindow = (on: string) => on >= input.from_on && on < input.to_on_exclusive;
  const monthly = new Map(
    months(input.from_on, input.to_on_exclusive).map((month) => [
      month,
      { orders: 0, meals: 0, money: new Map<string, { gross: bigint; refund: bigint }>() },
    ]),
  );
  const time = new Map(
    ["morning", "lunch", "afternoon", "dinner", "late_night", "unknown"].map((key) => [
      key,
      { orders: 0, meals: 0 },
    ]),
  );
  const merchants = new Map<string, MerchantGroup>();
  const itemGroups = new Map<string, ItemGroup>();
  const unknownItems = new Map<string, number>(),
    unknownMerchants = new Map<string, number>();
  const coverage = {
    orders: 0,
    merchant_known: 0,
    scope_explicit: 0,
    scope_derived: 0,
    scope_unknown: 0,
    payment_known: 0,
    timestamp_known: 0,
    meal_linked_orders: 0,
    item_lines: 0,
    included_item_lines: 0,
    excluded_service_lines: 0,
    excluded_folded_lines: 0,
    folded_orders: 0,
    supplemented_orders: 0,
    complete_item_orders: 0,
    item_category_explicit: 0,
    item_category_derived: 0,
    item_category_unknown: 0,
    money_authorized: includeMoney,
  };
  const groupFor = (rawName: string, classification: ReturnType<typeof classifyItem>) => {
    const name = canonical(rawName, foodAliases);
    const key = name.value.toLowerCase();
    const group: ItemGroup = itemGroups.get(key) ?? {
      canonical_name: name.value,
      rawNames: new Set(),
      methods: new Set(),
      category: classification.category,
      source: classification.source,
      orders: new Set(),
      meals: new Set(),
      line: new Map(),
      quantities: new Map(),
    };
    if (sourcePriority(classification.source) > sourcePriority(group.source)) {
      group.category = classification.category;
      group.source = classification.source;
    }
    group.rawNames.add(rawName);
    name.methods.forEach((method) => group.methods.add(method));
    itemGroups.set(key, group);
    return group;
  };

  // Category applies independently to bought and eaten items. A linked purchase can
  // establish the scope of a meal even if its receipt does not list the food.
  const scopedRecords = new Set<string>();
  const selected = [];
  for (const purchase of uniqueById(raw.purchases)) {
    const local = localDate(purchase);
    if (!inWindow(local.on)) continue;
    const { products, scope, services, folded } = classifyPurchase(purchase);
    const matchesScope = !scopeFilter.size || scopeFilter.has(scope.scope);
    if (scopeFilter.size && matchesScope) scopedRecords.add(purchase.record_id);
    const expense = includeMoney ? expenseFor(purchase) : null;
    coverage.orders++;
    if (purchase.merchant) coverage.merchant_known++;
    if (scope.source === "explicit") coverage.scope_explicit++;
    else if (scope.source === "unknown") {
      coverage.scope_unknown++;
      if (purchase.merchant)
        unknownMerchants.set(purchase.merchant, (unknownMerchants.get(purchase.merchant) ?? 0) + 1);
    } else coverage.scope_derived++;
    if (expense) coverage.payment_known++;
    if (purchase.occurred_at) coverage.timestamp_known++;
    if (purchase.meal_ids.length) coverage.meal_linked_orders++;
    if (purchase.item_detail_state === "folded") coverage.folded_orders++;
    else if (purchase.item_detail_state === "supplemented") coverage.supplemented_orders++;
    else coverage.complete_item_orders++;
    coverage.item_lines += purchase.items.length;
    coverage.excluded_folded_lines += folded;
    coverage.excluded_service_lines += services;
    let matchesCategory = !categoryFilter.size;
    for (const { item, classification } of products) {
      if (classification.source === "explicit") coverage.item_category_explicit++;
      else if (classification.source === "rule") coverage.item_category_derived++;
      else {
        coverage.item_category_unknown++;
        unknownItems.set(item.raw_name, (unknownItems.get(item.raw_name) ?? 0) + 1);
      }
      if (!matchesScope || (categoryFilter.size && !categoryFilter.has(classification.category))) continue;
      matchesCategory = true;
      coverage.included_item_lines++;
      const group = groupFor(item.raw_name, classification);
      group.orders.add(purchase.id);
      if (includeMoney && item.line_amount)
        group.line.set(
          purchase.currency,
          (group.line.get(purchase.currency) ?? 0n) + decimal(item.line_amount),
        );
      addQuantity(group, "purchased", purchase.id, item);
    }
    if (matchesScope && matchesCategory) selected.push({ purchase, local, scope, expense });
  }

  const candidateMeals = new Map<string, ReturnType<typeof localDate>>();
  for (const meal of uniqueById(raw.meals)) {
    const local = localDate(meal);
    if (!inWindow(local.on)) continue;
    if (
      scopeFilter.size &&
      !(meal.linked_record_ids.length
        ? meal.linked_record_ids.some((id) => scopedRecords.has(id))
        : scopeFilter.has("unknown"))
    )
      continue;
    candidateMeals.set(meal.id, local);
  }
  const matchingMeals = new Set<string>();
  for (const intake of uniqueById(raw.intakes)) {
    if (!candidateMeals.has(intake.meal_id)) continue;
    const fraction = intake.consumed_fraction === null ? 1_000_000n : decimal(intake.consumed_fraction);
    if (fraction === 0n) continue;
    const classification = classifyItem(intake.name, null);
    if (categoryFilter.size && !categoryFilter.has(classification.category)) continue;
    matchingMeals.add(intake.meal_id);
    const group = groupFor(intake.name, classification);
    group.meals.add(intake.meal_id);
    addQuantity(group, "consumed", intake.meal_id, intake, fraction);
  }
  const eligible = categoryFilter.size ? matchingMeals : candidateMeals;
  for (const [id, local] of candidateMeals) {
    if (!eligible.has(id)) continue;
    monthly.get(local.on.slice(0, 7))!.meals++;
    time.get(bucket(local.hour))!.meals++;
  }

  const requestedMerchant = input.merchant?.toLowerCase();
  const matches = [];
  for (const row of selected) {
    const { purchase, local, scope, expense } = row;
    const month = monthly.get(local.on.slice(0, 7))!;
    month.orders++;
    time.get(bucket(local.hour))!.orders++;
    const gross = decimal(expense?.amount),
      refund = expense ? refundFor(purchase, expense.currency) : 0n;
    if (expense) addMoney(month.money, expense.currency, gross, refund);
    if (!purchase.merchant) continue;
    const name = canonical(purchase.merchant, merchantAliases);
    const merchant = name.value.toLowerCase();
    if (merchant === requestedMerchant) matches.push(row);
    const key = `${merchant}\u0000${scope.scope}`;
    const group: MerchantGroup = merchants.get(key) ?? {
      canonical_name: name.value,
      rawNames: new Set(),
      methods: new Set(),
      scope: scope.scope,
      source: scope.source,
      orders: 0,
      meals: new Set(),
      money: new Map(),
    };
    group.rawNames.add(purchase.merchant);
    name.methods.forEach((method) => group.methods.add(method));
    group.orders++;
    for (const id of purchase.meal_ids) if (eligible.has(id)) group.meals.add(id);
    if (sourcePriority(scope.source) > sourcePriority(group.source)) group.source = scope.source;
    if (expense) addMoney(group.money, expense.currency, gross, refund);
    merchants.set(key, group);
  }
  const matchedOrders =
    requestedMerchant === undefined
      ? undefined
      : matches.sort(
          (left, right) =>
            right.local.on.localeCompare(left.local.on) || right.purchase.id.localeCompare(left.purchase.id),
        );
  const offset = input.order_offset ?? 0;
  const orderPage = matchedOrders && {
    items: matchedOrders.slice(offset, offset + 50).map((row) => {
      const { expense } = row;
      return {
        record_id: row.purchase.record_id,
        title: row.purchase.merchant ?? "订单",
        occurred_on: row.local.on,
        currency: expense?.currency ?? null,
        amount: expense?.amount ?? null,
      };
    }),
    next_offset: matchedOrders.length > offset + 50 ? offset + 50 : null,
    total: matchedOrders.length,
  };
  const result = {
    algorithm_version: "consumption-stats-v1" as const,
    ...(orderPage ? { order_page: orderPage } : {}),
    window: {
      from_on: input.from_on,
      to_on_exclusive: input.to_on_exclusive,
      time_zone: input.time_zone,
      refund_attribution: "original_purchase_month" as const,
    },
    applied_filters: {
      scopes: input.scopes ?? [],
      categories: input.categories ?? [],
      merchant_rank_by: input.merchant_rank_by,
      item_rank_by: input.item_rank_by,
      currency: input.currency ?? null,
      limit: input.limit,
    },
    monthly: [...monthly.entries()].map(([month, value]) => ({
      month,
      orders: value.orders,
      confirmed_meals: value.meals,
      spend: moneyRows(value.money),
    })),
    merchants: rankMerchants(merchants, input),
    items: rankItems(itemGroups, input),
    time_distribution: [...time.entries()].map(([key, value]) => ({
      bucket: key as ReturnType<typeof bucket>,
      orders: value.orders,
      confirmed_meals: value.meals,
    })),
    coverage,
    unknowns: {
      merchants: [...unknownMerchants.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, input.limit)
        .map(([name, orders]) => ({ name, orders })),
      items: [...unknownItems.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, input.limit)
        .map(([name, occurrences]) => ({ name, occurrences })),
    },
    as_of: raw.asOf,
  };
  return consumptionStatsResultSchema.parse(result);
}
