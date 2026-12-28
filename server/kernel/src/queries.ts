import { assistantRequest } from "./capture-moments.js";
import { holdingCost } from "./holding-cost.js";
import {
  trackDistanceMeters,
  parseGpx,
  portableDocument,
  serializeGpx,
  serializeTravelBundle,
  serializeTripIcs,
  type TravelTrackPoint,
  validateTravelBundleSemantics,
} from "./travel-portable.js";
import {
  spendingIntentsInputSchema,
  spendingIntentsResultSchema,
  useCyclesInputSchema,
  useCyclesResultSchema,
  dailyAttentionInputSchema,
  dailyAttentionResultSchema,
  activitiesInputSchema,
  activitiesResultSchema,
  activityActionInputSchema,
  activityOrderResultSchema,
  activitySourceResultSchema,
  agentContextPackInputSchema,
  agentContextPackResultSchema,
  agentMemoriesInputSchema,
  agentMemoriesResultSchema,
  amountEvidenceInputSchema,
  amountEvidenceResultSchema,
  assistantRecordInputSchema,
  assistantRecordResultSchema,
  captureCompletionQueries,
  captureDateSchema,
  captureRecordInputSchema,
  captureRecordResultSchema,
  captureWorkspaceResultSchema,
  clipsInputSchema,
  clipsResultSchema,
  consumptionSourcesInputSchema,
  consumptionSourcesResultSchema,
  consumptionStatsInputSchema,
  containerQueryResultSchema,
  containerQuerySchema,
  dailyRecordCheckInputSchema,
  destinationQuerySchema,
  destinationsResultSchema,
  dietReviewInputSchema,
  dishPreferencesInputSchema,
  dishPreferencesResultSchema,
  domainRecordsInputSchema,
  domainRecordsResultSchema,
  episodesInputSchema,
  episodesResultSchema,
  eveningSleepInputSchema,
  eveningSleepResultSchema,
  exerciseHistoryInputSchema,
  exerciseHistoryResultSchema,
  foodCatalogInputSchema,
  foodCatalogResultSchema,
  foreignEntriesInputSchema,
  foreignEntriesResultSchema,
  foundationListSchema,
  healthDailyResultSchema,
  healthRecordResultSchema,
  healthRecordsInputSchema,
  healthReleaseHistoryInputSchema,
  healthReleaseHistoryResultSchema,
  healthSleepInsightsInputSchema,
  healthSleepInsightsResultSchema,
  healthSourcesResultSchema,
  healthTrendBatchInputSchema,
  healthTrendBatchResultSchema,
  healthTrendResultSchema,
  healthWeekInputSchema,
  healthWeekResultSchema,
  instant,
  intervalQuerySchema,
  intervalResultSchema,
  kitchenRecordInputSchema,
  kitchenRecordResultSchema,
  labCompareInputSchema,
  labCompareResultSchema,
  libraryItemResultSchema,
  libraryProcessingQueueInputSchema,
  libraryProcessingQueueResultSchema,
  libraryRecordsInputSchema,
  lifeDayInputSchema,
  lifeDayResultSchema,
  lifeMemoriesInputSchema,
  lifeMemoriesResultSchema,
  lifeProjectsInputSchema,
  lifeProjectsResultSchema,
  lifeRecordResultSchema,
  lifeReviewsInputSchema,
  lifeReviewsResultSchema,
  lifeSearchInputSchema,
  lifeSearchResultSchema,
  lifeTimelineInputSchema,
  lifeTimelineResultSchema,
  lifeTodayInputSchema,
  lifeTodayResultSchema,
  listMealsInputSchema,
  listMealsResultSchema,
  localDate,
  mealDietReviewInputSchema,
  mealPlanningInputSchema,
  mealPlanningResultSchema,
  mealTemplatesInputSchema,
  mealTemplatesResultSchema,
  merchantMenuInputSchema,
  merchantMenuResultSchema,
  moneyImportFileResultSchema,
  moneyImportHistoryInputSchema,
  moneyImportHistoryResultSchema,
  moneyImportMonthInputSchema,
  moneyImportMonthResultSchema,
  moneyImportReviewResultSchema,
  moneyImportRulesInputSchema,
  moneyImportRulesResultSchema,
  moneyPlanningInputSchema,
  moneyPlanningRecordFields,
  moneyPlanningRecordInputSchema,
  moneyPlanningRecordResultSchema,
  moneyPlanningResultSchema,
  moneySummaryInputSchema,
  moneySummarySchema,
  morningWindowInputSchema,
  morningWindowResultSchema,
  notificationsInputSchema,
  notificationsResultSchema,
  offlineDayInputSchema,
  offlineDayResultSchema,
  ownedItemsInputSchema,
  ownedItemsResultSchema,
  planningAgendaInputSchema,
  planningAgendaResultSchema,
  previewTravelPortableInputSchema,
  previewTravelPortableResultSchema,
  pricesInputSchema,
  pricesResultSchema,
  railTicketInputSchema,
  railTicketResultSchema,
  reconciliationInputSchema,
  reconciliationResultSchema,
  recordPartEffects,
  recordPartInputSchema,
  recordPartResultSchema,
  recurringSuggestionsResultSchema,
  resourceDetailInputSchema,
  returnCasesInputSchema,
  returnCasesResultSchema,
  routeComparisonInputSchema,
  routeComparisonResultSchema,
  savedFiltersInputSchema,
  savedFiltersResultSchema,
  serviceCardsInputSchema,
  serviceCardsResultSchema,
  stableId,
  standaloneVisitResultSchema,
  kitchenDayInputSchema,
  kitchenDaySchema,
  stockRecipeQuerySchema,
  stockRecipesResultSchema,
  travelBundleSchema,
  travelExportInputSchema,
  travelExportResultSchema,
  travelRecordInputSchema,
  travelRecordResultSchema,
  travelTripResultSchema,
  travelWorkspaceInputSchema,
  travelWorkspaceResultSchema,
  tripConnectionsInputSchema,
  tripConnectionsResultSchema,
  tripDiaryInputSchema,
  tripDiaryResultSchema,
  type DomainRecordSummary,
  type FoundationQueryName,
  type LifeOverviewDomain,
  type MoneySummary,
  wellnessReviewInputSchema,
  workoutProgressionInputSchema,
  workoutProgressionResultSchema,
} from "@shadow/contracts";
import { capturedPaymentPlatform, inspectActivityOrder } from "./activity-order.js";
import {
  discoverAgentCapabilities,
  exportAgentCatalog,
  queryAgentGlossary,
  queryAgentScenarios,
  validateAgentTool,
} from "./agent-catalog.js";
import { queryAgentContext, revalidateAgentContext } from "./agent-context.js";
import { buildConsumptionStats, diningTakeout } from "./consumption-stats.js";
import { buildDailyRecordCheck } from "./daily-record-check.js";
import { buildDietReview, buildMealDietReview, dietWindow } from "./diet-review.js";
import { invalidInput, notFound, permissionDenied } from "./errors.js";
import { queryFoundation } from "./foundation.js";
import { inspectLibraryOrder } from "./library-order.js";
import {
  assessmentDate,
  buildItemAttention,
  buildStockAttention,
  stockSoonDays,
  returnDays,
  warrantyDays,
} from "./planning-attention.js";
import { type RequestContext, type TransactionStore, type UnitOfWork } from "./ports.js";
import { healthDailyWire, healthRecordWire, lifeRecordWire, travelTripWire } from "./record-projections.js";
import { recurringSuggestions } from "./recurring-suggestions.js";
import { sha256Fingerprinter } from "./runtime.js";
import { buildSleepInsights } from "./sleep-insights.js";
import { buildWellnessReview, wellnessWindow } from "./wellness-review.js";
import { buildWorkoutProgression } from "./workout-progression.js";

type Domain = "money" | "health" | "travel" | "library";
type LifeRecordSection = "meal" | "purchase" | "money" | "sources";
type PageCursor = { id: string; as_of: string };
type TimedCursor = PageCursor & { at: string };
type DomainCursor = TimedCursor & {
  domain: Domain;
  query?: string;
  filter?: string;
  signature?: string;
  on?: string;
  kind: string;
};
type TimelineCursor = TimedCursor & { domains?: string; signature?: string; domain: string; kind: string };
type SearchCursor = PageCursor & { signature: string; on: string; domain: LifeOverviewDomain; kind: string };
type NotificationCursor = TimedCursor & { filter?: string };
type MealCursor = TimedCursor & { on: string; occurred_on?: string };

function encodeCursor<T extends PageCursor>(value: T) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function validDay(value: string) {
  return localDate.safeParse(value).success && !value.startsWith("0000-");
}

function validTime(value: string) {
  return instant.safeParse(value).success && !value.startsWith("0000-");
}

function decodeCursor<T extends PageCursor>(
  encoded: string | undefined,
  message: string,
  matches: (value: T) => boolean,
) {
  if (!encoded) return;
  let value: T;
  try {
    value = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  } catch {
    throw invalidInput(message, ["cursor"]);
  }
  if (!value || !stableId.safeParse(value.id).success || !validTime(value.as_of) || !matches(value)) {
    throw invalidInput(message, ["cursor"]);
  }
  return value;
}

function timelinePosition(cursor: string | undefined, scope: { domains: string } | { signature: string }) {
  const timeline = "domains" in scope;
  const page = decodeCursor<TimelineCursor>(
    cursor,
    timeline ? "timeline cursor does not match this query" : "day cursor does not match this query",
    (value) =>
      (timeline ? value.domains === scope.domains : value.signature === scope.signature) &&
      validTime(value.at) &&
      typeof value.domain === "string" &&
      !!value.domain &&
      typeof value.kind === "string" &&
      !!value.kind,
  );
  if (!page) return {};
  const { at, domain, kind, id, as_of } = page;
  return { asOf: as_of, before: { at, domain, kind, id } };
}

