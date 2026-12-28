import type {
  DomainRecordSummary,
  ExecutionResult,
  LifeOverviewDomain,
  LifeTimelineItem,
  MealView,
  MoneySummary,
  PlanningAgendaItem,
  RecordMealInput,
  UniversalCommandEnvelope,
} from "@shadow/contracts";
import type { DietEvidence, MealDietEvidence } from "./diet-review.js";
import type { DailyRecordCheckRawData } from "./daily-record-check.js";
import type { ConsumptionStatsRawData, ConsumptionStatsRawPurchase } from "./consumption-stats.js";

export type ConsumptionWindow = { fromOn: string; toOnExclusive: string; timeZone: string };

export type DomainRecordPageItem = DomainRecordSummary & { readonly _page_at: string };

export interface RequestContext {
  readonly actorId: string;
  readonly subjectId: string;
  readonly oidcSubject?: string;
  readonly clientId: string;
  readonly issuer?: string;
  readonly environmentId?: string;
  readonly displayName?: string;
  readonly authorizationRevision?: number;
  readonly effects: ReadonlySet<string>;
  readonly traceId: string;
  readonly uploadBatchId?: string;
  readonly agentRun?: { readonly runId: string; readonly ownerId: string; readonly toolCallId: string };
  readonly writeEpochs?: Readonly<Partial<Record<"health" | "ledger", number>>>;
}

export interface StoredOperation {
  readonly uploadBatchId?: string;
  readonly actorId?: string;
  readonly clientId?: string;
  readonly agentRunId?: string;
  readonly agentToolCallId?: string;
  readonly executionId: string;
  readonly subjectId: string;
  readonly commandId: string;
  readonly capability: string;
  readonly legacyCapabilityVersion?: number;
  readonly fingerprint: string;
  readonly result: ExecutionResult;
}

