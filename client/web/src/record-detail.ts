import type { WriteCapabilityName } from "@shadow/contracts";
import type { DashboardDomain, TimelineItem } from "./dashboard.js";
import { formatMoneyAmount } from "./money-display.js";
import { formatHealthReading } from "./health-display.js";

export interface RecordSelection {
  domain: DashboardDomain;
  kind: string;
  id: string;
  recordId?: string;
  sourceRevision?: number;
}
export interface DetailCommand {
  capability: WriteCapabilityName;
  input: unknown;
}
export interface EditableRecordFields {
  occurredOn: string;
  timeZone: string;
  note: string;
  mealType: "breakfast" | "lunch" | "dinner" | "snack" | "other";
  amount: string;
  currency: string;
  counterparty: string;
  category: string;
  paymentMethod: string;
  healthMetric:
    | "weight"
    | "body_fat"
    | "heart_rate"
    | "blood_pressure_systolic"
    | "blood_pressure_diastolic"
    | "temperature"
    | "sleep_duration"
    | "steps"
    | "custom";
  healthValue: string;
  healthUnit: string;
  healthLabel: string;
  reason: string;
}

export function selectionFromLocation(search: string): RecordSelection | undefined {
  const query = new URLSearchParams(search),
    domain = query.get("domain"),
    id = query.get("id"),
    kind = query.get("kind");
  if (!isDomain(domain) || !id || !kind) return undefined;
  return {
    domain,
    kind,
    id,
    ...(query.get("record_id") ? { recordId: query.get("record_id")! } : {}),
    ...(Number.isInteger(Number(query.get("source_revision"))) && Number(query.get("source_revision")) > 0
      ? { sourceRevision: Number(query.get("source_revision")) }
      : {}),
  };
}
export function selectionHref(item: Pick<TimelineItem, "domain" | "kind" | "id" | "record_id">): string {
  const query = new URLSearchParams({
    tab: "record",
    section: "timeline",
    domain: item.domain,
    kind: item.kind,
    id: item.id,
  });
  if (item.record_id) query.set("record_id", item.record_id);
  return `?${query.toString()}`;
}
export function detailEndpoint(selection: RecordSelection): string | undefined {
  if (selection.domain === "meals" || selection.domain === "money")
    return `/api/life/records/${encodeURIComponent(selection.recordId ?? selection.id)}`;
  if (selection.domain === "health") return `/api/health/records/${encodeURIComponent(selection.id)}`;
  if (selection.domain === "travel" && selection.kind === "visit" && !selection.recordId)
    return `/api/travel/visits/${encodeURIComponent(selection.id)}`;
  if (selection.domain === "travel" && (selection.kind === "trip" || selection.recordId))
    return `/api/travel/trips/${encodeURIComponent(selection.recordId ?? selection.id)}`;
  if (selection.domain === "library" && selection.kind === "activity_capture")
    return `/api/life/activities/${encodeURIComponent(selection.id)}`;
  if (selection.domain === "library") return `/api/library/items/${encodeURIComponent(selection.id)}`;
  return undefined;
}
export async function loadRecordDetail(
  fetcher: typeof fetch,
  headers: HeadersInit,
  selection: RecordSelection,
  signal: AbortSignal | null = null,
): Promise<Record<string, unknown>> {
  const endpoint = detailEndpoint(selection);
  if (!endpoint) throw new Error("该类型的完整详情尚未开放；列表仍保留其真实时间与标识。");
  const response = await fetcher(endpoint, { headers, signal, cache: "no-store" });
  if (!response.ok)
    throw new Error(
      response.status === 404
        ? "记录不存在或当前账号不可见。"
        : response.status === 401
          ? "登录已失效，请重新登录。"
          : `读取详情失败（HTTP ${response.status}）`,
    );
  const value = (await response.json()) as Record<string, unknown>;
  if (selection.domain === "library" && selection.kind === "activity_capture" && value.id !== selection.id)
    throw new Error("来源已经变化，请重新打开。");
  return value;
}
export function initialEditableFields(detail: Record<string, unknown>): EditableRecordFields {
  const meal = mealValue(detail),
    entry = objectValue(detail.money_entry),
    fact = objectValue(detail.fact),
    currency = stringValue(entry.currency) || "CNY";
  return {
    occurredOn: stringValue(
      Object.keys(entry).length
        ? (entry.occurred_on ?? detail.occurred_on)
        : (fact.occurred_on ?? detail.occurred_on ?? meal.occurred_on),
    ),
    timeZone: stringValue(
      Object.keys(entry).length
        ? (entry.time_zone ?? detail.time_zone)
        : (fact.time_zone ?? detail.time_zone ?? meal.time_zone),
    ),
    note: stringValue(
      Object.keys(entry).length
        ? (entry.note ?? (detail.purchase ? undefined : detail.note))
        : (fact.note ?? detail.note ?? meal.note),
    ),
    mealType: mealTypeValue(meal.meal_type),
    amount: formatMoneyAmount(entry.amount, currency, entry.source_scale),
    currency,
    counterparty: stringValue(entry.counterparty),
    category: stringValue(entry.category),
    paymentMethod: stringValue(entry.payment_method),
    healthMetric: healthMetricValue(fact.metric),
    healthValue: stringValue(fact.value),
    healthUnit: stringValue(fact.unit),
    healthLabel: stringValue(fact.label),
    reason: "在记录详情中核对并修正",
  };
}
export function correctionCommand(
  detail: Record<string, unknown>,
  fields: EditableRecordFields,
): DetailCommand {
  const fact = objectValue(detail.fact);
  if (detail.kind === "measurement" && detail.raw === null && stringValue(fact.id))
    return {
      capability: "health.correct_measurement",
      input: {
        measurement_id: stringValue(fact.id),
        expected_revision: numberValue(fact.revision),
        metric: fields.healthMetric,
        value: fields.healthValue.trim(),
        unit: fields.healthUnit.trim(),
        ...(fields.healthLabel.trim() ? { label: fields.healthLabel.trim() } : {}),
        occurred_on: fields.occurredOn,
        time_zone: fields.timeZone,
        ...(fields.note.trim() ? { note: fields.note.trim() } : {}),
        reason: fields.reason.trim(),
      },
    };
  const meal = mealValue(detail),
    mealId = stringValue(detail.meal_id ?? meal.meal_id ?? meal.id);
  if (mealId && !detail.money_entry && !detail.record_id)
    return {
      capability: "life.correct_meal",
      input: {
        meal_id: mealId,
        expected_revision: numberValue(meal.revision ?? detail.revision),
        occurred_on: fields.occurredOn,
        time_zone: fields.timeZone,
        meal_type: fields.mealType,
        ...(fields.note.trim() ? { note: fields.note.trim() } : {}),
        reason: fields.reason.trim(),
      },
    };
  const recordId = stringValue(detail.record_id),
    entry = objectValue(detail.money_entry);
  if (recordId && Object.keys(entry).length)
    return {
      capability: "money.correct_entry",
      input: {
        record_id: recordId,
        expected_revision: numberValue(detail.revision),
        amount: fields.amount.trim(),
        currency: fields.currency.trim().toUpperCase(),
        occurred_on: fields.occurredOn,
        time_zone: fields.timeZone,
        ...(fields.category.trim() ? { category: fields.category.trim() } : {}),
        ...(fields.counterparty.trim() ? { counterparty: fields.counterparty.trim() } : {}),
        ...(fields.paymentMethod ? { payment_method: fields.paymentMethod } : {}),
        ...(fields.note.trim() ? { note: fields.note.trim() } : {}),
        ...moneyClearFields(detail, fields),
        reason: fields.reason.trim(),
      },
    };
  throw new Error("该详情当前没有可修正的事实。");
}
export function detailEditKind(detail: Record<string, unknown>): "health" | "money" | "meal" | undefined {
  if (detail.kind === "measurement" && detail.raw === null && stringValue(objectValue(detail.fact).id))
    return "health";
  const meal = mealValue(detail),
    mealId = stringValue(detail.meal_id ?? meal.meal_id ?? meal.id);
  if (mealId && !detail.money_entry && !detail.record_id) return "meal";
  if (detail.record_id && detail.money_entry) return "money";
  return undefined;
}
export function canCorrectDetail(
  detail: Record<string, unknown>,
  capabilities: ReadonlySet<string>,
): boolean {
  const kind = detailEditKind(detail);
  return kind === "health"
    ? capabilities.has("health.correct_measurement")
    : kind === "meal"
      ? capabilities.has("life.correct_meal")
      : kind === "money"
        ? capabilities.has("money.correct_entry")
        : false;
}

