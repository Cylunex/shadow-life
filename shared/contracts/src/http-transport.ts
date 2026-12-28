import { z } from "zod";
import { capabilityRegistry, type CapabilityName } from "./registry.js";

export type CapabilityHttpRequest = { method: "GET" | "POST"; url: string; body?: string };
type ReadRoute = (input: any) => Omit<CapabilityHttpRequest, "url"> & { path: string };
const search = (values: Record<string, unknown>): string => {
  const result = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined || value === null || (value === "" && key !== "category")) continue;
    result.set(key, Array.isArray(value) ? value.join(",") : String(value));
  }
  const encoded = result.toString();
  return encoded ? `?${encoded}` : "";
};
const get = (path: string): ReturnType<ReadRoute> => ({ method: "GET", path });
const post = (path: string, input: unknown): ReturnType<ReadRoute> => ({
  method: "POST",
  path,
  body: JSON.stringify(input),
});

export const queryTransportRegistry: Readonly<Record<string, ReadRoute>> = {
  "agent.context": (input) => post("/api/agent/context", input),
  ...Object.fromEntries(
    ["intentions", "workspace", "objects", "tasks", "learning", "changes", "export"].map((name) => [
      `agent.${name}`,
      (input: unknown) => post(`/api/agent/foundation/${name}`, input),
    ]),
  ),
  "agent.discover": (input) => get(`/api/agent/discover${search(input)}`),
  "agent.glossary": (input) => get(`/api/agent/glossary${search(input)}`),
  "agent.scenarios": (input) => get(`/api/agent/scenarios${search(input)}`),
  "agent.catalog": (input) => get(`/api/agent/catalog${search(input)}`),
  ...Object.fromEntries(
    ["insights", "policy", "search", "export", "moments", "takeout"].map((view) => [
      `life.capture_${view}`,
      (input: unknown) => get(`/api/life/capture/${view}${search(input as Record<string, unknown>)}`),
    ]),
  ),
  "life.activity_source": (input) => get(`/api/life/activities/${encodeURIComponent(input.id)}`),
  "life.capture_record": (input) =>
    get(`/api/life/capture-records/${encodeURIComponent(input.kind)}/${encodeURIComponent(input.id)}`),
  "life.capture_workspace": (input) => get(`/api/life/capture-workspace${search(input)}`),
  "life.activity_order": (input) => get(`/api/life/activities/${encodeURIComponent(input.id)}/order`),
  "life.activities": (input) => get(`/api/life/activities${search(input)}`),
  "life.today": (input) =>
    get(
      `/api/today${search({ date: input.date, time_zone: input.time_zone, domains: input.domains, due_offset: input.due_offset })}`,
    ),
  "life.daily_record_check": (input) => post("/api/life/daily-record-check", input),
  "life.timeline": (input) =>
    get(
      `/api/timeline${search({ time_zone: input.time_zone, domains: input.domains, limit: input.limit, cursor: input.cursor, view: input.view, exclude_captures: input.exclude_captures })}`,
    ),
  "life.day": (input) =>
    get(
      `/api/life/day${search({ date: input.date, domain: input.domain, view: input.view, include_month: input.include_month, time_zone: input.time_zone, limit: input.limit, cursor: input.cursor })}`,
    ),
  "life.memories": (input) =>
    get(
      `/api/life/memories${search({ date: input.date, domain: input.domain, view: input.view, time_zone: input.time_zone })}`,
    ),
  "life.search": (input) =>
    get(
      `/api/search${search({ q: input.q, view: input.view, types: input.types, from_on: input.from_on, to_on_exclusive: input.to_on_exclusive, limit: input.limit, cursor: input.cursor })}`,
    ),
  "life.consumption_stats": (input) =>
    get(
      `/api/life/consumption-stats${search({ from_on: input.from_on, to_on_exclusive: input.to_on_exclusive, time_zone: input.time_zone, scopes: input.scopes, categories: input.categories, merchant_rank_by: input.merchant_rank_by, item_rank_by: input.item_rank_by, currency: input.currency, limit: input.limit })}`,
    ),
  "life.list_meals": (input) =>
    get(
      `/api/meals${search({ occurred_on: input.occurred_on, limit: input.limit, cursor: input.cursor, with_evidence: input.with_evidence })}`,
    ),
  "life.food_catalog": (input) => get(`/api/life/foods${search({ q: input.query, limit: input.limit })}`),
  "money.summarize": (input) => get(`/api/money/summary${search({ period: input.period })}`),
  "money.records": (input) =>
    get(
      `/api/money${search({ q: input.query, period: input.period, currency: input.currency, entry_type: input.entry_type, on: input.on, category: input.category, limit: input.limit, cursor: input.cursor })}`,
    ),
  "health.records": (input) =>
    get(
      `/api/health${search({ id: input.id, q: input.query, item_types: input.item_types, limit: input.limit, cursor: input.cursor })}`,
    ),
  "travel.records": (input) =>
    get(`/api/travel${search({ q: input.query, limit: input.limit, cursor: input.cursor })}`),
  "library.records": (input) =>
    get(
      `/api/library${search({ q: input.query, item_types: input.item_types, reading_status: input.reading_status, tag: input.tag, document_kind: input.document_kind, document_from: input.document_from, document_to: input.document_to, limit: input.limit, cursor: input.cursor })}`,
    ),
  "health.get_record": (input) => get(`/api/health/records/${encodeURIComponent(input.id)}`),
  "health.release_history": (input) =>
    get(`/api/health/releases${search({ from: input.from, to: input.to, limit: input.limit })}`),
  "health.morning_window": (input) => get(`/api/health/morning-window${search(input)}`),
  "life.kitchen_day": (input) => get(`/api/life/kitchen-day${search(input)}`),
  "life.stock_recipes": (input) => get(`/api/life/stock-recipes${search(input)}`),
  "life.purchase_prices": (input) => get(`/api/life/purchase-prices${search(input)}`),
  "life.amount_evidence": (input) => get(`/api/life/amount-evidence${search(input)}`),
  "life.interval_events": (input) => get(`/api/life/interval-events${search(input)}`),
  "life.dish_preferences": (input) => get(`/api/life/dish-preferences${search(input)}`),
  "travel.destinations": (input) => get(`/api/travel/destinations${search(input)}`),
  "health.route_comparison": (input) => get(`/api/health/route-comparison${search(input)}`),
  "health.evening_sleep": (input) => get(`/api/health/evening-sleep${search(input)}`),
  "library.saved_filters": (input) => get(`/api/library/saved-filters${search(input)}`),
  "travel.diary": (input) => get(`/api/travel/diary${search(input)}`),
  "life.merchant_menu": (input) => get(`/api/life/merchant-menu${search(input)}`),
  "money.return_cases": (input) => get(`/api/money/return-cases${search(input)}`),
  "money.consumption_sources": (input) => get(`/api/money/consumption-sources${search(input)}`),
  "travel.rail_ticket": (input) => get(`/api/travel/rail-ticket${search(input)}`),
  "life.containers": (input) => get(`/api/life/containers${search(input)}`),
  "health.lab_results": (input) => get(`/api/health/lab-results${search(input)}`),
  "health.episodes": (input) => get(`/api/health/episodes${search(input)}`),
  "life.clips": (input) => get(`/api/life/clips${search(input)}`),
  "life.offline_day": (input) => get(`/api/life/offline-day${search(input)}`),
  "money.reconcile_expenses": (input) => get(`/api/money/reconcile-expenses${search(input)}`),
  "travel.connections": (input) => get(`/api/travel/connections${search(input)}`),
  "health.exercise_history": (input) => get(`/api/health/exercise-history${search(input)}`),
  "health.workout_progression": (input) =>
    get(`/api/health/workout-progression${search({ plan_id: input.plan_id })}`),
  "health.trend": (input) =>
    get(
      `/api/health/trend${search({ metric_key: input.metric_key, from: input.from, to: input.to, limit: input.limit })}`,
    ),
  "health.sources": () => get("/api/health/sources"),
  "life.get_record": (input) =>
    get(`/api/life/records/${encodeURIComponent(input.id)}${search({ sections: input.sections })}`),
  "money.spending_intents": (input) => get(`/api/money/spending-intents${search(input)}`),
  "money.use_cycles": (input) => get(`/api/money/use-cycles${search(input)}`),
  "life.daily_attention": (input) => get(`/api/life/daily-attention${search(input)}`),
  "money.service_cards": (input) => get(`/api/money/service-cards${search(input)}`),
  "money.planning_record": (input) =>
    get(`/api/money/planning-records/${encodeURIComponent(input.kind)}/${encodeURIComponent(input.id)}`),
  "money.planning": (input) => get(`/api/money/planning${search({ period: input.period })}`),
  "money.import_history": (input) => get(`/api/money/imports${search(input)}`),
  "money.import_file_status": (input) => get(`/api/money/import-files/${encodeURIComponent(input.file_id)}`),
  "money.import_rules": (input) =>
    get(`/api/money/import-rules?match_value=${encodeURIComponent(input.match_value)}`),
  "money.import_review": (input) => get(`/api/money/imports/${encodeURIComponent(input.batch_id)}`),
  "money.import_month": (input) => get(`/api/money/import-month${search({ period: input.period })}`),
  "life.meal_diet_review": (input) => get(`/api/life/meals/${encodeURIComponent(input.meal_id)}/diet-review`),
  "life.diet_review": (input) => get(`/api/life/diet-review${search(input)}`),
  "life.wellness_review": (input) => get(`/api/life/wellness-review${search(input)}`),
  "health.daily": (input) => get(`/api/health/daily/${encodeURIComponent(input.date)}`),
  "health.sleep_insights": (input) =>
    get(`/api/health/sleep-insights${search({ to: input.to, days: input.days })}`),
  "travel.get_visit": (input) => get(`/api/travel/visits/${encodeURIComponent(input.id)}`),
  "travel.get_trip": (input) => get(`/api/travel/trips/${encodeURIComponent(input.id)}`),
  "travel.workspace": (input) => get(`/api/travel/workspace${search({ trip_id: input.trip_id })}`),
  "travel.export": (input) =>
    get(`/api/travel/trips/${encodeURIComponent(input.trip_id)}/export${search({ format: input.format })}`),
  "travel.preview_portable": (input) => post("/api/travel/portable/preview", input),
  "library.get_item": (input) => get(`/api/library/items/${encodeURIComponent(input.id)}`),
  "library.processing_queue": (input) =>
    get(`/api/library/processing${search({ kind: input.kind, limit: input.limit })}`),
  "agent.get_context_pack": (input) =>
    get(`/api/agent/context-packs/${encodeURIComponent(input.context_pack_id)}`),
  "agent.memories": (input) =>
    get(`/api/agent/memories${search({ category: input.category, limit: input.limit })}`),
  "notifications.list": (input) =>
    get(
      `/api/notifications${search({ read_state: input.read_state, timing: input.timing, limit: input.limit, cursor: input.cursor })}`,
    ),
  "life.owned_items": (input) =>
    get(
      `/api/life/owned-items${search({ id: input.id, q: input.query, offset: input.offset, deadline: input.deadline, state: input.state, limit: input.limit, on: input.on, time_zone: input.time_zone })}`,
    ),
  "life.reviews": (input) => get(`/api/life/reviews${search(input)}`),
  "life.projects": (input) =>
    get(
      `/api/life/projects${search({ id: input.id, state: input.state, q: input.query, action_due: input.action_due, on: input.on, offset: input.offset, limit: input.limit })}`,
    ),
  "life.planning_agenda": (input) =>
    get(
      `/api/planning/agenda${search({ view: input.view, offset: input.offset, from_on: input.from_on, to_on_exclusive: input.to_on_exclusive, time_zone: input.time_zone, limit: input.limit })}`,
    ),
  "life.record_part": (input) =>
    get(
      `/api/life/record-parts/${encodeURIComponent(input.kind)}/${encodeURIComponent(input.parent_id)}/${encodeURIComponent(input.id)}`,
    ),
  "life.assistant_record": (input) =>
    get(
      `/api/life/assistant-records/${encodeURIComponent(input.kind)}/${encodeURIComponent(input.id)}${search({ thread_id: input.thread_id })}`,
    ),
  "travel.get_record": (input) =>
    get(
      `/api/travel/records/${encodeURIComponent(input.kind)}/${encodeURIComponent(input.id)}${search({ trip_id: input.trip_id })}`,
    ),
  "life.kitchen_record": (input) =>
    get(`/api/life/kitchen-records/${encodeURIComponent(input.kind)}/${encodeURIComponent(input.id)}`),
  "life.meal_planning": (input) =>
    get(
      `/api/life/meal-planning${search({ stock_offset: input.stock_offset, stock_q: input.stock_q, stock_state: input.stock_state, limit: input.limit, on: input.on, time_zone: input.time_zone, plan_date: input.plan_date, after_plan_id: input.after_plan_id })}`,
    ),
  "money.foreign_entries": (input) =>
    get(
      `/api/money/foreign${search({ id: input.id, trip_id: input.trip_id, settlement_state: input.settlement_state, limit: input.limit })}`,
    ),
  "operations.find": (input) => get(`/api/operations/by-command/${encodeURIComponent(input.command_id)}`),
  "operations.get": (input) => get(`/api/operations/${encodeURIComponent(input.execution_id)}`),
};