export interface TransactionStore {
  readonly foundation?: import("./foundation.js").FoundationStore;
  assertAgentRun(subjectId: string, runId: string, ownerId: string): Promise<void>;
  lockCommand(subjectId: string, commandId: string): Promise<void>;
  assertWriteDomains(
    domains: readonly ("health" | "ledger")[],
    expected?: Readonly<Partial<Record<"health" | "ledger", number>>>,
  ): Promise<void>;
  findOperation(subjectId: string, commandId: string): Promise<StoredOperation | undefined>;
  resolveSource(value: {
    proposedId: string;
    subjectId: string;
    source: NonNullable<RecordMealInput["source"]>;
  }): Promise<string>;
  insertMeal(value: { id: string; subjectId: string; input: RecordMealInput }): Promise<void>;
  insertIntakeItem(value: {
    id: string;
    subjectId: string;
    mealId: string;
    position: number;
    item: RecordMealInput["items"][number];
  }): Promise<void>;
  insertMoneyEntry(value: {
    id: string;
    subjectId: string;
    mealId: string;
    payment: NonNullable<RecordMealInput["payment"]>;
    occurredOn: string;
    occurredAt?: string;
    timeZone: string;
  }): Promise<void>;
  linkMealSource(
    mealId: string,
    sourceId: string,
    role?: "evidence" | "meal_photo" | "order_screenshot" | "replacement",
  ): Promise<void>;
  insertOperation(value: StoredOperation): Promise<void>;
  insertOutbox(value: {
    id: string;
    subjectId: string;
    eventType: string;
    aggregateId: string;
    payload: unknown;
  }): Promise<void>;
  getOperationByExecutionId(subjectId: string, executionId: string): Promise<StoredOperation | undefined>;
  listMeals(
    subjectId: string,
    options: {
      limit: number;
      includeMoney: boolean;
      includeEvidence?: boolean;
      occurredOn?: string;
      asOf?: string;
      before?: { on: string; at: string; id: string };
    },
  ): Promise<{ items: readonly (MealView & { _page_at: string })[]; hasMore: boolean; asOf: string }>;
  foodCatalog(
    subjectId: string,
    query: string | undefined,
    limit: number,
    recipeId?: string,
  ): Promise<unknown>;
  summarizeMoney(subjectId: string, period?: string): Promise<MoneySummary>;
  executeDomainWrite(value: {
    subjectId: string;
    command: UniversalCommandEnvelope;
    context?: RequestContext;
    requirePaidMealConsumption?: boolean;
    nextId(type: string): string;
  }): Promise<{
    resources: ExecutionResult["resources"];
    actualValues: ExecutionResult["actual_values"];
    warnings?: string[];
  }>;
  listDomain(
    subjectId: string,
    domain: "money" | "health" | "travel" | "library",
    options: {
      id?: string;
      view?: "events" | "facts";
      includePurchase?: boolean;
      query?: string;
      period?: string;
      currency?: string;
      entryType?: string;
      itemTypes?: string[];
      tag?: string;
      documentKind?: string;
      documentFrom?: string;
      documentTo?: string;
      readingStatus?: "unread" | "active" | "completed";
      on?: string;
      category?: string;
      orderByOccurrence?: boolean;
      limit: number;
      asOf?: string;
      before?: { on?: string; at: string; kind: string; id: string };
    },
  ): Promise<{ items: readonly DomainRecordPageItem[]; hasMore: boolean; asOf: string }>;
  captureCompletion?(
    subjectId: string,
    name: string,
    input: unknown,
    context: RequestContext,
  ): Promise<unknown>;
  captureRecord?(
    subject: string,
    kind: "recording" | "capture_order",
    id: string,
  ): Promise<unknown | undefined>;
  captureWorkspace?(
    subjectId: string,
    input: { date: string; time_zone: string; recordings_before_id?: string | undefined },
    canReadMeals?: boolean,
    canReadMoney?: boolean,
  ): Promise<unknown>;
  activitySource?(subjectId: string, id: string): Promise<unknown>;
  activityMaterial?(
    subjectId: string,
    id: string,
    includeExcluded?: boolean,
  ): Promise<
    | {
        id: string;
        text: string | null;
        app_package?: string | null;
        captured_at?: string;
        time_zone?: string;
        record_id?: string | null;
        payment_result?: import("@shadow/contracts").PaymentResult | undefined;
        automaticPayment?: boolean;
        paymentPlatform?: string;
      }
    | undefined
  >;
  activities?(
    subjectId: string,
    input: import("@shadow/contracts").ActivitiesInput,
    includeExcluded?: boolean,
  ): Promise<unknown>;
  healthReleaseHistory(
    subjectId: string,
    input: { from: string; to: string; limit: number },
  ): Promise<unknown>;
  morningWindow(subjectId: string, to: string, timeZone: string): Promise<unknown>;
  kitchenDay(subjectId: string, on: string, includePrices: boolean): Promise<unknown>;
  stockRecipes(subjectId: string, input: import("@shadow/contracts").StockRecipeQuery): Promise<unknown>;
  purchasePrices(subjectId: string, input: import("@shadow/contracts").PriceQuery): Promise<unknown>;
  amountEvidence(subjectId: string, recordId: string, canReadLibrary: boolean, id?: string): Promise<unknown>;
  intervalEvents(
    subjectId: string,
    input: import("@shadow/contracts").IntervalQuery,
    canReadCards: boolean,
    canReadItems: boolean,
    occurrenceId?: string,
  ): Promise<unknown>;
  dishPreferences(
    subjectId: string,
    input: import("@shadow/contracts").DishPreferenceQuery,
  ): Promise<unknown>;
  destinations(subjectId: string, input: import("@shadow/contracts").DestinationQuery): Promise<unknown>;
  routeComparison(
    subjectId: string,
    input: ReturnType<typeof import("@shadow/contracts").routeComparisonInputSchema.parse>,
    effects: ReadonlySet<string>,
  ): Promise<unknown>;
  eveningSleep(
    subjectId: string,
    input: ReturnType<typeof import("@shadow/contracts").eveningSleepInputSchema.parse>,
    effects: ReadonlySet<string>,
  ): Promise<unknown>;
  librarySavedFilters(
    subjectId: string,
    input: ReturnType<typeof import("@shadow/contracts").savedFiltersInputSchema.parse>,
    effects: ReadonlySet<string>,
  ): Promise<unknown>;
  tripDiary(
    subjectId: string,
    input: ReturnType<typeof import("@shadow/contracts").tripDiaryInputSchema.parse>,
    effects: ReadonlySet<string>,
  ): Promise<unknown>;
  merchantMenu(
    subjectId: string,
    input: ReturnType<typeof import("@shadow/contracts").merchantMenuInputSchema.parse>,
    effects: ReadonlySet<string>,
  ): Promise<unknown>;
  returnCases(
    subjectId: string,
    input: ReturnType<typeof import("@shadow/contracts").returnCasesInputSchema.parse>,
    effects: ReadonlySet<string>,
  ): Promise<unknown>;
  consumptionSources(
    subjectId: string,
    input: ReturnType<typeof import("@shadow/contracts").consumptionSourcesInputSchema.parse>,
    effects: ReadonlySet<string>,
  ): Promise<unknown>;
  railTicket(
    subjectId: string,
    input: ReturnType<typeof import("@shadow/contracts").railTicketInputSchema.parse>,
    effects: ReadonlySet<string>,
  ): Promise<unknown>;
  containers(
    subjectId: string,
    input: ReturnType<typeof import("@shadow/contracts").containerQuerySchema.parse>,
    effects: ReadonlySet<string>,
  ): Promise<unknown>;
  labResults(
    subjectId: string,
    input: ReturnType<typeof import("@shadow/contracts").labCompareInputSchema.parse>,
    effects: ReadonlySet<string>,
  ): Promise<unknown>;
  episodes(
    subjectId: string,
    input: ReturnType<typeof import("@shadow/contracts").episodesInputSchema.parse>,
    effects: ReadonlySet<string>,
  ): Promise<unknown>;
  clips(
    subjectId: string,
    input: ReturnType<typeof import("@shadow/contracts").clipsInputSchema.parse>,
    effects: ReadonlySet<string>,
  ): Promise<unknown>;
  offlineDay(
    subjectId: string,
    input: ReturnType<typeof import("@shadow/contracts").offlineDayInputSchema.parse>,
    effects: ReadonlySet<string>,
  ): Promise<unknown>;
  reconcileExpenses(
    subjectId: string,
    input: ReturnType<typeof import("@shadow/contracts").reconciliationInputSchema.parse>,
    effects: ReadonlySet<string>,
  ): Promise<unknown>;
  tripConnections(subjectId: string, tripId: string): Promise<unknown>;
  exerciseHistory(
    subjectId: string,
    input: import("@shadow/contracts").ExerciseHistoryInput,
  ): Promise<unknown>;
  workoutProgressionPlans(
    subjectId: string,
    planId?: string,
  ): Promise<import("./workout-progression.js").WorkoutProgressionPlan[]>;
  healthTrendBatch(
    subjectId: string,
    input: { metric_keys: string[]; from?: string | undefined; to?: string | undefined; limit: number },
  ): Promise<unknown>;
  healthTrend(
    subjectId: string,
    input: {
      metric_key: string;
      original_field?: string | undefined;
      from?: string | undefined;
      to?: string | undefined;
      limit: number;
    },
  ): Promise<unknown>;
  healthSources(subjectId: string): Promise<unknown>;
  lifeToday(
    subjectId: string,
    date: string,
    timeZone: string,
    domains: readonly LifeOverviewDomain[],
    dueOffset?: number,
  ): Promise<unknown>;
  dailyRecordCheck(
    subjectId: string,
    date: string,
    timeZone: string,
    includeDiary?: boolean,
  ): Promise<DailyRecordCheckRawData>;
  lifeTimeline(
    subjectId: string,
    domains: readonly LifeOverviewDomain[],
    options: {
      view?: "events" | "facts";
      includePurchase?: boolean;
      excludeCaptures?: boolean;
      includeItems?: boolean;
      includePlans?: boolean;
      date?: string;
      includeMonth?: boolean;
      anniversaries?: { dates: readonly string[]; limitPerDay: number };
      timeZone?: string;
      limit: number;
      asOf?: string;
      before?: { at: string; domain: string; kind: string; id: string };
    },
  ): Promise<{
    items: readonly LifeTimelineItem[];
    hasMore: boolean;
    asOf: string;
    total: number;
    days?: Array<{ date: string; total: number }>;
  }>;
  lifeDayLinks(
    subjectId: string,
    items: readonly LifeTimelineItem[],
    effects: ReadonlySet<string>,
  ): Promise<
    Record<
      string,
      Array<{
        domain: "meals" | "money" | "travel" | "library" | "items";
        kind: string;
        id: string;
        title: string;
      }>
    >
  >;
  lifeSearch(
    subjectId: string,
    domains: readonly LifeOverviewDomain[],
    options: {
      view?: "events" | "facts";
      includePurchase?: boolean;
      includeLedger?: boolean;
      query: string;
      fromOn?: string;
      toOnExclusive?: string;
      limit: number;
      asOf?: string;
      before?: { on: string; domain: LifeOverviewDomain; kind: string; id: string };
    },
  ): Promise<{
    items: readonly import("@shadow/contracts").LifeSearchItem[];
    hasMore: boolean;
    asOf: string;
  }>;
  diningPurchases(subjectId: string, input: ConsumptionWindow): Promise<ConsumptionStatsRawPurchase[]>;
  consumptionStatsData(
    subjectId: string,
    input: ConsumptionWindow & { includeMoney: boolean },
  ): Promise<ConsumptionStatsRawData>;
  lifeRecord(
    subjectId: string,
    id: string,
    sections: readonly ("meal" | "purchase" | "money" | "sources")[],
    includeTravel?: boolean,
  ): Promise<unknown | undefined>;
  recurringPayments(
    subjectId: string,
    period: string,
  ): Promise<import("./recurring-suggestions.js").RecurringPayment[]>;
  moneyPlanning(
    subjectId: string,
    period: string | import("@shadow/contracts").MoneyPlanningRecordInput,
  ): Promise<unknown>;
  spendingIntents(
    subjectId: string,
    input: import("@shadow/contracts").SpendingIntentsInput,
  ): Promise<unknown>;
  useCycles(subjectId: string, input: import("@shadow/contracts").UseCyclesInput): Promise<unknown>;
  dailyAttention(
    subjectId: string,
    options: {
      money: boolean;
      owned: boolean;
      training: boolean;
      on: string;
      asOf: string;
      returnDays: number;
      warrantyDays: number;
    },
  ): Promise<unknown>;
  serviceCards(
    subjectId: string,
    input: import("@shadow/contracts").ServiceCardsInput,
    useId?: string,
  ): Promise<unknown>;
  moneyImportHistory(
    subjectId: string,
    input: Omit<import("@shadow/contracts").MoneyImportHistoryInput, "cursor"> & {
      asOf?: string;
      before?: { at: string; id: string };
    },
  ): Promise<{ items: import("@shadow/contracts").MoneyImportHistoryItem[]; hasMore: boolean; asOf: string }>;
  moneyImportFile(subjectId: string, fileId: string): Promise<unknown | undefined>;
  moneyImportRules(subjectId: string, matchValue?: string, after?: string): Promise<unknown>;
  moneyImportReview(subjectId: string, batchId: string): Promise<unknown | undefined>;
  moneyImportMonth(subjectId: string, period: string): Promise<unknown>;
  mealDietEvidence(subjectId: string, mealId: string): Promise<MealDietEvidence | undefined>;
  dietReviewEvidence(
    subjectId: string,
    input: import("@shadow/contracts").DietReviewInput,
    window: { from: string; previousFrom: string; weightFrom: string },
    effects: ReadonlySet<string>,
  ): Promise<DietEvidence>;
  wellnessReviewDays(
    subjectId: string,
    from: string,
    to: string,
  ): Promise<{ days: import("@shadow/contracts").WellnessDay[]; as_of: string }>;
  healthWeek(subjectId: string, to: string, period: number): Promise<unknown[]>;
  healthDaily(subjectId: string, date: string): Promise<unknown | undefined>;
  healthSleepNights(
    subjectId: string,
    from: string,
    to: string,
  ): Promise<import("./sleep-insights.js").SleepInsightNight[]>;
  healthRecord(subjectId: string, id: string): Promise<unknown | undefined>;
  standaloneVisit(subjectId: string, id: string): Promise<unknown | undefined>;
  travelTrip(subjectId: string, id: string): Promise<unknown | undefined>;
  assistantHistory(
    subjectId: string,
    id: string,
    threadId?: string,
  ): Promise<{ title: string; text: string | null; updated_at: string } | undefined>;
  travelRecord(
    subjectId: string,
    input: import("@shadow/contracts").TravelRecordInput,
    effects: ReadonlySet<string>,
  ): Promise<unknown | undefined>;
  travelWorkspace(subjectId: string, tripId?: string, includeMoney?: boolean): Promise<unknown | undefined>;
  travelExportData(subjectId: string, tripId: string): Promise<unknown | undefined>;
  screenshotSource?(
    subjectId: string,
    itemId: string,
    includeLedger?: boolean,
  ): Promise<{ app_package: string | null; text: string | null; orderRecordId?: string | null } | undefined>;
  screenshotRecord?(
    subjectId: string,
    itemId: string,
    transactionId: string,
    amount: string,
  ): Promise<string | null>;
  libraryItem(subjectId: string, id: string): Promise<unknown | undefined>;
  libraryProcessingQueue(subjectId: string, kind: string | undefined, limit: number): Promise<unknown>;
  agentContextPack(subjectId: string, id: string, threadId?: string): Promise<unknown | undefined>;
  agentContext(
    subjectId: string,
    options: import("./agent-context.js").AgentContextReadOptions,
  ): Promise<import("./agent-context.js").AgentContextReadData>;
  agentMemories(
    subjectId: string,
    category: string | undefined,
    limit: number,
  ): Promise<{ items: readonly Record<string, unknown>[]; asOf: string }>;
  notifications(
    subjectId: string,
    options: {
      limit: number;
      readState?: "read" | "unread";
      timing?: "due" | "later";
      asOf?: string | undefined;
      before?: { at: string; id: string } | undefined;
    },
  ): Promise<unknown>;
  ownedItems(
    subjectId: string,
    state: string | undefined,
    limit: number,
    visibility: { purchase: boolean; library: boolean; money: boolean },
    id?: string,
    query?: string,
    page?: { offset: number; window?: { kind: "return" | "warranty" | "past"; on: string; days: number } },
  ): Promise<unknown>;
  lifeReviews(
    subjectId: string,
    limit: number,
    authorizedDomains: readonly string[],
    id?: string,
    filters?: Omit<import("@shadow/contracts").ReviewQuery, "id" | "limit">,
  ): Promise<unknown>;
  lifeProjects(
    subjectId: string,
    state: string | undefined,
    limit: number,
    authorizedKinds: readonly string[],
    id?: string,
    filter?: {
      offset: number;
      query?: string;
      actionDue?: "open" | "overdue" | "today" | "undated";
      on?: string;
    },
  ): Promise<unknown>;
  planningAgenda(
    subjectId: string,
    input: {
      openOnly: boolean;
      offset: number;
      fromOn: string;
      toOnExclusive: string;
      timeZone: string;
      limit: number;
      includeProjects: boolean;
      includeMoney: boolean;
      includeHealth: boolean;
    },
  ): Promise<{ items: readonly PlanningAgendaItem[]; truncated: boolean; asOf: string }>;
  mealPlanning(
    subjectId: string,
    limit: number,
    exact?: { kind: "meal_plan" | "shopping_list" | "food_stock_lot"; id: string },
    day?: { date: string; after?: string | undefined },
    stockOffset?: number,
    stock?: {
      q: string | undefined;
      state: "urgent" | "soon" | "past" | "unknown" | "empty" | undefined;
      on: string;
      soonDays: number;
    },
  ): Promise<unknown>;
  purchaseItems(subjectId: string, query: string | undefined, limit: number): Promise<unknown>;
  foreignEntries(
    subjectId: string,
    tripId: string | undefined,
    limit: number,
    includeTrip: boolean,
    settlementState?: "pending" | "settled",
    id?: string,
  ): Promise<unknown>;
  agentPersonalContext(
    subjectId: string,
    aliasKinds: readonly string[],
    includeMealTemplates: boolean,
    includeArchivedTemplates?: boolean,
  ): Promise<{
    aliases: readonly Record<string, unknown>[];
    mealTemplates: readonly Record<string, unknown>[];
  }>;
}

export interface UnitOfWork {
  snapshot?<T>(work: (store: TransactionStore) => Promise<T>): Promise<T>;
  transaction<T>(work: (store: TransactionStore) => Promise<T>): Promise<T>;
  read<T>(work: (store: TransactionStore) => Promise<T>): Promise<T>;
}

export interface IdGenerator {
  next(
    prefix:
      | "meal"
      | "template"
      | "intake"
      | "money"
      | "record"
      | "source"
      | "source_instance"
      | "raw"
      | "exec"
      | "event"
      | "purchase"
      | "purchase_item"
      | "refund"
      | "budget"
      | "plan"
      | "health"
      | "trip"
      | "reservation"
      | "visit"
      | "library"
      | "thread"
      | "message"
      | "run",
  ): string;
}
export interface Clock {
  now(): Date;
}
export interface Fingerprinter {
  fingerprint(value: unknown): string;
}