function isDomain(value: string | null): value is DashboardDomain {
  return (
    value === "meals" || value === "money" || value === "health" || value === "travel" || value === "library"
  );
}
function objectValue(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
function mealValue(detail: Record<string, unknown>): Record<string, unknown> {
  if (detail.meal_id) return detail;
  const meals = Array.isArray(detail.meals) ? detail.meals : [];
  return objectValue(meals[0]);
}
function stringValue(value: unknown): string {
  return typeof value === "string" ? value : "";
}
function numberValue(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1)
    throw new Error("详情缺少可用修订版本，请重新加载。");
  return value;
}
function mealTypeValue(value: unknown): EditableRecordFields["mealType"] {
  return value === "breakfast" ||
    value === "lunch" ||
    value === "dinner" ||
    value === "snack" ||
    value === "other"
    ? value
    : "other";
}
function healthMetricValue(value: unknown): EditableRecordFields["healthMetric"] {
  return value === "weight" ||
    value === "body_fat" ||
    value === "heart_rate" ||
    value === "blood_pressure_systolic" ||
    value === "blood_pressure_diastolic" ||
    value === "temperature" ||
    value === "sleep_duration" ||
    value === "steps" ||
    value === "custom"
    ? value
    : "custom";
}

export interface RecordRelation {
  title: string;
  supporting: string;
  href: string;
}
export function recordRelations(detail: Record<string, unknown>): RecordRelation[] {
  const rows = (value: unknown) => (Array.isArray(value) ? value.map(objectValue) : []);
  const href = (domain: DashboardDomain, kind: string, id: string) =>
    `?${new URLSearchParams({ tab: "record", section: "timeline", domain, kind, id })}`;
  const result: RecordRelation[] = [];
  for (const row of rows(detail.payments)) {
    const id = stringValue(row.record_id ?? row.id);
    if (id)
      result.push({
        title: `付款 · ${stringValue(row.counterparty ?? row.category) || "交易"}`,
        supporting: `${formatMoneyAmount(row.amount, row.currency, row.source_scale)} ${stringValue(row.currency)}`,
        href: href("money", "money_entry", id),
      });
  }
  for (const row of rows(detail.meals)) {
    const id = stringValue(row.id);
    if (id)
      result.push({
        title: `餐次 · ${
          rows(row.items)
            .map((item) => stringValue(item.name))
            .join("、") || "饮食记录"
        }`,
        supporting: stringValue(row.occurred_on),
        href: href("meals", "meal", id),
      });
  }
  for (const row of rows(detail.related_records)) {
    if (isDomain(stringValue(row.domain)) && row.id)
      result.push({
        title: stringValue(row.title),
        supporting: stringValue(row.supporting),
        href: href(row.domain as DashboardDomain, stringValue(row.kind), stringValue(row.id)),
      });
  }
  for (const row of rows(objectValue(detail.fact).related_observations)) {
    if (row.id && row.id !== objectValue(detail.fact).id)
      result.push({
        title:
          (
            {
              weight: "体重",
              body_fat: "体脂率",
              muscle_mass: "肌肉量",
              body_water: "体水分",
              bmi: "BMI",
            } as Record<string, string>
          )[stringValue(row.metric_key)] ?? stringValue(row.metric_key),
        supporting: `${formatHealthReading(row.value, row.metric_key)} ${stringValue(row.unit)}`,
        href: href("health", "observation", stringValue(row.id)),
      });
  }
  for (const row of rows(detail.reservations)) {
    if (row.fare_entry_id)
      result.push({
        title: `预订付款 · ${stringValue(row.title)}`,
        supporting: "查看关联交易",
        href: href("money", "money_entry", stringValue(row.fare_entry_id)),
      });
  }
  return [...new Map(result.map((item) => [item.href, item])).values()];
}
export function recordTitle(detail: Record<string, unknown>, selection: RecordSelection): string {
  const fact = objectValue(detail.fact),
    entry = objectValue(detail.money_entry),
    trip = objectValue(detail.trip),
    item = objectValue(detail.item),
    purchase = objectValue(detail.purchase);
  const metric: Record<string, string> = {
    weight: "体重",
    body_fat: "体脂率",
    heart_rate: "心率",
    blood_pressure_systolic: "收缩压",
    blood_pressure_diastolic: "舒张压",
    steps: "步数",
    sleep_duration: "睡眠时长",
    workout_session: "训练",
    sleep_session: "睡眠",
    daily_activity: "每日活动",
    daily_wellbeing: "每日感受",
    habit_log: "习惯",
  };
  const purchaseTitle = Array.isArray(detail.purchase_items)
    ? detail.purchase_items
        .slice(0, 3)
        .map((row) => stringValue(objectValue(row).raw_name))
        .filter(Boolean)
        .join("、")
    : "";
  return (
    purchaseTitle ||
    stringValue(
      detail.place_name ?? trip.title ?? item.title ?? entry.counterparty ?? purchase.merchant ?? fact.label,
    ) ||
    metric[stringValue(fact.metric ?? fact.metric_key ?? detail.kind)] ||
    (selection.domain === "meals"
      ? (Array.isArray(detail.items)
          ? detail.items
              .slice(0, 3)
              .map((row) => stringValue(objectValue(row).name))
              .filter(Boolean)
              .join("、")
          : "") || "饮食详情"
      : selection.domain === "money"
        ? "收支详情"
        : "记录详情")
  );
}

function moneyClearFields(
  detail: Record<string, unknown>,
  fields: EditableRecordFields,
): { clear_fields?: string[] } {
  const original = initialEditableFields(detail);
  const editable = [
    ["category", "category"],
    ["counterparty", "counterparty"],
    ["payment_method", "paymentMethod"],
    ["note", "note"],
  ] as const;
  const clear_fields = editable
    .filter(([, key]) => original[key].trim() && !fields[key].trim())
    .map(([field]) => field);
  return clear_fields.length ? { clear_fields } : {};
}