const overviewEffects: Record<LifeOverviewDomain, string> = {
  meals: "life.meal.read",
  money: "money.entry.read",
  health: "health.measurement.read",
  travel: "travel.trip.read",
  library: "library.item.read",
};
function objectEffect(kind: string): string {
  return kind === "meal" || kind === "purchase"
    ? "life.meal.read"
    : kind === "money_entry"
      ? "money.entry.read"
      : kind === "health_measurement" || kind === "health_workout"
        ? "health.measurement.read"
        : kind === "trip"
          ? "travel.trip.read"
          : "library.item.read";
}
export class QueryService {
  async foundation(context: RequestContext, name: FoundationQueryName, input: unknown) {
    return queryFoundation(this.unitOfWork, context, name, input);
  }
  async revalidateFoundation(
    context: RequestContext,
    name: FoundationQueryName,
    input: unknown,
    result: unknown,
  ): Promise<boolean> {
    const strip = (value: unknown): unknown =>
      Array.isArray(value)
        ? value.map(strip)
        : value && typeof value === "object"
          ? Object.fromEntries(
              Object.entries(value)
                .filter(([key]) => !["as_of", "result_bytes"].includes(key))
                .map(([key, item]) => [key, strip(item)]),
            )
          : value;
    try {
      return (
        JSON.stringify(strip(await this.foundation(context, name, input))) === JSON.stringify(strip(result))
      );
    } catch {
      return false;
    }
  }
  constructor(private readonly unitOfWork: UnitOfWork) {}
  private readSnapshot<T>(work: (store: TransactionStore) => Promise<T>) {
    return this.unitOfWork.snapshot ? this.unitOfWork.snapshot(work) : this.unitOfWork.read(work);
  }
  revalidateAgentContext(context: RequestContext, value: unknown) {
    return revalidateAgentContext(this.unitOfWork, context, value);
  }
  agentContext(context: RequestContext, input: unknown) {
    return queryAgentContext(this.unitOfWork, context, input);
  }
  agentDiscover(context: RequestContext, input: unknown = {}) {
    return discoverAgentCapabilities(context, input);
  }
  agentGlossary(context: RequestContext, input: unknown = {}) {
    return queryAgentGlossary(context, input);
  }
  agentScenarios(context: RequestContext, input: unknown = {}) {
    return queryAgentScenarios(context, input);
  }
  agentCatalog(context: RequestContext, input: unknown = {}) {
    return exportAgentCatalog(context, input);
  }
  validateAgentTool(context: RequestContext, input: unknown) {
    return validateAgentTool(context, input);
  }
  async listMeals(context: RequestContext, input: unknown = {}) {
    if (!context.effects.has("life.meal.read")) throw permissionDenied("life.meal.read");
    const parsed = listMealsInputSchema.safeParse(input);
    if (!parsed.success)
      throw invalidInput(
        "meal list query is invalid",
        parsed.error.issues.map((issue) => issue.path.join(".")),
      );
    const { cursor, occurred_on, limit, with_evidence } = parsed.data;
    const before = decodeCursor<MealCursor>(
      cursor,
      "meal cursor is invalid",
      (value) => value.occurred_on === occurred_on && validDay(value.on) && validTime(value.at),
    );
    const page = await this.unitOfWork.read((store) =>
      store.listMeals(context.subjectId, {
        limit,
        includeMoney: context.effects.has("money.entry.read"),
        includeEvidence: with_evidence === "1",
        ...(occurred_on ? { occurredOn: occurred_on } : {}),
        ...(before ? { asOf: before.as_of, before: { on: before.on, at: before.at, id: before.id } } : {}),
      }),
    );
    const last = page.items.at(-1);
    const next =
      page.hasMore && last
        ? encodeCursor<MealCursor>({
            on: last.occurred_on,
            at: last._page_at,
            id: last.id,
            as_of: page.asOf,
            ...(occurred_on ? { occurred_on } : {}),
          })
        : null;
    const items = page.items.map(({ _page_at, ...item }) => item);
    return listMealsResultSchema.parse({ items, next_cursor: next, as_of: page.asOf });
  }
  async mealTemplates(context: RequestContext, input: unknown = {}) {
    if (!context.effects.has("life.meal.read")) throw permissionDenied("life.meal.read");
    const { include_archived } = mealTemplatesInputSchema.parse(input);
    const { mealTemplates } = await this.unitOfWork.read((store) =>
      include_archived
        ? store.agentPersonalContext(context.subjectId, [], true, true)
        : store.agentPersonalContext(context.subjectId, [], true),
    );
    return mealTemplatesResultSchema.parse({ items: mealTemplates });
  }
  async foodCatalog(context: RequestContext, input: unknown) {
    if (!context.effects.has("life.meal.read")) throw permissionDenied("life.meal.read");
    const parsed = foodCatalogInputSchema.safeParse(input);
    if (!parsed.success)
      throw invalidInput(
        "food catalog query is invalid",
        parsed.error.issues.map((issue) => issue.path.join(".")),
      );
    return foodCatalogResultSchema.parse(
      await this.unitOfWork.read((store) =>
        store.foodCatalog(context.subjectId, parsed.data.query, parsed.data.limit),
      ),
    );
  }
  async summarizeMoney(context: RequestContext, input: unknown = {}): Promise<MoneySummary> {
    if (!context.effects.has("money.summary.read")) throw permissionDenied("money.summary.read");
    const { period } = moneySummaryInputSchema.parse(input);
    const value = await this.unitOfWork.read((store) => store.summarizeMoney(context.subjectId, period));
    if (context.effects.has("money.entry.read")) return moneySummarySchema.parse(value);
    const { days: _days, categories: _categories, ...summary } = value;
    return moneySummarySchema.parse(summary);
  }
  async listDomain(
    context: RequestContext,
    domain: Domain,
    input: unknown = {},
  ): Promise<{ items: readonly DomainRecordSummary[]; next_cursor: string | null; as_of: string }> {
    const effect = overviewEffects[domain];
    if (!context.effects.has(effect)) throw permissionDenied(effect);
    const options =
      domain === "health"
        ? { ...healthRecordsInputSchema.parse(input), reading_status: undefined }
        : domain === "library"
          ? { ...libraryRecordsInputSchema.parse(input), id: undefined }
          : { ...domainRecordsInputSchema.parse(input), id: undefined, reading_status: undefined };
    const readingStatus = options.reading_status;
    const library =
      "tag" in options || "document_kind" in options || "document_from" in options || "document_to" in options
        ? options
        : undefined;
    const {
      tag,
      document_from: documentFrom,
      document_to: documentTo,
      document_kind: documentKind,
    } = library ?? {};
    const { period, currency, entry_type: entryType, item_types: itemTypes, on, category } = options;
    if (
      (domain !== "money" && (period || currency || entryType || on || category !== undefined)) ||
      (domain !== "library" && domain !== "health" && itemTypes)
    )
      throw invalidInput("filters do not match this domain", ["filters"]);
    const filters = [period, currency, entryType, itemTypes?.slice().sort()];
    if (on || category !== undefined) filters.push(on, category);
    if (options.id) filters.push(options.id);
    if (readingStatus) filters.push(readingStatus);
    if (tag || documentKind || documentFrom || documentTo)
      filters.push(JSON.stringify({ tag, documentKind, documentFrom, documentTo }));
    const filter = filters.some((value) => value !== undefined) ? JSON.stringify(filters) : undefined;
    const limit = options.limit;
    const query = options.query?.trim().toLocaleLowerCase() ?? "";
    const monthlyMoney = domain === "money" && period !== undefined;
    // Free text can exceed the cursor limit once encoded. Accept existing literal filters on read.
    const signature =
      query || category || itemTypes || tag || documentKind || documentFrom || documentTo
        ? sha256Fingerprinter.fingerprint({
            domain,
            query,
            filter: filter ?? null,
            subject: context.subjectId,
          })
        : undefined;
    const before = decodeCursor<DomainCursor>(
      options.cursor,
      "cursor does not match this query",
      (value) =>
        value.domain === domain &&
        typeof value.kind === "string" &&
        !!value.kind &&
        validTime(value.at) &&
        (value.on === undefined || (monthlyMoney && validDay(value.on))) &&
        (value.signature === undefined
          ? value.query === query && value.filter === filter
          : value.signature === signature),
    );
    // Cursors issued before occurrence ordering must finish in their original order.
    const orderByOccurrence = monthlyMoney && (!before || before.on !== undefined);
    const page = await this.unitOfWork.read((store) =>
      store.listDomain(context.subjectId, domain, {
        includePurchase: context.effects.has("life.meal.read"),
        ...(options.id ? { id: options.id } : {}),
        ...(query ? { query } : {}),
        ...(period ? { period } : {}),
        ...(currency ? { currency } : {}),
        ...(entryType ? { entryType } : {}),
        ...(tag ? { tag } : {}),
        ...(documentKind ? { documentKind } : {}),
        ...(documentFrom ? { documentFrom } : {}),
        ...(documentTo ? { documentTo } : {}),
        ...(itemTypes ? { itemTypes } : {}),
        ...(readingStatus ? { readingStatus } : {}),
        ...(on ? { on } : {}),
        ...(category === undefined ? {} : { category }),
        orderByOccurrence,
        limit,
        ...(before
          ? {
              asOf: before.as_of,
              before: {
                at: before.at,
                kind: before.kind,
                id: before.id,
                ...(before.on ? { on: before.on } : {}),
              },
            }
          : {}),
      }),
    );
    const items = page.items.map(({ _page_at, ...item }) => item);
    const last = page.items.at(-1);
    const next =
      page.hasMore && last
        ? encodeCursor<DomainCursor>({
            domain,
            at: last._page_at,
            kind: last.kind,
            id: last.id,
            as_of: page.asOf,
            ...(orderByOccurrence && last.happened_on ? { on: last.happened_on } : {}),
            ...(signature ? { signature } : { query, ...(filter ? { filter } : {}) }),
          })
        : null;
    return domainRecordsResultSchema.parse({ items, next_cursor: next, as_of: page.asOf });
  }
  async healthReleaseHistory(context: RequestContext, input: unknown) {
    if (!context.effects.has("health.measurement.read")) throw permissionDenied("health.measurement.read");
    const parsed = healthReleaseHistoryInputSchema.parse(input);
    return healthReleaseHistoryResultSchema.parse(
      await this.unitOfWork.read((store) => store.healthReleaseHistory(context.subjectId, parsed)),
    );
  }
  async kitchenDay(context: RequestContext, input: unknown) {
    if (!context.effects.has("life.meal_plan.read")) throw permissionDenied("life.meal_plan.read");
    const { on } = kitchenDayInputSchema.parse(input);
    const prices = context.effects.has("life.meal.read") && context.effects.has("money.entry.read");
    return kitchenDaySchema.parse(
      await this.unitOfWork.read((store) => store.kitchenDay(context.subjectId, on, prices)),
    );
  }
  async stockRecipes(context: RequestContext, input: unknown) {
    for (const effect of ["life.meal.read", "life.meal_plan.read"])
      if (!context.effects.has(effect)) throw permissionDenied(effect);
    const filters = stockRecipeQuerySchema.parse(input);
    return stockRecipesResultSchema.parse(
      await this.unitOfWork.read((store) => store.stockRecipes(context.subjectId, filters)),
    );
  }
  async purchasePrices(context: RequestContext, input: unknown) {
    for (const effect of ["life.meal.read", "money.entry.read"])
      if (!context.effects.has(effect)) throw permissionDenied(effect);
    const filters = pricesInputSchema.parse(input);
    return pricesResultSchema.parse(
      await this.unitOfWork.read((store) => store.purchasePrices(context.subjectId, filters)),
    );
  }
  async amountEvidence(context: RequestContext, input: unknown) {
    if (!context.effects.has("money.entry.read")) throw permissionDenied("money.entry.read");
    if (!context.effects.has("life.meal.read")) throw permissionDenied("life.meal.read");
    const { record_id, id } = amountEvidenceInputSchema.parse(input);
    return amountEvidenceResultSchema.parse(
      await this.unitOfWork.read((store) =>
        store.amountEvidence(context.subjectId, record_id, context.effects.has("library.item.read"), id),
      ),
    );
  }
  async intervalEvents(context: RequestContext, input: unknown) {
    if (!context.effects.has("life.project.read")) throw permissionDenied("life.project.read");
    const options = intervalQuerySchema.parse(input);
    if (options.owned_item_id && !context.effects.has("life.item.read"))
      throw permissionDenied("life.item.read");
    return intervalResultSchema.parse(
      await this.unitOfWork.read((store) =>
        store.intervalEvents(
          context.subjectId,
          options,
          context.effects.has("money.entry.read"),
          context.effects.has("life.item.read"),
        ),
      ),
    );
  }
  async dishPreferences(context: RequestContext, input: unknown) {
    if (!context.effects.has("life.meal.read")) throw permissionDenied("life.meal.read");
    const filters = dishPreferencesInputSchema.parse(input);
    return dishPreferencesResultSchema.parse(
      await this.unitOfWork.read((store) => store.dishPreferences(context.subjectId, filters)),
    );
  }
  async destinations(context: RequestContext, input: unknown) {
    if (!context.effects.has("travel.trip.read")) throw permissionDenied("travel.trip.read");
    const filters = destinationQuerySchema.parse(input);
    return destinationsResultSchema.parse(
      await this.unitOfWork.read((store) => store.destinations(context.subjectId, filters)),
    );
  }
  async routeComparison(context: RequestContext, input: unknown) {
    for (const effect of ["health.measurement.read"])
      if (!context.effects.has(effect)) throw permissionDenied(effect);
    const filters = routeComparisonInputSchema.parse(input);
    return routeComparisonResultSchema.parse(
      await this.unitOfWork.read((store) =>
        store.routeComparison(context.subjectId, filters, context.effects),
      ),
    );
  }
  async eveningSleep(context: RequestContext, input: unknown) {
    for (const effect of ["health.measurement.read"])
      if (!context.effects.has(effect)) throw permissionDenied(effect);
    const filters = eveningSleepInputSchema.parse(input);
    return eveningSleepResultSchema.parse(
      await this.unitOfWork.read((store) => store.eveningSleep(context.subjectId, filters, context.effects)),
    );
  }
  async librarySavedFilters(context: RequestContext, input: unknown) {
    for (const effect of ["library.item.read"])
      if (!context.effects.has(effect)) throw permissionDenied(effect);
    const filters = savedFiltersInputSchema.parse(input);
    return savedFiltersResultSchema.parse(
      await this.unitOfWork.read((store) =>
        store.librarySavedFilters(context.subjectId, filters, context.effects),
      ),
    );
  }
  async tripDiary(context: RequestContext, input: unknown) {
    for (const effect of ["travel.trip.read"])
      if (!context.effects.has(effect)) throw permissionDenied(effect);
    const filters = tripDiaryInputSchema.parse(input);
    return tripDiaryResultSchema.parse(
      await this.unitOfWork.read((store) => store.tripDiary(context.subjectId, filters, context.effects)),
    );
  }
  async merchantMenu(context: RequestContext, input: unknown) {
    if (!context.effects.has("life.meal.read")) throw permissionDenied("life.meal.read");
    const filters = merchantMenuInputSchema.parse(input);
    return this.readSnapshot(async (store) => {
      const result = merchantMenuResultSchema.parse(
        await store.merchantMenu(context.subjectId, filters, context.effects),
      );
      if (!result.directory) return result;
      const timeZone = filters.time_zone ?? "UTC";
      const end = new Date(result.directory.to + "T00:00:00Z");
      end.setUTCDate(end.getUTCDate() + 1);
      const purchases = await store.diningPurchases(context.subjectId, {
        fromOn: result.directory.from,
        toOnExclusive: end.toISOString().slice(0, 10),
        timeZone,
      });
      const orders = diningTakeout({ purchases }, timeZone, filters.merchant);
      const orderRecords = new Set(orders.map((order) => order.record_id));
      const byRecord = new Map(
        result.directory.takeout.flatMap((order) =>
          order.record_id ? [[order.record_id, order] as const] : [],
        ),
      );
      const takeout = [
        ...orders.map((order) => {
          const capture = byRecord.get(order.record_id);
          return capture
            ? {
                ...order,
                source_id: capture.source_id,
                items: order.items.length ? order.items : capture.items,
              }
            : order;
        }),
        ...result.directory.takeout.filter((order) => !order.record_id || !orderRecords.has(order.record_id)),
      ]
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 30);
      return merchantMenuResultSchema.parse({ ...result, directory: { ...result.directory, takeout } });
    });
  }
  async returnCases(context: RequestContext, input: unknown) {
    for (const effect of ["money.entry.read"])
      if (!context.effects.has(effect)) throw permissionDenied(effect);
    const filters = returnCasesInputSchema.parse(input);
    const read = (store: TransactionStore) => store.returnCases(context.subjectId, filters, context.effects);
    return returnCasesResultSchema.parse(
      await (filters.case_id ? this.readSnapshot(read) : this.unitOfWork.read(read)),
    );
  }
  async consumptionSources(context: RequestContext, input: unknown) {
    for (const effect of ["money.entry.read"])
      if (!context.effects.has(effect)) throw permissionDenied(effect);
    const filters = consumptionSourcesInputSchema.parse(input);
    return consumptionSourcesResultSchema.parse(
      await this.unitOfWork.read((store) =>
        store.consumptionSources(context.subjectId, filters, context.effects),
      ),
    );
  }
  async railTicket(context: RequestContext, input: unknown) {
    for (const effect of ["travel.trip.read", "library.item.read"])
      if (!context.effects.has(effect)) throw permissionDenied(effect);
    const filters = railTicketInputSchema.parse(input);
    return railTicketResultSchema.parse(
      await this.unitOfWork.read((store) => store.railTicket(context.subjectId, filters, context.effects)),
    );
  }
  async containers(context: RequestContext, input: unknown) {
    for (const effect of ["life.item.read"]) if (!context.effects.has(effect)) throw permissionDenied(effect);
    const filters = containerQuerySchema.parse(input);
    return containerQueryResultSchema.parse(
      await this.unitOfWork.read((store) => store.containers(context.subjectId, filters, context.effects)),
    );
  }
  async labResults(context: RequestContext, input: unknown) {
    for (const effect of ["health.measurement.read", "library.item.read"])
      if (!context.effects.has(effect)) throw permissionDenied(effect);
    const filters = labCompareInputSchema.parse(input);
    return labCompareResultSchema.parse(
      await this.unitOfWork.read((store) => store.labResults(context.subjectId, filters, context.effects)),
    );
  }
  async episodes(context: RequestContext, input: unknown) {
    for (const effect of ["health.measurement.read"])
      if (!context.effects.has(effect)) throw permissionDenied(effect);
    const filters = episodesInputSchema.parse(input);
    return episodesResultSchema.parse(
      await this.unitOfWork.read((store) => store.episodes(context.subjectId, filters, context.effects)),
    );
  }
  async clips(context: RequestContext, input: unknown) {
    for (const effect of ["library.item.read"])
      if (!context.effects.has(effect)) throw permissionDenied(effect);
    const filters = clipsInputSchema.parse(input);
    return clipsResultSchema.parse(
      await this.unitOfWork.read((store) => store.clips(context.subjectId, filters, context.effects)),
    );
  }
  async offlineDay(context: RequestContext, input: unknown) {
    for (const effect of ["library.item.read"])
      if (!context.effects.has(effect)) throw permissionDenied(effect);
    const filters = offlineDayInputSchema.parse(input);
    return offlineDayResultSchema.parse(
      await this.unitOfWork.read((store) => store.offlineDay(context.subjectId, filters, context.effects)),
    );
  }
  async reconcileExpenses(context: RequestContext, input: unknown) {
    for (const effect of ["money.entry.read"])
      if (!context.effects.has(effect)) throw permissionDenied(effect);
    const filters = reconciliationInputSchema.parse(input);
    return reconciliationResultSchema.parse(
      await this.unitOfWork.read((store) =>
        store.reconcileExpenses(context.subjectId, filters, context.effects),
      ),
    );
  }
  async tripConnections(context: RequestContext, input: unknown) {
    if (!context.effects.has("travel.trip.read")) throw permissionDenied("travel.trip.read");
    const { trip_id } = tripConnectionsInputSchema.parse(input);
    return tripConnectionsResultSchema.parse(
      await this.unitOfWork.read((store) => store.tripConnections(context.subjectId, trip_id)),
    );
  }
  async morningWindow(context: RequestContext, input: unknown) {
    if (!context.effects.has("health.measurement.read")) throw permissionDenied("health.measurement.read");
    const { to, time_zone } = morningWindowInputSchema.parse(input);
    return morningWindowResultSchema.parse(
      await this.unitOfWork.read((store) => store.morningWindow(context.subjectId, to, time_zone)),
    );
  }
  async exerciseHistory(context: RequestContext, input: unknown) {
    if (!context.effects.has("health.measurement.read")) throw permissionDenied("health.measurement.read");
    const exercise = exerciseHistoryInputSchema.parse(input);
    const result = await this.unitOfWork.read((store) => store.exerciseHistory(context.subjectId, exercise));
    return exerciseHistoryResultSchema.parse(result);
  }
  async workoutProgression(context: RequestContext, input: unknown) {
    if (!context.effects.has("health.measurement.read")) throw permissionDenied("health.measurement.read");
    const parsed = workoutProgressionInputSchema.parse(input);
    return workoutProgressionResultSchema.parse(
      buildWorkoutProgression(
        await this.unitOfWork.read((store) =>
          store.workoutProgressionPlans(context.subjectId, parsed.plan_id),
        ),
      ),
    );
  }
  async healthTrendBatch(context: RequestContext, input: unknown) {
    if (!context.effects.has("health.measurement.read")) throw permissionDenied("health.measurement.read");
    const parsed = healthTrendBatchInputSchema.safeParse(input);
    if (!parsed.success)
      throw invalidInput(
        "health trend batch is invalid",
        parsed.error.issues.map((issue) => issue.path.join(".")),
      );
    return healthTrendBatchResultSchema.parse(
      await this.unitOfWork.read((store) => store.healthTrendBatch(context.subjectId, parsed.data)),
    );
  }
  async healthTrend(
    context: RequestContext,
    input: {
      metric_key: string;
      original_field?: string | undefined;
      from?: string | undefined;
      to?: string | undefined;
      limit: number;
    },
  ) {
    if (!context.effects.has("health.measurement.read")) throw permissionDenied("health.measurement.read");
    return healthTrendResultSchema.parse(
      await this.unitOfWork.read((store) => store.healthTrend(context.subjectId, input)),
    );
  }
  async healthSources(context: RequestContext) {
    if (!context.effects.has("health.measurement.read")) throw permissionDenied("health.measurement.read");
    return healthSourcesResultSchema.parse(
      await this.unitOfWork.read((store) => store.healthSources(context.subjectId)),
    );
  }
  async lifeToday(context: RequestContext, input: unknown) {
    const parsed = lifeTodayInputSchema.safeParse(input);
    if (!parsed.success)
      throw invalidInput(
        "today query is invalid",
        parsed.error.issues.map((issue) => issue.path.join(".")),
      );
    const domains = this.overviewDomains(context, parsed.data.domains);
    return lifeTodayResultSchema.parse(
      await this.unitOfWork.read((store) =>
        store.lifeToday(
          context.subjectId,
          parsed.data.date,
          parsed.data.time_zone,
          domains,
          parsed.data.due_offset,
        ),
      ),
    );
  }
  async dailyRecordCheck(context: RequestContext, input: unknown) {
    for (const effect of ["life.meal.read", "money.entry.read", "health.measurement.read"])
      if (!context.effects.has(effect)) throw permissionDenied(effect);
    const parsed = dailyRecordCheckInputSchema.safeParse(input);
    if (!parsed.success)
      throw invalidInput(
        "daily record check is invalid",
        parsed.error.issues.map((issue) => issue.path.join(".")),
      );
    const raw = await this.unitOfWork.read((store) =>
      store.dailyRecordCheck(
        context.subjectId,
        parsed.data.date,
        parsed.data.time_zone,
        context.effects.has("agent.run"),
      ),
    );
    return buildDailyRecordCheck(raw, parsed.data);
  }
  async lifeTimeline(context: RequestContext, input: unknown) {
    const parsed = lifeTimelineInputSchema.safeParse(input);
    if (!parsed.success)
      throw invalidInput(
        "timeline query is invalid",
        parsed.error.issues.map((issue) => issue.path.join(".")),
      );
    const query = parsed.data,
      domains = this.overviewDomains(context, query.domains),
      timeZone = query.time_zone ?? "UTC";
    // Older timeline cursors implicitly used UTC. Other zones can change both event dates and sort keys.
    const signature =
      domains.join(",") +
      (query.exclude_captures ? "|no-captures" : "") +
      (query.view ? `|${query.view}` : "") +
      (timeZone === "UTC" ? "" : `|zone=${timeZone}`);
    const position = timelinePosition(query.cursor, { domains: signature });
    const page = await this.unitOfWork.read((store) =>
      store.lifeTimeline(context.subjectId, domains, {
        timeZone,
        excludeCaptures: query.exclude_captures ?? false,
        ...(query.view ? { view: query.view } : {}),
        includePurchase: context.effects.has("life.meal.read"),
        limit: query.limit,
        ...position,
      }),
    );
    const last = page.items.at(-1);
    const next =
      page.hasMore && last
        ? encodeCursor<TimelineCursor>({
            domains: signature,
            at: last.happened_at,
            domain: last.domain,
            kind: last.kind,
            id: last.id,
            as_of: page.asOf,
          })
        : null;
    return lifeTimelineResultSchema.parse({ items: page.items, next_cursor: next, as_of: page.asOf });
  }
  private historyScope(context: RequestContext, domain?: LifeOverviewDomain | "items" | "plans") {
    const available = this.overviewDomains(context);
    const authorized: Array<LifeOverviewDomain | "items" | "plans"> = [...available];
    if (context.effects.has("life.item.read")) authorized.push("items");
    if (context.effects.has("life.project.read")) authorized.push("plans");
    if (domain && !authorized.includes(domain)) {
      throw permissionDenied(
        domain === "items"
          ? "life.item.read"
          : domain === "plans"
            ? "life.project.read"
            : overviewEffects[domain],
      );
    }
    const selected = domain ? [domain] : authorized;
    return {
      authorized,
      domains: available.filter((value) => selected.includes(value)),
      flags: {
        includePurchase: context.effects.has("life.meal.read"),
        includeItems: selected.includes("items"),
        includePlans: selected.includes("plans"),
      },
    };
  }
  async lifeDay(context: RequestContext, input: unknown) {
    const parsed = lifeDayInputSchema.parse(input),
      { authorized, domains, flags } = this.historyScope(context, parsed.domain);
    const signature =
      `${parsed.date}|${parsed.time_zone}|${parsed.view ?? "facts"}|${domains.join(",")}|${flags.includeItems}|${flags.includePlans}` +
      (parsed.domain ? `|${parsed.domain}|${flags.includePurchase}` : "");
    const position = timelinePosition(parsed.cursor, { signature });
    const { page, links } = await this.unitOfWork.read(async (store) => {
      const page = await store.lifeTimeline(context.subjectId, domains, {
        ...flags,
        view: parsed.view ?? "facts",
        limit: parsed.limit,
        date: parsed.date,
        timeZone: parsed.time_zone,
        includeMonth: parsed.include_month ?? false,
        ...position,
      });
      return { page, links: await store.lifeDayLinks(context.subjectId, page.items, context.effects) };
    });
    const last = page.items.at(-1),
      next =
        page.hasMore && last
          ? encodeCursor<TimelineCursor>({
              signature,
              at: last.happened_at,
              domain: last.domain,
              kind: last.kind,
              id: last.id,
              as_of: page.asOf,
            })
          : null;
    return lifeDayResultSchema.parse({
      date: parsed.date,
      time_zone: parsed.time_zone,
      authorized_domains: authorized,
      items: page.items.map((item) => ({ ...item, related: links[`${item.domain}:${item.id}`] ?? [] })),
      total: page.total,
      next_cursor: next,
      as_of: page.asOf,
      ...(parsed.include_month ? { month_days: page.days ?? [] } : {}),
    });
  }
  async lifeMemories(context: RequestContext, input: unknown) {
    const parsed = lifeMemoriesInputSchema.parse(input),
      { authorized, domains, flags } = this.historyScope(context, parsed.domain);
    const year = Number(parsed.date.slice(0, 4)),
      memoryDates: string[] = [];
    for (let ago = 1; ago <= 5 && year > ago; ago++) {
      const date = String(year - ago).padStart(4, "0") + parsed.date.slice(4);
      if (lifeMemoriesInputSchema.shape.date.safeParse(date).success) memoryDates.push(date);
    }
    const page = await this.unitOfWork.read((store) =>
      store.lifeTimeline(context.subjectId, domains, {
        ...flags,
        view: parsed.view ?? "facts",
        anniversaries: { dates: memoryDates, limitPerDay: 20 },
        timeZone: parsed.time_zone,
        limit: 100,
      }),
    );
    return lifeMemoriesResultSchema.parse({
      date: parsed.date,
      time_zone: parsed.time_zone,
      authorized_domains: authorized,
      items: page.items.map((item) => ({ ...item, years_ago: year - Number(item.happened_on!.slice(0, 4)) })),
      days: page.days ?? [],
      as_of: page.asOf,
    });
  }
  async lifeSearch(context: RequestContext, input: unknown) {
    const parsed = lifeSearchInputSchema.safeParse(input);
    if (!parsed.success)
      throw invalidInput(
        "search query is invalid",
        parsed.error.issues.map((issue) => issue.path.join(".")),
      );
    const domains = this.overviewDomains(context, parsed.data.types);
    const { q, view, from_on, to_on_exclusive, limit, cursor } = parsed.data;
    const includePurchase = context.effects.has("life.meal.read"),
      query = q.toLocaleLowerCase();
    const filters = {
      q: query,
      types: domains,
      ...(view ? { view } : {}),
      from_on: from_on ?? null,
      to_on_exclusive: to_on_exclusive ?? null,
    };
    // Keep the cursor below its wire limit even for 200 multi-byte characters.
    const signature = sha256Fingerprinter.fingerprint({
      ...filters,
      includePurchase,
      subject: context.subjectId,
    });
    const before = decodeCursor<SearchCursor>(
      cursor,
      "search cursor does not match this query",
      (value) =>
        (value.signature === signature || value.signature === JSON.stringify(filters)) &&
        domains.includes(value.domain) &&
        typeof value.kind === "string" &&
        !!value.kind &&
        validDay(value.on),
    );
    const page = await this.unitOfWork.read((store) =>
      store.lifeSearch(context.subjectId, domains, {
        ...(view ? { view } : {}),
        includeLedger: context.effects.has("money.entry.read"),
        includePurchase,
        query,
        ...(from_on ? { fromOn: from_on } : {}),
        ...(to_on_exclusive ? { toOnExclusive: to_on_exclusive } : {}),
        limit,
        ...(before
          ? {
              asOf: before.as_of,
              before: { on: before.on, domain: before.domain, kind: before.kind, id: before.id },
            }
          : {}),
      }),
    );
    const last = page.items.at(-1);
    const next =
      page.hasMore && last
        ? encodeCursor<SearchCursor>({
            signature,
            on: last.happened_on,
            domain: last.domain,
            kind: last.kind,
            id: last.id,
            as_of: page.asOf,
          })
        : null;
    return lifeSearchResultSchema.parse({
      items: page.items,
      next_cursor: next,
      as_of: page.asOf,
      applied_filters: {
        q: parsed.data.q,
        types: domains,
        from_on: parsed.data.from_on ?? null,
        to_on_exclusive: parsed.data.to_on_exclusive ?? null,
      },
    });
  }
  async consumptionStats(context: RequestContext, input: unknown) {
    if (!context.effects.has("life.meal.read")) throw permissionDenied("life.meal.read");
    const parsed = consumptionStatsInputSchema.safeParse(input);
    if (!parsed.success)
      throw invalidInput(
        "consumption stats query is invalid",
        parsed.error.issues.map((issue) => issue.path.join(".")),
      );
    const monetary = parsed.data.merchant_rank_by !== "orders" || parsed.data.item_rank_by === "line_spend";
    if (monetary && !context.effects.has("money.entry.read")) throw permissionDenied("money.entry.read");
    const includeMoney = context.effects.has("money.entry.read");
    const data = await this.readSnapshot((store) =>
      store.consumptionStatsData(context.subjectId, {
        fromOn: parsed.data.from_on,
        toOnExclusive: parsed.data.to_on_exclusive,
        timeZone: parsed.data.time_zone,
        includeMoney,
      }),
    );
    return buildConsumptionStats(data, parsed.data, includeMoney);
  }
  async lifeRecord(context: RequestContext, id: string, requested?: readonly LifeRecordSection[]) {
    const sections = [
      ...new Set(
        requested ?? [
          ...(context.effects.has("life.meal.read") ? (["meal", "purchase", "sources"] as const) : []),
          ...(context.effects.has("money.entry.read") ? (["money"] as const) : []),
        ],
      ),
    ];
    if (!sections.length) throw permissionDenied("life.meal.read");
    if (sections.some((section) => section !== "money") && !context.effects.has("life.meal.read"))
      throw permissionDenied("life.meal.read");
    if (sections.includes("money") && !context.effects.has("money.entry.read"))
      throw permissionDenied("money.entry.read");
    const value = await this.unitOfWork.read((store) =>
      store.lifeRecord(context.subjectId, id, sections, context.effects.has("travel.trip.read")),
    );
    if (value === undefined) throw notFound("life record was not found");
    return lifeRecordResultSchema.parse(lifeRecordWire(value));
  }
  async spendingIntents(context: RequestContext, input: unknown) {
    if (!context.effects.has("money.entry.read")) throw permissionDenied("money.entry.read");
    const filters = spendingIntentsInputSchema.parse(input);
    return spendingIntentsResultSchema.parse(
      await this.unitOfWork.read((store) => store.spendingIntents(context.subjectId, filters)),
    );
  }
  async useCycles(context: RequestContext, input: unknown) {
    if (!context.effects.has("money.entry.read")) throw permissionDenied("money.entry.read");
    const filters = useCyclesInputSchema.parse(input);
    return useCyclesResultSchema.parse(
      await this.unitOfWork.read((store) => store.useCycles(context.subjectId, filters)),
    );
  }
  async dailyAttention(context: RequestContext, input: unknown) {
    const { time_zone, section } = dailyAttentionInputSchema.parse(input);
    const money = section !== "training" && context.effects.has("money.entry.read");
    const owned = section !== "training" && context.effects.has("life.item.read");
    const training = section !== "household" && context.effects.has("health.measurement.read");
    if (!money && !owned && !training)
      throw permissionDenied(section === "training" ? "health.measurement.read" : "money.entry.read");
    const asOf = new Date().toISOString(),
      on = assessmentDate(asOf, time_zone);
    return dailyAttentionResultSchema.parse(
      await this.unitOfWork.read((store) =>
        store.dailyAttention(context.subjectId, {
          money,
          owned,
          training,
          on,
          asOf,
          returnDays,
          warrantyDays,
        }),
      ),
    );
  }
  async serviceCards(context: RequestContext, input: unknown) {
    if (!context.effects.has("money.entry.read")) throw permissionDenied("money.entry.read");
    const parsed = serviceCardsInputSchema.parse(input);
    return serviceCardsResultSchema.parse(
      await this.unitOfWork.read((store) => store.serviceCards(context.subjectId, parsed)),
    );
  }
  async moneyPlanningRecord(context: RequestContext, input: unknown) {
    if (!context.effects.has("money.entry.read")) throw permissionDenied("money.entry.read");
    const parsed = moneyPlanningRecordInputSchema.parse(input);
    const data = await this.unitOfWork.read((store) => store.moneyPlanning(context.subjectId, parsed));
    if (!data) throw notFound("planning record was not found");
    const page = moneyPlanningResultSchema.parse(data);
    const record = page[moneyPlanningRecordFields[parsed.kind]].find((row) => row.id === parsed.id);
    if (!record) throw notFound("planning record was not found");
    return moneyPlanningRecordResultSchema.parse({ ...parsed, period: page.period, record });
  }
  async recurringSuggestions(context: RequestContext, input: unknown) {
    if (!context.effects.has("money.entry.read")) throw permissionDenied("money.entry.read");
    const query = moneyPlanningInputSchema.safeParse(input);
    if (!query.success || query.data.period < "0002-01") throw invalidInput("invalid period", ["period"]);
    const rows = await this.unitOfWork.read((store) =>
      store.recurringPayments(context.subjectId, query.data.period),
    );
    if (rows.length > 10000) throw invalidInput("too many transactions for recurring detection", ["period"]);
    const items = recurringSuggestions(rows, query.data.period);
    return recurringSuggestionsResultSchema.parse({
      items: items.slice(0, 50),
      truncated: items.length > 50,
    });
  }
  async moneyPlanning(context: RequestContext, period: string) {
    if (!context.effects.has("money.entry.read")) throw permissionDenied("money.entry.read");
    if (!/^(?:0{3}[1-9]|0{2}[1-9]\d|0[1-9]\d{2}|[1-9]\d{3})-(0[1-9]|1[0-2])$/u.test(period))
      throw invalidInput("period must be a valid YYYY-MM", ["period"]);
    return moneyPlanningResultSchema.parse(
      await this.unitOfWork.read((store) => store.moneyPlanning(context.subjectId, period)),
    );
  }
  async moneyImportHistory(context: RequestContext, input: unknown = {}) {
    if (!context.effects.has("money.entry.read")) throw permissionDenied("money.entry.read");
    const { cursor, ...parsed } = moneyImportHistoryInputSchema.parse(input);
    const signature = JSON.stringify([
      context.subjectId,
      parsed.platform ?? null,
      parsed.source_account ?? null,
      parsed.status ?? null,
    ]);
    const before = decodeCursor<TimedCursor & { version: number; signature: string }>(
      cursor,
      "import history cursor is invalid or does not match this query",
      (value) =>
        value.version === 1 &&
        value.signature === signature &&
        validTime(value.at) &&
        Date.parse(value.at) <= Date.parse(value.as_of),
    );
    const page = await this.unitOfWork.read((store) =>
      store.moneyImportHistory(context.subjectId, {
        ...parsed,
        ...(before ? { asOf: before.as_of, before: { at: before.at, id: before.id } } : {}),
      }),
    );
    const last = page.items.at(-1);
    const next =
      page.hasMore && last
        ? encodeCursor({ version: 1, signature, at: last.created_at, id: last.id, as_of: page.asOf })
        : null;
    return moneyImportHistoryResultSchema.parse({ items: page.items, next_cursor: next, as_of: page.asOf });
  }
  async moneyImportFile(context: RequestContext, fileId: string) {
    if (!context.effects.has("money.entry.read")) throw permissionDenied("money.entry.read");
    const value = await this.readSnapshot((store) => store.moneyImportFile(context.subjectId, fileId));
    if (value === undefined) throw notFound("statement file was not found");
    return moneyImportFileResultSchema.parse(value);
  }
  async moneyImportRules(context: RequestContext, input: unknown) {
    if (!context.effects.has("money.entry.read")) throw permissionDenied("money.entry.read");
    const { match_value, after } = moneyImportRulesInputSchema.parse(input);
    return moneyImportRulesResultSchema.parse(
      await this.unitOfWork.read((store) => store.moneyImportRules(context.subjectId, match_value, after)),
    );
  }
  async moneyImportReview(context: RequestContext, batchId: string) {
    if (!context.effects.has("money.entry.read")) throw permissionDenied("money.entry.read");
    const value = await this.readSnapshot((store) => store.moneyImportReview(context.subjectId, batchId));
    if (value === undefined) throw notFound("money import batch was not found");
    return moneyImportReviewResultSchema.parse(value);
  }
  async moneyImportMonth(context: RequestContext, input: unknown) {
    if (!context.effects.has("money.entry.read")) throw permissionDenied("money.entry.read");
    const { period } = moneyImportMonthInputSchema.parse(input);
    return moneyImportMonthResultSchema.parse(
      await this.unitOfWork.read((store) => store.moneyImportMonth(context.subjectId, period)),
    );
  }
  async captureCompletion(context: RequestContext, name: string, input: unknown) {
    if (!context.effects.has("library.item.read")) throw permissionDenied("library.item.read");
    const schema = captureCompletionQueries[name as keyof typeof captureCompletionQueries];
    if (!schema) throw notFound("Capture query");
    const parsed = schema.input.parse(input);
    const result: any = await this.readSnapshot((store) => {
      if (!store.captureCompletion) throw notFound("Capture storage");
      return store.captureCompletion(context.subjectId, name, parsed, context);
    });
    if (name === "life.capture_insights") {
      const date = (parsed as { date: string }).date;
      const today = await this.lifeToday(context, {
        date,
        time_zone: (parsed as { time_zone: string }).time_zone,
      });
      const facts: Array<{ label: string; value: string; unit: string }> = [];
      if (today.domains.meals)
        facts.push({ label: "当天已记录餐次", value: String(today.domains.meals.count), unit: "次" });
      for (const total of today.domains.money?.totals ?? [])
        facts.push({ label: "当天净支出", value: total.net_spending, unit: total.currency });
      if (today.domains.health)
        facts.push({ label: "当天健康记录", value: String(today.domains.health.facts), unit: "项" });
      result.daily_facts = facts;
    }
    return schema.result.parse(result);
  }
  async activitySource(context: RequestContext, input: unknown) {
    if (!context.effects.has("library.item.read")) throw permissionDenied("library.item.read");
    const parsed = activityActionInputSchema.parse(input);
    return this.readSnapshot(async (store) => {
      const source = await store.activitySource?.(context.subjectId, parsed.id);
      if (!source) throw notFound("Activity source");
      const result = activitySourceResultSchema.parse(source);
      if (result.assistant_excluded && assistantRequest(context)) throw notFound("Activity source");
      if (!context.effects.has("money.entry.read")) {
        result.consumption_record_id = null;
        result.related_consumption_record_id = null;
        delete result.linked_ledger;
        delete result.payment_result;
      } else if (result.payment_result) {
        result.consumption_record_id = result.payment_result.record_id;
      }
      if (!context.effects.has("life.project.read")) {
        result.project_id = null;
        result.project_title = null;
      }
      return result;
    });
  }
  async captureRecord(context: RequestContext, input: unknown) {
    if (!context.effects.has("library.item.read")) throw permissionDenied("library.item.read");
    const q = captureRecordInputSchema.parse(input);
    const row = await this.readSnapshot(
      (store) => store.captureRecord?.(context.subjectId, q.kind, q.id) ?? Promise.resolve(undefined),
    );
    if (!row) throw notFound("capture record was not found");
    const value = captureRecordResultSchema.parse({ kind: q.kind, record: row });
    if (value.record.id !== q.id) throw notFound("capture record was not found");
    if (value.kind === "capture_order" && !context.effects.has("money.entry.read")) {
      value.record.record_id = null;
      value.record.related_record_id = null;
      delete value.record.payment_result;
    }
    return value;
  }
  async captureWorkspace(context: RequestContext, input: unknown) {
    if (!context.effects.has("library.item.read")) throw permissionDenied("library.item.read");
    const parsed = captureDateSchema.parse(input);
    return this.readSnapshot(async (store) => {
      if (!store.captureWorkspace) throw invalidInput("Capture storage unavailable", []);
      const result = captureWorkspaceResultSchema.parse(
        await store.captureWorkspace(
          context.subjectId,
          parsed,
          context.effects.has("life.meal.read"),
          context.effects.has("money.entry.read"),
        ),
      );
      if (!context.effects.has("money.entry.read")) {
        delete result.ungrouped_payments;
        for (const order of result.orders) {
          order.record_id = null;
          order.related_record_id = null;
          delete order.payment_result;
        }
      }
      return result;
    });
  }
  async activityOrder(context: RequestContext, input: unknown) {
    if (!context.effects.has("library.item.read")) throw permissionDenied("library.item.read");
    const parsed = activityActionInputSchema.parse(input);
    const material = await this.readSnapshot(async (store) =>
      store.activityMaterial?.(context.subjectId, parsed.id, !assistantRequest(context)),
    );
    if (!material) throw notFound("Activity is unavailable");
    return activityOrderResultSchema.parse({
      activity_id: material.id,
      captured_at: material.captured_at,
      time_zone: material.time_zone,
      ...(context.effects.has("money.entry.read")
        ? {
            payment_result: material.payment_result,
            consumption_record_id: material.payment_result
              ? material.payment_result.record_id
              : (material.record_id ?? null),
          }
        : {}),
      ...inspectActivityOrder(
        material.text ?? "",
        material.paymentPlatform ?? capturedPaymentPlatform(material.app_package ?? ""),
        material.automaticPayment === true,
      ),
    });
  }
  async activities(context: RequestContext, input: unknown) {
    if (!context.effects.has("library.item.read")) throw permissionDenied("library.item.read");
    const parsed = activitiesInputSchema.parse(input);
    return this.unitOfWork.read(async (store) => {
      if (!store.activities) throw invalidInput("Activity storage is unavailable", []);
      return activitiesResultSchema.parse(
        await store.activities(context.subjectId, parsed, !assistantRequest(context)),
      );
    });
  }
  async mealDietReview(context: RequestContext, input: unknown) {
    if (!context.effects.has("life.meal.read")) throw permissionDenied("life.meal.read");
    const { meal_id } = mealDietReviewInputSchema.parse(input);
    const raw = await this.unitOfWork.read((store) => store.mealDietEvidence(context.subjectId, meal_id));
    if (!raw) throw notFound("meal was not found");
    return buildMealDietReview(raw);
  }
  async dietReview(context: RequestContext, input: unknown) {
    if (!context.effects.has("life.meal.read")) throw permissionDenied("life.meal.read");
    const parsed = dietReviewInputSchema.parse(input);
    const raw = await this.unitOfWork.read((store) =>
      store.dietReviewEvidence(context.subjectId, parsed, dietWindow(parsed), context.effects),
    );
    return buildDietReview(raw, parsed, context.effects.has("health.measurement.read"));
  }
  async wellnessReview(context: RequestContext, input: unknown) {
    for (const effect of ["life.meal.read", "health.measurement.read"])
      if (!context.effects.has(effect)) throw permissionDenied(effect);
    const parsed = wellnessReviewInputSchema.parse(input),
      window = wellnessWindow(parsed);
    const raw = await this.unitOfWork.read((store) =>
      store.wellnessReviewDays(context.subjectId, window.previousFrom, parsed.to),
    );
    return buildWellnessReview(raw.days, parsed, raw.as_of);
  }
  async healthWeek(context: RequestContext, input: unknown) {
    if (!context.effects.has("health.measurement.read")) throw permissionDenied("health.measurement.read");
    const parsed = healthWeekInputSchema.safeParse(input);
    if (!parsed.success)
      throw invalidInput("health week is invalid", [
        ...new Set(parsed.error.issues.map((issue) => String(issue.path[0] ?? "query"))),
      ]);
    const { to, days: period } = parsed.data;
    const days = await this.unitOfWork.read((store) => store.healthWeek(context.subjectId, to, period));
    return healthWeekResultSchema.parse({ to, days, ...(period === 7 ? {} : { period_days: period }) });
  }
  async healthDaily(context: RequestContext, date: string) {
    if (!context.effects.has("health.measurement.read")) throw permissionDenied("health.measurement.read");
    const value = await this.unitOfWork.read((store) => store.healthDaily(context.subjectId, date));
    if (value === undefined) throw notFound("health day was not found");
    return healthDailyResultSchema.parse(healthDailyWire(value));
  }
  async healthSleepInsights(context: RequestContext, input: unknown) {
    if (!context.effects.has("health.measurement.read")) throw permissionDenied("health.measurement.read");
    const parsed = healthSleepInsightsInputSchema.parse(input);
    const end = new Date(`${parsed.to}T00:00:00.000Z`);
    const from = new Date(end.getTime() - (parsed.days - 1) * 86_400_000).toISOString().slice(0, 10);
    const rows = await this.unitOfWork.read((store) =>
      store.healthSleepNights(context.subjectId, from, parsed.to),
    );
    return healthSleepInsightsResultSchema.parse(buildSleepInsights(rows, from, parsed.to));
  }
  async healthRecord(context: RequestContext, id: string) {
    if (!context.effects.has("health.measurement.read")) throw permissionDenied("health.measurement.read");
    const value = await this.unitOfWork.read((store) => store.healthRecord(context.subjectId, id));
    if (value === undefined) throw notFound("health record was not found");
    return healthRecordResultSchema.parse(healthRecordWire(value));
  }
  async standaloneVisit(context: RequestContext, id: string) {
    if (!context.effects.has("travel.trip.read")) throw permissionDenied("travel.trip.read");
    const input = resourceDetailInputSchema.safeParse({ id });
    if (!input.success) throw invalidInput("visit id is invalid", ["id"]);
    const visit = await this.unitOfWork.read((store) =>
      store.standaloneVisit(context.subjectId, input.data.id),
    );
    if (visit === undefined) throw notFound("visit was not found");
    return standaloneVisitResultSchema.parse(visit);
  }
  async travelTrip(context: RequestContext, id: string) {
    if (!context.effects.has("travel.trip.read")) throw permissionDenied("travel.trip.read");
    const value = await this.unitOfWork.read((store) => store.travelTrip(context.subjectId, id));
    if (value === undefined) throw notFound("trip was not found");
    const wire = travelTripResultSchema.parse(travelTripWire(value));
    if (!context.effects.has("money.entry.read"))
      for (const reservation of wire.reservations) delete reservation.fare_entry_id;
    return wire;
  }
  async recordPart(context: RequestContext, input: unknown) {
    const { kind, id, parent_id } = recordPartInputSchema.parse(input);
    const effect = recordPartEffects[kind];
    if (!context.effects.has(effect)) throw permissionDenied(effect);
    return this.unitOfWork.read(async (store) => {
      if (kind === "library_annotation") {
        const value = await store.libraryItem(context.subjectId, parent_id);
        if (value !== undefined) {
          const detail = libraryItemResultSchema.parse(value);
          const row = detail.annotations.find((entry) => entry.id === id && entry.item_id === parent_id);
          if (detail.item.state === "active" && detail.item.id === parent_id && row)
            return recordPartResultSchema.parse({
              kind,
              parent_id,
              parent_title: detail.item.title,
              record: row,
            });
        }
      } else if (kind === "service_card_use") {
        const result = await store.serviceCards(context.subjectId, { id: parent_id, limit: 1 }, id);
        const card = serviceCardsResultSchema.parse(result).items[0],
          row = card?.uses.find((entry) => entry.id === id);
        if (card?.id === parent_id && row)
          return recordPartResultSchema.parse({
            kind,
            parent_id,
            parent_title: card.name,
            unit_label: card.unit_label,
            record: row,
          });
      } else {
        const result = await store.intervalEvents(
          context.subjectId,
          { event_id: parent_id, limit: 1, history_limit: 1, offset: 0, as_of: "9999-12-31" },
          context.effects.has("money.entry.read"),
          context.effects.has("life.item.read"),
          id,
        );
        const event = intervalResultSchema.parse(result).events[0],
          occurrence = event?.history.find((entry) => entry.id === id);
        if (event?.id === parent_id && occurrence) {
          const { days_ago: _, ...record } = occurrence;
          return recordPartResultSchema.parse({ kind, parent_id, parent_title: event.name, record });
        }
      }
      throw notFound("record part not found");
    });
  }
  async assistantRecord(context: RequestContext, untrusted: unknown) {
    if (!context.effects.has("agent.run")) throw permissionDenied("agent.run");
    const { id, kind, thread_id } = assistantRecordInputSchema.parse(untrusted);
    if (kind === "assistant_thread" || kind === "assistant_message") {
      const row = await this.unitOfWork.read((store) =>
        store.assistantHistory(context.subjectId, id, thread_id),
      );
      if (!row) throw notFound("assistant record not found");
      return assistantRecordResultSchema.parse({
        ...row,
        kind,
        id,
        thread_id: thread_id ?? null,
        state: null,
        revision: null,
      });
    }
    const name =
      kind === "assistant_task"
        ? "agent.tasks"
        : kind === "assistant_intention"
          ? "agent.intentions"
          : "agent.learning";
    const args =
      kind === "assistant_task"
        ? { id, limit: 1, include_terminal: true }
        : { id, limit: 1, include_inactive: true, on: new Date().toISOString().slice(0, 10) };
    const page = foundationListSchema.parse(await this.foundation(context, name, args));
    const row = page.items[0];
    if (page.items.length !== 1 || row?.id !== id) throw notFound("assistant record not found");
    return assistantRecordResultSchema.parse({
      kind,
      id,
      thread_id: null,
      title: row.title ?? row.statement ?? row.key ?? id,
      text: row.statement ?? row.next_step ?? row.method ?? null,
      state: row.state ?? null,
      updated_at: row.updated_at,
      revision: row.revision,
    });
  }
  async travelRecord(context: RequestContext, input: unknown) {
    if (!context.effects.has("travel.trip.read")) throw permissionDenied("travel.trip.read");
    const query = travelRecordInputSchema.safeParse(input);
    if (!query.success)
      throw invalidInput(
        "invalid travel record",
        query.error.issues.map((issue) => issue.path.join(".")),
      );
    const q = query.data,
      record = await this.readSnapshot((store) => store.travelRecord(context.subjectId, q, context.effects));
    if (!record) throw notFound("travel record was not found");
    const value = travelRecordResultSchema.parse({ kind: q.kind, trip_id: q.trip_id ?? null, record });
    if (value.record.id !== q.id || ("trip_id" in value.record && value.record.trip_id !== q.trip_id))
      throw notFound("travel record was not found");
    return value;
  }
  async travelWorkspace(context: RequestContext, input: unknown = {}) {
    if (!context.effects.has("travel.trip.read")) throw permissionDenied("travel.trip.read");
    const parsed = travelWorkspaceInputSchema.safeParse(input);
    if (!parsed.success)
      throw invalidInput(
        "travel workspace query is invalid",
        parsed.error.issues.map((issue) => issue.path.join(".")),
      );
    const value = await this.unitOfWork.read((store) =>
      store.travelWorkspace(context.subjectId, parsed.data.trip_id, context.effects.has("money.entry.read")),
    );
    if (value === undefined) throw notFound("trip was not found");
    const workspace = travelWorkspaceResultSchema.parse(value);
    if (!context.effects.has("money.entry.read")) delete workspace.trip_spending;
    for (const track of workspace.tracks) track.distance_m = trackDistanceMeters(track.points);
    return workspace;
  }
  async travelExport(context: RequestContext, input: unknown) {
    if (!context.effects.has("travel.trip.read")) throw permissionDenied("travel.trip.read");
    const parsed = travelExportInputSchema.safeParse(input);
    if (!parsed.success)
      throw invalidInput(
        "travel export query is invalid",
        parsed.error.issues.map((issue) => issue.path.join(".")),
      );
    const raw = (await this.unitOfWork.read((store) =>
      store.travelExportData(context.subjectId, parsed.data.trip_id),
    )) as
      | {
          trip: { id: string; title: string; starts_on: string; ends_on: string; note?: string | null };
          tracks: Array<{ name: string; points: TravelTrackPoint[] }>;
        }
      | undefined;
    if (!raw) throw notFound("trip was not found");
    let content: string, mimeType: string, extension: string;
    if (parsed.data.format === "bundle") {
      content = serializeTravelBundle({ format: "shadow-life.travel-bundle.v1", exported_trip: raw });
      mimeType = "application/json";
      extension = "json";
    } else if (parsed.data.format === "gpx") {
      content = serializeGpx(raw.trip.title, raw.tracks);
      mimeType = "application/gpx+xml";
      extension = "gpx";
    } else {
      content = serializeTripIcs(raw.trip);
      mimeType = "text/calendar";
      extension = "ics";
    }
    return travelExportResultSchema.parse(
      portableDocument(parsed.data.format, `${raw.trip.id}.${extension}`, mimeType, content),
    );
  }
  async previewTravelPortable(context: RequestContext, input: unknown) {
    if (!context.effects.has("travel.trip.read")) throw permissionDenied("travel.trip.read");
    const parsed = previewTravelPortableInputSchema.safeParse(input);
    if (!parsed.success)
      throw invalidInput(
        "portable travel input is invalid",
        parsed.error.issues.map((issue) => issue.path.join(".")),
      );
    if (Buffer.byteLength(parsed.data.content, "utf8") > 900_000)
      throw invalidInput("portable travel input exceeds 900000 bytes", ["content"]);
    if (parsed.data.format === "gpx") {
      let track;
      try {
        track = parseGpx(parsed.data.content);
      } catch (error) {
        throw invalidInput(error instanceof Error ? error.message : "GPX is invalid", ["content"]);
      }
      const latitudes = track.points.map((point) => point.latitude),
        longitudes = track.points.map((point) => point.longitude);
      return previewTravelPortableResultSchema.parse({
        format: "gpx",
        sha256: portableDocument("gpx", "preview.gpx", "application/gpx+xml", parsed.data.content).sha256,
        name: track.name,
        points: track.points.length,
        bounds: {
          south: Math.min(...latitudes),
          west: Math.min(...longitudes),
          north: Math.max(...latitudes),
          east: Math.max(...longitudes),
        },
      });
    }
    let decoded: unknown;
    try {
      decoded = JSON.parse(parsed.data.content);
    } catch {
      throw invalidInput("Travel Bundle is not valid JSON", ["content"]);
    }
    const bundle = travelBundleSchema.safeParse(decoded);
    if (!bundle.success)
      throw invalidInput(
        "Travel Bundle structure is invalid",
        bundle.error.issues.map((issue) => `content.${issue.path.join(".")}`),
      );
    try {
      validateTravelBundleSemantics(bundle.data);
    } catch (error) {
      throw invalidInput(error instanceof Error ? error.message : "Travel Bundle semantics are invalid", [
        "content",
      ]);
    }
    const value = bundle.data.exported_trip;
    return previewTravelPortableResultSchema.parse({
      format: "bundle",
      sha256: portableDocument("bundle", "preview.json", "application/json", parsed.data.content).sha256,
      trip: {
        id: value.trip.id,
        title: value.trip.title,
        starts_on: value.trip.starts_on,
        ends_on: value.trip.ends_on,
        time_zone: value.trip.time_zone,
      },
      counts: {
        places: value.places.length,
        maps: value.maps.length,
        reservations: value.reservations.length,
        segments: value.segments.length,
        visits: value.visits.length,
        day_plans: value.day_plans.length,
        plan_versions: value.plan_versions.length,
        tracks: value.tracks.length,
      },
    });
  }
  async libraryItem(context: RequestContext, id: string) {
    if (!context.effects.has("library.item.read")) throw permissionDenied("library.item.read");
    return this.unitOfWork.read(async (store) => {
      const value = await store.libraryItem(context.subjectId, id);
      if (value === undefined) throw notFound("library item was not found");
      const detail = libraryItemResultSchema.parse(value);
      const revision = detail.revisions.find((r) => r.revision === detail.item.current_revision);
      const source = detail.sources[0]?.source;
      if (
        detail.item.state !== "active" ||
        detail.item.item_type !== "image" ||
        !revision ||
        !source?.asset_version_id
      )
        return detail;
      const canReadLedger = context.effects.has("money.entry.read");
      const capture = await store.screenshotSource?.(context.subjectId, id, canReadLedger);
      if (!capture) return detail;
      const job = detail.processing_jobs.find(
        (j) =>
          j.id === revision.source_processing_job_id && j.source_asset_version_id === source.asset_version_id,
      );
      const text =
        job?.suggestion?.content ?? revision.text ?? (revision.revision === 1 ? capture.text : null) ?? "";
      const fields = inspectLibraryOrder(text, capturedPaymentPlatform(capture.app_package ?? ""));
      // A batch with no unique payment must not fall back to one segment's parsed transaction.
      let recordId = canReadLedger ? capture.orderRecordId : undefined;
      if (
        canReadLedger &&
        recordId === undefined &&
        fields.transaction_id &&
        fields.status === "paid" &&
        fields.direction === "expense" &&
        fields.payment_currency === "CNY" &&
        fields.paid_amount
      ) {
        recordId = await store.screenshotRecord?.(
          context.subjectId,
          id,
          fields.transaction_id,
          fields.paid_amount,
        );
      }
      detail.payment_observation = {
        source_id: source.id,
        asset_version_id: source.asset_version_id,
        item_revision: revision.revision,
        processing_job_id: revision.source_processing_job_id,
        captured_at: source.captured_at,
        time_zone: source.time_zone,
        merchant: fields.merchant,
        product: fields.product,
        paid_amount: fields.paid_amount,
        payment_time: fields.payment_time,
        transaction_id: fields.transaction_id,
        issues: fields.issues,
        order_id: fields.order_id,
        order_time: fields.order_time,
        ...(fields.price_check ? { price_check: fields.price_check } : {}),
        ...(recordId ? { consumption_record_id: recordId } : {}),
      };
      return detail;
    });
  }
  async libraryProcessingQueue(context: RequestContext, input: unknown = {}) {
    if (!context.effects.has("library.processor.write")) throw permissionDenied("library.processor.write");
    if (!context.effects.has("library.asset.read")) throw permissionDenied("library.asset.read");
    const parsed = libraryProcessingQueueInputSchema.safeParse(input);
    if (!parsed.success)
      throw invalidInput(
        "library processing queue query is invalid",
        parsed.error.issues.map((issue) => issue.path.join(".")),
      );
    return libraryProcessingQueueResultSchema.parse(
      await this.unitOfWork.read((store) =>
        store.libraryProcessingQueue(context.subjectId, parsed.data.kind, parsed.data.limit),
      ),
    );
  }
  async agentContextPack(context: RequestContext, input: unknown, threadId?: string) {
    if (!context.effects.has("agent.run")) throw permissionDenied("agent.run");
    const parsed = agentContextPackInputSchema.safeParse(input);
    if (!parsed.success)
      throw invalidInput(
        "context pack query is invalid",
        parsed.error.issues.map((issue) => issue.path.join(".")),
      );
    const value = (await this.unitOfWork.read((store) =>
      store.agentContextPack(context.subjectId, parsed.data.context_pack_id, threadId),
    )) as { object_refs?: Array<{ kind: string }> } | undefined;
    if (!value) throw notFound("active context pack was not found");
    for (const ref of value.object_refs ?? []) {
      const effect = objectEffect(ref.kind);
      if (!context.effects.has(effect)) throw permissionDenied(effect);
    }
    return agentContextPackResultSchema.parse(value);
  }
  async agentMemories(context: RequestContext, input: unknown = {}) {
    if (!context.effects.has("agent.run")) throw permissionDenied("agent.run");
    const parsed = agentMemoriesInputSchema.safeParse(input);
    if (!parsed.success)
      throw invalidInput(
        "memory query is invalid",
        parsed.error.issues.map((issue) => issue.path.join(".")),
      );
    const page = await this.unitOfWork.read((store) =>
      store.agentMemories(context.subjectId, parsed.data.category, parsed.data.limit),
    );
    return agentMemoriesResultSchema.parse({
      items: page.items.filter(
        (value) =>
          Array.isArray(value.evidence_refs) &&
          value.evidence_refs.every(
            (ref) =>
              ref &&
              typeof ref === "object" &&
              context.effects.has(objectEffect(String((ref as { kind?: unknown }).kind))),
          ),
      ),
      as_of: page.asOf,
    });
  }
  async notifications(context: RequestContext, input: unknown = {}) {
    if (!context.effects.has("notifications.read")) throw permissionDenied("notifications.read");
    const parsed = notificationsInputSchema.safeParse(input);
    if (!parsed.success)
      throw invalidInput(
        "notification query is invalid",
        parsed.error.issues.map((issue) => issue.path.join(".")),
      );
    const { read_state: readState, timing } = parsed.data;
    const money = context.effects.has("money.entry.read"),
      library = context.effects.has("library.item.read");
    const filter = readState || timing ? JSON.stringify([readState, timing]) : undefined;
    const before = decodeCursor<NotificationCursor>(
      parsed.data.cursor,
      "notification cursor is invalid",
      (value) => value.filter === filter && validTime(value.at),
    );
    const page = (await this.unitOfWork.read((store) =>
      store.notifications(context.subjectId, {
        limit: parsed.data.limit,
        ...(readState ? { readState } : {}),
        ...(timing ? { timing } : {}),
        ...(before ? { asOf: before.as_of, before: { at: before.at, id: before.id } } : {}),
      }),
    )) as {
      items: Array<Record<string, unknown> & { id: string; _page_at: string }>;
      hasMore: boolean;
      preferences: unknown;
      asOf: string;
    };
    const last = page.items.at(-1),
      next =
        page.hasMore && last
          ? encodeCursor<NotificationCursor>({
              at: last._page_at,
              id: last.id,
              as_of: page.asOf,
              ...(filter ? { filter } : {}),
            })
          : null,
      items = page.items.map(({ _page_at, _source_type, _source_id, _library_item_id, _due_on, ...item }) => {
        const target =
          _source_type === "library_processing_job" && library && typeof _library_item_id === "string"
            ? { kind: "library_item", id: _library_item_id, on: null }
            : (_source_type === "recurring_occurrence" || _source_type === "use_cycle") &&
                money &&
                typeof _source_id === "string"
              ? { kind: _source_type, id: _source_id, on: typeof _due_on === "string" ? _due_on : null }
              : null;
        return target ? { ...item, target } : item;
      });
    return notificationsResultSchema.parse({
      items,
      next_cursor: next,
      preferences: page.preferences,
      as_of: page.asOf,
    });
  }
  async ownedItems(context: RequestContext, input: unknown = {}) {
    if (!context.effects.has("life.item.read")) throw permissionDenied("life.item.read");
    const parsed = ownedItemsInputSchema.safeParse(input);
    if (!parsed.success)
      throw invalidInput(
        "owned item query is invalid",
        parsed.error.issues.map((issue) => issue.path.join(".")),
      );
    const { state, limit, id, query, offset = 0, deadline, time_zone } = parsed.data;
    const on = deadline
      ? assessmentDate(new Date().toISOString(), time_zone, parsed.data.on)
      : parsed.data.on;
    const page = {
      offset,
      ...(deadline && on
        ? { window: { kind: deadline, on, days: deadline === "return" ? returnDays : warrantyDays } }
        : {}),
    };
    const raw = ownedItemsResultSchema.parse(
      await this.unitOfWork.read((store) =>
        store.ownedItems(
          context.subjectId,
          state,
          limit + 1,
          {
            purchase: context.effects.has("life.meal.read"),
            library: context.effects.has("library.item.read"),
            money: context.effects.has("money.entry.read"),
          },
          id,
          query,
          page,
        ),
      ),
    );
    const until = assessmentDate(raw.as_of, time_zone, on);
    const items = raw.items
      .slice(0, limit)
      .map((item) => ({ ...item, ...holdingCost(item, until, context.effects.has("money.entry.read")) }));
    return ownedItemsResultSchema.parse({
      ...raw,
      items,
      truncated: raw.items.length > parsed.data.limit,
      attention: buildItemAttention(items, raw.as_of, time_zone, on),
    });
  }
  async lifeReviews(context: RequestContext, input: unknown = {}) {
    if (!context.effects.has("life.review.read")) throw permissionDenied("life.review.read");
    const parsed = lifeReviewsInputSchema.safeParse(input);
    if (!parsed.success)
      throw invalidInput(
        "life review query is invalid",
        parsed.error.issues.map((issue) => issue.path.join(".")),
      );
    const effects = {
      money: "money.entry.read",
      meals: "life.meal.read",
      health: "health.measurement.read",
      items: "life.item.read",
      library: "library.item.read",
    };
    const authorized = Object.entries(effects)
      .filter(([, effect]) => context.effects.has(effect))
      .map(([domain]) => domain);
    const { id, limit, ...filters } = parsed.data;
    const page = lifeReviewsResultSchema.parse(
      await this.unitOfWork.read((store) =>
        store.lifeReviews(context.subjectId, limit + 1, authorized, id, filters),
      ),
    );
    return {
      ...page,
      items: page.items.slice(0, limit),
      ...(page.items.length > limit ? { next_offset: (filters.offset ?? 0) + limit } : {}),
    };
  }
  async lifeProjects(context: RequestContext, input: unknown = {}) {
    if (!context.effects.has("life.project.read")) throw permissionDenied("life.project.read");
    const parsed = lifeProjectsInputSchema.safeParse(input);
    if (!parsed.success)
      throw invalidInput(
        "life project query is invalid",
        parsed.error.issues.map((issue) => issue.path.join(".")),
      );
    const effects = {
        trip: "travel.trip.read",
        health_plan: "health.measurement.read",
        recurring_plan: "money.entry.read",
        owned_item: "life.item.read",
        library_item: "library.item.read",
        money_entry: "money.entry.read",
        meal: "life.meal.read",
        recipe: "life.meal.read",
      } as const,
      kinds = Object.entries(effects)
        .filter(([, effect]) => context.effects.has(effect))
        .map(([kind]) => kind);
    const { offset = 0, query, action_due, on, id, state, limit } = parsed.data;
    const result = lifeProjectsResultSchema.parse(
      await this.unitOfWork.read((store) =>
        store.lifeProjects(context.subjectId, state, limit + 1, kinds, id, {
          offset,
          ...(query ? { query } : {}),
          ...(action_due ? { actionDue: action_due } : {}),
          ...(on ? { on } : {}),
        }),
      ),
    );
    return {
      ...result,
      items: result.items.slice(0, limit),
      ...(result.items.length > limit ? { next_offset: offset + limit } : {}),
    };
  }
  async planningAgenda(context: RequestContext, input: unknown) {
    const parsed = planningAgendaInputSchema.safeParse(input);
    if (!parsed.success)
      throw invalidInput(
        "planning agenda query is invalid",
        parsed.error.issues.map((issue) => issue.path.join(".")),
      );
    const visibility = {
      includeProjects: context.effects.has("life.project.read"),
      includeMoney: context.effects.has("money.entry.read"),
      includeHealth: context.effects.has("health.measurement.read"),
    };
    if (!Object.values(visibility).some(Boolean)) throw permissionDenied("life.project.read");
    const value = await this.unitOfWork.read((store) =>
      store.planningAgenda(context.subjectId, {
        openOnly: parsed.data.view === "open",
        offset: parsed.data.offset ?? 0,
        fromOn: parsed.data.from_on,
        toOnExclusive: parsed.data.to_on_exclusive,
        timeZone: parsed.data.time_zone,
        limit: parsed.data.limit,
        ...visibility,
      }),
    );
    return planningAgendaResultSchema.parse({
      from_on: parsed.data.from_on,
      to_on_exclusive: parsed.data.to_on_exclusive,
      time_zone: parsed.data.time_zone,
      items: value.items,
      truncated: value.truncated,
      as_of: value.asOf,
    });
  }
  async kitchenRecord(context: RequestContext, input: unknown) {
    const parsed = kitchenRecordInputSchema.safeParse(input);
    if (!parsed.success)
      throw invalidInput(
        "invalid kitchen record",
        parsed.error.issues.map((issue) => issue.path.join(".")),
      );
    const { kind, id } = parsed.data;
    const permission = kind === "recipe" ? "life.meal.read" : "life.meal_plan.read";
    if (!context.effects.has(permission)) throw permissionDenied(permission);
    const row = await this.unitOfWork.read(async (store) => {
      if (kind === "recipe")
        return foodCatalogResultSchema
          .parse(await store.foodCatalog(context.subjectId, undefined, 1, id))
          .recipes.find((r) => r.id === id);
      const data = mealPlanningResultSchema.parse(
        await store.mealPlanning(context.subjectId, 1, { kind, id }),
      );
      const rows =
        kind === "meal_plan"
          ? data.meal_plans
          : kind === "shopping_list"
            ? data.shopping_lists
            : data.stock_lots;
      return rows.find((r) => r.id === id);
    });
    if (!row) throw notFound("kitchen record was not found");
    return kitchenRecordResultSchema.parse({ kind, record: row });
  }
  async mealPlanning(context: RequestContext, input: unknown = {}) {
    if (!context.effects.has("life.meal_plan.read")) throw permissionDenied("life.meal_plan.read");
    const parsed = mealPlanningInputSchema.safeParse(input);
    if (!parsed.success)
      throw invalidInput(
        "meal planning query is invalid",
        parsed.error.issues.map((issue) => issue.path.join(".")),
      );
    const { plan_date, after_plan_id, limit } = parsed.data;
    const { stock_q: q, stock_state: state, stock_offset: offset, time_zone } = parsed.data;
    const on = assessmentDate(new Date().toISOString(), time_zone, parsed.data.on);
    const raw = mealPlanningResultSchema.parse(
      await this.unitOfWork.read((store) =>
        store.mealPlanning(
          context.subjectId,
          plan_date ? limit + 1 : limit,
          undefined,
          plan_date ? { date: plan_date, after: after_plan_id } : undefined,
          offset,
          { q, state, on, soonDays: stockSoonDays },
        ),
      ),
    );
    const attention = buildStockAttention(raw.stock_lots, raw.as_of, time_zone, on);
    if (!plan_date) return { ...raw, stock_attention: attention };
    const plans = raw.meal_plans.slice(0, limit),
      ids = new Set(plans.map((plan) => plan.id));
    return {
      ...raw,
      meal_plans: plans,
      shopping_lists: raw.shopping_lists.filter((list) => ids.has(list.meal_plan_id)),
      stock_attention: attention,
      plan_date,
      next_plan_id: raw.meal_plans.length > limit ? plans.at(-1)!.id : null,
    };
  }
  async purchaseItems(context: RequestContext, query: string | undefined, limit = 50) {
    if (!context.effects.has("life.meal.read")) throw permissionDenied("life.meal.read");
    if (!Number.isInteger(limit) || limit < 1 || limit > 100)
      throw invalidInput("limit must be between 1 and 100", ["limit"]);
    if (query !== undefined && query.length > 200) throw invalidInput("query is too long", ["q"]);
    return this.unitOfWork.read((store) =>
      store.purchaseItems(context.subjectId, query?.trim().toLocaleLowerCase() || undefined, limit),
    );
  }
  async foreignEntries(context: RequestContext, input: unknown = {}) {
    if (!context.effects.has("money.entry.read")) throw permissionDenied("money.entry.read");
    const parsed = foreignEntriesInputSchema.safeParse(input);
    if (!parsed.success)
      throw invalidInput(
        "foreign entry query is invalid",
        parsed.error.issues.map((issue) => issue.path.join(".")),
      );
    const includeTrip = context.effects.has("travel.trip.read");
    if (parsed.data.trip_id && !includeTrip) throw permissionDenied("travel.trip.read");
    return foreignEntriesResultSchema.parse(
      await this.unitOfWork.read((store) =>
        store.foreignEntries(
          context.subjectId,
          parsed.data.trip_id,
          parsed.data.limit,
          includeTrip,
          parsed.data.settlement_state,
          parsed.data.id,
        ),
      ),
    );
  }
  async agentPersonalContext(context: RequestContext) {
    const aliasKinds = [
        ...(context.effects.has("life.meal.read") ? ["food", "meal_template"] : []),
        ...(context.effects.has("money.entry.read") ? ["merchant", "payment_method"] : []),
      ],
      includeMealTemplates = context.effects.has("life.meal.read");
    if (!aliasKinds.length && !includeMealTemplates) return { aliases: [], mealTemplates: [] };
    return this.unitOfWork.read((store) =>
      store.agentPersonalContext(context.subjectId, aliasKinds, includeMealTemplates),
    );
  }
  private overviewDomains(
    context: RequestContext,
    requested?: readonly LifeOverviewDomain[],
  ): LifeOverviewDomain[] {
    const available = (Object.keys(overviewEffects) as LifeOverviewDomain[])
      .filter((domain) => context.effects.has(overviewEffects[domain]))
      .sort();
    if (!requested) return available;
    for (const domain of requested)
      if (!available.includes(domain)) throw permissionDenied(overviewEffects[domain]);
    return [...new Set(requested)].sort();
  }
}
