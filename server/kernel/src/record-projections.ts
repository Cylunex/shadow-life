import {
  healthDailyResultSchema,
  healthRecordResultSchema,
  lifeConsumptionRecordResultSchema,
  lifeMealRecordResultSchema,
  travelTripResultSchema,
} from "@shadow/contracts";

type Row = Record<string, unknown>;
function asRow(value: unknown): Row {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Row) : {};
}
function rows(value: unknown, project: (row: Row) => Row): Row[] {
  return Array.isArray(value) ? value.map((item) => project(asRow(item))) : [];
}
function decimal(value: unknown) {
  return value == null ? null : String(value);
}

// Project only public fields. Leave nested JSON for the final schema validation,
// without serializing entire records (including device samples and trip history).
function projection(schema: { shape: object }, timestamps: readonly string[] = []) {
  const fields = Object.keys(schema.shape);
  return (raw: unknown): Row => {
    const row = asRow(raw),
      result: Row = {};
    for (const key of fields) {
      if (!Object.hasOwn(row, key)) continue;
      const value = row[key];
      if (value === undefined) continue;
      result[key] =
        value instanceof Date
          ? value.toJSON()
          : value !== null && timestamps.includes(key)
            ? new Date(String(value)).toISOString()
            : value;
    }
    return result;
  };
}

const meal = lifeMealRecordResultSchema.shape,
  consumption = lifeConsumptionRecordResultSchema.shape;
const mealRecord = projection(lifeMealRecordResultSchema, ["occurred_at"]);
const consumptionRecord = projection(lifeConsumptionRecordResultSchema, ["occurred_at"]);
const intake = projection(meal.items.unwrap().element);
const payment = projection(meal.payments.unwrap().element, ["occurred_at"]);
const source = projection(meal.sources.unwrap().element, ["captured_at"]);
const purchase = projection(consumption.purchase.unwrap().unwrap(), ["occurred_at"]);
const purchaseItem = projection(consumption.purchase_items.unwrap().element);
const linkedMeal = projection(consumption.meals.unwrap().element);

export function lifeRecordWire(raw: unknown) {
  const isMeal = Object.hasOwn(asRow(raw), "meal_id");
  const result = isMeal ? mealRecord(raw) : consumptionRecord(raw);
  result.kind = isMeal ? "meal" : "record";
  if (result.sources !== undefined) result.sources = rows(result.sources, source);
  if (isMeal) {
    if (result.state === "deleted") result.state = "voided";
    if (result.items !== undefined) result.items = rows(result.items, intake);
    if (result.payments !== undefined) result.payments = rows(result.payments, payment);
  } else {
    if (result.purchase != null) result.purchase = purchase(result.purchase);
    if (result.purchase_items !== undefined)
      result.purchase_items = rows(result.purchase_items, purchaseItem);
    if (result.money_entry != null) result.money_entry = payment(result.money_entry);
    if (result.meals !== undefined)
      result.meals = rows(result.meals, (row) => ({
        ...linkedMeal(row),
        items: rows(row.items, intake),
      }));
  }
  return result;
}

export const healthDailyWire = projection(healthDailyResultSchema, ["updated_at"]);
const factTimes = [
  "occurred_at",
  "started_at",
  "ended_at",
  "created_at",
  "steps_started_at",
  "steps_ended_at",
];
const healthFacts = new Map<string, (raw: unknown) => Row>(
  healthRecordResultSchema.options.map(({ shape }) => [shape.kind.value, projection(shape.fact, factTimes)]),
);
const rawRecord = projection(healthRecordResultSchema.options[0].shape.raw.unwrap());

export function healthRecordWire(raw: unknown) {
  const value = asRow(raw),
    kind = String(value.kind);
  const fact = healthFacts.get(kind)?.(value.fact) ?? {};
  if (kind === "observation")
    fact.related_observations = rows(
      fact.related_observations,
      ({ id, metric_key, value, unit, original_field, autofilled }) => ({
        id,
        metric_key,
        value,
        unit,
        original_field,
        autofilled,
      }),
    );
  if (kind === "workout_session") {
    fact.distance_km = decimal(fact.distance_km);
    fact.calories_kcal = decimal(fact.calories_kcal);
  }
  const provenance = value.source === null ? null : source(value.source);
  if (provenance) delete provenance.role;
  return { kind, fact, source: provenance, raw: value.raw === null ? null : rawRecord(value.raw) };
}

const travel = travelTripResultSchema.shape;
const trip = projection(travel.trip);
const reservation = projection(travel.reservations.element);
const segment = projection(travel.segments.element);
const visit = projection(travel.visits.element);
const dayPlan = projection(travel.day_plans.element);
const member = projection(travel.members.element);
const version = projection(travel.plan_versions.element);
const run = projection(travel.my_runs.element);
const outcome = projection(travel.my_runs.element.shape.outcomes.element);
const revision = projection(travel.revisions.element);

export function travelTripWire(raw: unknown) {
  const value = asRow(raw);
  return {
    trip: trip(value.trip),
    reservations: rows(value.reservations, reservation),
    segments: rows(value.segments, (row) => ({ ...segment(row), distance_km: decimal(row.distance_km) })),
    visits: rows(value.visits, (row) => ({
      ...visit(row),
      latitude: decimal(row.latitude),
      longitude: decimal(row.longitude),
    })),
    day_plans: rows(value.day_plans, dayPlan),
    members: rows(value.members, (row) => ({ ...member(row), member_id: row.subject_id })),
    plan_versions: rows(value.plan_versions, version),
    my_runs: rows(value.my_runs, (row) => ({ ...run(row), outcomes: rows(row.outcomes, outcome) })),
    revisions: rows(value.revisions, (row) => ({ ...revision(row), snapshot: trip(row.snapshot) })),
    as_of: value.as_of instanceof Date ? value.as_of.toJSON() : value.as_of,
  };
}