export function buildCapabilityHttpRequest(
  baseUrl: string,
  name: CapabilityName,
  args: unknown,
): CapabilityHttpRequest {
  const capability = capabilityRegistry[name];
  if (!capability) throw new Error(`Unknown capability: ${name}`);
  const base = baseUrl.replace(/\/$/u, "");
  if (capability.idempotency === "required") {
    const parsed = z.object({ command_id: z.string(), input: z.unknown() }).strict().parse(args);
    const command = capability.commandSchema.parse({
      protocol: "shadow.command",
      capability: name,
      ...parsed,
    });
    return {
      method: "POST",
      url: `${base}/api/commands/${encodeURIComponent(name)}`,
      body: JSON.stringify(command),
    };
  }
  const route = queryTransportRegistry[name];
  if (!route) throw new Error(`Query capability is not wired: ${name}`);
  const parsed = capability.inputSchema.parse(args);
  const request = route(parsed);
  return { ...request, url: base + request.path };
}

export function parseCapabilityResult(name: CapabilityName, value: unknown): unknown {
  return capabilityRegistry[name].resultSchema.parse(value);
}

export function assertCompleteQueryTransport(): void {
  const missing = Object.entries(capabilityRegistry)
    .filter(([, capability]) => capability.idempotency === "not-applicable")
    .map(([name]) => name)
    .filter((name) => queryTransportRegistry[name] === undefined);
  if (missing.length) throw new Error(`Missing query transports: ${missing.join(", ")}`);
  const extra = Object.keys(queryTransportRegistry).filter(
    (name) => capabilityRegistry[name as CapabilityName]?.idempotency !== "not-applicable",
  );
  if (extra.length) throw new Error(`Invalid query transports: ${extra.join(", ")}`);
}
