import { readKitchenDay, writeRecipeStock } from "./kitchen-day.js";
import { sleepDurationSql } from "./sleep-duration.js";
import { syncRecurringNotifications } from "./recurring-notifications.js";
import {
  orderSuggestionSnippets,
  orderSuggestionText,
  safeOrderSuggestion,
  readOrderScreenshotProgress,
  readOrderLedgerLinks,
  readOrderLinkForItem,
} from "./order-screenshots.js";
import { createHash } from "node:crypto";
import { readCaptureRecord, writeCaptureSuite, readCaptureWorkspace } from "./capture-suite.js";
import { readSamsungSession } from "./samsung-session-detail.js";
import { enrichPurchase } from "./enrich-purchase.js";
import { shoppingItems, stockRecipes, subtractStock } from "./stock-recipes.js";
import { lineRefunds, readPrices, savePriceSpec } from "./purchase-prices.js";
import { readAmountEvidence, writeAmountEvidence } from "./amount-evidence.js";
import { readIntervals, saveIntervalEvent, saveIntervalOccurrence } from "./interval-events.js";
import { readDishPreferences, saveDishPreference } from "./dish-preferences.js";
import { destinations, saveDestination } from "./destination-cards.js";
import { setWorkoutRoute, setRestDay, routeComparison, eveningSleep } from "./training-review.js";
import { saveLibraryFilter, saveDiaryEntry, librarySavedFilters, tripDiary } from "./library-trip-diary.js";
import { rememberMerchantDish, merchantMenu } from "./merchant-foods.js";
import { saveReturnCase, returnCases, consumptionSources, reconcileExpenses } from "./returns-and-sources.js";
import { storageTree, saveContainer, placeItem, railTicket, containers } from "./rail-container.js";
import { saveLabResult, saveEpisode, labResults, episodes } from "./lab-episodes.js";
import { saveClip, saveOfflineInterval, clips, offlineDay } from "./clips-intervals.js";
import { readTripConnections, writeTripConnection } from "./trip-connections.js";
import { readMorningWindow, writeMorningCheckin } from "./morning-checkin.js";
import { readRelatedPaymentRecord } from "./payment-capture-group.js";
import {
  writeCaptureCompletion,
  readCaptureCompletion,
  initializeCaptureClassification,
} from "./capture-completion.js";
import { guardBankMail, lockCaptureOrders } from "./cross-channel-payment.js";
import {
  bankMailCard,
  isBankMail,
  checkShoppingStockSource,
  applyMoneyImportRules,
  assistantRequest,
  bankMailCategory,
  assignTripStopIds,
  conflict,
  invalidInput,
  mealEstimateWarnings,
  parseGpx,
  parseMoneyStatement,
  rebaseMoneyImportTime,
  recurrenceFor,
  publishTripPlan,
  retryableNotApplied,
  serializeGpx,
  sha256Fingerprinter,
  tripPlanStopIds,
  tripRunIsComplete,
  validateTravelBundleSemantics,
  type DomainRecordPageItem,
  type DraftTripPlanItem,
  type StoredOperation,
  type TransactionStore,
  type UnitOfWork,
  moneyCorrectionPatch,
  computeAgentAggregate,
  healthHabitLabel,
  healthRescanCoverage,
  libraryProcessingLeaseSeconds,
  workoutSessionLabel,
} from "@shadow/kernel";
import { associateCapturedOrders } from "./capture-orders.js";
import { paymentReceipt, readPaymentResults } from "./payment-results.js";
import {
  activityActionInputSchema,
  recordCapturedExpensesInputSchema,
  ingestActivityInputSchema,
  activitiesResultSchema,
  setFoodStockInputSchema,
  addIntakeInputSchema,
  addMealPaymentInputSchema,
  addReservationInputSchema,
  annotateLibraryItemInputSchema,
  attachMealSourceInputSchema,
  captureLibraryItemInputSchema,
  correctHealthMeasurementInputSchema,
  correctIntakeInputSchema,
  correctMealInputSchema,
  correctMoneyEntryInputSchema,
  correctPurchaseInputSchema,
  correctReservationInputSchema,
  correctTripInputSchema,
  createTripInputSchema,
  executionResultSchema,
  importTravelTrackInputSchema,
  ingestHealthBatchInputSchema,
  ingestHealthRawInputSchema,
  intakeItemInputSchema,
  linkMealConsumptionInputSchema,
  publishTripPlanInputSchema,
  recordDiningInputSchema,
  recordHealthMeasurementInputSchema,
  recordMealFromRecipeInputSchema,
  recordMealFromTemplateInputSchema,
  recordMoneyEntryInputSchema,
  recordPurchaseInputSchema,
  recordRefundInputSchema,
  recordTripSegmentInputSchema,
  correctVisitInputSchema,
  recordVisitInputSchema,
  recordWorkoutInputSchema,
  registerLibraryDerivationInputSchema,
  removeIntakeInputSchema,
  resolveMoneyImportCandidateInputSchema,
  reviseLibraryItemInputSchema,
  saveFoodInputSchema,
  saveMealTemplateInputSchema,
  savePlaceInputSchema,
  saveRecipeInputSchema,
  saveTravelMapInputSchema,
  setBudgetInputSchema,
  setHealthPlanInputSchema,
  setHealthSourceStateInputSchema,
  setMoneyImportRuleInputSchema,
  setPersonalAliasInputSchema,
  setRecurringOccurrenceInputSchema,
  setRecurringPlanInputSchema,
  setSpendingIntentInputSchema,
  setTripDayPlanInputSchema,
  setTripMemberInputSchema,
  setTripStopOutcomeInputSchema,
  setUseCycleInputSchema,
  stageMoneyImportInputSchema,
  startTripRunInputSchema,
  voidMealInputSchema,
  voidRecordInputSchema,
  voidReservationInputSchema,
  type ExecutionResult,
  type RecordMealInput,
  restoreTravelBundleInputSchema,
  travelBundleSchema,
  renewLibraryProcessingInputSchema,
  claimLibraryProcessingInputSchema,
  completeLibraryProcessingInputSchema,
  failLibraryProcessingInputSchema,
  queueLibraryProcessingInputSchema,
  retryLibraryProcessingInputSchema,
  setLibraryReadingStateInputSchema,
  createAgentContextPackInputSchema,
  registerNotificationDeviceInputSchema,
  revokeAgentContextPackInputSchema,
  setAgentMemoryInputSchema,
  setNotificationDeliveryStateInputSchema,
  setNotificationPreferencesInputSchema,
  updateNotificationInputSchema,
  recordOwnedItemEventInputSchema,
  saveOwnedItemInputSchema,
  buildShoppingListInputSchema,
  recordForeignEntryInputSchema,
  settleForeignEntryInputSchema,
  saveActionItemInputSchema,
  saveLifeProjectInputSchema,
  saveMealPlanInputSchema,
  updateSharedExpenseAllocationInputSchema,
  updateShoppingItemInputSchema,
  updatePurchaseItemsInputSchema,
  setTripChecklistInputSchema,
  saveTripConnectionSchema,
} from "@shadow/contracts";
import { readMoneyImportFile, writeMoneyImportFile } from "./money-file-import.js";
import { readMoneyImportHistory } from "./money-import-history.js";
import { diaryRecheck, readDietEvidence, readMealDietEvidence } from "./diet-review.js";
import { readWellnessDays } from "./wellness-review.js";
import { createFoundationStore, writeFoundation } from "./foundation.js";
import { agentRefsAvailable } from "./agent-refs.js";
import { readAgentContext } from "./agent-context.js";
import { moneyTitle } from "./money-title.js";
import { eq, and, sql, inArray, type SQL } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool, type PoolConfig } from "pg";
import { generateReview, listReviews } from "./life-reviews.js";
import type { DailyRecordCheckRawData, MoneyImportPlatform } from "@shadow/kernel";
import { readServiceCards, writeServiceCard } from "./service-cards.js";
import { assertNoLinkedConsumption, saveUseCycle, recordConsumableUse } from "./consumables.js";
import * as schema from "./schema.js";
import { linkMealConsumption, mealsStore } from "./meals-store.js";
import { readUseCycles } from "./use-cycle-query.js";
import { readDailyAttention } from "./daily-attention.js";
import { moneyDateFilter, moneyStore } from "./money-store.js";
import { travelStore } from "./travel-store.js";
import { moneyNumeric, rowsBy, trimNumeric } from "./postgres-values.js";

function sameNullableAmount(input: string | undefined, stored: string | null): boolean {
  const normalize = (value: string) => value.replace(/(\.\d*?[1-9])0+$|\.0+$/u, "$1");
  return input === undefined ? stored === null : stored !== null && normalize(input) === normalize(stored);
}
type Database = NodePgDatabase<typeof schema>;
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

const moneyImportParserVersion = "4";
type ImportIdentity = {
  platform: string;
  sourceAccount: string;
  externalId: string;
  identityKind: string | null;
};
function importIdentityKey(subjectId: string, identity: ImportIdentity): string {
  return JSON.stringify([
    subjectId,
    "money-import-identity",
    identity.platform,
    identity.sourceAccount,
    identity.externalId,
  ]);
}
function importFactsChanged(left: Record<string, unknown>, right: Record<string, unknown>): boolean {
  const amount = (value: unknown) =>
    typeof value === "string" ? value.replace(/\.0+$/u, "").replace(/(\.\d*?)0+$/u, "$1") : value;
  const changedTime =
    typeof left.occurred_at === "string" &&
    typeof right.occurred_at === "string" &&
    Date.parse(left.occurred_at) !== Date.parse(right.occurred_at);
  return (
    changedTime ||
    ["entry_type", "currency", "occurred_on", "time_zone"].some((key) => left[key] !== right[key]) ||
    amount(left.amount) !== amount(right.amount)
  );
}
type LegacyImportMatch = { recordId: string; sourceProposed: Record<string, unknown> };
function legacyImportKey(identity: ImportIdentity) {
  return JSON.stringify([
    identity.platform,
    identity.externalId,
    identity.identityKind === null ? null : identity.identityKind === "refund" ? "refund" : "movement",
  ]);
}
async function legacyImportMatches(
  database: Database | Transaction,
  subjectId: string,
  identity: ImportIdentity,
) {
  return (
    (await legacyImportMatchesMany(database, subjectId, [identity])).get(legacyImportKey(identity)) ?? []
  );
}
async function legacyImportMatchesMany(
  database: Database | Transaction,
  subjectId: string,
  identities: ImportIdentity[],
) {
  const matches = new Map<string, LegacyImportMatch[]>();
  // Old Ledger used one account namespace. Explicit new accounts do not inherit it.
  const requested = [
    ...new Map(
      identities
        .filter(
          (value) =>
            value.sourceAccount === "default" && ["jd", "taobao", "meituan"].includes(value.platform),
        )
        .map((value) => [
          legacyImportKey(value),
          { platform: value.platform, external_id: value.externalId, identity_kind: value.identityKind },
        ]),
    ).values(),
  ];
  if (!requested.length) return matches;
  // Expand archived source and relationship chunks once for the whole staged file.
  const found = await database.execute<{
    record_id: string;
    raw: Record<string, unknown>;
    platform: string;
    external_id: string;
    identity_kind: string | null;
  }>(sql`
    with requested as (select * from jsonb_to_recordset(${JSON.stringify(requested)}::jsonb) as r(platform text,external_id text,identity_kind text)),
    captured as (
      select distinct archive.source_instance,archive.source_snapshot,source.value->>'id' source_id,
        source.value->'raw_payload' raw,requested.platform,requested.external_id,requested.identity_kind
      from legacy_archives archive
      cross join lateral jsonb_array_elements(case when jsonb_typeof(archive.content->'rows')='array' then archive.content->'rows' else '[]'::jsonb end) source(value)
      cross join lateral jsonb_array_elements(case when jsonb_typeof(source.value->'raw_payload'->'rows')='array' then source.value->'raw_payload'->'rows' else '[]'::jsonb end) row(value)
      join requested on source.value->'raw_payload'->>'platform'=requested.platform
        and btrim(case requested.platform
          when 'taobao' then row.value->>'订单号'
          when 'meituan' then row.value->>'交易单号'
          when 'jd' then coalesce(nullif(btrim(row.value->>'交易订单号'),''),row.value->>'商家订单号') end)=requested.external_id
      where archive.subject_id=${subjectId} and archive.state='active' and archive.source_table in ('capture_sources','public.capture_sources')
    ), linked as (
      select distinct captured.raw,captured.platform,captured.external_id,captured.identity_kind,map.target_type,map.target_id
      from captured join legacy_archives archive on archive.subject_id=${subjectId} and archive.state='active'
        and archive.source_instance=captured.source_instance and archive.source_snapshot=captured.source_snapshot
        and archive.source_table in ('ledger_record_sources','public.ledger_record_sources')
      cross join lateral jsonb_array_elements(case when jsonb_typeof(archive.content->'rows')='array' then archive.content->'rows' else '[]'::jsonb end) link(value)
      join legacy_object_maps map on map.source_instance=captured.source_instance
        and map.source_table in ('ledger_records','public.ledger_records') and map.source_pk->>'id'=link.value->>'record_id'
      where link.value->>'source_id'=captured.source_id and map.target_type in ('money_entry','purchase')
    )
    select distinct entry.record_id,linked.raw,linked.platform,linked.external_id,linked.identity_kind from linked
      left join purchases purchase on linked.target_type='purchase' and purchase.id=linked.target_id and purchase.subject_id=${subjectId}
      join money_entries entry on entry.subject_id=${subjectId} and ((linked.target_type='money_entry' and entry.id=linked.target_id) or entry.record_id=purchase.record_id)`);
  for (const row of found.rows) {
    try {
      const parsed = parseMoneyStatement({
        format: "json",
        content: JSON.stringify(row.raw.rows),
        timeZone: "Asia/Shanghai",
        platform: row.platform as "jd" | "taobao" | "meituan",
      });
      const source = parsed.find(
        (item) =>
          item.externalId === row.external_id &&
          (row.identity_kind === null ||
            item.identityKind === undefined ||
            (item.identityKind === "refund") === (row.identity_kind === "refund")),
      );
      if (!source) continue;
      const key = legacyImportKey({
        platform: row.platform,
        externalId: row.external_id,
        identityKind: row.identity_kind,
        sourceAccount: "default",
      });
      const group = matches.get(key) ?? [];
      group.push({ recordId: row.record_id, sourceProposed: source.proposed });
      matches.set(key, group);
    } catch {
      /* Unreadable historical evidence never becomes an inferred identity. */
    }
  }
  return matches;
}

type TrendPoint = {
  metric_key: string;
  id: string;
  occurred_on: string;
  occurred_at: string | null;
  value: string;
  unit: string;
  source_kind: string;
  original_field: string | null;
  revision: number;
};
async function readHealthTrends(
  database: Pick<NodePgDatabase<typeof schema>, "execute">,
  subjectId: string,
  input: {
    metric_keys: string[];
    original_field?: string | undefined;
    from?: string | undefined;
    to?: string | undefined;
    limit: number;
  },
) {
  const keys = [...new Set(input.metric_keys)];
  const result = await database.execute<TrendPoint>(sql`
   select keys.metric_key, trend.id, trend.occurred_on, trend.occurred_at, trend.value, trend.unit,
     trend.source_kind, trend.original_field, trend.revision
   from jsonb_array_elements_text(${JSON.stringify(keys)}::jsonb) with ordinality keys(metric_key, ordinal)
   cross join lateral (
      select id,occurred_on::text occurred_on,case when occurred_at is null then null else to_char(occurred_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') end occurred_at,value::text value,unit,source_kind,original_field,revision, row_number() over (order by coalesce(occurred_at,occurred_on::timestamp at time zone time_zone) desc,created_at desc,id desc) position
      from (select measurement.id,measurement.occurred_on,measurement.occurred_at,measurement.time_zone,measurement.created_at,measurement.value,measurement.unit,coalesce(source.kind,'manual') source_kind,null::text original_field,measurement.revision from health_measurements measurement left join sources source on source.id=measurement.source_id where measurement.subject_id=${subjectId} and measurement.metric=keys.metric_key and measurement.effective union all select observation.id,observation.occurred_on,observation.occurred_at,observation.time_zone,observation.created_at,observation.value,observation.unit,coalesce(instance.source_type,'normalized') source_kind,observation.original_field,observation.revision from health_observations observation join health_raw_records raw on raw.id=observation.raw_id left join health_source_instances instance on instance.id=raw.source_instance_id where observation.subject_id=${subjectId} and observation.metric_key=keys.metric_key and observation.effective) points where (${input.original_field ?? null}::text is null or original_field=${input.original_field ?? null}) and (${input.from ?? null}::date is null or occurred_on>=${input.from ?? null}::date) and (${input.to ?? null}::date is null or occurred_on<=${input.to ?? null}::date)
      order by coalesce(occurred_at,occurred_on::timestamp at time zone time_zone) desc,created_at desc,id desc limit ${input.limit + 1}
   ) trend order by keys.ordinal,trend.position`);
  const grouped = rowsBy(result.rows, (row) => row.metric_key);
  const asOf = new Date().toISOString();
  return {
    items: keys.map((metric_key) => {
      const rows = grouped.get(metric_key) ?? [];
      const points = rows
        .slice(0, input.limit)
        .reverse()
        .map(({ metric_key: _metric, ...row }) => ({ ...row, value: trimNumeric(row.value)! }));
      return {
        metric_key,
        points,
        coverage: {
          from: points[0]?.occurred_on ?? null,
          to: points.at(-1)?.occurred_on ?? null,
          points: points.length,
          truncated: rows.length > input.limit,
        },
        as_of: asOf,
      };
    }),
  };
}

function selectedFields(value: Record<string, unknown>, keys: readonly string[]): Record<string, unknown> {
  return Object.fromEntries(
    keys.flatMap((key) => (value[key] === null || value[key] === undefined ? [] : [[key, value[key]]])),
  );
}
function healthPreviewNumber(value: SQL, metric: SQL): SQL {
  return sql`trim_scale(case when ${metric} in ('lab_value','fitness_value') then ${value}
    else coalesce(nullif(round(${value},2),0),${value}) end)::text`;
}
// The scale identifies a weighing by raw revision. Android Samsung daily aggregates
// share the monotonic read version for one sync. Other point versions are provider
// timestamps and only a recorded upload can link distinct points.
function healthBatchKey() {
  return sql`case when source.source_type='scale' then 'scale:'||raw.id||':'||split_part(page_key,':',3)
    when source.source_type='samsung' and raw.client_record_id ~ '^samsung-(heart|activity)-[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      and raw.record_type=case when raw.client_record_id like 'samsung-heart-%' then 'body' else 'daily_activity' end
      then 'samsung:'||source.id||':'||split_part(page_key,':',3)
    else coalesce(member.batch_id,case when kind='observation' then page_key end) end`;
}
function literalPattern(query: string) {
  return `%${query.replace(/[\\%_]/gu, "\\$&")}%`;
}
function hitExcerpt(source: SQL, query: string) {
  return query
    ? sql`substring(${source} from greatest(1,strpos(lower(${source}),${query})-45) for 300)`
    : sql`left(${source},300)`;
}
function domainRecordSummary(row: {
  kind: string;
  id: string;
  page_at: string;
  value: Record<string, unknown>;
}): DomainRecordPageItem {
  const value = row.value;
  function text(...keys: string[]) {
    for (const key of keys) {
      const field = value[key];
      if (typeof field === "string" && field !== "") return field;
    }
    return null;
  }
  const rawTitle =
    text(
      "title",
      "name",
      "counterparty",
      "place_name",
      "label",
      "metric",
      "metric_key",
      "session_type",
      "habit_key",
      "item_type",
      "category",
      "entry_type",
    ) ?? row.kind.replaceAll("_", " ");
  const title =
    row.kind === "workout_session"
      ? workoutSessionLabel(rawTitle)
      : row.kind === "habit_log"
        ? healthHabitLabel(rawTitle)
        : rawTitle;
  const happenedOn = text("occurred_on", "wake_date", "starts_on", "plan_date");
  const recordId = text("record_id") ?? (row.kind === "trip" ? row.id : text("trip_id"));
  const revision =
    typeof value.revision === "number" && Number.isSafeInteger(value.revision) && value.revision > 0
      ? value.revision
      : null;
  const entryType = text("entry_type") as "expense" | "income" | "refund" | null;
  // List titles are previews; purchase names and notes remain complete in detail and search.
  const previewTitle =
    title.length > 500 ? `${title.slice(0, 499).replace(/[\uD800-\uDBFF]$/u, "")}…` : title;
  return {
    kind: row.kind,
    id: row.id,
    ...(text("batch_id") ? { batch_id: String(value.batch_id) } : {}),
    title: previewTitle,
    supporting: happenedOn ?? text("ends_on", "state"),
    happened_on: happenedOn,
    state: text("state", "ownership_state"),
    revision,
    record_id: recordId,
    amount: text("amount"),
    currency: text("currency"),
    ...(entryType ? { entry_type: entryType } : {}),
    ...(row.kind === "library_item"
      ? {
          library_preview: {
            ...(value.reading_state === "active" || value.reading_state === "completed"
              ? { reading_state: { state: value.reading_state, progress: Number(value.progress) } }
              : {}),
            item_type: text("item_type") ?? "document",
            created_at: new Date(String(value.created_at)).toISOString(),
            source: text("source_kind"),
            excerpt: text("excerpt"),
            image_version_id: text("image_version_id"),
          },
        }
      : {}),
    ...(row.kind === "workout_plan"
      ? {
          workout_plan: {
            schedule: setHealthPlanInputSchema.shape.schedule.parse(value.schedule ?? {})!,
            detail: setHealthPlanInputSchema.shape.detail.parse(value.detail ?? null)!,
          },
        }
      : {}),
    _page_at: row.page_at,
  };
}
function remapPlanSnapshot(value: unknown, places: ReadonlyMap<string, string>): unknown {
  if (!value || typeof value !== "object" || !Array.isArray((value as { days?: unknown }).days))
    throw new Error("Travel Bundle plan snapshot is invalid");
  const snapshot = value as { days: Array<{ plan_date?: unknown; items?: unknown }>; stop_count?: unknown };
  return {
    ...snapshot,
    days: snapshot.days.map((day) => {
      if (!day || typeof day !== "object" || !Array.isArray(day.items))
        throw new Error("Travel Bundle plan day is invalid");
      return {
        ...day,
        items: day.items.map((item) => {
          if (!item || typeof item !== "object") throw new Error("Travel Bundle plan item is invalid");
          const copy = { ...(item as Record<string, unknown>) };
          if (typeof copy.place_id === "string") {
            const mapped = places.get(copy.place_id);
            if (mapped) copy.place_id = mapped;
            else delete copy.place_id;
          }
          return copy;
        }),
      };
    }),
  };
}

// Current facts require their current effective revision. Library revisions are immutable and
// independently addressable, so a historical revision remains usable while the item is active.
// This predicate is shared by writes and reads and evaluates visibility in the same SQL snapshot.

async function moneyRelations(database: Database | Transaction, entryId: string) {
  const fx = await database.execute(
    sql`select to_jsonb(fx)||jsonb_build_object('original_amount',original_amount::text,'base_amount',base_amount::text,'rate',rate::text) value from money_fx_snapshots fx where money_entry_id=${entryId}`,
  );
  const allocations = await database.execute<{ value: Record<string, unknown> }>(
    sql`select to_jsonb(allocation)||jsonb_build_object('original_amount',original_amount::text) value from shared_expense_allocations allocation where money_entry_id=${entryId} order by id`,
  );
  const settlement =
    await database.execute(sql`select to_jsonb(settlement)||jsonb_build_object('amount',amount::text) value
    from money_fx_settlements settlement where money_entry_id=${entryId}`);
  return {
    fx: fx.rows[0]?.value ?? null,
    settlement: settlement.rows[0]?.value ?? null,
    allocations: allocations.rows.map((row) => row.value),
  };
}

function storeFor(database: Database | Transaction): TransactionStore {
  async function resolveSourceFor({
    proposedId,
    subjectId,
    source,
  }: {
    proposedId: string;
    subjectId: string;
    source: NonNullable<RecordMealInput["source"]>;
  }): Promise<string> {
    if (source.asset_version_id) {
      const owned = await database.execute<{ found: number }>(
        sql`select 1 found from asset_versions version join assets asset on asset.id=version.asset_id where version.id=${source.asset_version_id} and (asset.subject_id=${subjectId} or exists(select 1 from asset_access_grants grant_row where grant_row.asset_id=asset.id and grant_row.grantee_subject_id=${subjectId} and grant_row.permission='read' and (grant_row.expires_at is null or grant_row.expires_at>now())))`,
      );
      if (!owned.rowCount)
        throw conflict("asset version does not exist or is not authorized for this subject");
    }
    if (source.external_id !== undefined) {
      await database.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${`${subjectId}:${source.kind}:${source.external_id}`}, 1))`,
      );
      const [existing] = await database
        .select()
        .from(schema.sources)
        .where(
          and(
            eq(schema.sources.subjectId, subjectId),
            eq(schema.sources.kind, source.kind),
            eq(schema.sources.externalId, source.external_id),
          ),
        )
        .limit(1);
      if (existing !== undefined) {
        const same =
          existing.capturedOn === (source.captured_on ?? null) &&
          existing.capturedAt?.toISOString() ===
            (source.captured_at === undefined ? undefined : new Date(source.captured_at).toISOString()) &&
          existing.timeZone === (source.time_zone ?? null) &&
          existing.originalText === (source.original_text ?? null) &&
          existing.assetVersionId === (source.asset_version_id ?? null);
        if (!same) throw conflict("source external_id was already used with different content");
        return existing.id;
      }
    }
    await database.insert(schema.sources).values({
      id: proposedId,
      subjectId,
      kind: source.kind,
      externalId: source.external_id,
      capturedOn: source.captured_on,
      capturedAt: source.captured_at === undefined ? undefined : new Date(source.captured_at),
      timeZone: source.time_zone,
      originalText: source.original_text,
      assetVersionId: source.asset_version_id,
    });
    return proposedId;
  }
  async function expenseCategory(
    subjectId: string,
    counterparty?: string,
    explicit?: string,
  ): Promise<string | undefined> {
    if (explicit !== undefined || !counterparty?.trim()) return explicit;
    const merchant = counterparty.trim();
    const category = await database.execute<{ category: string | null }>(sql`
      with names as (
        select lower(${merchant}) name, 0 priority
        union all
        select lower(btrim(target_value)), 1 from personal_aliases
        where subject_id=${subjectId} and target_kind='merchant' and lower(btrim(alias))=lower(${merchant})
      ), chosen as (
        select rule.state, rule.replacements->>'category' category
        from money_import_rules rule join names on lower(btrim(rule.match_value))=names.name
        where rule.subject_id=${subjectId} order by names.priority, rule.updated_at desc, rule.id limit 1
      )
      select category from chosen where state='active' and category is not null
      union all
      select min(history.category) from (
        select entry.category from money_entries entry
        join consumption_records record on record.id=entry.record_id and record.state='confirmed'
        where entry.subject_id=${subjectId} and entry.entry_type='expense'
          and entry.category is not null and entry.category<>'其他'
          and lower(btrim(entry.counterparty)) in (select name from names)
        order by entry.occurred_on desc, entry.id desc limit 20
      ) history having count(*)>=2 and count(distinct history.category)=1
        and not exists(select 1 from chosen where state='disabled' or category is not null)
      limit 1`);
    return category.rows[0]?.category ?? undefined;
  }
  return {
    foundation: createFoundationStore(database),
    async assertAgentRun(subjectId, runId, ownerId) {
      await database.execute(sql`select id from runs where id=${runId} for share`);
      const valid = await database.execute(
        sql`select run.id from runs run join threads thread on thread.id=run.thread_id where run.id=${runId} and thread.subject_id=${subjectId} and run.owner_id=${ownerId} and run.status='running' and run.lease_expires_at>clock_timestamp() and run.stop_requested_at is null`,
      );
      if (!valid.rowCount) throw conflict("agent run lease is no longer valid");
    },
    async lockCommand(subjectId, commandId) {
      await database.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${`${subjectId}:${commandId}`}, 0))`,
      );
    },
    async assertWriteDomains(domains, expected) {
      for (const domain of [...new Set(domains)].sort()) {
        const state = await database.execute<{ stage: string; epoch: number }>(
            sql`select stage,epoch from write_epochs where domain=${domain} for share`,
          ),
          current = state.rows[0];
        if (current?.stage !== "life")
          throw retryableNotApplied(`${domain} writes are currently fenced for migration.`);
        if (expected?.[domain] !== undefined && expected[domain] !== current.epoch)
          throw conflict(`${domain} write epoch is stale; refresh before retrying.`);
      }
    },
    async findOperation(subjectId, commandId) {
      const [row] = await database
        .select()
        .from(schema.operations)
        .where(and(eq(schema.operations.subjectId, subjectId), eq(schema.operations.commandId, commandId)))
        .limit(1);
      return row === undefined ? undefined : mapOperation(row);
    },
    resolveSource: resolveSourceFor,
    async insertMeal({ id, subjectId, input }) {
      await database.insert(schema.meals).values({
        id,
        subjectId,
        occurredOn: input.occurred_on,
        occurredAt: input.occurred_at === undefined ? undefined : new Date(input.occurred_at),
        timeZone: input.time_zone,
        mealType: input.meal_type,
        note: input.note,
      });
    },
    async insertIntakeItem({ id, subjectId, mealId, position, item }) {
      await database.insert(schema.intakeItems).values({
        id,
        subjectId,
        mealId,
        position,
        name: item.name,
        foodRefId: item.food_ref_id,
        freeText: item.free_text,
        quantity: item.quantity,
        unit: item.unit,
        amountG: item.amount_g,
        energyKcal: item.energy_kcal,
        proteinG: item.protein_g,
        fatG: item.fat_g,
        carbG: item.carb_g,
        fiberG: item.fiber_g,
        sodiumMg: item.sodium_mg,
        calciumMg: item.calcium_mg,
        ironMg: item.iron_mg,
        consumedFraction: item.consumed_fraction,
        provenance: item.provenance,
        groupingOrigin: item.grouping_origin,
        estimate: item.estimate,
        weightBasis: item.weight_basis,
        evidenceNote: item.evidence_note,
      });
    },
    async insertMoneyEntry({ id, subjectId, mealId, payment, occurredOn, occurredAt, timeZone }) {
      const recordId = `record_${id}`;
      await database.insert(schema.consumptionRecords).values({
        id: recordId,
        subjectId,
        recordKind: "money_only",
        state: "confirmed",
        occurredOn,
        occurredAt: occurredAt === undefined ? undefined : new Date(occurredAt),
        timeZone,
        note: payment.note,
        confirmedAt: new Date(),
      });
      await database.insert(schema.moneyEntries).values({
        id,
        recordId,
        subjectId,
        entryType: "expense",
        amount: payment.amount,
        currency: payment.currency,
        sourceScale: "source_scale" in payment ? payment.source_scale : 2,
        occurredOn,
        occurredAt: occurredAt === undefined ? undefined : new Date(occurredAt),
        timeZone,
        paymentMethod: payment.payment_method,
        note: payment.note,
      });
      await database.insert(schema.mealMoneyLinks).values({ mealId, moneyEntryId: id });
    },
    async linkMealSource(mealId, sourceId, role = "evidence") {
      await database.insert(schema.mealSourceLinks).values({ mealId, sourceId, role });
    },
    async insertOperation(value) {
      await database.insert(schema.operations).values({
        executionId: value.executionId,
        subjectId: value.subjectId,
        commandId: value.commandId,
        capability: value.capability,
        fingerprint: value.fingerprint,
        result: value.result,
        actorId: value.actorId,
        clientId: value.clientId,
        agentRunId: value.agentRunId,
        agentToolCallId: value.agentToolCallId,
      });
      const batchId =
        value.uploadBatchId ??
        (["life.ingest_activity", "health.ingest_batch"].includes(value.capability)
          ? value.executionId
          : undefined);
      if (batchId && value.result.actual_values.changed !== false) {
        const keys = value.result.resources.flatMap((resource) =>
          resource.type === "activity_capture"
            ? ["capture:" + resource.id]
            : resource.type === "health_raw"
              ? ["health:" + resource.id + ":" + (resource.revision - 1)]
              : [],
        );
        if (keys.length)
          await database.execute(sql`insert into timeline_upload_members(subject_id,resource_key,batch_id)
          select ${value.subjectId}, member, ${batchId} from jsonb_array_elements_text(${JSON.stringify(keys)}::jsonb) member
          on conflict(subject_id,resource_key) do nothing`);
      }
    },
    async insertOutbox(value) {
      await database.insert(schema.outbox).values(value);
    },
    async getOperationByExecutionId(subjectId, executionId) {
      const [row] = await database
        .select()
        .from(schema.operations)
        .where(
          and(eq(schema.operations.subjectId, subjectId), eq(schema.operations.executionId, executionId)),
        )
        .limit(1);
      return row === undefined ? undefined : mapOperation(row);
    },
    ...mealsStore(database),
    async foodCatalog(subjectId, query, limit, recipeId) {
      const pattern = query ? `%${query}%` : undefined,
        foodRows = await database.execute<{
          id: string;
          name: string;
          serving_amount: string | null;
          serving_unit: string | null;
          nutrients: Record<string, unknown>;
          provenance: string | null;
          state: "active" | "archived";
          revision: number;
        }>(
          sql`select id,name,serving_amount::text,serving_unit,nutrients,provenance,state,revision from food_references where subject_id=${subjectId} ${recipeId ? sql`and false` : sql``} ${pattern ? sql`and name ilike ${pattern}` : sql``} order by updated_at desc,id desc limit ${limit}`,
        ),
        recipeRows = await database.execute<{
          id: string;
          title: string;
          servings: string;
          instructions: string | null;
          source_url: string | null;
          state: "active" | "archived";
          revision: number;
        }>(
          sql`select id,title,servings::text,instructions,source_url,state,revision from recipes where subject_id=${subjectId} ${recipeId ? sql`and id=${recipeId}` : sql``} ${pattern ? sql`and title ilike ${pattern}` : sql``} order by updated_at desc,id desc limit ${limit}`,
        ),
        recipeIds = recipeRows.rows.map((recipe) => recipe.id),
        itemRows = recipeIds.length
          ? await database.execute<{ recipe_id: string; position: number; snapshot: unknown }>(
              sql`select recipe_id,position,snapshot from recipe_items where recipe_id in (${sql.join(
                recipeIds.map((id) => sql`${id}`),
                sql`,`,
              )}) order by recipe_id,position`,
            )
          : { rows: [] },
        itemsByRecipe = rowsBy(itemRows.rows, (row) => row.recipe_id);
      return {
        foods: foodRows.rows.map((food) => ({ ...food, serving_amount: trimNumeric(food.serving_amount) })),
        recipes: recipeRows.rows.map((recipe) => ({
          ...recipe,
          servings: trimNumeric(recipe.servings)!,
          items: (itemsByRecipe.get(recipe.id) ?? []).map((item) => ({
            position: item.position,
            snapshot: item.snapshot,
          })),
        })),
        as_of: new Date().toISOString(),
      };
    },
    async summarizeMoney(subjectId, period) {
      const groupings = period
        ? sql`grouping sets ((entry.currency),(entry.currency,entry.occurred_on),(entry.currency,entry.category))`
        : sql`(entry.currency)`;
      const groupColumns = period
        ? sql`entry.occurred_on::text date,entry.category,grouping(entry.occurred_on,entry.category)::int mode`
        : sql`null date,null category,3 mode`;
      const result = await database.execute<{
        currency: string;
        date: string | null;
        category: string | null;
        mode: number;
        gross: string;
        refund: string;
        income: string;
        net: string;
        cashflow: string;
        entries: number;
      }>(sql`
        with buckets as (
          select entry.currency,${groupColumns},
            coalesce(sum(entry.amount) filter(where entry.entry_type='expense'),0) gross,
            coalesce(sum(entry.amount) filter(where entry.entry_type='refund'),0) refund,
            coalesce(sum(entry.amount) filter(where entry.entry_type='income'),0) income,count(*)::int entries
          from money_entries entry join consumption_records record on record.id=entry.record_id and record.state='confirmed'
          where entry.subject_id=${subjectId} ${moneyDateFilter(sql`entry.occurred_on`, period)}
          group by ${groupings}
        )
        select currency,date,category,mode,gross::text,refund::text,income::text,
          (gross-refund)::text net,(income-gross+refund)::text cashflow,entries
        from buckets order by currency,mode,date,category`);
      const totals = result.rows
        .filter((row) => row.mode === 3)
        .map((row) => ({
          currency: row.currency,
          gross_expense: trimNumeric(row.gross)!,
          refund: trimNumeric(row.refund)!,
          net_spending: trimNumeric(row.net)!,
          income: trimNumeric(row.income)!,
          net_cashflow: trimNumeric(row.cashflow)!,
          entries: row.entries,
        }));
      const days = result.rows
        .filter((row) => row.mode === 1 && row.date !== null)
        .map((row) => ({
          currency: row.currency,
          on: row.date!,
          net_spending: trimNumeric(row.net)!,
          entries: row.entries,
        }));
      const categories = result.rows
        .filter((row) => row.mode === 2 && /[1-9]/u.test(row.gross))
        .map((row) => ({
          currency: row.currency,
          category: row.category,
          gross_expense: trimNumeric(row.gross)!,
        }));
      const cny = totals.find((row) => row.currency === "CNY");
      return {
        currency: "CNY",
        expense_total: moneyNumeric(cny?.gross_expense ?? "0"),
        entries: cny?.entries ?? 0,
        as_of: new Date().toISOString(),
        totals,
        ...(period ? { days, categories } : {}),
      };
    },
    async executeDomainWrite({ subjectId, command, nextId, context, requirePaidMealConsumption }) {
      const completion = await writeCaptureCompletion(
        database,
        subjectId,
        command,
        context,
        nextId,
        (nested) =>
          storeFor(database).executeDomainWrite({
            subjectId,
            command: nested,
            nextId,
            ...(context ? { context } : {}),
          }),
      );
      if (completion) return completion;
      if (context) {
        const result = await writeFoundation(
          database,
          subjectId,
          command.capability,
          command.input,
          nextId,
          context,
        );
        if (result) return result as Awaited<ReturnType<TransactionStore["executeDomainWrite"]>>;
      }
      const lockLibraryAttempt = async (jobId: string, attempt: number) => {
        // Check the wall clock after acquiring the lock, including time spent waiting.
        await database.execute(
          sql`select id from library_processing_jobs where id=${jobId} and subject_id=${subjectId} for update`,
        );
        const valid = await database.execute(
          sql`select 1 from library_processing_jobs where id=${jobId} and subject_id=${subjectId} and state='running' and attempts=${attempt} and lease_expires_at>clock_timestamp()`,
        );
        if (!valid.rowCount) throw conflict("processing attempt is stale or its lease expired");
      };
      const sourceFor = async (source: RecordMealInput["source"]): Promise<string | undefined> =>
        source === undefined
          ? undefined
          : resolveSourceFor({ proposedId: nextId("source"), subjectId, source });
      const recordFor = async (value: {
        kind: "money_only" | "consumption";
        occurredOn: string;
        occurredAt?: string | undefined;
        timeZone: string;
        note?: string | undefined;
      }) => {
        const id = nextId("record");
        await database.insert(schema.consumptionRecords).values({
          id,
          subjectId,
          recordKind: value.kind,
          state: "confirmed",
          occurredOn: value.occurredOn,
          occurredAt: value.occurredAt ? new Date(value.occurredAt) : undefined,
          timeZone: value.timeZone,
          note: value.note,
          confirmedAt: new Date(),
        });
        return id;
      };
      const lockRefundBalance = async (originalEntryId: string) =>
        database.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${`refund-balance:${subjectId}:${originalEntryId}`},4))`,
        );
      const activeRefunds = async (originalEntryId: string, excludingEntryId?: string) => {
        const result = await database.execute<{
          total: string;
          entries: number;
          currency_mismatches: number;
        }>(
          sql`select coalesce(sum(refund_entry.amount),0)::text total,count(*)::int entries,count(*) filter(where refund_entry.currency<>original.currency)::int currency_mismatches from refunds relation join money_entries refund_entry on refund_entry.id=relation.refund_entry_id join consumption_records refund_record on refund_record.id=refund_entry.record_id and refund_record.state='confirmed' join money_entries original on original.id=relation.original_entry_id where relation.subject_id=${subjectId} and relation.link_state='linked' and relation.original_entry_id=${originalEntryId} ${excludingEntryId ? sql`and refund_entry.id<>${excludingEntryId}` : sql``}`,
        );
        return result.rows[0] ?? { total: "0", entries: 0, currency_mismatches: 0 };
      };
      const tripForWrite = async (tripId: string) => {
        const result = await database.execute<{
          id: string;
          subject_id: string;
          starts_on: string;
          ends_on: string;
        }>(
          sql`select trip.id,trip.subject_id,trip.starts_on::text,trip.ends_on::text from trips trip where trip.id=${tripId} and (trip.subject_id=${subjectId} or exists(select 1 from trip_members member where member.trip_id=trip.id and member.subject_id=${subjectId} and member.role='editor')) for update`,
        );
        if (!result.rowCount) throw conflict("trip does not exist or is not editable by this subject");
        return result.rows[0]!;
      };
      const assertAgentRefs = async (refs: readonly { kind: string; id: string; revision: number }[]) => {
        const result = await database.execute<{ valid: boolean }>(
          sql`select ${agentRefsAvailable(subjectId, sql`${JSON.stringify(refs)}::jsonb`)} valid`,
        );
        if (!result.rows[0]?.valid) throw conflict("context reference revision or visibility is unavailable");
      };
      if (
        command.capability === "travel.correct_reservation" ||
        command.capability === "travel.void_reservation"
      ) {
        const value = command.input as { reservation_id?: unknown },
          reservationId = typeof value.reservation_id === "string" ? value.reservation_id : "";
        const writable = await database.execute(
          sql`select 1 from reservations reservation join trips trip on trip.id=reservation.trip_id where reservation.id=${reservationId} and reservation.subject_id=${subjectId} and (trip.subject_id=${subjectId} or exists(select 1 from trip_members member where member.trip_id=trip.id and member.subject_id=${subjectId} and member.role='editor'))`,
        );
        if (!writable.rowCount)
          throw conflict("reservation does not exist, is private, or is not editable by this subject");
      }
      const suite = await writeCaptureSuite(database, subjectId, command, context, nextId, async (nested) => {
        if (nested.capability.startsWith("money."))
          await storeFor(database).assertWriteDomains(["ledger"], context?.writeEpochs);
        return storeFor(database).executeDomainWrite({
          subjectId,
          command: nested,
          nextId,
          ...(context ? { context } : {}),
        });
      });
      if (suite) return suite;
      switch (command.capability) {
        case "life.delete_activity": {
          const input = activityActionInputSchema.parse(command.input);
          await lockCaptureOrders(database, subjectId);
          const linked = (
            await database.execute(
              sql`select a.source_id from activity_captures a join capture_recording_segments r on r.id=a.source_id and r.subject_id=a.subject_id where a.id=${input.id} and a.subject_id=${subjectId} and a.kind='recording' and a.device_id='recording_processor'`,
            )
          ).rows[0];
          if (linked) {
            const result = await storeFor(database).executeDomainWrite({
              subjectId,
              command: {
                protocol: "shadow.command",
                capability: "life.delete_recording",
                command_id: command.command_id,
                input: { segment_id: String(linked.source_id) },
              },
              nextId,
              ...(context ? { context } : {}),
            });
            return {
              resources: [...result.resources, { type: "activity_capture", id: input.id, revision: 2 }],
              actualValues: { ...result.actualValues, activity_id: input.id, deleted: true },
            };
          }
          const removed = (
            await database.execute(
              sql`select started_at,ended_at,source_id,device_id from activity_captures where id=${input.id} and subject_id=${subjectId}`,
            )
          ).rows[0];
          if (removed) {
            await database.execute(
              sql`update capture_screenshot_sources set deleted_at=coalesce(deleted_at,clock_timestamp()) where item_id=${String(removed.source_id)} and subject_id=${subjectId} and ${["screenshot_capture", "screenshot_ocr"].includes(String(removed.device_id))}`,
            );
            await database.execute(
              sql`update capture_review_revisions h set body='相关来源已删除，历史正文已清理' from capture_reviews r where r.id=h.review_id and r.subject_id=${subjectId} and ${new Date(String(removed.started_at)).toISOString()}::timestamptz<r.to_on_exclusive::timestamp at time zone r.time_zone and ${new Date(String(removed.ended_at)).toISOString()}::timestamptz>=r.from_on::timestamp at time zone r.time_zone`,
            );
            await database.execute(
              sql`update capture_reviews set body='来源已删除，请重新生成回顾',source_refs='[]'::jsonb where subject_id=${subjectId} and ${new Date(String(removed.started_at)).toISOString()}::timestamptz<to_on_exclusive::timestamp at time zone time_zone and ${new Date(String(removed.ended_at)).toISOString()}::timestamptz>=from_on::timestamp at time zone time_zone`,
            );
            await database.execute(
              sql`update capture_order_sources set fields='{}'::jsonb where capture_id=${input.id}`,
            );
          }
          const result = await database.execute(
            sql`update activity_captures set deleted_at=coalesce(deleted_at,now()),title='',text=null,payment_context=null,expense_requested=null,expense_identity_conflict=false,app_package=null,latitude=null,longitude=null,accuracy_m=null where subject_id=${subjectId} and id=${input.id} returning id,revision`,
          );
          if (!result.rows.length) throw conflict("Activity is unavailable");
          return {
            resources: [
              { type: "activity_capture", id: input.id, revision: Number(result.rows[0]!.revision) },
            ],
            actualValues: { activity_id: input.id, deleted: true },
          };
        }
        case "life.archive_activity": {
          const input = activityActionInputSchema.parse(command.input);
          const result = await database.execute(
            sql`select * from activity_captures where subject_id=${subjectId} and id=${input.id} and deleted_at is null for update`,
          );
          const item = result.rows[0];
          if (!item || (item.assistant_excluded && context && assistantRequest(context)))
            throw conflict("Activity is unavailable");
          if (item.library_item_id)
            return {
              resources: [{ type: "library_item", id: String(item.library_item_id), revision: 1 }],
              actualValues: { library_item_id: String(item.library_item_id), already_archived: true },
            };
          const archived = await storeFor(database).executeDomainWrite({
            subjectId,
            command: {
              protocol: "shadow.command",
              command_id: command.command_id,
              capability: "library.capture",
              input: {
                title: String(item.title),
                item_type: "note",
                text: `${item.text ?? item.title}\n\n采集来源：${item.app_package ?? item.kind}\n采集时间：${item.started_at instanceof Date ? item.started_at.toISOString() : new Date(String(item.started_at)).toISOString()}\n采集记录：${item.id}`,
                tags: ["活动收录"],
              },
            },
            nextId,
            ...(context ? { context } : {}),
          });
          await database.execute(
            sql`update activity_captures set library_item_id=${String(archived.actualValues.library_item_id)} where id=${input.id} and subject_id=${subjectId}`,
          );
          return archived;
        }
        case "life.record_captured_expenses": {
          const input = recordCapturedExpensesInputSchema.parse(command.input),
            resources: ExecutionResult["resources"] = [];
          await lockCaptureOrders(database, subjectId);
          const created = new Set<string>();
          for (const id of [...input.capture_ids].sort()) {
            const source = (
              await database.execute(
                sql`select id,revision from activity_captures where subject_id=${subjectId} and id=${id} and kind='screen_text' and deleted_at is null`,
              )
            ).rows[0];
            if (!source) throw conflict("采集账单不存在、已删除或不是屏幕账单");
            resources.push({ type: "activity_capture", id, revision: Number(source.revision) });
          }
          const linked = await associateCapturedOrders(
            database,
            subjectId,
            input.capture_ids,
            context,
            nextId,
            async (nested) => {
              if (nested.capability.startsWith("money."))
                await storeFor(database).assertWriteDomains(["ledger"], context?.writeEpochs);
              return storeFor(database).executeDomainWrite({
                subjectId,
                command: nested,
                nextId,
                ...(context ? { context } : {}),
              });
            },
            command.command_id,
            true,
            created,
          );
          resources.push(...linked);
          const unique = [...new Map(resources.map((r) => [`${r.type}:${r.id}`, r])).values()];
          return {
            resources: unique,
            actualValues: {
              ...(await paymentReceipt(database, subjectId, context, input.capture_ids, created)),
              processed: input.capture_ids.length,
              linked_records: unique.filter((r) => r.type === "consumption_record").length,
            },
          };
        }
        case "life.ingest_activity": {
          const input = ingestActivityInputSchema.parse(command.input);
          let inserted = 0;
          const resources: ExecutionResult["resources"] = [];
          if (input.items.some((item) => item.kind === "screen_text"))
            await lockCaptureOrders(database, subjectId);
          // Stable order prevents reverse batch order from deadlocking concurrent imports.
          const ordered = [...input.items].sort((a, b) => a.source_id.localeCompare(b.source_id));
          for (const item of ordered) {
            const fingerprint = sha256Fingerprinter.fingerprint(item);
            // Android capture can contain NULs. Preserve source identity while storing valid PostgreSQL text.
            const title = item.title.replaceAll("\0", "").trim();
            const text = item.text?.replaceAll("\0", "") ?? null;
            const result = await database.execute(
              sql`insert into activity_captures(id,subject_id,device_id,source_id,kind,started_at,ended_at,time_zone,title,app_package,text,fingerprint,latitude,longitude,accuracy_m,app_category,payment_context,screen_session) values(${nextId("source")},${subjectId},${input.device_id},${item.source_id},${item.kind},${item.started_at}::timestamptz,${item.ended_at}::timestamptz,${item.time_zone},${title},${item.app_package ?? null},${text},${fingerprint},${item.latitude ?? null},${item.longitude ?? null},${item.accuracy_m ?? null},${item.app_category ?? null},${item.payment_context ? JSON.stringify(item.payment_context) : null}::jsonb,${item.screen_session ?? /^screen_([a-f0-9]{32})_[a-f0-9]{64}$/u.exec(item.source_id)?.[1] ?? null}) on conflict(subject_id,device_id,source_id) do nothing returning id`,
            );
            if (result.rows.length) {
              inserted++;
              resources.push({ type: "activity_capture", id: String(result.rows[0]!.id), revision: 1 });
            } else {
              const previous = await database.execute(
                sql`select id,fingerprint from activity_captures where subject_id=${subjectId} and device_id=${input.device_id} and source_id=${item.source_id}`,
              );
              if (previous.rows[0]?.fingerprint !== fingerprint)
                throw conflict("同一活动来源标识对应不同内容，请保留原记录并使用新的来源标识");
              resources.push({ type: "activity_capture", id: String(previous.rows[0]!.id), revision: 1 });
            }
          }
          // Lock in stable order, then attribute payment decisions in submission order.
          const created = new Set<string>();
          const bySource = new Map(ordered.map((item, i) => [item.source_id, resources[i]!.id] as const));
          const captures = input.device_id.startsWith("restore_")
            ? []
            : input.items
                .filter((item) => item.kind === "screen_text")
                .map((item) => bySource.get(item.source_id)!);
          for (const resource of resources) {
            await initializeCaptureClassification(database, subjectId, resource.id);
            if (input.device_id.startsWith("restore_"))
              await database.execute(
                sql`update activity_captures a set library_item_id=r.library_item_id from capture_restore_assets r where a.id=${resource.id} and r.subject_id=${subjectId} and r.archive_id=${input.device_id.slice(8)} and r.source_id=a.source_id`,
              );
          }
          const linked = await associateCapturedOrders(
            database,
            subjectId,
            captures,
            context,
            nextId,
            async (nested) => {
              if (nested.capability.startsWith("money."))
                await storeFor(database).assertWriteDomains(["ledger"], context?.writeEpochs);
              return storeFor(database).executeDomainWrite({
                subjectId,
                command: nested,
                nextId,
                ...(context ? { context } : {}),
              });
            },
            command.command_id,
            input.record_expenses === true,
            created,
          );
          resources.push(...linked);
          return {
            resources,
            actualValues: {
              ...(await paymentReceipt(database, subjectId, context, captures, created)),
              inserted,
              duplicates: input.items.length - inserted,
            },
          };
        }

        case "money.import_file":
          return writeMoneyImportFile(
            database as Database,
            subjectId,
            command.input,
            nextId,
            (target, capability, input) =>
              storeFor(target).executeDomainWrite({
                subjectId,
                command: {
                  protocol: "shadow.command",
                  capability,
                  command_id: command.command_id,
                  input,
                } as import("@shadow/contracts").UniversalCommandEnvelope,
                nextId,
                ...(context ? { context } : {}),
              }),
          );
        case "life.record_dining": {
          const input = recordDiningInputSchema.parse(command.input),
            mealId = nextId("meal"),
            recordId = await recordFor({
              kind: "consumption",
              occurredOn: input.occurred_on,
              occurredAt: input.occurred_at,
              timeZone: input.time_zone,
              note: input.note,
            }),
            purchaseId = nextId("purchase");
          const consumedItems = input.consumed_items ?? input.items ?? [];
          const sourcesWithIds: {
            id: string;
            role: "meal_photo" | "order_screenshot" | "receipt" | "evidence";
          }[] = [];
          for (const source of input.sources)
            sourcesWithIds.push({ id: (await sourceFor(source))!, role: source.role });
          const sourceIds = sourcesWithIds.map((source) => source.id);
          await database.insert(schema.meals).values({
            id: mealId,
            subjectId,
            occurredOn: input.occurred_on,
            occurredAt: input.occurred_at ? new Date(input.occurred_at) : undefined,
            timeZone: input.time_zone,
            mealType: input.meal_type,
            note: input.note,
          });
          const itemIds: string[] = [];
          for (const [position, item] of consumedItems.entries()) {
            const id = nextId("intake");
            itemIds.push(id);
            await database.insert(schema.intakeItems).values({
              id,
              subjectId,
              mealId,
              position,
              name: item.name,
              foodRefId: item.food_ref_id,
              freeText: item.free_text,
              quantity: item.quantity,
              unit: item.unit,
              amountG: item.amount_g,
              energyKcal: item.energy_kcal,
              proteinG: item.protein_g,
              fatG: item.fat_g,
              carbG: item.carb_g,
              fiberG: item.fiber_g,
              sodiumMg: item.sodium_mg,
              calciumMg: item.calcium_mg,
              ironMg: item.iron_mg,
              consumedFraction: item.consumed_fraction,
              provenance: item.provenance,
              groupingOrigin: item.grouping_origin,
              estimate: item.estimate,
              weightBasis: item.weight_basis,
              evidenceNote: item.evidence_note,
            });
          }
          const purchaseSource = sourcesWithIds.find(
            (source) =>
              source.role === "order_screenshot" || source.role === "receipt" || source.role === "evidence",
          )?.id;
          await database.insert(schema.purchases).values({
            id: purchaseId,
            subjectId,
            recordId,
            merchant: input.merchant_name_raw,
            currency: input.payment?.currency ?? "CNY",
            occurredOn: input.occurred_on,
            occurredAt: input.occurred_at ? new Date(input.occurred_at) : undefined,
            timeZone: input.time_zone,
            note: input.note,
            sourceId: purchaseSource,
            scene: input.scene ?? "dine_in",
            channelNameRaw: input.channel_name_raw,
            placeRef: input.place_ref,
            rating: input.rating,
            wouldRepeat: input.would_repeat,
          });
          const purchaseItemIds: string[] = [];
          for (const [position, item] of input.purchased_items.entries()) {
            const id = nextId("purchase_item");
            purchaseItemIds.push(id);
            await database.insert(schema.purchaseItems).values({
              id,
              purchaseId,
              position,
              rawName: item.raw_name,
              quantity: item.quantity,
              unit: item.unit,
              lineAmount: item.line_amount,
              categoryKey: item.category_key,
            });
          }
          await database
            .insert(schema.mealConsumptionLinks)
            .values({ subjectId, mealId, consumptionRecordId: recordId, evidence: "same_capture" });
          for (const source of sourcesWithIds) {
            if (source.role === "meal_photo" || source.role === "evidence")
              await database
                .insert(schema.mealSourceLinks)
                .values({ mealId, sourceId: source.id, role: source.role });
            if (source.role !== "meal_photo")
              await database.execute(
                sql`insert into purchase_source_links(purchase_id,source_id,role) values(${purchaseId},${source.id},${source.role})`,
              );
          }
          let moneyId: string | undefined;
          if (input.payment) {
            moneyId = nextId("money");
            await database.insert(schema.moneyEntries).values({
              id: moneyId,
              recordId,
              subjectId,
              entryType: "expense",
              amount: input.payment.amount,
              currency: input.payment.currency,
              sourceScale: "source_scale" in input.payment ? input.payment.source_scale : 2,
              occurredOn: input.payment.occurred_on,
              occurredAt: input.payment.occurred_at ? new Date(input.payment.occurred_at) : undefined,
              timeZone: input.payment.time_zone,
              paymentMethod: input.payment.payment_method,
              category: await expenseCategory(subjectId, input.merchant_name_raw),
              counterparty: input.merchant_name_raw,
              sourceId: purchaseSource,
              note: input.payment.note,
            });
            await database.insert(schema.mealMoneyLinks).values({ mealId, moneyEntryId: moneyId });
          }
          let visitId: string | undefined;
          if (input.visit) {
            visitId = nextId("visit");
            await database.insert(schema.visits).values({
              id: visitId,
              subjectId,
              placeName: input.visit.place_name,
              latitude: input.visit.latitude?.toString(),
              longitude: input.visit.longitude?.toString(),
              occurredOn: input.occurred_on,
              occurredAt: input.occurred_at ? new Date(input.occurred_at) : undefined,
              timeZone: input.time_zone,
              note: input.note,
              sourceId: sourcesWithIds.find(
                (source) => source.role === "meal_photo" || source.role === "evidence",
              )?.id,
            });
            await database.execute(
              sql`insert into dining_visit_links(subject_id,meal_id,consumption_record_id,visit_id) values(${subjectId},${mealId},${recordId},${visitId})`,
            );
          }
          return {
            resources: [
              { type: "meal", id: mealId, revision: 1 },
              { type: "consumption_record", id: recordId, revision: 1 },
              { type: "purchase", id: purchaseId, revision: 1 },
              ...itemIds.map((id) => ({ type: "intake_item" as const, id, revision: 1 })),
              ...purchaseItemIds.map((id) => ({ type: "purchase_item" as const, id, revision: 1 })),
              ...(moneyId ? [{ type: "money_entry" as const, id: moneyId, revision: 1 }] : []),
              ...(visitId ? [{ type: "visit" as const, id: visitId, revision: 1 }] : []),
              ...sourceIds.map((id) => ({ type: "source" as const, id, revision: 1 })),
            ],
            actualValues: {
              meal_id: mealId,
              consumption_record_id: recordId,
              purchase_id: purchaseId,
              consumed_items: consumedItems.length,
              purchased_items: input.purchased_items.length,
              ...(moneyId
                ? { money_entry_id: moneyId, payment_method: input.payment?.payment_method ?? null }
                : { payment_known: false }),
              ...(visitId ? { visit_id: visitId } : {}),
            },
            warnings: mealEstimateWarnings(consumedItems),
          };
        }
        case "life.correct_meal": {
          const input = correctMealInputSchema.parse(command.input);
          const saved = await database.execute<{ revision: number }>(
            sql`with current as (select * from meals where id=${input.meal_id} and subject_id=${subjectId} and state='active' and revision=${input.expected_revision} for update), history as (insert into meal_revisions(meal_id,revision,snapshot,reason) select id,revision,to_jsonb(current),${input.reason} from current) update meals set occurred_on=${input.occurred_on},occurred_at=${input.occurred_at ?? null}::timestamptz,time_zone=${input.time_zone},meal_type=${input.meal_type},note=${input.note ?? null},revision=meals.revision+1 from current where meals.id=current.id returning meals.revision`,
          );
          if (!saved.rowCount) throw conflict("meal revision changed or meal does not exist");
          await assertNoLinkedConsumption(
            database,
            subjectId,
            sql`intake.meal_id=${input.meal_id} and u.occurred_on<>${input.occurred_on}::date`,
          );
          return {
            resources: [{ type: "meal", id: input.meal_id, revision: saved.rows[0]!.revision }],
            actualValues: { meal_id: input.meal_id, revision: saved.rows[0]!.revision },
          };
        }
        case "life.void_meal": {
          const input = voidMealInputSchema.parse(command.input);
          const retainedMealId = input.retained_meal_id ?? null;
          // Lock both meals in ID order so payment writes and competing voids serialize.
          const locked = await database.execute<{ id: string; revision: number; occurred_on: string }>(sql`
            select id, revision, occurred_on::text from meals
            where subject_id=${subjectId} and state='active' and id in (${input.meal_id}, ${retainedMealId})
            order by id for update`);
          const meal = locked.rows.find((row) => row.id === input.meal_id);
          if (meal?.revision !== input.expected_revision)
            throw conflict("meal revision changed, is already voided, or does not exist");
          await assertNoLinkedConsumption(database, subjectId, sql`intake.meal_id=${input.meal_id}`);
          const retained = locked.rows.find((row) => row.id === retainedMealId);
          if (retainedMealId && retained?.occurred_on !== meal.occurred_on) {
            throw conflict("retained meal must be active and have the same date");
          }
          const unmatchedPayment = await database.execute(sql`
            with linked_payments as (
              select money_entry_id id from meal_money_links where meal_id=${input.meal_id}
              union
              select entry.id from meal_consumption_links link
              join money_entries entry on entry.record_id=link.consumption_record_id and entry.subject_id=link.subject_id
              where link.meal_id=${input.meal_id} and link.subject_id=${subjectId}
            )
            select 1 from linked_payments linked
            join money_entries entry on entry.id=linked.id and entry.subject_id=${subjectId}
            join consumption_records record on record.id=entry.record_id and record.state='confirmed'
            where not exists (select 1 from meal_money_links direct
              where direct.meal_id=${retainedMealId} and direct.money_entry_id=entry.id)
              and not exists (select 1 from meal_consumption_links related
                where related.meal_id=${retainedMealId} and related.subject_id=${subjectId}
                  and related.consumption_record_id=entry.record_id)
            limit 1`);
          if (unmatchedPayment.rowCount)
            throw conflict("meal has a confirmed linked payment that is not linked to the retained meal");
          await database.execute(sql`insert into meal_revisions(meal_id,revision,snapshot,reason)
            select id,revision,to_jsonb(meal),${input.reason} from meals meal where id=${input.meal_id} and subject_id=${subjectId}`);
          const saved = await database.execute<{
            revision: number;
          }>(sql`update meals set state='voided',revision=revision+1
            where id=${input.meal_id} and subject_id=${subjectId} returning revision`);
          const revision = saved.rows[0]!.revision;
          return {
            resources: [{ type: "meal", id: input.meal_id, revision }],
            actualValues: {
              meal_id: input.meal_id,
              state: "voided",
              revision,
              ...(retained ? { retained_meal_id: retained.id } : {}),
            },
          };
        }
        case "life.add_intake": {
          const input = addIntakeInputSchema.parse(command.input);
          const locked = await database.execute<{ revision: number; position: number }>(
            sql`update meals set revision=revision+1 where id=${input.meal_id} and subject_id=${subjectId} and state='active' and revision=${input.expected_meal_revision} returning revision,(select coalesce(max(position),-1)+1 from intake_items where meal_id=${input.meal_id}) position`,
          );
          if (!locked.rowCount) throw conflict("meal revision changed or meal does not exist");
          const item = input.item,
            id = nextId("intake");
          await database.insert(schema.intakeItems).values({
            id,
            subjectId,
            mealId: input.meal_id,
            position: locked.rows[0]!.position,
            name: item.name,
            foodRefId: item.food_ref_id,
            freeText: item.free_text,
            quantity: item.quantity,
            unit: item.unit,
            amountG: item.amount_g,
            energyKcal: item.energy_kcal,
            proteinG: item.protein_g,
            fatG: item.fat_g,
            carbG: item.carb_g,
            fiberG: item.fiber_g,
            sodiumMg: item.sodium_mg,
            calciumMg: item.calcium_mg,
            ironMg: item.iron_mg,
            consumedFraction: item.consumed_fraction,
            provenance: item.provenance,
            groupingOrigin: item.grouping_origin,
            estimate: item.estimate,
            weightBasis: item.weight_basis,
            evidenceNote: item.evidence_note,
          });
          return {
            resources: [
              { type: "meal", id: input.meal_id, revision: locked.rows[0]!.revision },
              { type: "intake_item", id, revision: 1 },
            ],
            actualValues: { meal_id: input.meal_id, intake_item_id: id, revision: locked.rows[0]!.revision },
            warnings: mealEstimateWarnings([item]),
          };
        }
        case "life.remove_intake": {
          const input = removeIntakeInputSchema.parse(command.input);
          const [current] = await database
            .select()
            .from(schema.intakeItems)
            .where(
              and(
                eq(schema.intakeItems.id, input.item_id),
                eq(schema.intakeItems.subjectId, subjectId),
                eq(schema.intakeItems.revision, input.expected_revision),
                eq(schema.intakeItems.effective, true),
              ),
            )
            .limit(1);
          if (!current) throw conflict("intake item revision changed or item does not exist");
          const activeMeal = await database.execute<{ id: string }>(
            sql`select id from meals where id=${current.mealId} and subject_id=${subjectId} and state='active' for update`,
          );
          if (!activeMeal.rowCount) throw conflict("meal is no longer active");
          await assertNoLinkedConsumption(database, subjectId, sql`intake.id=${current.id}`);
          const remaining = await database.execute<{ allowed: boolean }>(
            sql`select (count(*) filter(where item.effective and item.id<>${current.id})>0 or exists(select 1 from meal_source_links link join sources source on source.id=link.source_id where link.meal_id=${current.mealId} and source.kind='image')) allowed from intake_items item where item.meal_id=${current.mealId}`,
          );
          if (!remaining.rows[0]?.allowed) throw conflict("a meal must keep an intake item or image source");
          await database.insert(schema.intakeItemRevisions).values({
            itemId: current.id,
            revision: current.revision,
            snapshot: current,
            reason: input.reason,
          });
          const [updated] = await database
            .update(schema.intakeItems)
            .set({ effective: false, revision: sql`${schema.intakeItems.revision}+1` })
            .where(eq(schema.intakeItems.id, current.id))
            .returning();
          await database
            .update(schema.meals)
            .set({ revision: sql`${schema.meals.revision}+1` })
            .where(eq(schema.meals.id, current.mealId));
          return {
            resources: [{ type: "intake_item", id: current.id, revision: updated!.revision }],
            actualValues: { intake_item_id: current.id, state: "removed", revision: updated!.revision },
          };
        }
        case "life.add_meal_payment": {
          const input = addMealPaymentInputSchema.parse(command.input);
          const meal = await database.execute<{ revision: number }>(
            sql`update meals set revision=revision+1 where id=${input.meal_id} and subject_id=${subjectId} and state='active' and revision=${input.expected_meal_revision} returning revision`,
          );
          if (!meal.rowCount) throw conflict("meal revision changed or meal does not exist");
          const recordId = await recordFor({
              kind: "money_only",
              occurredOn: input.payment.occurred_on,
              occurredAt: input.payment.occurred_at,
              timeZone: input.payment.time_zone,
              note: input.payment.note,
            }),
            moneyId = nextId("money");
          await database.insert(schema.moneyEntries).values({
            id: moneyId,
            recordId,
            subjectId,
            entryType: "expense",
            amount: input.payment.amount,
            currency: input.payment.currency,
            sourceScale: "source_scale" in input.payment ? input.payment.source_scale : 2,
            occurredOn: input.payment.occurred_on,
            occurredAt: input.payment.occurred_at ? new Date(input.payment.occurred_at) : undefined,
            timeZone: input.payment.time_zone,
            paymentMethod: input.payment.payment_method,
            note: input.payment.note,
          });
          await database
            .insert(schema.mealMoneyLinks)
            .values({ mealId: input.meal_id, moneyEntryId: moneyId });
          return {
            resources: [
              { type: "meal", id: input.meal_id, revision: meal.rows[0]!.revision },
              { type: "consumption_record", id: recordId, revision: 1 },
              { type: "money_entry", id: moneyId, revision: 1 },
            ],
            actualValues: {
              meal_id: input.meal_id,
              record_id: recordId,
              money_entry_id: moneyId,
              payment_method: input.payment.payment_method ?? null,
            },
          };
        }
        case "life.attach_meal_source": {
          const input = attachMealSourceInputSchema.parse(command.input);
          const meal = await database.execute<{ revision: number }>(
            sql`update meals set revision=revision+1 where id=${input.meal_id} and subject_id=${subjectId} and state='active' and revision=${input.expected_meal_revision} returning revision`,
          );
          if (!meal.rowCount) throw conflict("meal revision changed or meal does not exist");
          let sourceId: string | undefined;
          if (input.source.asset_version_id) {
            const attached = await database.execute<{ id: string }>(
              sql`select source.id from meal_source_links link join sources source on source.id=link.source_id where link.meal_id=${input.meal_id} and source.subject_id=${subjectId} and source.kind=${input.source.kind} and source.asset_version_id=${input.source.asset_version_id} and (${input.source.external_id ?? null}::text is null or source.external_id=${input.source.external_id ?? null}) order by source.id limit 1`,
            );
            sourceId = attached.rows[0]?.id;
          }
          sourceId ??= (await sourceFor(input.source))!;
          if (input.role === "replacement")
            await database.execute(
              sql`delete from meal_source_links where meal_id=${input.meal_id} and role in ('meal_photo','replacement')`,
            );
          await database
            .insert(schema.mealSourceLinks)
            .values({ mealId: input.meal_id, sourceId, role: input.role })
            .onConflictDoUpdate({
              target: [schema.mealSourceLinks.mealId, schema.mealSourceLinks.sourceId],
              set: { role: input.role },
            });
          return {
            resources: [
              { type: "meal", id: input.meal_id, revision: meal.rows[0]!.revision },
              { type: "source", id: sourceId, revision: 1 },
            ],
            actualValues: {
              meal_id: input.meal_id,
              source_id: sourceId,
              role: input.role,
              revision: meal.rows[0]!.revision,
            },
          };
        }
        case "life.set_personal_alias": {
          const input = setPersonalAliasInputSchema.parse(command.input),
            id = `alias_${sha256Fingerprinter.fingerprint([subjectId, input.alias]).slice(0, 24)}`;
          const saved = await database.execute<{ revision: number }>(
            sql`insert into personal_aliases(subject_id,alias,target_kind,target_value) values(${subjectId},${input.alias},${input.target_kind},${input.target_value}) on conflict(subject_id,alias) do update set target_kind=excluded.target_kind,target_value=excluded.target_value,revision=personal_aliases.revision+1,updated_at=now() returning revision`,
          );
          return {
            resources: [{ type: "personal_alias", id, revision: saved.rows[0]!.revision }],
            actualValues: {
              alias: input.alias,
              target_kind: input.target_kind,
              target_value: input.target_value,
              revision: saved.rows[0]!.revision,
            },
          };
        }
        case "health.set_source_state": {
          const input = setHealthSourceStateInputSchema.parse(command.input);
          await database.execute(
            sql`select pg_advisory_xact_lock(hashtextextended(${`${subjectId}:${input.source_type}:${input.source_instance_key}`},2))`,
          );
          let [source] = await database
            .select()
            .from(schema.healthSourceInstances)
            .where(
              and(
                eq(schema.healthSourceInstances.subjectId, subjectId),
                eq(schema.healthSourceInstances.sourceType, input.source_type),
                eq(schema.healthSourceInstances.instanceKey, input.source_instance_key),
              ),
            )
            .limit(1);
          if (!source)
            [source] = await database
              .insert(schema.healthSourceInstances)
              .values({
                id: nextId("source_instance"),
                subjectId,
                sourceType: input.source_type,
                instanceKey: input.source_instance_key,
                fingerprint: input.source_fingerprint,
                syncEpoch: input.sync_epoch,
                permissionState: input.permission_state,
              })
              .returning();
          else {
            if (input.sync_epoch < source.syncEpoch) throw conflict("source state has a newer sync epoch");
            [source] = await database
              .update(schema.healthSourceInstances)
              .set({
                fingerprint: input.source_fingerprint,
                syncEpoch: input.sync_epoch,
                permissionState: input.permission_state,
              })
              .where(eq(schema.healthSourceInstances.id, source.id))
              .returning();
          }
          if (input.permission_state !== "granted")
            await database
              .update(schema.healthSyncCursors)
              .set({ state: input.permission_state, updatedAt: new Date() })
              .where(
                and(
                  eq(schema.healthSyncCursors.subjectId, subjectId),
                  eq(schema.healthSyncCursors.sourceInstanceId, source!.id),
                ),
              );
          return {
            resources: [
              {
                type: "health_sync_cursor",
                id: stableCursorId(subjectId, "source", source!.id, "all"),
                revision: source!.syncEpoch,
              },
            ],
            actualValues: {
              source_instance_id: source!.id,
              permission_state: source!.permissionState,
              sync_epoch: source!.syncEpoch,
              ...(input.reason ? { reason: input.reason } : {}),
            },
          };
        }
        case "life.link_meal_consumption":
          return linkMealConsumption(
            database,
            subjectId,
            linkMealConsumptionInputSchema.parse(command.input),
            requirePaidMealConsumption,
          );
        case "life.save_meal_template": {
          const input = saveMealTemplateInputSchema.parse(command.input),
            id = input.template_id ?? nextId("template");
          let revision = 1;
          if (input.template_id) {
            const updated = await database.execute<{
              revision: number;
            }>(sql`update meal_templates set name=${input.name},
              state=coalesce(${input.state ?? null},state),revision=revision+1
              where id=${id} and subject_id=${subjectId} and revision=${input.expected_revision!} returning revision`);
            if (updated.rowCount === 0)
              throw conflict("meal template revision changed or template does not exist");
            revision = updated.rows[0]!.revision;
            await database.execute(sql`delete from meal_template_items where template_id=${id}`);
          } else
            await database.execute(sql`insert into meal_templates(id,subject_id,name,state)
            values(${id},${subjectId},${input.name},${input.state ?? "active"})`);
          for (const [position, item] of input.items.entries())
            await database.execute(sql`insert into meal_template_items(id,template_id,position,snapshot)
            values(${nextId("intake")},${id},${position},${JSON.stringify(item)}::jsonb)`);
          return {
            resources: [{ type: "meal_template", id, revision }],
            actualValues: { template_id: id, revision, items: input.items.length },
          };
        }
        case "life.record_meal_from_template": {
          const input = recordMealFromTemplateInputSchema.parse(command.input);
          const templateRow = await database.execute<{
            revision: number;
          }>(sql`select revision from meal_templates
            where id=${input.template_id} and subject_id=${subjectId} and state='active' for share`);
          if (!templateRow.rowCount) throw conflict("meal template does not exist or is archived");
          if (
            input.expected_template_revision !== undefined &&
            input.expected_template_revision !== templateRow.rows[0]!.revision
          )
            throw conflict("meal template revision changed");
          const template = await database.execute<{
            snapshot: unknown;
          }>(sql`select snapshot from meal_template_items
            where template_id=${input.template_id} order by position`);
          if (!template.rowCount) throw conflict("meal template has no items");
          const templateItems = template.rows.map((row) => intakeItemInputSchema.parse(row.snapshot)),
            mealId = nextId("meal"),
            sourceId = await sourceFor(input.source);
          await database.insert(schema.meals).values({
            id: mealId,
            subjectId,
            occurredOn: input.occurred_on,
            occurredAt: input.occurred_at ? new Date(input.occurred_at) : undefined,
            timeZone: input.time_zone,
            mealType: input.meal_type,
            note: input.note,
          });
          const itemIds: string[] = [];
          for (const [position, item] of templateItems.entries()) {
            const id = nextId("intake");
            itemIds.push(id);
            await database.insert(schema.intakeItems).values({
              id,
              subjectId,
              mealId,
              position,
              name: item.name,
              foodRefId: item.food_ref_id,
              freeText: item.free_text,
              quantity: item.quantity,
              unit: item.unit,
              amountG: item.amount_g,
              energyKcal: item.energy_kcal,
              proteinG: item.protein_g,
              fatG: item.fat_g,
              carbG: item.carb_g,
              fiberG: item.fiber_g,
              sodiumMg: item.sodium_mg,
              calciumMg: item.calcium_mg,
              ironMg: item.iron_mg,
              consumedFraction: item.consumed_fraction,
              provenance: "reference_snapshot",
              groupingOrigin: item.grouping_origin,
              estimate: item.estimate,
              weightBasis: item.weight_basis,
              evidenceNote: item.evidence_note,
            });
          }
          if (sourceId)
            await database
              .insert(schema.mealSourceLinks)
              .values({ mealId, sourceId, role: input.source?.kind === "image" ? "meal_photo" : "evidence" });
          let moneyId: string | undefined, recordId: string | undefined;
          if (input.payment) {
            recordId = await recordFor({
              kind: "money_only",
              occurredOn: input.payment.occurred_on,
              occurredAt: input.payment.occurred_at,
              timeZone: input.payment.time_zone,
              note: input.payment.note,
            });
            moneyId = nextId("money");
            await database.insert(schema.moneyEntries).values({
              id: moneyId,
              recordId,
              subjectId,
              entryType: "expense",
              amount: input.payment.amount,
              currency: input.payment.currency,
              sourceScale: "source_scale" in input.payment ? input.payment.source_scale : 2,
              occurredOn: input.payment.occurred_on,
              occurredAt: input.payment.occurred_at ? new Date(input.payment.occurred_at) : undefined,
              timeZone: input.payment.time_zone,
              paymentMethod: input.payment.payment_method,
              note: input.payment.note,
              sourceId,
            });
            await database.insert(schema.mealMoneyLinks).values({ mealId, moneyEntryId: moneyId });
          }
          return {
            resources: [
              { type: "meal", id: mealId, revision: 1 },
              ...itemIds.map((id) => ({ type: "intake_item" as const, id, revision: 1 })),
              ...(recordId ? [{ type: "consumption_record" as const, id: recordId, revision: 1 }] : []),
              ...(moneyId ? [{ type: "money_entry" as const, id: moneyId, revision: 1 }] : []),
            ],
            actualValues: {
              meal_id: mealId,
              template_id: input.template_id,
              ...(moneyId
                ? { money_entry_id: moneyId, payment_method: input.payment?.payment_method ?? null }
                : {}),
            },
            warnings: mealEstimateWarnings(templateItems),
          };
        }
        case "life.save_food": {
          const input = saveFoodInputSchema.parse(command.input),
            normalized = input.name.toLocaleLowerCase();
          await database.execute(
            sql`select pg_advisory_xact_lock(hashtextextended(${`${subjectId}:food:${normalized}`},7))`,
          );
          const collision = await database.execute<{ id: string }>(
            sql`select id from food_references where subject_id=${subjectId} and lower(btrim(name))=${normalized} limit 1`,
          );
          if (collision.rowCount && collision.rows[0]!.id !== input.food_id)
            throw conflict("a food with this name already exists");
          const id = input.food_id ?? nextId("food");
          let revision = 1;
          if (input.food_id) {
            await database.execute(
              sql`select pg_advisory_xact_lock(hashtextextended(${`${subjectId}:food-id:${id}`},8))`,
            );
            const [current] = await database
              .select()
              .from(schema.foods)
              .where(
                and(
                  eq(schema.foods.id, id),
                  eq(schema.foods.subjectId, subjectId),
                  eq(schema.foods.revision, input.expected_revision!),
                ),
              )
              .limit(1);
            if (!current) throw conflict("food revision changed or food does not exist");
            await database
              .insert(schema.foodRevisions)
              .values({ foodId: id, revision: current.revision, snapshot: current, reason: input.reason! });
            const [saved] = await database
              .update(schema.foods)
              .set({
                name: input.name,
                servingAmount: input.serving_amount ?? null,
                servingUnit: input.serving_unit ?? null,
                nutrients: input.nutrients,
                provenance: input.provenance ?? null,
                state: input.state,
                revision: sql`${schema.foods.revision}+1`,
                updatedAt: new Date(),
              })
              .where(and(eq(schema.foods.id, id), eq(schema.foods.revision, input.expected_revision!)))
              .returning();
            revision = saved!.revision;
          } else
            await database.insert(schema.foods).values({
              id,
              subjectId,
              name: input.name,
              servingAmount: input.serving_amount,
              servingUnit: input.serving_unit,
              nutrients: input.nutrients,
              provenance: input.provenance,
              state: input.state,
            });
          return {
            resources: [{ type: "food", id, revision }],
            actualValues: { food_id: id, name: input.name, state: input.state, revision },
          };
        }
        case "life.save_recipe": {
          const input = saveRecipeInputSchema.parse(command.input),
            foodIds = [
              ...new Set(input.items.flatMap((item) => (item.food_ref_id ? [item.food_ref_id] : []))),
            ];
          if (foodIds.length) {
            const owned = await database.execute<{ id: string }>(
              sql`select id from food_references where subject_id=${subjectId} and state='active' and id in (${sql.join(
                foodIds.map((id) => sql`${id}`),
                sql`,`,
              )})`,
            );
            if (owned.rowCount !== foodIds.length)
              throw conflict(
                "recipe references a food that is missing, archived, or belongs to another subject",
              );
          }
          const id = input.recipe_id ?? nextId("recipe");
          let revision = 1;
          if (input.recipe_id) {
            await database.execute(
              sql`select pg_advisory_xact_lock(hashtextextended(${`${subjectId}:recipe-id:${id}`},8))`,
            );
            const [current] = await database
              .select()
              .from(schema.recipes)
              .where(
                and(
                  eq(schema.recipes.id, id),
                  eq(schema.recipes.subjectId, subjectId),
                  eq(schema.recipes.revision, input.expected_revision!),
                ),
              )
              .limit(1);
            if (!current) throw conflict("recipe revision changed or recipe does not exist");
            const oldItems = await database
              .select()
              .from(schema.recipeItems)
              .where(eq(schema.recipeItems.recipeId, id))
              .orderBy(schema.recipeItems.position);
            await database.insert(schema.recipeRevisions).values({
              recipeId: id,
              revision: current.revision,
              snapshot: {
                recipe: current,
                items: oldItems.map((item) => ({ position: item.position, snapshot: item.snapshot })),
              },
              reason: input.reason!,
            });
            const [saved] = await database
              .update(schema.recipes)
              .set({
                title: input.title,
                servings: input.servings,
                instructions: input.instructions ?? null,
                sourceUrl: input.source_url === undefined ? current.sourceUrl : input.source_url,
                state: input.state,
                revision: sql`${schema.recipes.revision}+1`,
                updatedAt: new Date(),
              })
              .where(and(eq(schema.recipes.id, id), eq(schema.recipes.revision, input.expected_revision!)))
              .returning();
            revision = saved!.revision;
            await database.delete(schema.recipeItems).where(eq(schema.recipeItems.recipeId, id));
          } else
            await database.insert(schema.recipes).values({
              id,
              subjectId,
              title: input.title,
              servings: input.servings,
              instructions: input.instructions,
              sourceUrl: input.source_url ?? null,
              state: input.state,
            });
          for (const [position, item] of input.items.entries())
            await database.insert(schema.recipeItems).values({ recipeId: id, position, snapshot: item });
          return {
            resources: [{ type: "recipe", id, revision }],
            actualValues: {
              recipe_id: id,
              title: input.title,
              servings: input.servings,
              items: input.items.length,
              state: input.state,
              revision,
            },
          };
        }
        case "life.record_meal_from_recipe": {
          const input = recordMealFromRecipeInputSchema.parse(command.input),
            recipeResult = await database.execute<{ id: string; revision: number; state: string }>(
              sql`select id,revision,state from recipes where id=${input.recipe_id} and subject_id=${subjectId} for share`,
            ),
            recipe = recipeResult.rows[0];
          if (!recipe || recipe.state !== "active" || recipe.revision !== input.expected_recipe_revision)
            throw conflict("active recipe revision changed or recipe does not exist");
          const rows = await database
            .select()
            .from(schema.recipeItems)
            .where(eq(schema.recipeItems.recipeId, recipe.id))
            .orderBy(schema.recipeItems.position);
          if (!rows.length) throw conflict("recipe has no items");
          const mealItems = rows.map((row) => ({
              position: row.position,
              item: intakeItemInputSchema.parse({
                ...intakeItemInputSchema.parse(row.snapshot),
                consumed_fraction: input.consumed_fraction,
                provenance: "reference_snapshot",
                grouping_origin: "actual_meal",
              }),
            })),
            mealId = nextId("meal");
          await database.insert(schema.meals).values({
            id: mealId,
            subjectId,
            occurredOn: input.occurred_on,
            occurredAt: input.occurred_at ? new Date(input.occurred_at) : undefined,
            timeZone: input.time_zone,
            mealType: input.meal_type,
            note: input.note,
          });
          const itemIds: string[] = [];
          for (const { position, item } of mealItems) {
            const id = nextId("intake");
            itemIds.push(id);
            await database.insert(schema.intakeItems).values({
              id,
              subjectId,
              mealId,
              position,
              name: item.name,
              foodRefId: item.food_ref_id,
              freeText: item.free_text,
              quantity: item.quantity,
              unit: item.unit,
              amountG: item.amount_g,
              energyKcal: item.energy_kcal,
              proteinG: item.protein_g,
              fatG: item.fat_g,
              carbG: item.carb_g,
              fiberG: item.fiber_g,
              sodiumMg: item.sodium_mg,
              calciumMg: item.calcium_mg,
              ironMg: item.iron_mg,
              consumedFraction: item.consumed_fraction,
              provenance: item.provenance,
              groupingOrigin: item.grouping_origin,
              estimate: item.estimate,
              weightBasis: item.weight_basis,
              evidenceNote: item.evidence_note,
            });
          }
          return {
            resources: [
              { type: "meal", id: mealId, revision: 1 },
              ...itemIds.map((id) => ({ type: "intake_item" as const, id, revision: 1 })),
            ],
            actualValues: {
              meal_id: mealId,
              recipe_id: recipe.id,
              recipe_revision: recipe.revision,
              consumed_fraction: input.consumed_fraction,
              items: itemIds.length,
            },
            warnings: mealEstimateWarnings(mealItems.map(({ item }) => item)),
          };
        }
        case "health.ingest_batch": {
          const input = ingestHealthBatchInputSchema.parse(command.input);
          await database.execute(
            sql`select pg_advisory_xact_lock(hashtextextended(${`${subjectId}:${input.source_type}:${input.source_instance_key}`},2))`,
          );
          await database.execute(
            sql`select pg_advisory_xact_lock(hashtextextended(${`health-cursor:${subjectId}:${input.device_id}:${input.source_instance_key}:${input.record_type}`},5))`,
          );
          let [source] = await database
            .select()
            .from(schema.healthSourceInstances)
            .where(
              and(
                eq(schema.healthSourceInstances.subjectId, subjectId),
                eq(schema.healthSourceInstances.sourceType, input.source_type),
                eq(schema.healthSourceInstances.instanceKey, input.source_instance_key),
              ),
            )
            .limit(1);
          if (!source)
            [source] = await database
              .insert(schema.healthSourceInstances)
              .values({
                id: nextId("source_instance"),
                subjectId,
                sourceType: input.source_type,
                instanceKey: input.source_instance_key,
                fingerprint: input.source_fingerprint,
                syncEpoch: input.sync_epoch,
                permissionState: "granted",
              })
              .returning();
          else {
            if (
              input.source_type === "health_connect" &&
              source.permissionState !== "granted" &&
              !input.rescan
            )
              throw conflict("source requires a complete bounded rescan");
            if (source.permissionState === "revoked" && input.sync_epoch <= source.syncEpoch)
              throw conflict("revoked permission requires a newer rescan epoch");
            if (input.sync_epoch < source.syncEpoch) throw conflict("source sync epoch is stale");
            if (source.fingerprint !== input.source_fingerprint && input.sync_epoch <= source.syncEpoch)
              throw conflict("source fingerprint changed without a newer sync epoch");
            if (
              source.fingerprint !== input.source_fingerprint ||
              source.permissionState !== "granted" ||
              input.sync_epoch > source.syncEpoch
            )
              [source] = await database
                .update(schema.healthSourceInstances)
                .set({
                  fingerprint: input.source_fingerprint,
                  syncEpoch: input.sync_epoch,
                  permissionState: input.rescan ? "rescan_required" : "granted",
                })
                .where(eq(schema.healthSourceInstances.id, source.id))
                .returning();
          }
          const [cursor] = await database
            .select()
            .from(schema.healthSyncCursors)
            .where(
              and(
                eq(schema.healthSyncCursors.subjectId, subjectId),
                eq(schema.healthSyncCursors.deviceId, input.device_id),
                eq(schema.healthSyncCursors.sourceInstanceId, source!.id),
                eq(schema.healthSyncCursors.recordType, input.record_type),
              ),
            )
            .limit(1);
          if (cursor && cursor.state !== "active" && !input.rescan)
            throw conflict("cursor requires a complete bounded rescan");
          if ((cursor?.cursor ?? null) !== input.previous_cursor)
            throw conflict("health cursor changed; replay the page from the current cursor");
          if (input.rescan) {
            for (const record of input.records) {
              try {
                healthRescanCoverage(input.record_type, record.payload);
              } catch {
                throw conflict("complete rescan contains a record with unknown coverage");
              }
            }
            const existing = await database.execute(
              sql`select 1 from health_rescan_generations where id=${input.rescan.generation}`,
            );
            if (existing.rowCount)
              throw conflict("rescan generation was already completed; replay its original command");
            if (input.source_fingerprint !== input.permission_fingerprint)
              throw conflict("rescan permission fingerprint must match the source permission snapshot");
          }
          const resources: Array<ExecutionResult["resources"][number]> = [];
          for (const record of input.records) {
            const written = await storeFor(database).executeDomainWrite({
              subjectId,
              command: {
                protocol: "shadow.command",
                capability: "health.ingest_raw",
                command_id: `cmd_batch_${nextId("raw")}`,
                input: {
                  source_type: input.source_type,
                  source_instance_key: input.source_instance_key,
                  source_fingerprint: input.source_fingerprint,
                  record_type: input.record_type,
                  client_record_id: record.client_record_id,
                  ...(record.provider_record_id ? { provider_record_id: record.provider_record_id } : {}),
                  record_version: record.record_version,
                  sync_epoch: input.sync_epoch,
                  change_kind: record.change_kind,
                  ...(record.payload !== undefined ? { payload: record.payload } : {}),
                  parse_version: input.parse_version,
                },
              },
              nextId,
            });
            resources.push(...written.resources);
          }
          const resolvedSource = source!;
          if (input.rescan) {
            const window = input.rescan,
              seen = input.records.map((record) => record.client_record_id),
              absent: string[] = [];
            const candidates = await database.execute<{
              id: string;
              client_record_id: string;
              current_version: number;
              record_type: string;
              payload: unknown;
            }>(
              sql`select raw.id,raw.client_record_id,raw.current_version,raw.record_type,revision.payload from health_raw_records raw join health_raw_revisions revision on revision.raw_id=raw.id and revision.record_version=raw.current_version where raw.subject_id=${subjectId} and raw.source_instance_id=${resolvedSource.id} and (raw.record_type=${input.record_type} or (${input.record_type}='steps_interval' and raw.record_type='daily_activity')) and raw.state<>'deleted' for update of raw`,
            );
            for (const raw of candidates.rows) {
              if (raw.record_type === input.record_type && seen.includes(raw.client_record_id)) continue;
              let coverage;
              try {
                coverage = healthRescanCoverage(raw.record_type, raw.payload);
              } catch {
                throw conflict("complete rescan cannot establish coverage of a prior record");
              }
              const start =
                "date" in coverage
                  ? sql`${coverage.date}::date::timestamp at time zone ${coverage.timeZone}`
                  : sql`${coverage.start}::timestamptz`;
              const end =
                "date" in coverage
                  ? sql`(${coverage.date}::date+1)::timestamp at time zone ${coverage.timeZone}`
                  : sql`${coverage.end}::timestamptz`;
              const contained = await database.execute<{ yes: boolean }>(
                sql`select (${start})>=${window.window_start}::timestamptz and (${start})<${window.window_end}::timestamptz and (${end})<=${window.window_end}::timestamptz yes`,
              );
              if (!contained.rows[0]?.yes) continue;
              absent.push(raw.id);
              // Absence is reconciliation evidence, not a fabricated provider revision or deletion event.
              await database.execute(
                sql`update health_raw_records set state='deleted',pending_reason='rescan_absent',current_sync_epoch=${input.sync_epoch} where id=${raw.id}`,
              );
              await database.execute(
                sql`insert into health_normalization_queue(raw_id,raw_version,normalizer_version,state) values(${raw.id},${raw.current_version},${input.parse_version},'pending') on conflict(raw_id,raw_version,normalizer_version) do update set state='pending',last_error=null,updated_at=now()`,
              );
            }
            await database.execute(
              sql`insert into health_rescan_generations(id,subject_id,source_instance_id,device_id,record_type,sync_epoch,permission_fingerprint,window_start,window_end,complete,observed_ids,absent_ids) values(${window.generation},${subjectId},${resolvedSource.id},${input.device_id},${input.record_type},${input.sync_epoch},${input.permission_fingerprint},${window.window_start}::timestamptz,${window.window_end}::timestamptz,true,${JSON.stringify(seen)}::jsonb,${JSON.stringify(absent)}::jsonb)`,
            );
          }
          await database
            .insert(schema.healthSyncCursors)
            .values({
              subjectId,
              deviceId: input.device_id,
              sourceInstanceId: resolvedSource.id,
              recordType: input.record_type,
              permissionFingerprint: input.permission_fingerprint,
              syncEpoch: input.sync_epoch,
              cursor: input.next_cursor,
              state: "active",
              updatedAt: new Date(),
            })
            .onConflictDoUpdate({
              target: [
                schema.healthSyncCursors.subjectId,
                schema.healthSyncCursors.deviceId,
                schema.healthSyncCursors.sourceInstanceId,
                schema.healthSyncCursors.recordType,
              ],
              set: {
                permissionFingerprint: input.permission_fingerprint,
                syncEpoch: input.sync_epoch,
                cursor: input.next_cursor,
                state: "active",
                updatedAt: new Date(),
              },
            });
          if (input.rescan && input.record_type === "steps_interval")
            await database.execute(
              sql`update health_sync_cursors set state='active',cursor=null,updated_at=now() where source_instance_id=${resolvedSource.id} and record_type='daily_activity'`,
            );
          if (input.rescan)
            await database.execute(
              sql`update health_source_instances set permission_state=case when exists(select 1 from health_sync_cursors where source_instance_id=${resolvedSource.id} and state<>'active') then 'rescan_required' else 'granted' end where id=${resolvedSource.id}`,
            );
          return {
            resources: [
              ...resources,
              {
                type: "health_sync_cursor",
                id: stableCursorId(subjectId, input.device_id, resolvedSource.id, input.record_type),
                revision: input.sync_epoch,
              },
            ],
            actualValues: {
              records: input.records.length,
              next_cursor: input.next_cursor,
              sync_epoch: input.sync_epoch,
            },
          };
        }
        case "life.correct_intake": {
          const input = correctIntakeInputSchema.parse(command.input);
          const [current] = await database
            .select({ item: schema.intakeItems })
            .from(schema.intakeItems)
            .innerJoin(schema.meals, eq(schema.meals.id, schema.intakeItems.mealId))
            .where(
              and(
                eq(schema.intakeItems.id, input.item_id),
                eq(schema.intakeItems.subjectId, subjectId),
                eq(schema.intakeItems.revision, input.expected_revision),
                eq(schema.intakeItems.effective, true),
                eq(schema.meals.subjectId, subjectId),
                eq(schema.meals.state, "active"),
              ),
            )
            .for("update");
          if (!current) throw conflict("intake item revision changed, is removed, or does not exist");
          const original = current.item,
            item = input.item;
          // Older editors send a full item without micronutrients. Preserve the
          // recorded values when the food and the original serving stay the same.
          const sameBasis =
            item &&
            item.name === original.name &&
            (item.food_ref_id ?? null) === original.foodRefId &&
            (item.unit ?? null) === original.unit &&
            sameNullableAmount(item.quantity, original.quantity) &&
            sameNullableAmount(item.amount_g, original.amountG);
          if (!sameBasis || !sameNullableAmount(item?.consumed_fraction, original.consumedFraction))
            await assertNoLinkedConsumption(database, subjectId, sql`intake.id=${original.id}`);
          await database.insert(schema.intakeItemRevisions).values({
            itemId: original.id,
            revision: original.revision,
            snapshot: original,
            reason: input.reason,
          });
          const changes = item
            ? {
                name: item.name,
                foodRefId: item.food_ref_id ?? null,
                freeText: item.free_text ?? null,
                quantity: item.quantity ?? null,
                unit: item.unit ?? null,
                amountG: item.amount_g ?? null,
                energyKcal: item.energy_kcal ?? null,
                proteinG: item.protein_g ?? null,
                fatG: item.fat_g ?? null,
                carbG: item.carb_g ?? null,
                fiberG: item.fiber_g ?? null,
                sodiumMg: item.sodium_mg ?? null,
                calciumMg: item.calcium_mg ?? (sameBasis ? original.calciumMg : null),
                ironMg: item.iron_mg ?? (sameBasis ? original.ironMg : null),
                consumedFraction: item.consumed_fraction ?? null,
                provenance: item.provenance ?? null,
                groupingOrigin: item.grouping_origin ?? null,
                estimate: item.estimate,
                weightBasis: item.weight_basis ?? null,
                evidenceNote: item.evidence_note ?? null,
              }
            : { consumedFraction: input.consumed_fraction };
          const revision = original.revision + 1;
          await database
            .update(schema.intakeItems)
            .set({ ...changes, revision })
            .where(eq(schema.intakeItems.id, original.id));
          await database
            .update(schema.meals)
            .set({ revision: sql`${schema.meals.revision}+1` })
            .where(eq(schema.meals.id, original.mealId));
          return {
            resources: [{ type: "intake_item", id: original.id, revision }],
            actualValues: {
              intake_item_id: original.id,
              revision,
              ...(item ? {} : { meal_id: original.mealId, consumed_fraction: input.consumed_fraction! }),
            },
            warnings: mealEstimateWarnings([item ?? original]),
          };
        }
        case "life.enrich_purchase":
          return enrichPurchase(database, { subjectId, command, nextId }, sourceFor);
        case "life.record_purchase": {
          const input = recordPurchaseInputSchema.parse(command.input),
            id = nextId("purchase");
          const originals = [];
          for (const { role, ...source } of input.sources ?? []) {
            const sourceId = await resolveSourceFor({ proposedId: nextId("source"), subjectId, source });
            originals.push({ purchaseId: id, sourceId, role: role ?? "evidence" });
          }
          const legacySourceId = await sourceFor(input.source);
          const sourceId =
            legacySourceId ??
            originals.find((source) => source.role === "order_screenshot")?.sourceId ??
            originals[0]?.sourceId;
          const paymentSourceId =
            legacySourceId ?? originals.find((source) => source.role === "receipt")?.sourceId;
          const recordId = await recordFor({
            kind: "consumption",
            occurredOn: input.occurred_on,
            occurredAt: input.occurred_at,
            timeZone: input.time_zone,
            note: input.note,
          });
          const moneyId = input.payment ? nextId("money") : undefined;
          await database.insert(schema.purchases).values({
            id,
            subjectId,
            recordId,
            merchant: input.merchant_name_raw,
            amount: null,
            currency: input.payment?.currency ?? "CNY",
            occurredOn: input.occurred_on,
            occurredAt: input.occurred_at ? new Date(input.occurred_at) : undefined,
            timeZone: input.time_zone,
            note: input.note,
            sourceId,
            scene: input.scene,
            channelNameRaw: input.channel_name_raw,
            placeRef: input.place_ref,
            rating: input.rating,
            wouldRepeat: input.would_repeat,
          });
          if (originals.length) await database.insert(schema.purchaseSourceLinks).values(originals);
          const itemIds: string[] = [],
            cycleResources: Array<{ type: "use_cycle"; id: string; revision: number }> = [];
          for (const [position, item] of input.items.entries()) {
            const itemId = nextId("purchase_item");
            itemIds.push(itemId);
            await database.insert(schema.purchaseItems).values({
              id: itemId,
              purchaseId: id,
              position,
              rawName: item.raw_name,
              quantity: item.quantity,
              unit: item.unit,
              lineAmount: item.line_amount,
              categoryKey: item.category_key,
            });
            const tracking = input.consumables?.find((c) => c.item_position === position);
            if (tracking) {
              const { item_position: _, ...spec } = tracking;
              const saved = await saveUseCycle(
                database,
                subjectId,
                setUseCycleInputSchema.parse({
                  ...spec,
                  purchase_record_id: recordId,
                  purchase_item_id: itemId,
                  item_name: item.raw_name,
                  started_on: input.occurred_on,
                  time_zone: input.time_zone,
                  state: "active",
                  usage_state: "pending",
                }),
                nextId,
              );
              cycleResources.push({
                type: "use_cycle",
                id: String(saved.actualValues.use_cycle_id),
                revision: 1,
              });
            }
          }
          if (input.payment && moneyId)
            await database.insert(schema.moneyEntries).values({
              id: moneyId,
              recordId,
              subjectId,
              entryType: "expense",
              amount: input.payment.amount,
              currency: input.payment.currency,
              sourceScale: "source_scale" in input.payment ? input.payment.source_scale : 2,
              occurredOn: input.payment.occurred_on,
              occurredAt: input.payment.occurred_at ? new Date(input.payment.occurred_at) : undefined,
              timeZone: input.payment.time_zone,
              paymentMethod: input.payment.payment_method,
              sourceId: paymentSourceId,
            });
          return {
            resources: [
              ...originals.map((source) => ({ type: "source" as const, id: source.sourceId, revision: 1 })),
              ...cycleResources,
              { type: "consumption_record", id: recordId, revision: 1 },
              { type: "purchase", id, revision: 1 },
              ...itemIds.map((itemId) => ({ type: "purchase_item" as const, id: itemId, revision: 1 })),
              ...(moneyId ? [{ type: "money_entry" as const, id: moneyId, revision: 1 }] : []),
            ],
            actualValues: {
              use_cycles_created: cycleResources.length,
              purchase_id: id,
              record_id: recordId,
              ...(moneyId && input.payment
                ? { money_entry_id: moneyId, amount: input.payment.amount, currency: input.payment.currency }
                : { payment_known: false }),
            },
          };
        }
        case "life.correct_purchase": {
          const input = correctPurchaseInputSchema.parse(command.input);
          await database.execute(
            sql`select id from consumption_records where id=${input.record_id} and subject_id=${subjectId} for update`,
          );
          const [current] = await database
            .select()
            .from(schema.consumptionRecords)
            .innerJoin(
              schema.purchases,
              and(
                eq(schema.purchases.recordId, schema.consumptionRecords.id),
                eq(schema.purchases.subjectId, subjectId),
              ),
            )
            .where(
              and(
                eq(schema.consumptionRecords.id, input.record_id),
                eq(schema.consumptionRecords.subjectId, subjectId),
              ),
            )
            .limit(1);
          if (
            !current ||
            current.consumption_records.recordKind !== "consumption" ||
            current.consumption_records.state !== "confirmed" ||
            current.consumption_records.revision !== input.expected_revision
          )
            throw conflict("purchase revision changed, is not confirmed, or does not exist");
          await database.insert(schema.consumptionRecordRevisions).values({
            recordId: input.record_id,
            revision: current.consumption_records.revision,
            snapshot: { record: current.consumption_records, purchase: current.purchases },
            reason: input.reason,
          });
          const [record] = await database
            .update(schema.consumptionRecords)
            .set({
              occurredOn: input.occurred_on,
              occurredAt: input.occurred_at ? new Date(input.occurred_at) : null,
              timeZone: input.time_zone,
              note: input.note ?? null,
              revision: sql`${schema.consumptionRecords.revision}+1`,
              updatedAt: new Date(),
            })
            .where(
              and(
                eq(schema.consumptionRecords.id, input.record_id),
                eq(schema.consumptionRecords.revision, input.expected_revision),
              ),
            )
            .returning();
          const [purchase] = await database
            .update(schema.purchases)
            .set({
              merchant: input.merchant_name_raw ?? null,
              occurredOn: input.occurred_on,
              occurredAt: input.occurred_at ? new Date(input.occurred_at) : null,
              timeZone: input.time_zone,
              note: input.note ?? null,
              scene: input.scene,
              channelNameRaw: input.channel_name_raw ?? null,
              placeRef: input.place_ref ?? null,
              rating: input.rating ?? null,
              wouldRepeat: input.would_repeat ?? null,
              revision: sql`${schema.purchases.revision}+1`,
            })
            .where(eq(schema.purchases.recordId, input.record_id))
            .returning();
          return {
            resources: [
              { type: "consumption_record", id: input.record_id, revision: record!.revision },
              { type: "purchase", id: purchase!.id, revision: purchase!.revision },
            ],
            actualValues: {
              record_id: input.record_id,
              purchase_id: purchase!.id,
              revision: record!.revision,
            },
          };
        }
        case "life.update_purchase_items": {
          const input = updatePurchaseItemsInputSchema.parse(command.input);
          const current = await database.execute<{
            record: Record<string, unknown>;
            purchase: Record<string, unknown>;
            purchase_id: string;
          }>(
            sql`select to_jsonb(record) record,to_jsonb(purchase) purchase,purchase.id purchase_id from consumption_records record join purchases purchase on purchase.record_id=record.id and purchase.subject_id=${subjectId} where record.id=${input.record_id} and record.subject_id=${subjectId} and record.state='confirmed' and record.revision=${input.expected_revision} for update of record,purchase`,
          );
          if (!current.rowCount)
            throw conflict("purchase revision changed, is not confirmed, or does not exist");
          if (
            current.rows[0]!.purchase.currency !== "CNY" &&
            input.changes.some((change) => change.item.line_amount !== undefined)
          )
            throw invalidInput("foreign purchases do not support CNY line amounts", ["changes"]);
          const purchaseId = current.rows[0]!.purchase_id,
            items = await database.execute<Record<string, unknown>>(
              sql`select * from purchase_items where purchase_id=${purchaseId} order by position,id`,
            ),
            byId = new Map(items.rows.map((item) => [String(item.id), item]));
          for (const id of input.folded_item_ids)
            if (!byId.has(id)) throw conflict("folded purchase item does not belong to this purchase");
          for (const change of input.changes)
            if (
              change.action === "replace" &&
              (!byId.has(change.item_id) ||
                input.folded_item_ids.includes(change.item_id) ||
                byId.get(change.item_id)?.detail_role === "folded_summary")
            )
              throw conflict(
                "replacement item does not belong to this purchase or is a retained folded source row",
              );
          const changedItems = [
            ...input.folded_item_ids,
            ...input.changes.flatMap((change) => (change.action === "replace" ? [change.item_id] : [])),
          ];
          if (changedItems.length)
            await assertNoLinkedConsumption(
              database,
              subjectId,
              sql`cycle.purchase_item_id in (select jsonb_array_elements_text(${JSON.stringify(changedItems)}::jsonb))`,
            );
          await database.insert(schema.consumptionRecordRevisions).values({
            recordId: input.record_id,
            revision: input.expected_revision,
            snapshot: {
              record: current.rows[0]!.record,
              purchase: current.rows[0]!.purchase,
              purchase_items: items.rows,
            },
            reason: input.reason,
          });
          if (input.folded_item_ids.length)
            await database.execute(
              sql`update purchase_items set detail_role='folded_summary' where purchase_id=${purchaseId} and id in (${sql.join(
                input.folded_item_ids.map((id) => sql`${id}`),
                sql`,`,
              )})`,
            );
          let position = items.rows.reduce((max, item) => Math.max(max, Number(item.position)), -1) + 1;
          const changedIds: string[] = [];
          for (const change of input.changes) {
            const item = change.item;
            if (change.action === "append") {
              const id = nextId("purchase_item");
              changedIds.push(id);
              await database.insert(schema.purchaseItems).values({
                id,
                purchaseId,
                position: position++,
                rawName: item.raw_name,
                quantity: item.quantity,
                unit: item.unit,
                lineAmount: item.line_amount,
                categoryKey: item.category_key,
                detailRole: "supplemented_item",
              });
            } else {
              changedIds.push(change.item_id);
              await database
                .update(schema.purchaseItems)
                .set({
                  rawName: item.raw_name,
                  quantity: item.quantity ?? null,
                  unit: item.unit ?? null,
                  lineAmount: item.line_amount ?? null,
                  categoryKey: item.category_key ?? null,
                  detailRole: "supplemented_item",
                })
                .where(
                  and(
                    eq(schema.purchaseItems.id, change.item_id),
                    eq(schema.purchaseItems.purchaseId, purchaseId),
                  ),
                );
            }
          }
          const [record] = await database
              .update(schema.consumptionRecords)
              .set({ revision: sql`${schema.consumptionRecords.revision}+1`, updatedAt: new Date() })
              .where(
                and(
                  eq(schema.consumptionRecords.id, input.record_id),
                  eq(schema.consumptionRecords.revision, input.expected_revision),
                ),
              )
              .returning(),
            [purchase] = await database
              .update(schema.purchases)
              .set({ itemDetailState: input.detail_state, revision: sql`${schema.purchases.revision}+1` })
              .where(eq(schema.purchases.id, purchaseId))
              .returning();
          return {
            resources: [
              { type: "consumption_record", id: input.record_id, revision: record!.revision },
              { type: "purchase", id: purchaseId, revision: purchase!.revision },
              ...changedIds.map((id) => ({ type: "purchase_item" as const, id, revision: 1 })),
            ],
            actualValues: {
              record_id: input.record_id,
              purchase_id: purchaseId,
              revision: record!.revision,
              item_detail_state: input.detail_state,
              changed_item_id: changedIds[0] ?? null,
              changed_item_count: changedIds.length,
            },
          };
        }
        case "life.void_purchase": {
          const input = voidRecordInputSchema.parse(command.input);
          await database.execute(
            sql`select id from consumption_records where id=${input.record_id} and subject_id=${subjectId} for update`,
          );
          await assertNoLinkedConsumption(
            database,
            subjectId,
            sql`cycle.purchase_record_id=${input.record_id}`,
          );
          const [current] = await database
            .select()
            .from(schema.consumptionRecords)
            .innerJoin(
              schema.purchases,
              and(
                eq(schema.purchases.recordId, schema.consumptionRecords.id),
                eq(schema.purchases.subjectId, subjectId),
              ),
            )
            .leftJoin(schema.moneyEntries, eq(schema.moneyEntries.recordId, schema.consumptionRecords.id))
            .where(
              and(
                eq(schema.consumptionRecords.id, input.record_id),
                eq(schema.consumptionRecords.subjectId, subjectId),
              ),
            )
            .limit(1);
          if (
            !current ||
            current.consumption_records.state !== "confirmed" ||
            current.consumption_records.revision !== input.expected_revision
          )
            throw conflict("purchase revision changed, is not confirmed, or does not exist");
          if (current.money_entries?.entryType === "expense") {
            await lockRefundBalance(current.money_entries.id);
            const refunds = await activeRefunds(current.money_entries.id);
            if (refunds.entries > 0)
              throw conflict("purchase has active refunds and cannot be voided independently");
          }
          await database.insert(schema.consumptionRecordRevisions).values({
            recordId: input.record_id,
            revision: current.consumption_records.revision,
            snapshot: {
              record: current.consumption_records,
              purchase: current.purchases,
              money_entry: current.money_entries,
            },
            reason: input.reason,
          });
          const [record] = await database
            .update(schema.consumptionRecords)
            .set({
              state: "voided",
              voidedAt: new Date(),
              revision: sql`${schema.consumptionRecords.revision}+1`,
              updatedAt: new Date(),
            })
            .where(
              and(
                eq(schema.consumptionRecords.id, input.record_id),
                eq(schema.consumptionRecords.revision, input.expected_revision),
              ),
            )
            .returning();
          return {
            resources: [
              { type: "consumption_record", id: input.record_id, revision: record!.revision },
              { type: "purchase", id: current.purchases.id, revision: current.purchases.revision },
            ],
            actualValues: {
              record_id: input.record_id,
              purchase_id: current.purchases.id,
              state: "voided",
              revision: record!.revision,
            },
          };
        }
        case "money.record_entry": {
          const input = recordMoneyEntryInputSchema.parse(command.input);
          if (input.entry_type === "expense" && input.occurred_at && isBankMail(input.source)) {
            await guardBankMail(
              database,
              subjectId,
              { amount: input.amount, occurred_at: input.occurred_at },
              bankMailCard(input.source?.original_text ?? null, input.note ?? null),
            );
          }
          const id = nextId("money");
          const sourceId = await sourceFor(input.source);
          const recordId = await recordFor({
            kind: "money_only",
            occurredOn: input.occurred_on,
            occurredAt: input.occurred_at,
            timeZone: input.time_zone,
            note: input.note,
          });
          await database.insert(schema.moneyEntries).values({
            id,
            recordId,
            subjectId,
            entryType: input.entry_type,
            amount: input.amount,
            currency: input.currency,
            occurredOn: input.occurred_on,
            occurredAt: input.occurred_at ? new Date(input.occurred_at) : undefined,
            timeZone: input.time_zone,
            note: input.note,
            category:
              input.entry_type === "expense"
                ? ((await expenseCategory(subjectId, input.counterparty, input.category)) ??
                  (input.source?.kind === "import" &&
                  input.source.original_text?.startsWith("每日信用管家：") &&
                  input.counterparty
                    ? bankMailCategory(input.counterparty)
                    : undefined))
                : input.category,
            counterparty: input.counterparty,
            paymentMethod: input.payment_method,
            sourceId,
          });
          return {
            resources: [
              { type: "consumption_record", id: recordId, revision: 1 },
              { type: "money_entry", id, revision: 1 },
            ],
            actualValues: {
              record_id: recordId,
              money_entry_id: id,
              amount: input.amount,
              currency: input.currency,
              entry_type: input.entry_type,
            },
          };
        }
        case "money.record_refund": {
          const input = recordRefundInputSchema.parse(command.input);
          await lockRefundBalance(input.original_entry_id);
          await database.execute(
            sql`select id from money_entries where id=${input.original_entry_id} and subject_id=${subjectId} for update`,
          );
          const [original] = await database
            .select()
            .from(schema.moneyEntries)
            .innerJoin(
              schema.consumptionRecords,
              eq(schema.moneyEntries.recordId, schema.consumptionRecords.id),
            )
            .where(
              and(
                eq(schema.moneyEntries.id, input.original_entry_id),
                eq(schema.moneyEntries.subjectId, subjectId),
                eq(schema.moneyEntries.entryType, "expense"),
                eq(schema.consumptionRecords.state, "confirmed"),
              ),
            )
            .limit(1);
          if (!original || original.money_entries.currency !== input.currency)
            throw conflict("original entry is not a matching confirmed expense");
          const refunds = await activeRefunds(original.money_entries.id);
          const balance = await database.execute<{ allowed: boolean }>(
            sql`select ${refunds.total}::numeric+${input.amount}::numeric<=${original.money_entries.amount}::numeric allowed`,
          );
          if (!balance.rows[0]?.allowed) throw conflict("refund total exceeds original entry amount");
          const id = nextId("refund"),
            moneyId = nextId("money"),
            sourceId = await sourceFor(input.source),
            recordId = await recordFor({
              kind: "money_only",
              occurredOn: input.occurred_on,
              occurredAt: input.occurred_at,
              timeZone: input.time_zone,
              note: input.note,
            });
          await database.insert(schema.moneyEntries).values({
            id: moneyId,
            recordId,
            subjectId,
            entryType: "refund",
            amount: input.amount,
            currency: input.currency,
            occurredOn: input.occurred_on,
            occurredAt: input.occurred_at ? new Date(input.occurred_at) : undefined,
            timeZone: input.time_zone,
            note: input.note,
            sourceScale: input.amount.split(".")[1]?.length ?? 0,
            sourceId,
          });
          await database.insert(schema.refunds).values({
            id,
            subjectId,
            originalEntryId: original.money_entries.id,
            refundEntryId: moneyId,
            linkState: "linked",
          });
          return {
            resources: [
              { type: "consumption_record", id: recordId, revision: 1 },
              { type: "refund", id, revision: 1 },
              { type: "money_entry", id: moneyId, revision: 1 },
            ],
            actualValues: {
              record_id: recordId,
              refund_id: id,
              money_entry_id: moneyId,
              amount: input.amount,
              currency: input.currency,
            },
          };
        }
        case "money.correct_entry": {
          const input = correctMoneyEntryInputSchema.parse(command.input);
          const [preflight] = await database
            .select()
            .from(schema.consumptionRecords)
            .innerJoin(
              schema.moneyEntries,
              and(
                eq(schema.moneyEntries.recordId, schema.consumptionRecords.id),
                eq(schema.moneyEntries.subjectId, subjectId),
              ),
            )
            .leftJoin(schema.refunds, eq(schema.refunds.refundEntryId, schema.moneyEntries.id))
            .where(
              and(
                eq(schema.consumptionRecords.id, input.record_id),
                eq(schema.consumptionRecords.subjectId, subjectId),
              ),
            )
            .limit(1);
          if (!preflight) throw conflict("money entry does not exist");
          const balanceEntryId =
            preflight.money_entries.entryType === "refund"
              ? preflight.refunds?.originalEntryId
              : preflight.money_entries.entryType === "expense"
                ? preflight.money_entries.id
                : undefined;
          if (balanceEntryId) await lockRefundBalance(balanceEntryId);
          await database.execute(
            sql`select id from consumption_records where id=${input.record_id} and subject_id=${subjectId} for update`,
          );
          await database.execute(
            sql`select id from money_entries where record_id=${input.record_id} and subject_id=${subjectId} for update`,
          );
          const [current] = await database
            .select()
            .from(schema.consumptionRecords)
            .innerJoin(
              schema.moneyEntries,
              and(
                eq(schema.moneyEntries.recordId, schema.consumptionRecords.id),
                eq(schema.moneyEntries.subjectId, subjectId),
              ),
            )
            .leftJoin(schema.refunds, eq(schema.refunds.refundEntryId, schema.moneyEntries.id))
            .where(
              and(
                eq(schema.consumptionRecords.id, input.record_id),
                eq(schema.consumptionRecords.subjectId, subjectId),
              ),
            )
            .limit(1);
          if (
            !current ||
            current.consumption_records.state !== "confirmed" ||
            current.consumption_records.revision !== input.expected_revision
          )
            throw conflict("money entry revision changed, is not confirmed, or does not exist");
          // Keep note-only edits of imported high-precision entries possible.
          if (
            input.currency === "CNY" &&
            /\.\d{2}\d*[1-9]/u.test(input.amount) &&
            (current.money_entries.currency !== "CNY" ||
              input.amount.replace(/0+$/u, "") !== current.money_entries.amount.replace(/0+$/u, ""))
          ) {
            throw invalidInput("人民币金额不能含分以下的非零数位。", ["amount"]);
          }
          const patch = moneyCorrectionPatch(input, current.money_entries.occurredAt?.toISOString() ?? null);
          if (current.consumption_records.recordKind === "money_only")
            moneyCorrectionPatch(input, current.consumption_records.occurredAt?.toISOString() ?? null);
          const occurredAt =
            patch.occurred_at === undefined
              ? undefined
              : patch.occurred_at === null
                ? null
                : new Date(patch.occurred_at);
          if (
            current.consumption_records.recordKind === "consumption" &&
            current.money_entries.currency !== input.currency
          ) {
            const itemAmounts =
              await database.execute(sql`select 1 from purchase_items item join purchases p on p.id=item.purchase_id
              where p.record_id=${input.record_id} and p.subject_id=${subjectId} and item.line_amount is not null limit 1`);
            if (itemAmounts.rowCount)
              throw conflict("purchase item amounts must keep their original currency");
            const returns = await database.execute(sql`select 1 from return_cases c
              join purchase_items i on i.id=c.purchase_item_id join purchases p on p.id=i.purchase_id
              where p.record_id=${input.record_id} and c.subject_id=${subjectId} limit 1`);
            if (returns.rowCount) throw invalidInput("该购买已有售后单，请保留原币种。", ["currency"]);
          }
          const relationChange = await database.execute<{ blocked: boolean; invalid_date: boolean }>(
            sql`select (${current.money_entries.amount}::numeric<>${input.amount}::numeric or ${current.money_entries.currency}<>${input.currency}) and (exists(select 1 from money_fx_snapshots where money_entry_id=${current.money_entries.id}) or exists(select 1 from shared_expense_allocations where money_entry_id=${current.money_entries.id}) or exists(select 1 from money_fx_settlements where money_entry_id=${current.money_entries.id})) blocked, exists(select 1 from money_fx_settlements where money_entry_id=${current.money_entries.id} and settled_on<${input.occurred_on}::date) invalid_date`,
          );
          if (relationChange.rows[0]?.blocked)
            throw conflict(
              "amount or currency correction requires replacing the linked FX and allocations or bank settlement",
            );
          if (relationChange.rows[0]?.invalid_date)
            throw conflict("transaction cannot occur after its settlement");
          const relations = await moneyRelations(database, current.money_entries.id);
          if (current.money_entries.entryType === "expense") {
            const refunds = await activeRefunds(current.money_entries.id);
            const allowed = await database.execute<{ allowed: boolean }>(
              sql`select ${refunds.total}::numeric<=${input.amount}::numeric and (${refunds.entries}=0 or ${current.money_entries.currency}=${input.currency}) allowed`,
            );
            if (!allowed.rows[0]?.allowed)
              throw conflict("corrected expense is below active refunds or changes their currency");
          } else if (
            current.money_entries.entryType === "refund" &&
            current.refunds?.linkState === "linked" &&
            current.refunds.originalEntryId
          ) {
            const [original] = await database
              .select()
              .from(schema.moneyEntries)
              .innerJoin(
                schema.consumptionRecords,
                eq(schema.moneyEntries.recordId, schema.consumptionRecords.id),
              )
              .where(
                and(
                  eq(schema.moneyEntries.id, current.refunds.originalEntryId),
                  eq(schema.moneyEntries.subjectId, subjectId),
                  eq(schema.moneyEntries.entryType, "expense"),
                  eq(schema.consumptionRecords.state, "confirmed"),
                ),
              )
              .limit(1);
            if (!original || original.money_entries.currency !== input.currency)
              throw conflict("refund currency no longer matches a confirmed expense");
            const other = await activeRefunds(original.money_entries.id, current.money_entries.id);
            const allowed = await database.execute<{ allowed: boolean }>(
              sql`select ${other.total}::numeric+${input.amount}::numeric<=${original.money_entries.amount}::numeric allowed`,
            );
            if (!allowed.rows[0]?.allowed) throw conflict("corrected refund exceeds original entry amount");
          }
          await database.insert(schema.consumptionRecordRevisions).values({
            recordId: input.record_id,
            revision: current.consumption_records.revision,
            snapshot: {
              record: current.consumption_records,
              money_entry: current.money_entries,
              refund: current.refunds,
              ...relations,
            },
            reason: input.reason,
          });
          const recordChanges =
            current.consumption_records.recordKind === "money_only"
              ? {
                  occurredOn: input.occurred_on,
                  occurredAt,
                  timeZone: input.time_zone,
                  note: patch.note,
                  revision: sql`${schema.consumptionRecords.revision}+1`,
                  updatedAt: new Date(),
                }
              : { revision: sql`${schema.consumptionRecords.revision}+1`, updatedAt: new Date() };
          const [record] = await database
            .update(schema.consumptionRecords)
            .set(recordChanges)
            .where(
              and(
                eq(schema.consumptionRecords.id, input.record_id),
                eq(schema.consumptionRecords.revision, input.expected_revision),
              ),
            )
            .returning();
          const [entry] = await database
            .update(schema.moneyEntries)
            .set({
              amount: input.amount,
              currency: input.currency,
              sourceScale: sql`case
            when ${schema.moneyEntries.amount}=${input.amount}::numeric and ${schema.moneyEntries.currency}=${input.currency}
            then ${schema.moneyEntries.sourceScale}
            else ${Math.max(input.currency === "CNY" ? 2 : 0, input.amount.split(".")[1]?.length ?? 0)}::int end`,
              occurredOn: input.occurred_on,
              occurredAt,
              timeZone: input.time_zone,
              category: patch.category,
              counterparty: patch.counterparty,
              paymentMethod: patch.payment_method,
              note: patch.note,
              revision: sql`${schema.moneyEntries.revision}+1`,
            })
            .where(eq(schema.moneyEntries.id, current.money_entries.id))
            .returning();
          if (current.consumption_records.recordKind === "consumption")
            await database
              .update(schema.purchases)
              .set({ amount: null, currency: input.currency })
              .where(eq(schema.purchases.recordId, input.record_id));
          return {
            resources: [
              { type: "consumption_record", id: input.record_id, revision: record!.revision },
              { type: "money_entry", id: entry!.id, revision: entry!.revision },
            ],
            actualValues: {
              record_id: input.record_id,
              money_entry_id: entry!.id,
              entry_type: entry!.entryType,
              amount: input.amount,
              currency: input.currency,
              revision: record!.revision,
            },
          };
        }
        case "money.void_entry": {
          const input = voidRecordInputSchema.parse(command.input);
          const [preflight] = await database
            .select()
            .from(schema.consumptionRecords)
            .innerJoin(
              schema.moneyEntries,
              and(
                eq(schema.moneyEntries.recordId, schema.consumptionRecords.id),
                eq(schema.moneyEntries.subjectId, subjectId),
              ),
            )
            .leftJoin(schema.refunds, eq(schema.refunds.refundEntryId, schema.moneyEntries.id))
            .where(
              and(
                eq(schema.consumptionRecords.id, input.record_id),
                eq(schema.consumptionRecords.subjectId, subjectId),
              ),
            )
            .limit(1);
          if (!preflight || preflight.consumption_records.recordKind !== "money_only")
            throw conflict("money-only entry does not exist");
          const balanceEntryId =
            preflight.money_entries.entryType === "refund"
              ? preflight.refunds?.originalEntryId
              : preflight.money_entries.entryType === "expense"
                ? preflight.money_entries.id
                : undefined;
          if (balanceEntryId) await lockRefundBalance(balanceEntryId);
          await database.execute(
            sql`select id from consumption_records where id=${input.record_id} and subject_id=${subjectId} for update`,
          );
          await assertNoLinkedConsumption(
            database,
            subjectId,
            sql`cycle.purchase_record_id=${input.record_id}`,
          );
          const [current] = await database
            .select()
            .from(schema.consumptionRecords)
            .innerJoin(schema.moneyEntries, eq(schema.moneyEntries.recordId, schema.consumptionRecords.id))
            .leftJoin(schema.refunds, eq(schema.refunds.refundEntryId, schema.moneyEntries.id))
            .where(eq(schema.consumptionRecords.id, input.record_id))
            .limit(1);
          if (
            !current ||
            current.consumption_records.state !== "confirmed" ||
            current.consumption_records.revision !== input.expected_revision
          )
            throw conflict("money entry revision changed, is not confirmed, or does not exist");
          if (current.money_entries.entryType === "expense") {
            const refunds = await activeRefunds(current.money_entries.id);
            if (refunds.entries > 0) throw conflict("expense has active refunds and cannot be voided");
          }
          const relations = await moneyRelations(database, current.money_entries.id);
          if (relations.allocations.some((allocation) => allocation.state === "settled"))
            throw conflict("settled allocations must be resolved before voiding the entry");
          await database.insert(schema.consumptionRecordRevisions).values({
            recordId: input.record_id,
            revision: current.consumption_records.revision,
            snapshot: {
              record: current.consumption_records,
              money_entry: current.money_entries,
              refund: current.refunds,
              ...relations,
            },
            reason: input.reason,
          });
          const [record] = await database
            .update(schema.consumptionRecords)
            .set({
              state: "voided",
              voidedAt: new Date(),
              revision: sql`${schema.consumptionRecords.revision}+1`,
              updatedAt: new Date(),
            })
            .where(
              and(
                eq(schema.consumptionRecords.id, input.record_id),
                eq(schema.consumptionRecords.revision, input.expected_revision),
              ),
            )
            .returning();
          await database.execute(
            sql`update shared_expense_allocations set state='waived',settled_on=null,revision=revision+1,updated_at=now() where money_entry_id=${current.money_entries.id} and state='unsettled'`,
          );
          return {
            resources: [
              { type: "consumption_record", id: input.record_id, revision: record!.revision },
              { type: "money_entry", id: current.money_entries.id, revision: current.money_entries.revision },
            ],
            actualValues: {
              record_id: input.record_id,
              money_entry_id: current.money_entries.id,
              state: "voided",
              revision: record!.revision,
            },
          };
        }
        case "money.set_budget": {
          const input = setBudgetInputSchema.parse(command.input),
            id = nextId("budget"),
            category = input.category ?? null;
          const saved = await database.execute<{ id: string; revision: number }>(
            sql`insert into budgets(id,subject_id,period,category,amount,currency) values(${id},${subjectId},${input.period},${category},${input.amount},${input.currency}) on conflict(subject_id,period,category) do update set amount=excluded.amount,currency=excluded.currency,revision=budgets.revision+1 where ${!input.if_absent} and (${input.expected_revision ?? null}::int is null or budgets.revision=${input.expected_revision ?? null}) returning id,revision`,
          );
          if (saved.rowCount === 0) throw conflict("budget revision changed");
          return {
            resources: [{ type: "budget", id: saved.rows[0]!.id, revision: saved.rows[0]!.revision }],
            actualValues: {
              budget_id: saved.rows[0]!.id,
              period: input.period,
              category,
              amount: input.amount,
              currency: input.currency,
              revision: saved.rows[0]!.revision,
            },
          };
        }
        case "money.set_recurring_plan": {
          const input = setRecurringPlanInputSchema.parse(command.input),
            id = input.plan_id ?? nextId("plan"),
            recurrence = recurrenceFor(input);
          let revision = 1;
          if (input.plan_id) {
            const saved = await database.execute<{ revision: number }>(
              sql`update recurring_plans set title=${input.title},amount=${input.amount ?? null},currency=${input.currency ?? "CNY"},cadence=${input.cadence},next_due_on=${input.next_due_on},anchor_on=${recurrence.anchorOn},local_time=${input.local_time ?? null}::time,missing_date_policy=${input.missing_date_policy},recurrence_rule=${recurrence.rule},category=${input.category ?? null},active=${input.state === "active"},time_zone=${input.time_zone},interval_days=${input.interval_days ?? null},state=${input.state},ended_on=${input.ended_on ?? null},revision=revision+1 where id=${id} and subject_id=${subjectId} and revision=${input.expected_revision!} returning revision`,
            );
            if (saved.rowCount === 0)
              throw conflict("recurring plan revision changed or plan does not exist");
            revision = saved.rows[0]!.revision;
          } else
            await database.execute(
              sql`insert into recurring_plans(id,subject_id,title,amount,currency,cadence,next_due_on,anchor_on,local_time,missing_date_policy,recurrence_rule,category,active,time_zone,interval_days,state,ended_on) values(${id},${subjectId},${input.title},${input.amount ?? null},${input.currency ?? "CNY"},${input.cadence},${input.next_due_on},${recurrence.anchorOn},${input.local_time ?? null}::time,${input.missing_date_policy},${recurrence.rule},${input.category ?? null},${input.state === "active"},${input.time_zone},${input.interval_days ?? null},${input.state},${input.ended_on ?? null})`,
            );
          return {
            resources: [{ type: "recurring_plan", id, revision }],
            actualValues: {
              recurring_plan_id: id,
              next_due_on: input.next_due_on,
              recurrence_rule: recurrence.rule,
              state: input.state,
              amount_known: input.amount != null,
              revision,
            },
          };
        }
        case "money.set_spending_intent": {
          const input = setSpendingIntentInputSchema.parse(command.input),
            id = input.intent_id ?? nextId("plan");
          if (input.linked_record_id) {
            const linked =
              await database.execute(sql`select 1 from consumption_records r join money_entries e on e.record_id=r.id and e.subject_id=r.subject_id
            where r.id=${input.linked_record_id} and r.subject_id=${subjectId} and r.state='confirmed' and e.entry_type='expense' for share of r,e`);
            if (!linked.rowCount) throw conflict("请选择本人已确认的支出记录");
          }
          let revision = 1;
          if (input.intent_id) {
            const saved = await database.execute<{ revision: number }>(
              sql`update spending_intents set title=${input.title},expected_amount=${input.expected_amount ?? null},currency=${input.currency ?? null},intended_on=${input.intended_on ?? null}::date,state=${input.state},linked_record_id=${input.linked_record_id ?? null},revision=revision+1 where id=${id} and subject_id=${subjectId} and revision=${input.expected_revision!} returning revision`,
            );
            if (!saved.rowCount) throw conflict("spending intent revision changed or does not exist");
            revision = saved.rows[0]!.revision;
          } else
            await database.execute(
              sql`insert into spending_intents(id,subject_id,title,expected_amount,currency,intended_on,state,linked_record_id) values(${id},${subjectId},${input.title},${input.expected_amount ?? null},${input.currency ?? null},${input.intended_on ?? null}::date,${input.state},${input.linked_record_id ?? null})`,
            );
          return {
            resources: [{ type: "spending_intent", id, revision }],
            actualValues: { spending_intent_id: id, state: input.state, revision },
          };
        }
        case "money.save_service_card":
        case "money.record_service_card_use":
          return writeServiceCard(database, { subjectId, command, nextId });
        case "money.set_use_cycle":
          return saveUseCycle(database, subjectId, setUseCycleInputSchema.parse(command.input), nextId);
        case "money.record_consumable_use":
          return recordConsumableUse(database, { subjectId, command, nextId });
        case "money.set_occurrence_state": {
          const input = setRecurringOccurrenceInputSchema.parse(command.input);
          if (input.linked_record_id) {
            const linked = await database.execute(
              sql`select 1 from consumption_records where id=${input.linked_record_id} and subject_id=${subjectId}`,
            );
            if (!linked.rowCount) throw conflict("linked record does not exist");
          }
          const saved = await database.execute<{ revision: number; effective_due_on: string }>(
            sql`update recurring_occurrences occurrence set state=${input.state},effective_due_on=coalesce(${input.effective_due_on ?? null}::date,occurrence.effective_due_on),snoozed_until=${input.snoozed_until ?? null}::timestamptz,linked_record_id=${input.linked_record_id ?? null},feedback=${JSON.stringify(input.feedback)}::jsonb,revision=occurrence.revision+1 from recurring_plans plan where occurrence.id=${input.occurrence_id} and occurrence.plan_id=plan.id and plan.subject_id=${subjectId} and occurrence.revision=${input.expected_revision} returning occurrence.revision,occurrence.effective_due_on::text`,
          );
          if (!saved.rowCount) throw conflict("recurring occurrence revision changed or does not exist");
          if (input.state !== "handled" && input.state !== "dismissed") {
            await syncRecurringNotifications(database, { subjectId, occurrenceId: input.occurrence_id });
          }
          return {
            resources: [
              { type: "recurring_occurrence", id: input.occurrence_id, revision: saved.rows[0]!.revision },
            ],
            actualValues: {
              recurring_occurrence_id: input.occurrence_id,
              state: input.state,
              effective_due_on: saved.rows[0]!.effective_due_on,
              revision: saved.rows[0]!.revision,
            },
          };
        }
        case "money.set_import_rule": {
          const input = setMoneyImportRuleInputSchema.parse(command.input),
            normalizedMatch = input.match_value.trim().toLocaleLowerCase();
          await database.execute(
            sql`select pg_advisory_xact_lock(hashtextextended(${`${subjectId}:money-import-rule:${normalizedMatch}`},6))`,
          );
          const collision = await database.execute<{ id: string }>(
            sql`select id from money_import_rules where subject_id=${subjectId} and lower(btrim(match_value))=${normalizedMatch} limit 1`,
          );
          if (collision.rowCount && collision.rows[0]!.id !== input.rule_id)
            throw conflict("an import rule for this counterparty already exists");
          const id = input.rule_id ?? nextId("import_rule");
          let revision = 1;
          if (input.rule_id) {
            const saved = await database.execute<{ revision: number }>(
              sql`update money_import_rules set match_value=${input.match_value},replacements=${JSON.stringify(input.replacements)}::jsonb,state=${input.state},revision=revision+1,updated_at=now() where id=${id} and subject_id=${subjectId} and revision=${input.expected_revision!} returning revision`,
            );
            if (!saved.rowCount) throw conflict("import rule revision changed or rule does not exist");
            revision = saved.rows[0]!.revision;
          } else
            await database.insert(schema.moneyImportRules).values({
              id,
              subjectId,
              matchValue: input.match_value,
              replacements: input.replacements,
              state: input.state,
            });
          const alias = input.replacements.counterparty;
          if (
            alias &&
            input.state === "active" &&
            input.match_value.length <= 100 &&
            alias !== input.match_value
          ) {
            await database.execute(sql`insert into personal_aliases(subject_id,alias,target_kind,target_value)
              values(${subjectId},${input.match_value},'merchant',${alias})
              on conflict(subject_id,alias) do update set target_value=excluded.target_value,revision=personal_aliases.revision+1,updated_at=now()
              where personal_aliases.target_kind='merchant' and personal_aliases.target_value<>excluded.target_value`);
          }
          return {
            resources: [{ type: "money_import_rule", id, revision }],
            actualValues: {
              money_import_rule_id: id,
              match_value: input.match_value,
              state: input.state,
              revision,
            },
          };
        }
        case "money.stage_import": {
          const input = stageMoneyImportInputSchema.parse(command.input);
          let parsed;
          try {
            parsed = parseMoneyStatement({
              format: input.format,
              content: input.content,
              timeZone: input.time_zone,
              ...(input.platform ? { platform: input.platform } : {}),
            });
          } catch (error) {
            throw invalidInput(error instanceof Error ? error.message : "Statement could not be parsed.", [
              "content",
            ]);
          }
          const platform = parsed.every((candidate) => candidate.platform === parsed[0]!.platform)
              ? parsed[0]!.platform
              : "generic",
            sourceAccount = input.source_account ?? "default";
          const contentHash = sha256Fingerprinter.fingerprint({
            format: input.format,
            content: input.content,
            time_zone: input.time_zone,
            platform,
            source_account: sourceAccount,
          });
          await database.execute(
            sql`select pg_advisory_xact_lock(hashtextextended(${`${subjectId}:money-import:${contentHash}`},5))`,
          );
          const legacyHash = sha256Fingerprinter.fingerprint({
            format: input.format,
            content: input.content,
          });
          const existing = await database.execute<{
            id: string;
          }>(sql`select id from money_import_batches where subject_id=${subjectId} and
            (content_hash=${contentHash} or (content_hash=${legacyHash} and parser_version='1' and platform=${platform} and source_account=${sourceAccount} and time_zone=${input.time_zone})) limit 1`);
          if (existing.rowCount)
            return {
              resources: [{ type: "money_import_batch", id: existing.rows[0]!.id, revision: 1 }],
              actualValues: { batch_id: existing.rows[0]!.id, duplicate_source: true },
              warnings: ["相同来源、账号和时区的账单文件已导入，未重复生成候选。"],
            };
          const rules = await database.execute<{
            id: string;
            match_value: string;
            replacements: Record<string, unknown>;
          }>(
            sql`select id,match_value,replacements from money_import_rules where subject_id=${subjectId} and state='active' order by created_at,id`,
          );
          const candidates = applyMoneyImportRules(
            parsed,
            rules.rows.map((rule) => ({
              id: rule.id,
              matchValue: rule.match_value,
              replacements: rule.replacements,
            })),
          );
          const fallbackCategories = new Map<string, string | undefined>();
          for (const candidate of candidates) {
            const proposed = candidate.proposed,
              merchant = proposed.counterparty;
            if (proposed.entry_type !== "expense" || proposed.category !== undefined || !merchant) continue;
            if (!fallbackCategories.has(merchant))
              fallbackCategories.set(merchant, await expenseCategory(subjectId, merchant));
            const category = fallbackCategories.get(merchant);
            if (category !== undefined) proposed.category = category;
          }
          // Lock all source identities in a stable order, including still-pending overlaps.
          const lockKeys = [
            ...new Set(
              candidates.flatMap((candidate) =>
                candidate.externalId
                  ? [
                      importIdentityKey(subjectId, {
                        platform: candidate.platform,
                        sourceAccount,
                        externalId: candidate.externalId,
                        identityKind: candidate.identityKind ?? null,
                      }),
                    ]
                  : [],
              ),
            ),
          ].sort();
          for (const key of lockKeys)
            await database.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key},7))`);
          const batchId = nextId("import_batch");
          await database.insert(schema.moneyImportBatches).values({
            id: batchId,
            subjectId,
            sourceName: input.source_name,
            platform,
            sourceAccount,
            parserVersion: moneyImportParserVersion,
            format: input.format,
            contentHash,
            originalContent: input.content,
            timeZone: input.time_zone,
            status: "review",
          });
          const legacyMatches = await legacyImportMatchesMany(
            database,
            subjectId,
            candidates.flatMap((candidate) =>
              candidate.externalId
                ? [
                    {
                      platform: candidate.platform,
                      sourceAccount,
                      externalId: candidate.externalId,
                      identityKind: candidate.identityKind ?? null,
                    },
                  ]
                : [],
            ),
          );
          let invalid = 0,
            duplicates = 0,
            changed = 0;
          for (const [position, candidate] of candidates.entries()) {
            let duplicateOfRecordId: string | null = null,
              duplicateOfCandidateId: string | null = null;
            const warnings = [...candidate.warnings],
              issues = [...candidate.issues],
              sourceProposed = parsed[position]!.proposed;
            if (candidate.externalId) {
              const identity = {
                platform: candidate.platform,
                sourceAccount,
                externalId: candidate.externalId,
                identityKind: candidate.identityKind ?? null,
              };
              const prior = await database.execute<{
                id: string;
                linked_record_id: string | null;
                source_proposed: Record<string, unknown>;
              }>(sql`
                select id,linked_record_id,source_proposed from money_import_candidates
                where subject_id=${subjectId} and platform=${identity.platform} and source_account=${sourceAccount}
                  and external_id=${identity.externalId} and (identity_kind is not distinct from ${identity.identityKind} or (identity_kind in ('expense','income') and ${identity.identityKind}::text in ('expense','income')) or identity_kind is null or ${identity.identityKind}::text is null)
                  and status<>'ignored' order by (status='confirmed') desc,created_at,id limit 1`);
              const duplicate = prior.rows[0];
              if (duplicate) {
                duplicateOfRecordId = duplicate.linked_record_id;
                duplicateOfCandidateId = duplicate.id;
                warnings.push(
                  duplicateOfRecordId ? "duplicate_external_id" : "duplicate_pending_external_id",
                );
                if (importFactsChanged(sourceProposed, duplicate.source_proposed)) {
                  issues.push("external_id_payload_changed");
                  changed++;
                }
              }
              const legacy = legacyMatches.get(legacyImportKey(identity)) ?? [];
              if (legacy.length) {
                duplicateOfRecordId ??= legacy[0]!.recordId;
                warnings.push("duplicate_legacy_external_id");
                if (
                  !issues.includes("external_id_payload_changed") &&
                  legacy.some((match) => importFactsChanged(sourceProposed, match.sourceProposed))
                ) {
                  issues.push("external_id_payload_changed");
                  changed++;
                }
              }
              if (duplicateOfCandidateId || duplicateOfRecordId) duplicates++;
            }
            const status = issues.length ? "invalid" : "pending";
            if (status === "invalid") invalid++;
            await database.insert(schema.moneyImportCandidates).values({
              id: nextId("import_candidate"),
              batchId,
              subjectId,
              position,
              platform: candidate.platform,
              sourceAccount,
              identityKind: candidate.identityKind ?? null,
              externalId: candidate.externalId,
              raw: candidate.raw,
              sourceProposed,
              proposed: candidate.proposed,
              issues,
              warnings,
              appliedRuleIds: candidate.appliedRuleIds ?? [],
              status,
              duplicateOfRecordId,
              duplicateOfCandidateId,
            });
          }
          return {
            resources: [{ type: "money_import_batch", id: batchId, revision: 1 }],
            actualValues: {
              batch_id: batchId,
              total: candidates.length,
              pending: candidates.length - invalid,
              invalid,
              duplicates,
              changed,
              platform,
              source_account: sourceAccount,
              parser_version: moneyImportParserVersion,
              duplicate_source: false,
            },
          };
        }
        case "money.resolve_import_candidate": {
          const input = resolveMoneyImportCandidateInputSchema.parse(command.input),
            result = await database.execute<{
              id: string;
              batch_id: string;
              platform: string;
              source_account: string;
              identity_kind: string | null;
              external_id: string | null;
              raw: Record<string, unknown>;
              source_proposed: Record<string, unknown>;
              proposed: Record<string, unknown>;
              issues: string[];
              status: string;
              duplicate_of_record_id: string | null;
              revision: number;
            }>(
              sql`select id,batch_id,platform,source_account,identity_kind,external_id,raw,source_proposed,proposed,issues,status,duplicate_of_record_id,revision from money_import_candidates where id=${input.candidate_id} and subject_id=${subjectId} for update`,
            ),
            candidate = result.rows[0];
          if (
            !candidate ||
            candidate.revision !== input.expected_revision ||
            !["pending", "invalid"].includes(candidate.status)
          )
            throw conflict("import candidate revision changed or is already resolved");
          await database.execute(
            sql`select pg_advisory_xact_lock(hashtextextended(${`${subjectId}:money-import-batch:${candidate.batch_id}`},8))`,
          );
          if (input.decision === "ignore") {
            const revision = candidate.revision + 1;
            await database.execute(
              sql`update money_import_candidates set status='ignored',decision_reason=${input.reason},revision=${revision},updated_at=now() where id=${candidate.id}`,
            );
            await database.execute(
              sql`update money_import_batches batch set status=case when exists(select 1 from money_import_candidates item where item.batch_id=batch.id and item.status in('pending','invalid')) then 'review' else 'completed' end where id=${candidate.batch_id}`,
            );
            return {
              resources: [{ type: "money_import_candidate", id: candidate.id, revision }],
              actualValues: {
                candidate_id: candidate.id,
                batch_id: candidate.batch_id,
                status: "ignored",
                revision,
              },
            };
          }
          const sourceOnlyIssues = new Set([
            "non_completed_transaction",
            "unsettled_transaction",
            "missing_transaction_status",
            "orphan_order_item",
          ]);
          let sourceIssues = candidate.issues;
          if (candidate.platform !== "generic" && !Array.isArray(candidate.raw.rows)) {
            // Pre-v2 candidates retained flat source rows but did not check platform settlement.
            // Revalidate only their source semantics; never rewrite an already-confirmed entry.
            try {
              sourceIssues = [
                ...sourceIssues,
                ...parseMoneyStatement({
                  format: "json",
                  content: JSON.stringify([candidate.raw]),
                  timeZone: String(
                    candidate.source_proposed.time_zone ?? candidate.proposed.time_zone ?? "Asia/Shanghai",
                  ),
                  platform: candidate.platform as MoneyImportPlatform,
                }).flatMap((item) => item.issues),
              ];
            } catch {
              throw invalidInput(
                "legacy source row cannot be validated; import its current platform export",
                ["candidate_id"],
              );
            }
          }
          if (sourceIssues.some((issue) => sourceOnlyIssues.has(issue)))
            throw invalidInput(
              "source transaction is not completed; ignore this row or import a completed source",
              ["candidate_id"],
            );
          if (sourceIssues.includes("unsupported_currency") && input.corrections?.currency !== "CNY")
            throw invalidInput("unsupported source currency requires an explicit currency correction", [
              "corrections",
              "currency",
            ]);
          if (candidate.external_id) {
            const identity = {
              platform: candidate.platform,
              sourceAccount: candidate.source_account,
              externalId: candidate.external_id,
              identityKind: candidate.identity_kind,
            };
            await database.execute(
              sql`select pg_advisory_xact_lock(hashtextextended(${importIdentityKey(subjectId, identity)},7))`,
            );
            const duplicates = await database.execute<{
              status: string;
              source_proposed: Record<string, unknown>;
            }>(sql`
              select status,source_proposed from money_import_candidates where subject_id=${subjectId} and id<>${candidate.id}
                and platform=${identity.platform} and source_account=${identity.sourceAccount} and external_id=${identity.externalId}
                and (identity_kind is not distinct from ${identity.identityKind} or (identity_kind in ('expense','income') and ${identity.identityKind}::text in ('expense','income')) or identity_kind is null or ${identity.identityKind}::text is null) and status<>'ignored'`);
            if (
              duplicates.rows.some((row) => row.status === "confirmed") ||
              (await legacyImportMatches(database, subjectId, identity)).length
            )
              throw conflict(
                "candidate external_id already links to a confirmed transaction; ignore it instead of duplicating the ledger",
              );
            if (
              duplicates.rows.some((row) =>
                importFactsChanged(candidate.source_proposed, row.source_proposed),
              )
            )
              throw conflict(
                "candidate external_id has changed source facts; resolve the conflicting candidate before confirming",
              );
          }
          if (candidate.duplicate_of_record_id)
            throw conflict(
              "candidate external_id already links to a confirmed transaction; ignore it instead of duplicating the ledger",
            );
          const merged = { ...candidate.proposed, ...(input.corrections ?? {}) } as Record<string, unknown>;
          let occurredAt = merged.occurred_at;
          if (input.corrections?.occurred_at === undefined) {
            // Older pending candidates kept the source clock in raw even when their proposal omitted it.
            if (occurredAt === undefined && typeof candidate.source_proposed.time_zone === "string") {
              const rawRows = Array.isArray(candidate.raw.rows) ? candidate.raw.rows : [candidate.raw];
              try {
                const [original] = parseMoneyStatement({
                  format: "json",
                  content: JSON.stringify(rawRows),
                  timeZone: candidate.source_proposed.time_zone,
                  platform: candidate.platform as MoneyImportPlatform,
                });
                if (original?.proposed.occurred_on === candidate.source_proposed.occurred_on)
                  occurredAt = original?.proposed.occurred_at;
              } catch {
                /* A legacy row without a valid source clock remains date-only. */
              }
            }
            if (
              typeof occurredAt === "string" &&
              typeof candidate.proposed.time_zone === "string" &&
              typeof merged.occurred_on === "string" &&
              typeof merged.time_zone === "string" &&
              (merged.occurred_on !== candidate.proposed.occurred_on ||
                merged.time_zone !== candidate.proposed.time_zone)
            ) {
              occurredAt = rebaseMoneyImportTime(
                occurredAt,
                candidate.proposed.time_zone,
                merged.occurred_on,
                merged.time_zone,
              );
              if (!occurredAt)
                throw invalidInput("corrected day and timezone need an unambiguous occurred_at", [
                  "corrections",
                  "occurred_at",
                ]);
            }
          }
          const entryType = merged.entry_type;
          const dated = {
            amount: merged.amount,
            currency: merged.currency,
            occurred_on: merged.occurred_on,
            time_zone: merged.time_zone,
            ...(typeof occurredAt === "string" ? { occurred_at: occurredAt } : {}),
            ...(typeof merged.note === "string" ? { note: merged.note } : {}),
          };
          const common = {
            ...dated,
            ...(typeof merged.counterparty === "string" ? { counterparty: merged.counterparty } : {}),
            ...(typeof merged.category === "string" ? { category: merged.category } : {}),
            ...(typeof merged.payment_method === "string" ? { payment_method: merged.payment_method } : {}),
          };
          const parsedEntry =
            entryType === "refund"
              ? recordRefundInputSchema.parse({ ...dated, original_entry_id: input.original_entry_id })
              : recordMoneyEntryInputSchema.parse({ ...common, entry_type: entryType });
          let importRuleResource: { type: "money_import_rule"; id: string; revision: number } | undefined;
          if (input.remember_rule) {
            if (entryType === "refund")
              throw invalidInput("refund candidates cannot create reusable import rules", ["remember_rule"]);
            const matchValue = typeof merged.counterparty === "string" ? merged.counterparty.trim() : "";
            if (!matchValue)
              throw invalidInput("remembering an import rule needs a counterparty", [
                "corrections",
                "counterparty",
              ]);
            const replacements = setMoneyImportRuleInputSchema.parse({
                match_value: matchValue,
                replacements: {
                  entry_type: entryType,
                  ...(typeof merged.category === "string" ? { category: merged.category } : {}),
                  ...(typeof merged.payment_method === "string"
                    ? { payment_method: merged.payment_method }
                    : {}),
                },
                state: "active",
              }).replacements,
              normalizedMatch = matchValue.toLocaleLowerCase();
            await database.execute(
              sql`select pg_advisory_xact_lock(hashtextextended(${`${subjectId}:money-import-rule:${normalizedMatch}`},6))`,
            );
            const existingRule = await database.execute<{ id: string; revision: number }>(
              sql`select id,revision from money_import_rules where subject_id=${subjectId} and lower(btrim(match_value))=${normalizedMatch} for update`,
            );
            if (existingRule.rowCount) {
              const saved = await database.execute<{ revision: number }>(
                sql`update money_import_rules set match_value=${matchValue},replacements=${JSON.stringify(replacements)}::jsonb,state='active',revision=revision+1,updated_at=now() where id=${existingRule.rows[0]!.id} returning revision`,
              );
              importRuleResource = {
                type: "money_import_rule",
                id: existingRule.rows[0]!.id,
                revision: saved.rows[0]!.revision,
              };
            } else {
              const id = nextId("import_rule");
              await database
                .insert(schema.moneyImportRules)
                .values({ id, subjectId, matchValue, replacements, state: "active" });
              importRuleResource = { type: "money_import_rule", id, revision: 1 };
            }
          }
          const sourceId = await resolveSourceFor({
              proposedId: nextId("source"),
              subjectId,
              source: {
                kind: "import",
                external_id: `money-import:${candidate.id}`,
                captured_on: parsedEntry.occurred_on,
                time_zone: parsedEntry.time_zone,
                original_text: JSON.stringify(candidate.raw),
              },
            }),
            recordId = await recordFor({
              kind: "money_only",
              occurredOn: parsedEntry.occurred_on,
              occurredAt: parsedEntry.occurred_at,
              timeZone: parsedEntry.time_zone,
              ...(parsedEntry.note ? { note: parsedEntry.note } : {}),
            }),
            moneyId = nextId("money");
          let refundId: string | undefined;
          if (entryType === "refund") {
            const parsed = parsedEntry as typeof recordRefundInputSchema._output;
            await lockRefundBalance(parsed.original_entry_id);
            const original = (
              await database.execute<{ id: string; amount: string; currency: string }>(
                sql`select entry.id,entry.amount::text,entry.currency from money_entries entry join consumption_records record on record.id=entry.record_id where entry.id=${parsed.original_entry_id} and entry.subject_id=${subjectId} and entry.entry_type='expense' and record.state='confirmed' for update`,
              )
            ).rows[0];
            if (!original || original.currency !== parsed.currency)
              throw conflict("refund needs a confirmed original expense in the same currency");
            // An export may supply a refund ID absent from the screen. Recheck under
            // the balance lock so two different source IDs cannot race to post the same credit.
            if (candidate.platform === "alipay" && parsed.occurred_at) {
              const overlap = await database.execute(sql`select 1 from refunds f
                join money_entries m on m.id=f.refund_entry_id and m.subject_id=f.subject_id
                join consumption_records r on r.id=m.record_id and r.subject_id=m.subject_id and r.state='confirmed'
                where f.subject_id=${subjectId} and f.original_entry_id=${original.id} and f.link_state='linked'
                and m.occurred_at=${parsed.occurred_at}::timestamptz limit 1`);
              if (overlap.rowCount)
                throw conflict("Alipay refund already recorded at this time for the original payment");
            }
            const refunds = await activeRefunds(original.id),
              allowed = await database.execute<{ allowed: boolean }>(
                sql`select ${refunds.total}::numeric+${parsed.amount}::numeric<=${original.amount}::numeric allowed`,
              );
            if (!allowed.rows[0]?.allowed) throw conflict("refund total exceeds original entry amount");
            await database.insert(schema.moneyEntries).values({
              id: moneyId,
              recordId,
              subjectId,
              entryType: "refund",
              amount: parsed.amount,
              currency: parsed.currency,
              occurredOn: parsed.occurred_on,
              occurredAt: parsed.occurred_at ? new Date(parsed.occurred_at) : undefined,
              timeZone: parsed.time_zone,
              category: typeof merged.category === "string" ? merged.category : undefined,
              counterparty: typeof merged.counterparty === "string" ? merged.counterparty : undefined,
              paymentMethod: typeof merged.payment_method === "string" ? merged.payment_method : undefined,
              note: parsed.note,
              sourceId,
            });
            refundId = nextId("refund");
            await database.insert(schema.refunds).values({
              id: refundId,
              subjectId,
              originalEntryId: original.id,
              refundEntryId: moneyId,
              linkState: "linked",
            });
          } else {
            const parsed = parsedEntry as typeof recordMoneyEntryInputSchema._output;
            await database.insert(schema.moneyEntries).values({
              id: moneyId,
              recordId,
              subjectId,
              entryType: parsed.entry_type,
              amount: parsed.amount,
              currency: parsed.currency,
              occurredOn: parsed.occurred_on,
              occurredAt: parsed.occurred_at ? new Date(parsed.occurred_at) : undefined,
              timeZone: parsed.time_zone,
              category:
                parsed.entry_type === "expense"
                  ? await expenseCategory(subjectId, parsed.counterparty, parsed.category)
                  : parsed.category,
              counterparty: parsed.counterparty,
              paymentMethod: parsed.payment_method,
              note: parsed.note,
              sourceId,
            });
          }
          const revision = candidate.revision + 1,
            normalized = { ...common, entry_type: entryType };
          await database.execute(
            sql`update money_import_candidates set proposed=${JSON.stringify(normalized)}::jsonb,issues='[]'::jsonb,status='confirmed',linked_record_id=${recordId},decision_reason=${input.reason},revision=${revision},updated_at=now() where id=${candidate.id}`,
          );
          await database.execute(
            sql`update money_import_batches batch set status=case when exists(select 1 from money_import_candidates item where item.batch_id=batch.id and item.status in('pending','invalid')) then 'review' else 'completed' end where id=${candidate.batch_id}`,
          );
          return {
            resources: [
              { type: "money_import_candidate" as const, id: candidate.id, revision },
              { type: "consumption_record" as const, id: recordId, revision: 1 },
              { type: "money_entry" as const, id: moneyId, revision: 1 },
              { type: "source" as const, id: sourceId, revision: 1 },
              ...(refundId ? [{ type: "refund" as const, id: refundId, revision: 1 }] : []),
              ...(importRuleResource ? [importRuleResource] : []),
            ],
            actualValues: {
              candidate_id: candidate.id,
              batch_id: candidate.batch_id,
              status: "confirmed",
              record_id: recordId,
              money_entry_id: moneyId,
              entry_type: String(entryType),
              amount: parsedEntry.amount,
              currency: parsedEntry.currency,
              ...(parsedEntry.occurred_at ? { occurred_at: parsedEntry.occurred_at } : {}),
              revision,
              ...(importRuleResource ? { money_import_rule_id: importRuleResource.id } : {}),
            },
          };
        }
        case "health.ingest_raw": {
          const input = ingestHealthRawInputSchema.parse(command.input);
          await database.execute(
            sql`select pg_advisory_xact_lock(hashtextextended(${`${subjectId}:${input.source_type}:${input.source_instance_key}`}, 2))`,
          );
          let [source] = await database
            .select()
            .from(schema.healthSourceInstances)
            .where(
              and(
                eq(schema.healthSourceInstances.subjectId, subjectId),
                eq(schema.healthSourceInstances.sourceType, input.source_type),
                eq(schema.healthSourceInstances.instanceKey, input.source_instance_key),
              ),
            )
            .limit(1);
          if (!source) {
            [source] = await database
              .insert(schema.healthSourceInstances)
              .values({
                id: nextId("source_instance"),
                subjectId,
                sourceType: input.source_type,
                instanceKey: input.source_instance_key,
                fingerprint: input.source_fingerprint,
                syncEpoch: input.sync_epoch,
              })
              .returning();
          } else if (source.fingerprint !== input.source_fingerprint) {
            const volatileDeviceSource = input.source_type === "samsung" || input.source_type === "scale";
            if (
              input.sync_epoch < source.syncEpoch ||
              (!volatileDeviceSource && input.sync_epoch === source.syncEpoch)
            )
              throw conflict("source fingerprint changed without a newer sync epoch");
            [source] = await database
              .update(schema.healthSourceInstances)
              .set({ fingerprint: input.source_fingerprint, syncEpoch: input.sync_epoch })
              .where(eq(schema.healthSourceInstances.id, source.id))
              .returning();
          }
          if (input.source_type === "health_connect" && input.record_type === "daily_activity") {
            const upgraded = await database.execute(
              sql`select 1 from health_sync_cursors where source_instance_id=${source!.id} and record_type='steps_interval' and state='active'`,
            );
            if (upgraded.rowCount)
              throw conflict("Health Connect steps require interval encoding after upgrade");
          }
          if (input.sync_epoch < source!.syncEpoch || source!.permissionState === "revoked")
            throw conflict("health source epoch or permission is stale");
          await database.execute(
            sql`select pg_advisory_xact_lock(hashtextextended(${`${subjectId}:${source!.id}:${input.record_type}:${input.client_record_id}`}, 3))`,
          );
          const hash = sha256Fingerprinter.fingerprint({
            change_kind: input.change_kind,
            payload: input.payload ?? null,
          });
          let [raw] = await database
            .select()
            .from(schema.healthRawRecords)
            .where(
              and(
                eq(schema.healthRawRecords.subjectId, subjectId),
                eq(schema.healthRawRecords.sourceInstanceId, source!.id),
                eq(schema.healthRawRecords.recordType, input.record_type),
                eq(schema.healthRawRecords.clientRecordId, input.client_record_id),
              ),
            )
            .limit(1);
          if (raw) {
            const stale =
              input.record_version < raw.currentVersion ||
              (raw.state === "deleted" &&
                input.change_kind === "upsert" &&
                input.sync_epoch <= raw.currentSyncEpoch &&
                input.record_version <= raw.currentVersion);
            if (stale)
              return {
                resources: [{ type: "health_raw", id: raw.id, revision: raw.currentVersion + 1 }],
                actualValues: {
                  raw_id: raw.id,
                  current_version: raw.currentVersion,
                  state: raw.state,
                  changed: false,
                },
                warnings: ["过期来源版本已忽略。"],
              };
            if (input.record_version === raw.currentVersion) {
              if (hash !== raw.currentHash)
                throw conflict("same health source version has different payload");
              const restored =
                raw.pendingReason === "rescan_absent" && input.sync_epoch > raw.currentSyncEpoch;
              if (restored) {
                await database.execute(
                  sql`update health_raw_records set state='pending',pending_reason='normalization_pending',current_sync_epoch=${input.sync_epoch} where id=${raw.id}`,
                );
                await database.execute(
                  sql`insert into health_normalization_queue(raw_id,raw_version,normalizer_version,state) values(${raw.id},${raw.currentVersion},${input.parse_version},'pending') on conflict(raw_id,raw_version,normalizer_version) do update set state='pending',last_error=null,updated_at=now()`,
                );
                raw = {
                  ...raw,
                  state: "pending",
                  pendingReason: "normalization_pending",
                  currentSyncEpoch: input.sync_epoch,
                };
              }
              return {
                resources: [{ type: "health_raw", id: raw.id, revision: raw.currentVersion + 1 }],
                actualValues: {
                  raw_id: raw.id,
                  current_version: raw.currentVersion,
                  state: raw.state,
                  changed: restored,
                },
                warnings: ["来源版本已接收，未重复创建。"],
              };
            }
            await database.insert(schema.healthRawRevisions).values({
              rawId: raw.id,
              recordVersion: input.record_version,
              payloadHash: hash,
              payload: input.payload,
              changeKind: input.change_kind,
            });
            [raw] = await database
              .update(schema.healthRawRecords)
              .set({
                currentVersion: input.record_version,
                currentSyncEpoch: input.sync_epoch,
                currentHash: hash,
                state: input.change_kind === "delete" ? "deleted" : "pending",
                pendingReason: input.change_kind === "upsert" ? "normalization_pending" : null,
                parseVersion: input.parse_version,
                receivedAt: new Date(),
              })
              .where(eq(schema.healthRawRecords.id, raw.id))
              .returning();
          } else {
            const id = nextId("raw");
            [raw] = await database
              .insert(schema.healthRawRecords)
              .values({
                id,
                subjectId,
                sourceInstanceId: source!.id,
                recordType: input.record_type,
                clientRecordId: input.client_record_id,
                currentVersion: input.record_version,
                currentSyncEpoch: input.sync_epoch,
                currentHash: hash,
                state: input.change_kind === "delete" ? "deleted" : "pending",
                pendingReason: input.change_kind === "upsert" ? "normalization_pending" : null,
                parseVersion: input.parse_version,
              })
              .returning();
            await database.insert(schema.healthRawRevisions).values({
              rawId: id,
              recordVersion: input.record_version,
              payloadHash: hash,
              payload: input.payload,
              changeKind: input.change_kind,
            });
          }
          if (input.provider_record_id) {
            const [alias] = await database
              .select()
              .from(schema.healthProviderAliases)
              .where(
                and(
                  eq(schema.healthProviderAliases.subjectId, subjectId),
                  eq(schema.healthProviderAliases.sourceInstanceId, source!.id),
                  eq(schema.healthProviderAliases.recordType, input.record_type),
                  eq(schema.healthProviderAliases.providerRecordId, input.provider_record_id),
                ),
              )
              .limit(1);
            if (alias && alias.rawId !== raw!.id)
              throw conflict("provider record id already maps to another source record");
            if (!alias)
              await database.insert(schema.healthProviderAliases).values({
                subjectId,
                sourceInstanceId: source!.id,
                recordType: input.record_type,
                providerRecordId: input.provider_record_id,
                rawId: raw!.id,
              });
          }
          await database.execute(
            sql`insert into health_normalization_queue(raw_id,raw_version,normalizer_version,state) values(${raw!.id},${raw!.currentVersion},${input.parse_version},'pending') on conflict(raw_id,raw_version,normalizer_version) do update set state=case when health_normalization_queue.state='completed' then 'completed' else 'pending' end,last_error=null,updated_at=now()`,
          );
          return {
            resources: [{ type: "health_raw", id: raw!.id, revision: raw!.currentVersion + 1 }],
            actualValues: { raw_id: raw!.id, current_version: raw!.currentVersion, state: raw!.state },
          };
        }
        case "health.record_measurement": {
          const input = recordHealthMeasurementInputSchema.parse(command.input),
            id = nextId("health"),
            sourceId = await sourceFor(input.source);
          await database.insert(schema.healthMeasurements).values({
            id,
            subjectId,
            metric: input.metric,
            value: input.value,
            unit: input.unit,
            label: input.label,
            occurredOn: input.occurred_on,
            occurredAt: input.occurred_at ? new Date(input.occurred_at) : undefined,
            timeZone: input.time_zone,
            note: input.note,
            sourceId,
          });
          await database.execute(
            sql`insert into health_projection_invalidations(subject_id,occurred_on,projection_key,algorithm_version,valid) values(${subjectId},${input.occurred_on},'daily_health','health-normalizer',false) on conflict(subject_id,occurred_on,projection_key,algorithm_version) do update set valid=false,updated_at=now()`,
          );
          return {
            resources: [{ type: "health_measurement", id, revision: 1 }],
            actualValues: { measurement_id: id, metric: input.metric, value: input.value, unit: input.unit },
          };
        }
        case "health.void_measurement": {
          const input = voidRecordInputSchema.parse(command.input);
          const [current] = await database
            .select()
            .from(schema.healthMeasurements)
            .where(
              and(
                eq(schema.healthMeasurements.id, input.record_id),
                eq(schema.healthMeasurements.subjectId, subjectId),
              ),
            )
            .for("update");
          if (!current || current.rawId || !current.effective || current.revision !== input.expected_revision)
            throw conflict("manual health measurement revision changed, is inactive, or does not exist");
          await database.insert(schema.healthMeasurementRevisions).values({
            measurementId: current.id,
            revision: current.revision,
            snapshot: current,
            reason: input.reason,
          });
          await database
            .update(schema.healthMeasurements)
            .set({ effective: false, revision: current.revision + 1 })
            .where(eq(schema.healthMeasurements.id, current.id));
          await database.execute(sql`insert into health_projection_invalidations(subject_id,occurred_on,projection_key,algorithm_version,valid)
            values(${subjectId},${current.occurredOn},'daily_health','health-normalizer',false)
            on conflict(subject_id,occurred_on,projection_key,algorithm_version) do update set valid=false,updated_at=now()`);
          return {
            resources: [{ type: "health_measurement", id: current.id, revision: current.revision + 1 }],
            actualValues: { measurement_id: current.id, revision: current.revision + 1, effective: false },
          };
        }
        case "health.correct_measurement": {
          const input = correctHealthMeasurementInputSchema.parse(command.input);
          await database.execute(
            sql`select id from health_measurements where id=${input.measurement_id} and subject_id=${subjectId} for update`,
          );
          const [current] = await database
            .select()
            .from(schema.healthMeasurements)
            .where(
              and(
                eq(schema.healthMeasurements.id, input.measurement_id),
                eq(schema.healthMeasurements.subjectId, subjectId),
              ),
            )
            .limit(1);
          if (!current || current.rawId || !current.effective || current.revision !== input.expected_revision)
            throw conflict("manual health measurement revision changed, is inactive, or does not exist");
          const clear = input.clear_fields ?? [];
          if (!input.occurred_at && !clear.includes("occurred_at") && current.occurredAt) {
            const check = await database.execute<{ same: boolean }>(
              sql`select (${current.occurredAt.toISOString()}::timestamptz at time zone ${input.time_zone})::date=${input.occurred_on}::date as same`,
            );
            if (!check.rows[0]?.same)
              throw invalidInput("修改日期时请同时调整或清空原始时间。", ["occurred_at"]);
          }
          await database.insert(schema.healthMeasurementRevisions).values({
            measurementId: current.id,
            revision: current.revision,
            snapshot: current,
            reason: input.reason,
          });
          const [saved] = await database
            .update(schema.healthMeasurements)
            .set({
              metric: input.metric,
              value: input.value,
              unit: input.unit,
              label: clear.includes("label") ? null : input.label,
              occurredOn: input.occurred_on,
              occurredAt: input.occurred_at
                ? new Date(input.occurred_at)
                : clear.includes("occurred_at")
                  ? null
                  : undefined,
              timeZone: input.time_zone,
              note: clear.includes("note") ? null : input.note,
              revision: sql`${schema.healthMeasurements.revision}+1`,
            })
            .where(
              and(
                eq(schema.healthMeasurements.id, input.measurement_id),
                eq(schema.healthMeasurements.revision, input.expected_revision),
              ),
            )
            .returning();
          await database.execute(
            sql`insert into health_projection_invalidations(subject_id,occurred_on,projection_key,algorithm_version,valid) values(${subjectId},${current.occurredOn},'daily_health','health-normalizer',false) on conflict(subject_id,occurred_on,projection_key,algorithm_version) do update set valid=false,updated_at=now()`,
          );
          if (current.occurredOn !== input.occurred_on)
            await database.execute(
              sql`insert into health_projection_invalidations(subject_id,occurred_on,projection_key,algorithm_version,valid) values(${subjectId},${input.occurred_on},'daily_health','health-normalizer',false) on conflict(subject_id,occurred_on,projection_key,algorithm_version) do update set valid=false,updated_at=now()`,
            );
          return {
            resources: [{ type: "health_measurement", id: saved!.id, revision: saved!.revision }],
            actualValues: {
              measurement_id: saved!.id,
              metric: saved!.metric,
              value: input.value,
              unit: saved!.unit,
              revision: saved!.revision,
            },
          };
        }
        case "health.save_morning_checkin":
          return writeMorningCheckin(database, { subjectId, command, nextId });
        case "health.record_workout": {
          const input = recordWorkoutInputSchema.parse(command.input);
          if (input.plan_id) {
            const plan = await database.execute(
              sql`select 1 from workout_plans where id=${input.plan_id} and subject_id=${subjectId} and state='active'`,
            );
            if (!plan.rowCount) throw conflict("active workout plan does not exist");
          }
          const id = nextId("workout");
          await database.insert(schema.healthWorkoutSessions).values({
            id,
            subjectId,
            planId: input.plan_id,
            occurredOn: input.occurred_on,
            timeZone: input.time_zone,
            sessionType: input.session_type,
            startedAt: input.started_at ? new Date(input.started_at) : undefined,
            durationMinutes: input.duration_minutes,
            distanceKm: input.distance_km,
            caloriesKcal: input.calories_kcal,
            rpe: input.rpe,
            heartRateAvg: input.heart_rate_avg,
            detail: input.detail,
          });
          await database.execute(
            sql`insert into health_projection_invalidations(subject_id,occurred_on,projection_key,algorithm_version,valid) values(${subjectId},${input.occurred_on},'daily_health','health-normalizer',false) on conflict(subject_id,occurred_on,projection_key,algorithm_version) do update set valid=false,updated_at=now()`,
          );
          return {
            resources: [{ type: "health_workout_session", id, revision: 1 }],
            actualValues: {
              workout_session_id: id,
              plan_id: input.plan_id ?? null,
              session_type: input.session_type,
              occurred_on: input.occurred_on,
            },
          };
        }
        case "health.set_plan": {
          const input = setHealthPlanInputSchema.parse(command.input),
            id = input.plan_id ?? nextId("health_plan");
          let revision = 1;
          if (input.kind === "habit") {
            const state = input.state === "active" || input.state === "paused" ? input.state : "ended";
            if (input.plan_id) {
              const saved = await database.execute<{ revision: number }>(
                sql`update health_habit_definitions set name=${input.name},schedule=${JSON.stringify(input.schedule)}::jsonb,state=${state},revision=revision+1 where id=${id} and subject_id=${subjectId} and revision=${input.expected_revision!} returning revision`,
              );
              if (!saved.rowCount) throw conflict("health plan revision changed or does not exist");
              revision = saved.rows[0]!.revision;
            } else
              await database.execute(
                sql`insert into health_habit_definitions(id,subject_id,name,schedule,state) values(${id},${subjectId},${input.name},${JSON.stringify(input.schedule)}::jsonb,${state})`,
              );
          } else if (input.kind === "workout") {
            const state = input.state === "active" || input.state === "paused" ? input.state : "ended";
            if (input.plan_id) {
              const saved = await database.execute<{ revision: number }>(
                sql`update workout_plans set title=${input.name},schedule=${JSON.stringify(input.schedule)}::jsonb,detail=${JSON.stringify(input.detail ?? {})}::jsonb,state=${state},revision=revision+1 where id=${id} and subject_id=${subjectId} and revision=${input.expected_revision!} returning revision`,
              );
              if (!saved.rowCount) throw conflict("health plan revision changed or does not exist");
              revision = saved.rows[0]!.revision;
            } else
              await database.execute(
                sql`insert into workout_plans(id,subject_id,title,schedule,detail,state) values(${id},${subjectId},${input.name},${JSON.stringify(input.schedule)}::jsonb,${JSON.stringify(input.detail ?? {})}::jsonb,${state})`,
              );
          } else {
            const state = input.state === "achieved" || input.state === "cancelled" ? input.state : "active";
            if (input.plan_id) {
              const saved = await database.execute<{ revision: number }>(
                sql`update health_goals set name=${input.name},metric_key=${input.metric_key!},target_value=${input.target_value!},unit=${input.unit!},due_on=${input.due_on ?? null}::date,state=${state},revision=revision+1,updated_at=now() where id=${id} and subject_id=${subjectId} and revision=${input.expected_revision!} returning revision`,
              );
              if (!saved.rowCount) throw conflict("health plan revision changed or does not exist");
              revision = saved.rows[0]!.revision;
            } else
              await database.execute(
                sql`insert into health_goals(id,subject_id,name,metric_key,target_value,unit,due_on,state) values(${id},${subjectId},${input.name},${input.metric_key!},${input.target_value!},${input.unit!},${input.due_on ?? null}::date,${state})`,
              );
          }
          return {
            resources: [{ type: "health_plan", id, revision }],
            actualValues: { health_plan_id: id, kind: input.kind, state: input.state, revision },
          };
        }
        case "travel.create_trip": {
          const input = createTripInputSchema.parse(command.input),
            id = nextId("trip");
          await database.insert(schema.trips).values({
            id,
            subjectId,
            title: input.title,
            startsOn: input.starts_on,
            endsOn: input.ends_on,
            timeZone: input.time_zone,
            note: input.note,
          });
          await database.execute(
            sql`insert into trip_members(trip_id,subject_id,role,visibility) values(${id},${subjectId},'owner','shared')`,
          );
          return {
            resources: [{ type: "trip", id, revision: 1 }],
            actualValues: { trip_id: id, starts_on: input.starts_on, ends_on: input.ends_on },
          };
        }
        case "travel.correct_trip": {
          const input = correctTripInputSchema.parse(command.input);
          await tripForWrite(input.trip_id);
          const outside = await database.execute(
            sql`select 1 from trip_day_plans where trip_id=${input.trip_id} and (plan_date<${input.starts_on}::date or plan_date>${input.ends_on}::date) limit 1`,
          );
          if (outside.rowCount) throw conflict("trip dates would exclude an existing day plan");
          const saved = await database.execute<{ revision: number }>(
            sql`with current as(select * from trips where id=${input.trip_id} and revision=${input.expected_revision} for update),history as(insert into trip_revisions(trip_id,revision,snapshot,reason) select id,revision,to_jsonb(current),${input.reason} from current) update trips set title=${input.title},starts_on=${input.starts_on},ends_on=${input.ends_on},time_zone=${input.time_zone},note=${input.note ?? null},revision=trips.revision+1 from current where trips.id=current.id returning trips.revision`,
          );
          if (!saved.rowCount) throw conflict("trip revision changed or trip does not exist");
          return {
            resources: [{ type: "trip", id: input.trip_id, revision: saved.rows[0]!.revision }],
            actualValues: {
              trip_id: input.trip_id,
              starts_on: input.starts_on,
              ends_on: input.ends_on,
              revision: saved.rows[0]!.revision,
            },
          };
        }
        case "travel.add_reservation": {
          const input = addReservationInputSchema.parse(command.input);
          const trip = await tripForWrite(input.trip_id);
          if (
            input.reservation_type === "rail" &&
            input.confirmation_code &&
            input.source?.external_id?.startsWith("library:")
          ) {
            await database.execute(
              sql`select pg_advisory_xact_lock(hashtextextended(${subjectId + ":" + trip.id + ":" + input.confirmation_code.toUpperCase()},15))`,
            );
            const prior = (
              await database.execute<{
                id: string;
                revision: number;
              }>(sql`select id,revision from reservations where subject_id=${subjectId} and trip_id=${trip.id}
              and upper(confirmation_code)=upper(${input.confirmation_code}) and reservation_type='rail' and voided_at is null limit 1`)
            ).rows[0];
            if (prior) throw conflict("该订票编号已有预订，请重新读取原票并选择要更正的预订");
          }
          const id = nextId("reservation"),
            sourceId = await sourceFor(input.source);
          let moneyId: string | undefined, recordId: string | undefined;
          if (input.fare) {
            recordId = await recordFor({
              kind: "money_only",
              occurredOn: input.fare.occurred_on,
              occurredAt: input.fare.occurred_at,
              timeZone: input.fare.time_zone,
              note: input.fare.note,
            });
            moneyId = nextId("money");
            await database.insert(schema.moneyEntries).values({
              id: moneyId,
              recordId,
              subjectId,
              entryType: "expense",
              amount: input.fare.amount,
              currency: input.fare.currency,
              sourceScale: "source_scale" in input.fare ? input.fare.source_scale : 2,
              occurredOn: input.fare.occurred_on,
              occurredAt: input.fare.occurred_at ? new Date(input.fare.occurred_at) : undefined,
              timeZone: input.fare.time_zone,
              paymentMethod: input.fare.payment_method,
              counterparty: input.title,
              note: input.fare.note,
              sourceId,
            });
          }
          await database.insert(schema.reservations).values({
            id,
            subjectId,
            tripId: trip.id,
            reservationType: input.reservation_type,
            title: input.title,
            startsAt: input.starts_at ? new Date(input.starts_at) : undefined,
            endsAt: input.ends_at ? new Date(input.ends_at) : undefined,
            confirmationCode: input.confirmation_code,
            state: input.state,
            visibility: input.visibility,
            origin: input.origin,
            destination: input.destination,
            serviceNumber: input.service_number,
            seat: input.seat,
            fareEntryId: moneyId,
            sourceId,
          });
          return {
            resources: [
              { type: "reservation", id, revision: 1 },
              ...(recordId ? [{ type: "consumption_record" as const, id: recordId, revision: 1 }] : []),
              ...(moneyId ? [{ type: "money_entry" as const, id: moneyId, revision: 1 }] : []),
            ],
            actualValues: {
              reservation_id: id,
              trip_id: trip.id,
              state: input.state,
              visibility: input.visibility,
              ...(moneyId
                ? { money_entry_id: moneyId, payment_method: input.fare?.payment_method ?? null }
                : {}),
            },
          };
        }
        case "travel.correct_reservation": {
          const input = correctReservationInputSchema.parse(command.input),
            sourceId = await sourceFor(input.source);
          const saved = await database.execute<{ revision: number; visibility: string }>(
            sql`with current as (select * from reservations where id=${input.reservation_id} and subject_id=${subjectId} and revision=${input.expected_revision} and voided_at is null and exists(select 1 from trips trip where trip.id=reservations.trip_id and (trip.subject_id=${subjectId} or exists(select 1 from trip_members member where member.trip_id=trip.id and member.subject_id=${subjectId} and member.role='editor'))) for update),history as (insert into reservation_revisions(reservation_id,revision,snapshot,reason) select id,revision,to_jsonb(current),${input.reason} from current) update reservations set reservation_type=${input.reservation_type},title=${input.title},starts_at=${input.starts_at ?? null}::timestamptz,ends_at=${input.ends_at ?? null}::timestamptz,confirmation_code=${input.confirmation_code ?? null},state=${input.state},visibility=coalesce(${input.visibility ?? null},current.visibility),origin=${input.origin ?? null},destination=${input.destination ?? null},service_number=${input.service_number ?? null},seat=${input.seat ?? null},source_id=coalesce(${sourceId ?? null},reservations.source_id),revision=reservations.revision+1 from current where reservations.id=current.id returning reservations.revision,reservations.visibility`,
          );
          if (!saved.rowCount) throw conflict("reservation revision changed, is voided, or does not exist");
          return {
            resources: [
              { type: "reservation", id: input.reservation_id, revision: saved.rows[0]!.revision },
              ...(sourceId ? [{ type: "source" as const, id: sourceId, revision: 1 }] : []),
            ],
            actualValues: {
              reservation_id: input.reservation_id,
              state: input.state,
              visibility: saved.rows[0]!.visibility,
              revision: saved.rows[0]!.revision,
            },
          };
        }
        case "travel.void_reservation": {
          const input = voidReservationInputSchema.parse(command.input);
          const saved = await database.execute<{ revision: number }>(
            sql`with current as (select * from reservations where id=${input.reservation_id} and subject_id=${subjectId} and revision=${input.expected_revision} and voided_at is null and exists(select 1 from trips trip where trip.id=reservations.trip_id and (trip.subject_id=${subjectId} or exists(select 1 from trip_members member where member.trip_id=trip.id and member.subject_id=${subjectId} and member.role='editor'))) for update),history as (insert into reservation_revisions(reservation_id,revision,snapshot,reason) select id,revision,to_jsonb(current),${input.reason} from current) update reservations set state='cancelled',voided_at=now(),revision=reservations.revision+1 from current where reservations.id=current.id returning reservations.revision`,
          );
          if (!saved.rowCount) throw conflict("reservation revision changed, is voided, or does not exist");
          return {
            resources: [{ type: "reservation", id: input.reservation_id, revision: saved.rows[0]!.revision }],
            actualValues: {
              reservation_id: input.reservation_id,
              state: "voided",
              revision: saved.rows[0]!.revision,
            },
          };
        }
        case "travel.record_segment": {
          const input = recordTripSegmentInputSchema.parse(command.input);
          await tripForWrite(input.trip_id);
          const id = nextId("trip_segment"),
            sourceId = await sourceFor(input.source);
          await database.insert(schema.tripSegments).values({
            id,
            subjectId,
            tripId: input.trip_id,
            mode: input.mode,
            origin: input.origin,
            destination: input.destination,
            startsAt: input.starts_at ? new Date(input.starts_at) : undefined,
            endsAt: input.ends_at ? new Date(input.ends_at) : undefined,
            distanceKm: input.distance_km,
            note: input.note,
            visibility: input.visibility,
            sourceId,
          });
          return {
            resources: [{ type: "trip_segment", id, revision: 1 }],
            actualValues: {
              trip_segment_id: id,
              trip_id: input.trip_id,
              mode: input.mode,
              origin: input.origin,
              destination: input.destination,
              visibility: input.visibility,
            },
          };
        }
        case "travel.correct_visit":
        case "travel.void_visit": {
          const change =
            command.capability === "travel.correct_visit"
              ? correctVisitInputSchema.parse(command.input)
              : null;
          const input = change ?? voidRecordInputSchema.parse(command.input);
          const selected = await database.execute<{
            trip_id: string | null;
          }>(sql`select trip_id from active_visits
            where id=${input.record_id} and subject_id=${subjectId} and revision=${input.expected_revision}`);
          if (!selected.rowCount) throw conflict("visit revision changed or is unavailable");
          const trip = selected.rows[0]!.trip_id;
          if (trip) await tripForWrite(trip);
          const archived = await database.execute(sql`with original as (
            select * from visits where id=${input.record_id} and subject_id=${subjectId}
              and revision=${input.expected_revision} and trip_id is not distinct from ${trip}::text for update
          ) insert into visit_revisions(visit_id, revision, snapshot, action, reason)
            select id, revision, to_jsonb(original), ${change ? "correct" : "void"}, ${input.reason} from original`);
          if (!archived.rowCount) throw conflict("visit changed while editing");
          const noteUpdate = change?.clear_fields?.includes("note")
            ? sql`note=null,`
            : change?.note === undefined
              ? sql``
              : sql`note=${change.note || null},`;
          const update = change ? sql`place_name=${change.place_name}, ${noteUpdate}` : sql``;
          await database.execute(
            sql`update visits set ${update} revision=revision+1 where id=${input.record_id} and subject_id=${subjectId}`,
          );
          const revision = input.expected_revision + 1;
          return {
            resources: [{ type: "visit", id: input.record_id, revision }],
            actualValues: { visit_id: input.record_id, trip_id: trip, revision, voided: !change },
          };
        }
        case "travel.record_visit": {
          const input = recordVisitInputSchema.parse(command.input);
          if (input.trip_id) await tripForWrite(input.trip_id);
          const id = nextId("visit"),
            sourceId = await sourceFor(input.source);
          await database.insert(schema.visits).values({
            id,
            subjectId,
            tripId: input.trip_id,
            placeName: input.place_name,
            latitude: input.latitude?.toString(),
            longitude: input.longitude?.toString(),
            occurredOn: input.occurred_on,
            occurredAt: input.occurred_at ? new Date(input.occurred_at) : undefined,
            timeZone: input.time_zone,
            note: input.note,
            visibility: input.visibility,
            sourceId,
          });
          return {
            resources: [{ type: "visit", id, revision: 1 }],
            actualValues: {
              visit_id: id,
              trip_id: input.trip_id ?? null,
              place_name: input.place_name,
              visibility: input.visibility,
            },
          };
        }
        case "travel.save_place": {
          const input = savePlaceInputSchema.parse(command.input),
            id = input.place_id ?? nextId("place");
          let revision = 1;
          if (input.place_id) {
            const saved = await database.execute<{ revision: number }>(
              sql`update places set name=${input.name},address=${input.address ?? null},latitude=${input.latitude ?? null},longitude=${input.longitude ?? null},tags=${JSON.stringify(input.tags)}::jsonb,favorite=${input.favorite},revision=revision+1 where id=${id} and subject_id=${subjectId} and revision=${input.expected_revision!} returning revision`,
            );
            if (!saved.rowCount) throw conflict("place revision changed or does not exist");
            revision = saved.rows[0]!.revision;
          } else
            await database.execute(
              sql`insert into places(id,subject_id,name,address,latitude,longitude,tags,favorite) values(${id},${subjectId},${input.name},${input.address ?? null},${input.latitude ?? null},${input.longitude ?? null},${JSON.stringify(input.tags)}::jsonb,${input.favorite})`,
            );
          return {
            resources: [{ type: "place", id, revision }],
            actualValues: { place_id: id, revision, favorite: input.favorite },
          };
        }
        case "life.set_price_spec":
          return savePriceSpec(database, { subjectId, command, nextId });
        case "life.save_amount_evidence":
          return writeAmountEvidence(database, { subjectId, command, nextId });
        case "life.save_interval_event":
          return saveIntervalEvent(database, { subjectId, command, nextId });
        case "life.record_occurrence":
          return saveIntervalOccurrence(database, {
            subjectId,
            command,
            nextId,
            ...(context ? { context } : {}),
          });
        case "life.save_dish_preference":
          return saveDishPreference(database, { subjectId, command, nextId });
        case "travel.save_destination":
          return saveDestination(database, { subjectId, command, nextId });
        case "health.set_workout_route":
          return setWorkoutRoute(database, { subjectId, command, nextId, ...(context ? { context } : {}) });
        case "health.set_rest_day":
          return setRestDay(database, { subjectId, command, nextId, ...(context ? { context } : {}) });
        case "library.save_filter":
          return saveLibraryFilter(database, { subjectId, command, nextId, ...(context ? { context } : {}) });
        case "travel.save_diary_entry":
          return saveDiaryEntry(database, { subjectId, command, nextId, ...(context ? { context } : {}) });
        case "life.remember_merchant_dish":
          return rememberMerchantDish(database, {
            subjectId,
            command,
            nextId,
            ...(context ? { context } : {}),
          });
        case "money.save_return_case":
          return saveReturnCase(database, { subjectId, command, nextId, ...(context ? { context } : {}) });
        case "life.save_container":
          return saveContainer(database, { subjectId, command, nextId, ...(context ? { context } : {}) });
        case "life.place_item":
          return placeItem(database, { subjectId, command, nextId, ...(context ? { context } : {}) });
        case "health.save_lab_result":
          return saveLabResult(database, { subjectId, command, nextId, ...(context ? { context } : {}) });
        case "health.save_episode":
          return saveEpisode(database, { subjectId, command, nextId, ...(context ? { context } : {}) });
        case "life.save_clip":
          return saveClip(database, { subjectId, command, nextId, ...(context ? { context } : {}) });
        case "life.save_offline_interval":
          return saveOfflineInterval(database, {
            subjectId,
            command,
            nextId,
            ...(context ? { context } : {}),
          });
        case "travel.save_connection": {
          await tripForWrite(saveTripConnectionSchema.parse(command.input).trip_id);
          return writeTripConnection(database, { subjectId, command, nextId });
        }
        case "travel.set_day_plan": {
          const input = setTripDayPlanInputSchema.parse(command.input);
          const trip = await tripForWrite(input.trip_id);
          if (input.plan_date < trip.starts_on || input.plan_date > trip.ends_on)
            throw conflict("plan date falls outside the trip");
          const current = await database.execute<{
            id: string;
            revision: number;
            items: DraftTripPlanItem[];
          }>(
            sql`select id,revision,items from trip_day_plans where trip_id=${input.trip_id} and plan_date=${input.plan_date}`,
          );
          let id = current.rows[0]?.id ?? nextId("trip_day"),
            revision = 1;
          let items;
          try {
            items = assignTripStopIds(current.rows[0]?.items ?? [], input.items, () => nextId("trip_stop"));
          } catch (error) {
            throw conflict(error instanceof Error ? error.message : "day plan stop identity is invalid");
          }
          if (current.rowCount) {
            if (input.expected_revision === undefined)
              throw conflict("expected_revision is required for an existing day plan");
            const saved = await database.execute<{ revision: number }>(
              sql`update trip_day_plans set items=${JSON.stringify(items)}::jsonb,revision=revision+1 where id=${id} and revision=${input.expected_revision} returning revision`,
            );
            if (!saved.rowCount) throw conflict("day plan revision changed");
            revision = saved.rows[0]!.revision;
          } else {
            if (input.expected_revision !== undefined) throw conflict("day plan does not exist");
            await database.execute(
              sql`insert into trip_day_plans(id,trip_id,subject_id,plan_date,items) values(${id},${input.trip_id},${subjectId},${input.plan_date},${JSON.stringify(items)}::jsonb)`,
            );
          }
          return {
            resources: [{ type: "trip_day_plan", id, revision }],
            actualValues: {
              trip_day_plan_id: id,
              trip_id: input.trip_id,
              plan_date: input.plan_date,
              stops: items.length,
              revision,
            },
          };
        }
        case "travel.set_checklist": {
          const input = setTripChecklistInputSchema.parse(command.input);
          await tripForWrite(input.trip_id);
          const current = await database.execute<{
            id: string;
            revision: number;
            items: Array<{ id: string }>;
          }>(sql`select id,revision,items from trip_checklists where trip_id=${input.trip_id} for update`);
          const prior = new Set((current.rows[0]?.items ?? []).map((item) => item.id));
          const used = new Set<string>();
          const items = input.items.map((item) => {
            if (item.id && (!prior.has(item.id) || used.has(item.id)))
              throw conflict("checklist item identity is invalid");
            const id = item.id ?? nextId("trip_check");
            used.add(id);
            return { id, title: item.title, state: item.state, note: item.note ?? null };
          });
          const id = current.rows[0]?.id ?? nextId("trip_checklist"),
            revision = (current.rows[0]?.revision ?? 0) + 1;
          if (current.rowCount) {
            if (input.expected_revision !== current.rows[0]!.revision)
              throw conflict("checklist revision changed");
            await database.execute(
              sql`insert into trip_checklist_revisions(checklist_id,revision,snapshot,reason) values(${id},${current.rows[0]!.revision},${JSON.stringify(current.rows[0]!.items)}::jsonb,${input.reason})`,
            );
            await database.execute(
              sql`update trip_checklists set items=${JSON.stringify(items)}::jsonb,revision=${revision},updated_by=${subjectId},updated_at=now() where id=${id}`,
            );
          } else {
            if (input.expected_revision !== undefined) throw conflict("checklist does not exist");
            await database.execute(
              sql`insert into trip_checklists(id,trip_id,updated_by,items) values(${id},${input.trip_id},${subjectId},${JSON.stringify(items)}::jsonb)`,
            );
          }
          return {
            resources: [{ type: "trip_checklist", id, revision }],
            actualValues: { trip_id: input.trip_id, trip_checklist_id: id, revision, items: items.length },
          };
        }
        case "travel.set_member": {
          const input = setTripMemberInputSchema.parse(command.input);
          const owned = await database.execute(
            sql`select 1 from trips where id=${input.trip_id} and subject_id=${subjectId}`,
          );
          if (!owned.rowCount) throw conflict("trip does not exist or is not owned by this subject");
          const principal = await database.execute(
            sql`select 1 from principals where id=${input.member_subject_id}`,
          );
          if (!principal.rowCount) throw conflict("member principal does not exist");
          await database.execute(
            sql`insert into trip_members(trip_id,subject_id,role,visibility) values(${input.trip_id},${input.member_subject_id},${input.role},${input.visibility}) on conflict(trip_id,subject_id) do update set role=excluded.role,visibility=excluded.visibility`,
          );
          return {
            resources: [
              {
                type: "trip_member",
                id: `trip_member_${sha256Fingerprinter.fingerprint([input.trip_id, input.member_subject_id]).slice(0, 24)}`,
                revision: 1,
              },
            ],
            actualValues: {
              trip_id: input.trip_id,
              member_subject_id: input.member_subject_id,
              role: input.role,
              visibility: input.visibility,
            },
          };
        }
        case "travel.publish_plan": {
          const input = publishTripPlanInputSchema.parse(command.input);
          await tripForWrite(input.trip_id);
          const days = await database.execute<{ id: string; plan_date: string; items: DraftTripPlanItem[] }>(
            sql`select id,plan_date::text,items from trip_day_plans where trip_id=${input.trip_id} order by plan_date,id`,
          );
          let snapshot;
          try {
            snapshot = publishTripPlan(days.rows);
          } catch (error) {
            throw conflict(error instanceof Error ? error.message : "trip plan cannot be published");
          }
          const versionResult = await database.execute<{ version: number }>(
              sql`select coalesce(max(version),0)::int+1 version from trip_plan_versions where trip_id=${input.trip_id}`,
            ),
            version = versionResult.rows[0]!.version,
            id = nextId("trip_plan_version"),
            contentHash = sha256Fingerprinter.fingerprint(snapshot);
          await database.execute(
            sql`insert into trip_plan_versions(id,trip_id,subject_id,version,label,note,snapshot,content_hash) values(${id},${input.trip_id},${subjectId},${version},${input.label ?? null},${input.note ?? null},${JSON.stringify(snapshot)}::jsonb,${contentHash})`,
          );
          return {
            resources: [{ type: "trip_plan_version", id, revision: version }],
            actualValues: {
              trip_id: input.trip_id,
              plan_version_id: id,
              version,
              stop_count: snapshot.stop_count,
              content_hash: contentHash,
            },
          };
        }
        case "travel.start_run": {
          const input = startTripRunInputSchema.parse(command.input);
          const visible = await database.execute(
            sql`select 1 from trips trip where trip.id=${input.trip_id} and (trip.subject_id=${subjectId} or exists(select 1 from trip_members member where member.trip_id=trip.id and member.subject_id=${subjectId})) for update`,
          );
          if (!visible.rowCount) throw conflict("trip does not exist or is not visible to this subject");
          const selected = await database.execute<{ id: string }>(
            input.plan_version_id
              ? sql`select id from trip_plan_versions where id=${input.plan_version_id} and trip_id=${input.trip_id}`
              : sql`select id from trip_plan_versions where trip_id=${input.trip_id} order by version desc limit 1`,
          );
          if (!selected.rowCount) throw conflict("published trip plan does not exist");
          const planVersionId = selected.rows[0]!.id,
            active = await database.execute<{ id: string; plan_version_id: string }>(
              sql`select id,plan_version_id from trip_runs where trip_id=${input.trip_id} and subject_id=${subjectId} and state='active' for update`,
            );
          if (active.rowCount) {
            if (active.rows[0]!.plan_version_id !== planVersionId)
              throw conflict("an active run is fixed to another plan version");
            return {
              resources: [{ type: "trip_run", id: active.rows[0]!.id, revision: 1 }],
              actualValues: {
                trip_id: input.trip_id,
                run_id: active.rows[0]!.id,
                plan_version_id: planVersionId,
                resumed: true,
              },
            };
          }
          const id = nextId("trip_run");
          await database.execute(
            sql`insert into trip_runs(id,trip_id,subject_id,plan_version_id,state) values(${id},${input.trip_id},${subjectId},${planVersionId},'active')`,
          );
          return {
            resources: [{ type: "trip_run", id, revision: 1 }],
            actualValues: {
              trip_id: input.trip_id,
              run_id: id,
              plan_version_id: planVersionId,
              resumed: false,
            },
          };
        }
        case "travel.set_stop_outcome": {
          const input = setTripStopOutcomeInputSchema.parse(command.input),
            run = await database.execute<{ plan_version_id: string; snapshot: unknown }>(
              sql`select run.plan_version_id,version.snapshot from trip_runs run join trip_plan_versions version on version.id=run.plan_version_id where run.id=${input.run_id} and run.subject_id=${subjectId} and run.state='active' for update of run`,
            );
          if (!run.rowCount) throw conflict("active trip run does not exist for this subject");
          let stops: Set<string>;
          try {
            stops = tripPlanStopIds(run.rows[0]!.snapshot);
          } catch {
            throw conflict("published trip plan is invalid");
          }
          if (!stops.has(input.stop_id)) throw conflict("stop does not belong to the run plan version");
          const current = await database.execute<{ revision: number }>(
            sql`select revision from trip_stop_outcomes where run_id=${input.run_id} and stop_id=${input.stop_id} for update`,
          );
          let revision = 1;
          if (current.rowCount) {
            if (input.expected_revision === undefined)
              throw conflict("expected_revision is required for an existing stop outcome");
            const saved = await database.execute<{ revision: number }>(
              sql`update trip_stop_outcomes set state=${input.state},occurred_at=${input.occurred_at ?? null}::timestamptz,note=${input.note ?? null},revision=revision+1,updated_at=now() where run_id=${input.run_id} and stop_id=${input.stop_id} and revision=${input.expected_revision} returning revision`,
            );
            if (!saved.rowCount) throw conflict("stop outcome revision changed");
            revision = saved.rows[0]!.revision;
          } else {
            if (input.expected_revision !== undefined) throw conflict("stop outcome does not exist");
            await database.execute(
              sql`insert into trip_stop_outcomes(run_id,subject_id,stop_id,state,occurred_at,note) values(${input.run_id},${subjectId},${input.stop_id},${input.state},${input.occurred_at ?? null}::timestamptz,${input.note ?? null})`,
            );
          }
          const outcomes = await database.execute<{ stop_id: string }>(
              sql`select stop_id from trip_stop_outcomes where run_id=${input.run_id}`,
            ),
            completed = tripRunIsComplete(
              stops,
              outcomes.rows.map((row) => row.stop_id),
            );
          if (completed)
            await database.execute(
              sql`update trip_runs set state='completed',completed_at=now() where id=${input.run_id}`,
            );
          const id = `trip_outcome_${sha256Fingerprinter.fingerprint([input.run_id, input.stop_id]).slice(0, 24)}`;
          return {
            resources: [{ type: "trip_stop_outcome", id, revision }],
            actualValues: {
              run_id: input.run_id,
              stop_id: input.stop_id,
              state: input.state,
              revision,
              run_completed: completed,
            },
          };
        }
        case "travel.save_map": {
          const input = saveTravelMapInputSchema.parse(command.input),
            id = input.map_id ?? nextId("travel_map");
          if (input.items.length) {
            const places = await database.execute<{ id: string }>(
              sql`select id from places where subject_id=${subjectId} and id in (${sql.join(
                input.items.map((item) => sql`${item.place_id}`),
                sql`,`,
              )})`,
            );
            if (places.rowCount !== input.items.length)
              throw conflict("map contains a place not owned by this subject");
          }
          let revision = 1;
          if (input.map_id) {
            const current = await database.execute<{ revision: number }>(
              sql`select revision from travel_maps where id=${id} and subject_id=${subjectId} and revision=${input.expected_revision!} for update`,
            );
            if (!current.rowCount) throw conflict("travel map revision changed or does not exist");
            await database.execute(
              sql`insert into travel_map_revisions(map_id,revision,snapshot,reason) select map.id,map.revision,jsonb_build_object('map',to_jsonb(map),'items',coalesce((select jsonb_agg(to_jsonb(item) order by item.position) from travel_map_items item where item.map_id=map.id),'[]'::jsonb)),${input.reason!} from travel_maps map where map.id=${id}`,
            );
            const updated = await database.execute<{ revision: number }>(
              sql`update travel_maps set title=${input.title},description=${input.description ?? null},state=${input.state},revision=revision+1,updated_at=now() where id=${id} returning revision`,
            );
            revision = updated.rows[0]!.revision;
            await database.execute(sql`delete from travel_map_items where map_id=${id}`);
          } else
            await database.execute(
              sql`insert into travel_maps(id,subject_id,title,description,state) values(${id},${subjectId},${input.title},${input.description ?? null},${input.state})`,
            );
          for (const [position, item] of input.items.entries())
            await database.execute(
              sql`insert into travel_map_items(map_id,place_id,position,status,note) values(${id},${item.place_id},${position},${item.status},${item.note ?? null})`,
            );
          return {
            resources: [{ type: "travel_map", id, revision }],
            actualValues: { travel_map_id: id, revision, places: input.items.length },
          };
        }
        case "travel.import_track": {
          const input = importTravelTrackInputSchema.parse(command.input);
          await tripForWrite(input.trip_id);
          let parsed;
          try {
            parsed = parseGpx(input.gpx);
          } catch (error) {
            throw invalidInput(error instanceof Error ? error.message : "GPX is invalid", ["gpx"]);
          }
          const id = nextId("trip_track"),
            name = input.name ?? parsed.name ?? "Imported track",
            hash = sha256Fingerprinter.fingerprint(input.gpx);
          await database.execute(
            sql`insert into trip_tracks(id,subject_id,trip_id,name,points,original_sha256) values(${id},${subjectId},${input.trip_id},${name},${JSON.stringify(parsed.points)}::jsonb,${hash})`,
          );
          return {
            resources: [{ type: "trip_track", id, revision: 1 }],
            actualValues: {
              trip_track_id: id,
              trip_id: input.trip_id,
              points: parsed.points.length,
              original_sha256: hash,
            },
          };
        }
        case "travel.restore_bundle": {
          const input = restoreTravelBundleInputSchema.parse(command.input);
          if (Buffer.byteLength(input.bundle, "utf8") > 900_000)
            throw invalidInput("Travel Bundle exceeds 900000 bytes", ["bundle"]);
          let decoded: unknown;
          try {
            decoded = JSON.parse(input.bundle);
          } catch {
            throw invalidInput("Travel Bundle is not valid JSON", ["bundle"]);
          }
          const checked = travelBundleSchema.safeParse(decoded);
          if (!checked.success)
            throw invalidInput(
              "Travel Bundle structure is invalid",
              checked.error.issues.map((issue) => `bundle.${issue.path.join(".")}`),
            );
          try {
            validateTravelBundleSemantics(checked.data);
          } catch (error) {
            throw invalidInput(
              error instanceof Error ? error.message : "Travel Bundle semantics are invalid",
              ["bundle"],
            );
          }
          const bundle = checked.data.exported_trip,
            tripInput = createTripInputSchema.parse({
              title: input.title ?? bundle.trip.title,
              starts_on: bundle.trip.starts_on,
              ends_on: bundle.trip.ends_on,
              time_zone: bundle.trip.time_zone,
              ...(bundle.trip.note ? { note: bundle.trip.note } : {}),
            }),
            tripId = nextId("trip"),
            resources: ExecutionResult["resources"] = [{ type: "trip", id: tripId, revision: 1 }],
            placeIds = new Map<string, string>();
          await database.insert(schema.trips).values({
            id: tripId,
            subjectId,
            title: tripInput.title,
            startsOn: tripInput.starts_on,
            endsOn: tripInput.ends_on,
            timeZone: tripInput.time_zone,
            note: tripInput.note,
          });
          await database.execute(
            sql`insert into trip_members(trip_id,subject_id,role,visibility) values(${tripId},${subjectId},'owner','shared')`,
          );
          for (const raw of bundle.places) {
            const latitude =
                raw.latitude === null || raw.latitude === undefined ? undefined : Number(raw.latitude),
              longitude =
                raw.longitude === null || raw.longitude === undefined ? undefined : Number(raw.longitude),
              place = savePlaceInputSchema.parse({
                name: raw.name,
                address: raw.address ?? undefined,
                latitude,
                longitude,
                tags: raw.tags ?? [],
                favorite: raw.favorite ?? false,
              }),
              id = nextId("place");
            await database.execute(
              sql`insert into places(id,subject_id,name,address,latitude,longitude,tags,favorite) values(${id},${subjectId},${place.name},${place.address ?? null},${place.latitude ?? null},${place.longitude ?? null},${JSON.stringify(place.tags)}::jsonb,${place.favorite})`,
            );
            if (typeof raw.id === "string") placeIds.set(raw.id, id);
            resources.push({ type: "place", id, revision: 1 });
          }
          for (const raw of bundle.maps) {
            const rawItems = Array.isArray(raw.items) ? raw.items : [],
              items = rawItems.flatMap((item) => {
                if (!item || typeof item !== "object") return [];
                const value = item as Record<string, unknown>,
                  placeId = typeof value.place_id === "string" ? placeIds.get(value.place_id) : undefined;
                return placeId
                  ? [{ place_id: placeId, status: value.status, note: value.note ?? undefined }]
                  : [];
              }),
              map = saveTravelMapInputSchema.parse({
                title: raw.title,
                description: raw.description ?? undefined,
                state: raw.state ?? "active",
                items,
              }),
              id = nextId("travel_map");
            await database.execute(
              sql`insert into travel_maps(id,subject_id,title,description,state) values(${id},${subjectId},${map.title},${map.description ?? null},${map.state})`,
            );
            for (const [position, item] of map.items.entries())
              await database.execute(
                sql`insert into travel_map_items(map_id,place_id,position,status,note) values(${id},${item.place_id},${position},${item.status},${item.note ?? null})`,
              );
            resources.push({ type: "travel_map", id, revision: 1 });
          }
          for (const raw of bundle.reservations) {
            const reservation = addReservationInputSchema.parse({
                trip_id: tripId,
                ...selectedFields(raw, [
                  "reservation_type",
                  "title",
                  "starts_at",
                  "ends_at",
                  "confirmation_code",
                  "state",
                  "visibility",
                  "origin",
                  "destination",
                  "service_number",
                  "seat",
                ]),
              }),
              id = nextId("reservation");
            await database.insert(schema.reservations).values({
              id,
              subjectId,
              tripId,
              reservationType: reservation.reservation_type,
              title: reservation.title,
              startsAt: reservation.starts_at ? new Date(reservation.starts_at) : undefined,
              endsAt: reservation.ends_at ? new Date(reservation.ends_at) : undefined,
              confirmationCode: reservation.confirmation_code,
              state: reservation.state,
              visibility: reservation.visibility,
              origin: reservation.origin,
              destination: reservation.destination,
              serviceNumber: reservation.service_number,
              seat: reservation.seat,
            });
            resources.push({ type: "reservation", id, revision: 1 });
          }
          for (const raw of bundle.segments) {
            const segment = recordTripSegmentInputSchema.parse({
                trip_id: tripId,
                ...selectedFields(raw, [
                  "mode",
                  "origin",
                  "destination",
                  "starts_at",
                  "ends_at",
                  "distance_km",
                  "note",
                  "visibility",
                ]),
              }),
              id = nextId("trip_segment");
            await database.insert(schema.tripSegments).values({
              id,
              subjectId,
              tripId,
              mode: segment.mode,
              origin: segment.origin,
              destination: segment.destination,
              startsAt: segment.starts_at ? new Date(segment.starts_at) : undefined,
              endsAt: segment.ends_at ? new Date(segment.ends_at) : undefined,
              distanceKm: segment.distance_km,
              note: segment.note,
              visibility: segment.visibility,
            });
            resources.push({ type: "trip_segment", id, revision: 1 });
          }
          for (const raw of bundle.visits) {
            const latitude =
                raw.latitude === null || raw.latitude === undefined ? undefined : Number(raw.latitude),
              longitude =
                raw.longitude === null || raw.longitude === undefined ? undefined : Number(raw.longitude),
              visit = recordVisitInputSchema.parse({
                trip_id: tripId,
                ...selectedFields(raw, [
                  "place_name",
                  "occurred_on",
                  "occurred_at",
                  "time_zone",
                  "note",
                  "visibility",
                ]),
                latitude,
                longitude,
              }),
              id = nextId("visit");
            await database.insert(schema.visits).values({
              id,
              subjectId,
              tripId,
              placeName: visit.place_name,
              latitude: visit.latitude?.toString(),
              longitude: visit.longitude?.toString(),
              occurredOn: visit.occurred_on,
              occurredAt: visit.occurred_at ? new Date(visit.occurred_at) : undefined,
              timeZone: visit.time_zone,
              note: visit.note,
              visibility: visit.visibility,
            });
            resources.push({ type: "visit", id, revision: 1 });
          }
          for (const raw of bundle.day_plans) {
            const rawItems = Array.isArray(raw.items) ? raw.items : [],
              items = rawItems.map((item) => {
                if (!item || typeof item !== "object") return item;
                const copy = { ...(item as Record<string, unknown>) };
                if (typeof copy.place_id === "string") {
                  const mapped = placeIds.get(copy.place_id);
                  if (mapped) copy.place_id = mapped;
                  else delete copy.place_id;
                }
                return copy;
              }),
              day = setTripDayPlanInputSchema.parse({ trip_id: tripId, plan_date: raw.plan_date, items }),
              id = nextId("trip_day");
            await database.execute(
              sql`insert into trip_day_plans(id,trip_id,subject_id,plan_date,items) values(${id},${tripId},${subjectId},${day.plan_date},${JSON.stringify(day.items)}::jsonb)`,
            );
            resources.push({ type: "trip_day_plan", id, revision: 1 });
          }
          const versions = [...bundle.plan_versions].sort(
            (left, right) => Number(left.version) - Number(right.version),
          );
          for (const raw of versions) {
            const version = Number(raw.version);
            if (!Number.isInteger(version) || version < 1)
              throw invalidInput("Travel Bundle has an invalid plan version", ["bundle"]);
            let snapshot: unknown;
            try {
              snapshot = remapPlanSnapshot(raw.snapshot, placeIds);
              tripPlanStopIds(snapshot);
            } catch (error) {
              throw invalidInput(error instanceof Error ? error.message : "Travel Bundle plan is invalid", [
                "bundle",
              ]);
            }
            const id = nextId("trip_plan_version"),
              label = typeof raw.label === "string" ? raw.label : null,
              note = typeof raw.note === "string" ? raw.note : null,
              contentHash = sha256Fingerprinter.fingerprint(snapshot);
            await database.execute(
              sql`insert into trip_plan_versions(id,trip_id,subject_id,version,label,note,snapshot,content_hash) values(${id},${tripId},${subjectId},${version},${label},${note},${JSON.stringify(snapshot)}::jsonb,${contentHash})`,
            );
            resources.push({ type: "trip_plan_version", id, revision: version });
          }
          for (const track of bundle.tracks) {
            const normalized = parseGpx(
                serializeGpx(track.name, [{ name: track.name, points: track.points }]),
              ),
              id = nextId("trip_track"),
              portable = serializeGpx(track.name, [{ name: track.name, points: normalized.points }]),
              hash = sha256Fingerprinter.fingerprint(portable);
            await database.execute(
              sql`insert into trip_tracks(id,subject_id,trip_id,name,points,original_sha256) values(${id},${subjectId},${tripId},${track.name},${JSON.stringify(normalized.points)}::jsonb,${hash})`,
            );
            resources.push({ type: "trip_track", id, revision: 1 });
          }
          return {
            resources,
            actualValues: {
              trip_id: tripId,
              source_trip_id: bundle.trip.id,
              places: bundle.places.length,
              maps: bundle.maps.length,
              reservations: bundle.reservations.length,
              segments: bundle.segments.length,
              visits: bundle.visits.length,
              day_plans: bundle.day_plans.length,
              plan_versions: bundle.plan_versions.length,
              tracks: bundle.tracks.length,
            },
            warnings: [
              "Restored as a new owned trip; members, runs, source links and fare links are intentionally not copied.",
            ],
          };
        }
        case "library.capture": {
          const input = captureLibraryItemInputSchema.parse(command.input),
            id = nextId("library"),
            sourceId = await sourceFor(input.source);
          await database
            .insert(schema.libraryItems)
            .values({ id, subjectId, title: input.title, itemType: input.item_type, sourceId });
          await database
            .insert(schema.libraryRevisions)
            .values({ itemId: id, revision: 1, text: input.text, url: input.url, tags: input.tags });
          const contentHash = sha256Fingerprinter.fingerprint({
            title: input.title,
            text: input.text ?? null,
            url: input.url ?? null,
            tags: input.tags,
          });
          const assetHashes = sourceId
            ? (
                await database.execute<{ content_hash: string }>(
                  sql`select version.sha256 content_hash from sources source join asset_versions version on version.id=source.asset_version_id where source.id=${sourceId} and source.subject_id=${subjectId}`,
                )
              ).rows.map((row) => row.content_hash)
            : [];
          await database.execute(
            sql`insert into library_proofs(id,item_id,subject_id,revision,content_hash,asset_hashes) values(${nextId("proof")},${id},${subjectId},1,${contentHash},${JSON.stringify(assetHashes)}::jsonb)`,
          );
          return {
            resources: [{ type: "library_item", id, revision: 1 }],
            actualValues: { library_item_id: id, title: input.title, content_hash: contentHash },
          };
        }
        case "library.revise": {
          const input = reviseLibraryItemInputSchema.parse(command.input);
          const saved = await database.execute<{ revision: number; source_id: string | null }>(
            sql`update library_items set title=${input.title},current_revision=current_revision+1 where id=${input.item_id} and subject_id=${subjectId} and current_revision=${input.expected_revision} returning current_revision revision,source_id`,
          );
          if (!saved.rowCount) throw conflict("library item revision changed or does not exist");
          const revision = saved.rows[0]!.revision;
          const previous = (
            await database.execute<{ document_date: string | null; category: string | null }>(
              sql`select document_date::text,category from library_revisions where item_id=${input.item_id} and revision=${input.expected_revision}`,
            )
          ).rows[0];
          if (input.source_processing_job_id) {
            const suggestion = await database.execute(
              sql`select 1 from library_processing_jobs where id=${input.source_processing_job_id} and item_id=${input.item_id} and subject_id=${subjectId} and kind='vision' and state='completed' and suggestion is not null`,
            );
            if (!suggestion.rowCount)
              throw conflict("vision suggestion does not belong to this item or is incomplete");
          }
          const documentDate =
              input.document_date === undefined ? (previous?.document_date ?? null) : input.document_date,
            category = input.category === undefined ? (previous?.category ?? null) : input.category;
          await database.execute(
            sql`insert into library_revisions(item_id,revision,text,url,tags,document_date,category,source_processing_job_id,reason) values(${input.item_id},${revision},${input.text ?? null},${input.url ?? null},${JSON.stringify(input.tags)}::jsonb,${documentDate}::date,${category},${input.source_processing_job_id ?? null},${input.reason})`,
          );
          const contentHash = sha256Fingerprinter.fingerprint({
            title: input.title,
            text: input.text ?? null,
            url: input.url ?? null,
            tags: input.tags,
            ...(documentDate || category ? { documentDate, category } : {}),
          });
          const assetHashes = saved.rows[0]!.source_id
            ? (
                await database.execute<{ content_hash: string }>(
                  sql`select version.sha256 content_hash from sources source join asset_versions version on version.id=source.asset_version_id where source.id=${saved.rows[0]!.source_id} and source.subject_id=${subjectId}`,
                )
              ).rows.map((row) => row.content_hash)
            : [];
          await database.execute(
            sql`insert into library_proofs(id,item_id,subject_id,revision,content_hash,asset_hashes) values(${nextId("proof")},${input.item_id},${subjectId},${revision},${contentHash},${JSON.stringify(assetHashes)}::jsonb)`,
          );
          return {
            resources: [{ type: "library_item", id: input.item_id, revision }],
            actualValues: { library_item_id: input.item_id, revision, content_hash: contentHash },
          };
        }
        case "library.annotate": {
          const input = annotateLibraryItemInputSchema.parse(command.input);
          const owned = await database.execute(
            sql`select current_revision from library_items where id=${input.item_id} and subject_id=${subjectId}`,
          );
          if (!owned.rowCount) throw conflict("library item does not exist");
          const id = nextId("annotation");
          await database.execute(
            sql`insert into library_annotations(id,item_id,subject_id,anchor,note) values(${id},${input.item_id},${subjectId},${JSON.stringify(input.anchor)}::jsonb,${input.note})`,
          );
          return {
            resources: [{ type: "library_annotation", id, revision: 1 }],
            actualValues: { library_annotation_id: id, item_id: input.item_id },
          };
        }
        case "library.register_derivation": {
          const input = registerLibraryDerivationInputSchema.parse(command.input);
          const owned = await database.execute(
            sql`select 1 from library_items where id=${input.item_id} and subject_id=${subjectId}`,
          );
          if (!owned.rowCount) throw conflict("library item does not exist");
          const assets = await database.execute(
            sql`select version.id from asset_versions version join assets asset on asset.id=version.asset_id where asset.subject_id=${subjectId} and version.id in(${input.source_asset_version_id},${input.derived_asset_version_id})`,
          );
          if (
            assets.rowCount !== new Set([input.source_asset_version_id, input.derived_asset_version_id]).size
          )
            throw conflict("asset version does not exist under this subject");
          const id = nextId("derivation");
          await database.execute(
            sql`insert into library_derivations(id,item_id,subject_id,source_asset_version_id,derived_asset_version_id,kind,processor_version) values(${id},${input.item_id},${subjectId},${input.source_asset_version_id},${input.derived_asset_version_id},${input.kind},${input.processor_version})`,
          );
          return {
            resources: [{ type: "library_derivation", id, revision: 1 }],
            actualValues: {
              library_derivation_id: id,
              item_id: input.item_id,
              kind: input.kind,
              processor_version: input.processor_version,
            },
          };
        }
        case "library.queue_processing": {
          const input = queueLibraryProcessingInputSchema.parse(command.input);
          const source = (
            await database.execute(sql`select shot.item_id screenshot,shot.deleted_at
            from library_items item join sources source on source.id=item.source_id and source.subject_id=item.subject_id
            left join capture_screenshot_sources shot on shot.item_id=item.id and shot.subject_id=item.subject_id
            where item.id=${input.item_id} and item.subject_id=${subjectId} and source.asset_version_id=${input.source_asset_version_id}`)
          ).rows[0];
          if (!source) throw conflict("asset version is not the fixed original of this library item");
          if (
            source.screenshot &&
            (source.deleted_at ||
              input.kind !== "vision" ||
              (input.requested_processor !== "configured-vision-v1" &&
                !/^llm-vision-v1:[a-z][a-z0-9_-]{0,39}$/u.test(input.requested_processor)))
          )
            throw conflict("截图已删除或处理器不支持，请用 Losna 识别原图");
          const id = nextId("library_job");
          const inserted = await database.execute<{ id: string }>(
            sql`insert into library_processing_jobs(id,item_id,subject_id,source_asset_version_id,kind,requested_processor) values(${id},${input.item_id},${subjectId},${input.source_asset_version_id},${input.kind},${input.requested_processor}) on conflict(subject_id,item_id,source_asset_version_id,kind,requested_processor) do nothing returning id`,
          );
          if (!inserted.rowCount) throw conflict("an equivalent processing job already exists");
          return {
            resources: [{ type: "library_processing_job", id, revision: 1 }],
            actualValues: { library_processing_job_id: id, item_id: input.item_id, state: "queued" },
          };
        }
        case "library.retry_processing": {
          const input = retryLibraryProcessingInputSchema.parse(command.input);
          const retried =
            await database.execute(sql`update library_processing_jobs set state='queued',capture_automatic=false,lease_expires_at=null,last_error=null,started_at=null,finished_at=null,updated_at=now() where id=${input.job_id} and subject_id=${subjectId} and state='failed'
          and (kind='vision' or not exists (
            select 1 from capture_screenshot_sources shot where shot.item_id=library_processing_jobs.item_id
              and shot.subject_id=library_processing_jobs.subject_id))`);
          if (!retried.rowCount) throw conflict("processing job does not exist or is not failed");
          return {
            resources: [{ type: "library_processing_job", id: input.job_id, revision: 1 }],
            actualValues: { library_processing_job_id: input.job_id, state: "queued" },
          };
        }
        case "library.claim_processing": {
          const input = claimLibraryProcessingInputSchema.parse(command.input);
          const claimed = await database.execute<{
            attempts: number;
            lease_expires_at: string;
          }>(sql`update library_processing_jobs set state='running',attempts=attempts+1,lease_expires_at=clock_timestamp()+make_interval(secs => ${libraryProcessingLeaseSeconds}),started_at=clock_timestamp(),finished_at=null,last_error=null,updated_at=clock_timestamp() where id=${input.job_id} and subject_id=${subjectId} and attempts=${input.expected_attempt} and (state='queued' or (state='running' and lease_expires_at<=clock_timestamp()))
          and (kind='vision' or not exists (
            select 1 from capture_screenshot_sources shot where shot.item_id=library_processing_jobs.item_id
              and shot.subject_id=library_processing_jobs.subject_id)) returning attempts,lease_expires_at`);
          if (!claimed.rowCount) throw conflict("processing job is unavailable or its attempt changed");
          const value = claimed.rows[0]!;
          return {
            resources: [{ type: "library_processing_job", id: input.job_id, revision: value.attempts }],
            actualValues: {
              library_processing_job_id: input.job_id,
              state: "running",
              attempt: value.attempts,
              lease_expires_at: new Date(value.lease_expires_at).toISOString(),
            },
          };
        }
        case "library.renew_processing": {
          const input = renewLibraryProcessingInputSchema.parse(command.input);
          await lockLibraryAttempt(input.job_id, input.attempt);
          const renewed = await database.execute<{ lease_expires_at: string }>(
            sql`update library_processing_jobs set lease_expires_at=clock_timestamp()+make_interval(secs => ${libraryProcessingLeaseSeconds}),updated_at=clock_timestamp() where id=${input.job_id} and subject_id=${subjectId} returning lease_expires_at`,
          );
          return {
            resources: [{ type: "library_processing_job", id: input.job_id, revision: input.attempt }],
            actualValues: {
              library_processing_job_id: input.job_id,
              state: "running",
              attempt: input.attempt,
              lease_expires_at: new Date(renewed.rows[0]!.lease_expires_at).toISOString(),
            },
          };
        }
        case "library.fail_processing": {
          const input = failLibraryProcessingInputSchema.parse(command.input);
          await lockLibraryAttempt(input.job_id, input.attempt);
          await database.execute(
            sql`update library_processing_jobs set state='failed',lease_expires_at=null,last_error=${input.error},finished_at=now(),updated_at=now() where id=${input.job_id} and subject_id=${subjectId}`,
          );
          return {
            resources: [{ type: "library_processing_job", id: input.job_id, revision: input.attempt }],
            actualValues: {
              library_processing_job_id: input.job_id,
              state: "failed",
              attempt: input.attempt,
            },
          };
        }
        case "library.complete_processing": {
          let input = completeLibraryProcessingInputSchema.parse(command.input);
          await lockLibraryAttempt(input.job_id, input.attempt);
          const job = await database.execute<{
            item_id: string;
            source_asset_version_id: string;
            kind: string;
            revision: number;
            title: string;
          }>(
            sql`select job.item_id,job.source_asset_version_id,job.kind,item.current_revision revision,item.title from library_processing_jobs job join library_items item on item.id=job.item_id and item.subject_id=job.subject_id where job.id=${input.job_id} and job.subject_id=${subjectId} and job.state='running' for update`,
          );
          if (!job.rowCount) throw conflict("processing job does not exist or is not running");
          const derived = await database.execute<{ sha256: string; media_type: string }>(
            sql`select version.sha256,asset.media_type from asset_versions version join assets asset on asset.id=version.asset_id where version.id=${input.derived_asset_version_id} and asset.subject_id=${subjectId}`,
          );
          if (!derived.rowCount) throw conflict("derived asset version does not exist under this subject");
          const value = job.rows[0]!;
          if ((value.kind === "vision") !== Boolean(input.suggestion))
            throw conflict("vision processing requires a structured suggestion only for vision jobs");
          const screenshotSource = (
            await database.execute(sql`select shot.deleted_at,orders.item_id is not null as order_image
            from capture_screenshot_sources shot left join order_screenshot_sources orders using(subject_id,item_id)
            where shot.item_id=${value.item_id} and shot.subject_id=${subjectId} for update of shot`)
          ).rows[0];
          if (
            screenshotSource &&
            (screenshotSource.deleted_at ||
              value.kind !== "vision" ||
              /tesseract|(?:^|[-_:])ocr(?:$|[-_:])/iu.test(input.processor_version))
          )
            throw conflict("截图已删除或识别来源不可用，未采纳处理结果");
          const orderScreenshot = Boolean(screenshotSource?.order_image);
          if (orderScreenshot) {
            if (!input.suggestion) throw conflict("订单截图只接受经过脱敏的视觉结果");
            const suggestion = safeOrderSuggestion(input.suggestion);
            const text = orderSuggestionText(suggestion);
            if (
              derived.rows[0]!.media_type !== "text/plain" ||
              derived.rows[0]!.sha256 !== createHash("sha256").update(text).digest("hex")
            )
              throw conflict("订单识别派生文件与脱敏正文不一致");
            input = { ...input, suggestion, snippets: orderSuggestionSnippets(text) };
          }
          const derivationId = nextId("derivation");
          await database.execute(
            sql`insert into library_derivations(id,item_id,subject_id,source_asset_version_id,derived_asset_version_id,kind,processor_version) values(${derivationId},${value.item_id},${subjectId},${value.source_asset_version_id},${input.derived_asset_version_id},${value.kind},${input.processor_version})`,
          );
          await database.execute(
            sql`update library_processing_jobs set state='completed',lease_expires_at=null,derived_asset_version_id=${input.derived_asset_version_id},processor_version=${input.processor_version},order_text_redacted=${orderScreenshot},suggestion=${input.suggestion ? JSON.stringify(input.suggestion) : null}::jsonb,last_error=null,finished_at=now(),updated_at=now() where id=${input.job_id}`,
          );
          // Vision metadata is an ordinary, reversible library revision. A user edit made
          // while the worker was running wins; the worker never overwrites that edit.
          let recognizedRevision: number | undefined;
          if (input.suggestion && value.revision === 1) {
            // Capture page numbers describe the original sequence, independent
            // of a vision model's proposed document title.
            const recognizedTitle = /^订单(?:长截图|逐屏截图)/u.test(value.title)
              ? value.title
              : input.suggestion.title;
            const original = (
              await database.execute<{ tags: string[]; url: string | null }>(
                sql`select tags,url from library_revisions where item_id=${value.item_id} and revision=1`,
              )
            ).rows[0];
            const updated = await database.execute<{ source_id: string | null }>(
              sql`update library_items set title=${recognizedTitle},current_revision=2 where id=${value.item_id} and subject_id=${subjectId} and current_revision=1 returning source_id`,
            );
            if (updated.rowCount) {
              recognizedRevision = 2;
              const summary = input.suggestion.summary;
              await database.execute(
                sql`insert into library_revisions(item_id,revision,text,url,tags,document_date,category,source_processing_job_id,reason) values(${value.item_id},2,${summary},${original?.url ?? null},${JSON.stringify(original?.tags ?? [])}::jsonb,${input.suggestion.document_date}::date,${input.suggestion.category},${input.job_id},'视觉模型识别；可直接更正')`,
              );
              const contentHash = sha256Fingerprinter.fingerprint({
                title: recognizedTitle,
                text: summary,
                url: original?.url ?? null,
                tags: original?.tags ?? [],
                documentDate: input.suggestion.document_date,
                category: input.suggestion.category,
              });
              const assetHashes = (
                await database.execute<{ content_hash: string }>(
                  sql`select version.sha256 content_hash from sources source join asset_versions version on version.id=source.asset_version_id where source.id=${updated.rows[0]!.source_id} and source.subject_id=${subjectId}`,
                )
              ).rows.map((row) => row.content_hash);
              await database.execute(
                sql`insert into library_proofs(id,item_id,subject_id,revision,content_hash,asset_hashes) values(${nextId("proof")},${value.item_id},${subjectId},2,${contentHash},${JSON.stringify(assetHashes)}::jsonb)`,
              );
            }
          }
          // HTML is bound to the initial fixed original. User revisions always win.
          if (input.extracted_text) {
            if (value.kind !== "text_extract" || input.processor_version !== "builtin-html-v1")
              throw conflict("extracted text requires the HTML text processor");
            if (value.revision === 1) {
              const original = (
                await database.execute<{ text: string | null; tags: string[]; url: string | null }>(
                  sql`select text,tags,url from library_revisions where item_id=${value.item_id} and revision=1`,
                )
              ).rows[0]!;
              if (!original.text) {
                recognizedRevision = 2;
                await database.execute(
                  sql`update library_items set current_revision=2 where id=${value.item_id} and subject_id=${subjectId}`,
                );
                await database.execute(
                  sql`insert into library_revisions(item_id,revision,text,url,tags,source_processing_job_id,reason) values(${value.item_id},2,${input.extracted_text},${original.url},${JSON.stringify(original.tags)}::jsonb,${input.job_id},'本地 HTML 正文提取；可直接更正')`,
                );
                const hashes = (
                  await database.execute<{ sha256: string }>(
                    sql`select sha256 from asset_versions where id=${value.source_asset_version_id}`,
                  )
                ).rows.map((row) => row.sha256);
                await database.execute(
                  sql`insert into library_proofs(id,item_id,subject_id,revision,content_hash,asset_hashes) values(${nextId("proof")},${value.item_id},${subjectId},2,${sha256Fingerprinter.fingerprint({ title: value.title, text: input.extracted_text, url: original.url, tags: original.tags })},${JSON.stringify(hashes)}::jsonb)`,
                );
              }
            }
          }
          const captureResources: ExecutionResult["resources"] = [];
          if (input.suggestion) {
            const screenshot = (
              await database.execute(
                sql`select * from capture_screenshot_sources where item_id=${value.item_id} and subject_id=${subjectId} and deleted_at is null for update`,
              )
            ).rows[0];
            if (screenshot) {
              const exists = await database.execute(
                sql`select 1 from activity_captures where subject_id=${subjectId} and source_id=${String(value.item_id)} and device_id in('screenshot_capture','screenshot_ocr')`,
              );
              if (!exists.rowCount) {
                const observed = await storeFor(database).executeDomainWrite({
                  subjectId,
                  command: {
                    protocol: "shadow.command",
                    capability: "life.ingest_activity",
                    command_id: command.command_id,
                    input: {
                      device_id: "screenshot_ocr",
                      items: [
                        {
                          source_id: String(value.item_id),
                          kind: "screen_text",
                          title: input.suggestion.title.slice(0, 200),
                          started_at: new Date(String(screenshot.captured_at)).toISOString(),
                          ended_at: new Date(String(screenshot.captured_at)).toISOString(),
                          time_zone: String(screenshot.time_zone),
                          ...(screenshot.app_package ? { app_package: String(screenshot.app_package) } : {}),
                          text: input.suggestion.content.slice(0, 12000),
                        },
                      ],
                    },
                  },
                  nextId,
                  ...(context ? { context } : {}),
                });
                captureResources.push(...observed.resources);
                await database.execute(
                  sql`update activity_captures set library_item_id=${String(value.item_id)} where subject_id=${subjectId} and device_id='screenshot_ocr' and source_id=${String(value.item_id)}`,
                );
              }
            }
          }
          for (const [ordinal, snippet] of input.snippets.entries())
            await database.execute(
              sql`insert into library_snippets(id,item_id,job_id,subject_id,item_revision,ordinal,text,locator) values(${nextId("snippet")},${value.item_id},${input.job_id},${subjectId},${recognizedRevision ?? (input.extracted_text ? 1 : value.revision)},${ordinal},${snippet.text},${JSON.stringify(snippet.locator)}::jsonb)`,
            );
          return {
            resources: [
              { type: "library_processing_job", id: input.job_id, revision: input.attempt },
              { type: "library_derivation", id: derivationId, revision: 1 },
              ...(recognizedRevision
                ? [{ type: "library_item" as const, id: value.item_id, revision: recognizedRevision }]
                : []),
              ...captureResources,
            ],
            actualValues: {
              library_processing_job_id: input.job_id,
              library_derivation_id: derivationId,
              state: "completed",
              attempt: input.attempt,
              snippets: input.snippets.length,
              ...(recognizedRevision ? { library_item_revision: recognizedRevision } : {}),
            },
          };
        }
        case "library.set_reading_state": {
          const input = setLibraryReadingStateInputSchema.parse(command.input);
          // A delayed offline command must never replace a position saved on a newer revision.
          const saved = await database.execute(sql`
            insert into library_reading_states(item_id,subject_id,item_revision,locator,progress,state)
            select item.id,item.subject_id,revision.revision,${JSON.stringify(input.locator)}::jsonb,${String(input.progress)},${input.state}
            from library_items item join library_revisions revision on revision.item_id=item.id
            where item.id=${input.item_id} and item.subject_id=${subjectId} and revision.revision=${input.item_revision}
            on conflict(item_id,subject_id) do update set item_revision=excluded.item_revision,
              locator=excluded.locator,progress=excluded.progress,state=excluded.state,updated_at=now()
            where library_reading_states.item_revision<=excluded.item_revision`);
          if (!saved.rowCount) throw conflict("资料修订不存在或已有更新版本的阅读进度，请重新打开资料");
          return {
            resources: [{ type: "library_reading_state", id: input.item_id, revision: input.item_revision }],
            actualValues: {
              library_item_id: input.item_id,
              item_revision: input.item_revision,
              progress: input.progress,
              state: input.state,
            },
          };
        }
        case "agent.create_context_pack": {
          const input = createAgentContextPackInputSchema.parse(command.input);
          await assertAgentRefs(input.object_refs);
          if (input.thread_id) {
            const thread = await database.execute(
              sql`select 1 from threads where id=${input.thread_id} and subject_id=${subjectId}`,
            );
            if (!thread.rowCount) throw conflict("context pack thread does not exist under this subject");
          }
          const id = nextId("context_pack");
          const saved = await database.execute<{ expires_at: Date }>(
            sql`insert into agent_context_packs(id,subject_id,thread_id,object_refs,valid_from,valid_to,created_at,expires_at) values(${id},${subjectId},${input.thread_id ?? null},${JSON.stringify(input.object_refs)}::jsonb,${input.valid_from ?? null}::timestamptz,${input.valid_to ?? null}::timestamptz,now(),now()+${input.ttl_minutes}*interval '1 minute') returning expires_at`,
          );
          return {
            resources: [{ type: "agent_context_pack", id, revision: 1 }],
            actualValues: {
              context_pack_id: id,
              expires_at: new Date(saved.rows[0]!.expires_at).toISOString(),
              objects: input.object_refs.length,
            },
          };
        }
        case "agent.revoke_context_pack": {
          const input = revokeAgentContextPackInputSchema.parse(command.input);
          const revoked = await database.execute(
            sql`update agent_context_packs set state='revoked' where id=${input.context_pack_id} and subject_id=${subjectId} and state='active'`,
          );
          if (!revoked.rowCount) throw conflict("context pack does not exist or is not active");
          return {
            resources: [{ type: "agent_context_pack", id: input.context_pack_id, revision: 1 }],
            actualValues: { context_pack_id: input.context_pack_id, state: "revoked" },
          };
        }
        case "agent.set_memory": {
          const input = setAgentMemoryInputSchema.parse(command.input);
          if (Buffer.byteLength(JSON.stringify(input.value ?? null), "utf8") > 20_000)
            throw invalidInput("memory value exceeds 20000 bytes", ["value"]);
          await assertAgentRefs(input.evidence_refs);
          // Only database-validated fact identities enter the Host algorithm. Caller output is optional and checked.
          const memoryValue =
            input.category === "deterministic_aggregate"
              ? computeAgentAggregate(input.algorithm_version!, input.evidence_refs)
              : input.value!;
          if (
            input.category === "deterministic_aggregate" &&
            input.value !== undefined &&
            sha256Fingerprinter.fingerprint(input.value) !== sha256Fingerprinter.fingerprint(memoryValue)
          )
            throw invalidInput("aggregate value differs from Host computation", ["value"]);
          if (input.memory_id) {
            const current = await database.execute<{ revision: number; snapshot: unknown }>(
              sql`select revision,to_jsonb(memory) snapshot from user_memories memory where id=${input.memory_id} and subject_id=${subjectId} and revision=${input.expected_revision} for update`,
            );
            if (!current.rowCount) throw conflict("memory revision changed or does not exist");
            await database.execute(
              sql`insert into user_memory_revisions(memory_id,revision,snapshot,reason) values(${input.memory_id},${current.rows[0]!.revision},${JSON.stringify(current.rows[0]!.snapshot)}::jsonb,${input.reason!})`,
            );
            const updated = await database.execute<{ revision: number }>(
              sql`update user_memories set category=${input.category},memory_key=${input.memory_key},value=${JSON.stringify(memoryValue)}::jsonb,evidence_refs=${JSON.stringify(input.evidence_refs)}::jsonb,algorithm_version=${input.algorithm_version ?? null},state=${input.state},revision=revision+1,updated_at=now() where id=${input.memory_id} returning revision`,
            );
            return {
              resources: [{ type: "agent_memory", id: input.memory_id, revision: updated.rows[0]!.revision }],
              actualValues: {
                memory_id: input.memory_id,
                revision: updated.rows[0]!.revision,
                category: input.category,
                state: input.state,
              },
            };
          }
          const id = nextId("memory");
          await database.execute(
            sql`insert into user_memories(id,subject_id,category,memory_key,value,evidence_refs,algorithm_version,state) values(${id},${subjectId},${input.category},${input.memory_key},${JSON.stringify(memoryValue)}::jsonb,${JSON.stringify(input.evidence_refs)}::jsonb,${input.algorithm_version ?? null},${input.state})`,
          );
          return {
            resources: [{ type: "agent_memory", id, revision: 1 }],
            actualValues: { memory_id: id, revision: 1, category: input.category, state: input.state },
          };
        }
        case "notifications.set_preferences": {
          const input = setNotificationPreferencesInputSchema.parse(command.input);
          const saved = await database.execute<{ revision: number }>(
            sql`insert into notification_preferences(subject_id,enabled,quiet_start,quiet_end,time_zone) values(${subjectId},${input.enabled},${input.quiet_start ?? null}::time,${input.quiet_end ?? null}::time,${input.time_zone}) on conflict(subject_id) do update set enabled=excluded.enabled,quiet_start=excluded.quiet_start,quiet_end=excluded.quiet_end,time_zone=excluded.time_zone,revision=notification_preferences.revision+1,updated_at=now() returning revision`,
          );
          return {
            resources: [
              { type: "notification_preferences", id: subjectId, revision: saved.rows[0]!.revision },
            ],
            actualValues: {
              subject_id: subjectId,
              revision: saved.rows[0]!.revision,
              enabled: input.enabled,
            },
          };
        }
        case "notifications.update": {
          const input = updateNotificationInputSchema.parse(command.input);
          if (input.action === "snooze" && new Date(input.snoozed_until!).getTime() <= Date.now())
            throw invalidInput("snoozed_until must be in the future", ["snoozed_until"]);
          if (input.action === "mark_read" || input.action === "mark_unread") {
            const found = await database.execute(
              sql`select 1 from notifications where id=${input.notification_id} and subject_id=${subjectId}`,
            );
            if (!found.rowCount) throw conflict("notification does not exist under this subject");
            const readState = input.action === "mark_read" ? "read" : "unread",
              saved = await database.execute<{ revision: number }>(
                sql`insert into notification_read_states(subject_id,notification_id,state) values(${subjectId},${input.notification_id},${readState}) on conflict(subject_id,notification_id) do update set state=excluded.state,revision=notification_read_states.revision+1,updated_at=now() returning revision`,
              );
            return {
              resources: [
                { type: "notification", id: input.notification_id, revision: saved.rows[0]!.revision },
              ],
              actualValues: {
                notification_id: input.notification_id,
                read_state: readState,
                revision: saved.rows[0]!.revision,
              },
            };
          }
          const state =
              input.action === "dismiss" ? "dismissed" : input.action === "snooze" ? "snoozed" : "delivered",
            updated = await database.execute(
              sql`update notifications set state=${state},snoozed_until=${input.snoozed_until ? new Date(input.snoozed_until) : null},updated_at=now() where id=${input.notification_id} and subject_id=${subjectId} and state in('pending','snoozed')`,
            );
          if (!updated.rowCount) throw conflict("notification does not exist or is already terminal");
          return {
            resources: [{ type: "notification", id: input.notification_id, revision: 1 }],
            actualValues: { notification_id: input.notification_id, state },
          };
        }
        case "notifications.register_device": {
          const input = registerNotificationDeviceInputSchema.parse(command.input);
          const saved = await database.execute<{ revision: number }>(
            sql`insert into notification_installations(id,subject_id,platform,authorization_state,push_token) values(${input.installation_id},${subjectId},${input.platform},${input.authorization_state},${input.push_token ?? null}) on conflict(subject_id,id) do update set authorization_state=excluded.authorization_state,push_token=excluded.push_token,revision=notification_installations.revision+1,updated_at=now() returning revision`,
          );
          return {
            resources: [
              {
                type: "notification_installation",
                id: input.installation_id,
                revision: saved.rows[0]!.revision,
              },
            ],
            actualValues: {
              installation_id: input.installation_id,
              authorization_state: input.authorization_state,
              revision: saved.rows[0]!.revision,
            },
          };
        }
        case "notifications.set_delivery_state": {
          const input = setNotificationDeliveryStateInputSchema.parse(command.input);
          const found = await database.execute(
            sql`select 1 from notifications notification join notification_installations installation on installation.id=${input.installation_id} and installation.subject_id=notification.subject_id where notification.id=${input.notification_id} and notification.subject_id=${subjectId}`,
          );
          if (!found.rowCount)
            throw conflict("notification or installation does not exist under this subject");
          const id = nextId("notification_delivery"),
            saved = await database.execute<{ id: string; revision: number }>(
              sql`insert into notification_deliveries(id,subject_id,notification_id,installation_id,state,provider_reference,attempt) values(${id},${subjectId},${input.notification_id},${input.installation_id},${input.state},${input.provider_reference ?? null},${input.attempt}) on conflict(notification_id,installation_id) do update set state=excluded.state,provider_reference=excluded.provider_reference,attempt=greatest(notification_deliveries.attempt,excluded.attempt),revision=notification_deliveries.revision+1,updated_at=now() returning id,revision`,
            );
          return {
            resources: [
              { type: "notification_delivery", id: saved.rows[0]!.id, revision: saved.rows[0]!.revision },
            ],
            actualValues: {
              notification_id: input.notification_id,
              installation_id: input.installation_id,
              state: input.state,
              attempt: input.attempt,
              revision: saved.rows[0]!.revision,
            },
          };
        }
        case "life.save_owned_item": {
          const input = saveOwnedItemInputSchema.parse(command.input);
          if (input.purchase_item_id) {
            const purchase = await database.execute(
              sql`select 1 from purchase_items item join purchases purchase on purchase.id=item.purchase_id join consumption_records record on record.id=purchase.record_id where item.id=${input.purchase_item_id} and purchase.subject_id=${subjectId} and record.state='confirmed'`,
            );
            if (!purchase.rowCount)
              throw conflict("purchase item does not exist under this subject or its purchase is not active");
          }
          if (input.reuse_purchase_link && !input.owned_item_id && input.purchase_item_id) {
            await database.execute(
              sql`select pg_advisory_xact_lock(hashtextextended(${`${subjectId}:owned-from-purchase:${input.purchase_item_id}`},0))`,
            );
            const existing = (
              await database.execute<{
                id: string;
                revision: number;
              }>(sql`select id,revision from owned_items where subject_id=${subjectId}
            and purchase_item_id=${input.purchase_item_id} and ownership_state='owned' order by created_at,id limit 1`)
            ).rows[0];
            if (existing)
              return {
                resources: [{ type: "owned_item", id: existing.id, revision: existing.revision }],
                actualValues: {
                  owned_item_id: existing.id,
                  revision: existing.revision,
                  ownership_state: "owned",
                  reused: true,
                },
              };
          }
          for (const document of input.documents ?? []) {
            const owned = await database.execute(
              sql`select 1 from library_items item join library_revisions revision on revision.item_id=item.id where item.id=${document.library_item_id} and item.subject_id=${subjectId} and revision.revision=${document.library_revision}`,
            );
            if (!owned.rowCount)
              throw conflict("owned item document revision does not exist under this subject");
          }
          const id = input.owned_item_id ?? nextId("owned_item");
          let revision = 1;
          if (input.owned_item_id) {
            const current = await database.execute<{ revision: number; snapshot: unknown }>(
              sql`select revision,jsonb_build_object('item',to_jsonb(item),'documents',coalesce((select jsonb_agg(to_jsonb(document) order by document.role,document.library_item_id) from owned_item_documents document where document.owned_item_id=item.id),'[]'::jsonb)) snapshot from owned_items item where id=${id} and subject_id=${subjectId} and revision=${input.expected_revision!} for update`,
            );
            if (!current.rowCount) throw conflict("owned item revision changed or does not exist");
            await database.execute(
              sql`insert into owned_item_revisions(owned_item_id,revision,snapshot,reason) values(${id},${current.rows[0]!.revision},${JSON.stringify(current.rows[0]!.snapshot)}::jsonb,${input.reason!})`,
            );
            const updated = await database.execute<{ revision: number }>(sql`update owned_items set
          acquisition_amount=${input.acquisition_cost === undefined ? sql`acquisition_amount` : (input.acquisition_cost?.amount ?? null)},
          acquisition_currency=${input.acquisition_cost === undefined ? sql`acquisition_currency` : (input.acquisition_cost?.currency ?? null)},
          purchase_item_id=${input.purchase_item_id === undefined ? sql`purchase_item_id` : input.purchase_item_id},name=${input.name},ownership_state=${input.ownership_state},location=${input.location ?? null},location_path=${input.location_path === undefined ? sql`location_path` : sql`${input.location_path === null ? null : JSON.stringify(input.location_path)}::jsonb`},started_on=${input.started_on ?? null}::date,warranty_ends_on=${input.warranty_ends_on ?? null}::date,return_by=${input.return_by ?? null}::date,revision=revision+1,updated_at=now() where id=${id} returning revision`);
            revision = updated.rows[0]!.revision;
            if (input.documents !== undefined)
              await database.execute(sql`delete from owned_item_documents where owned_item_id=${id}`);
          } else
            await database.execute(sql`insert into owned_items(id,subject_id,acquisition_amount,acquisition_currency,purchase_item_id,name,ownership_state,location,location_path,started_on,warranty_ends_on,return_by)
          values(${id},${subjectId},${input.acquisition_cost?.amount ?? null},${input.acquisition_cost?.currency ?? null},${input.purchase_item_id ?? null},${input.name},${input.ownership_state},${input.location ?? null},${input.location_path ? JSON.stringify(input.location_path) : null}::jsonb,${input.started_on ?? null}::date,${input.warranty_ends_on ?? null}::date,${input.return_by ?? null}::date)`);
          for (const document of input.documents ?? [])
            await database.execute(
              sql`insert into owned_item_documents(owned_item_id,library_item_id,library_revision,role) values(${id},${document.library_item_id},${document.library_revision},${document.role})`,
            );
          return {
            resources: [{ type: "owned_item", id, revision }],
            actualValues: {
              owned_item_id: id,
              revision,
              ownership_state: input.ownership_state,
              ...(!input.owned_item_id || input.documents !== undefined
                ? { documents: input.documents?.length ?? 0 }
                : {}),
            },
          };
        }
        case "life.record_owned_item_event": {
          const input = recordOwnedItemEventInputSchema.parse(command.input),
            item = await database.execute<{ revision: number; ownership_state: string; snapshot: unknown }>(
              sql`select revision,ownership_state,jsonb_build_object('item',to_jsonb(item),'documents',coalesce((select jsonb_agg(to_jsonb(document) order by document.role,document.library_item_id) from owned_item_documents document where document.owned_item_id=item.id),'[]'::jsonb)) snapshot from owned_items item where id=${input.owned_item_id} and subject_id=${subjectId} and revision=${input.expected_revision} for update`,
            );
          if (!item.rowCount) throw conflict("owned item revision changed or does not exist");
          const current = item.rows[0]!;
          if (
            (input.event_kind === "maintenance" || input.event_kind === "repair") &&
            current.ownership_state !== "owned"
          )
            throw conflict("only an owned item can receive maintenance or repair");
          if (input.cost_entry_id) {
            const cost = await database.execute(
              sql`select 1 from money_entries entry join consumption_records record on record.id=entry.record_id where entry.id=${input.cost_entry_id} and entry.subject_id=${subjectId} and entry.entry_type='expense' and record.state='confirmed' for share of entry,record`,
            );
            if (!cost.rowCount) throw conflict("关联费用需要本人已确认的支出");
          }
          if (input.document) {
            const document = await database.execute(
              sql`select 1 from library_items item join library_revisions revision on revision.item_id=item.id where item.id=${input.document.library_item_id} and item.subject_id=${subjectId} and revision.revision=${input.document.library_revision}`,
            );
            if (!document.rowCount)
              throw conflict("event document revision does not exist under this subject");
          }
          const nextState =
              input.event_kind === "return"
                ? "returned"
                : input.event_kind === "dispose"
                  ? "disposed"
                  : input.event_kind === "gift"
                    ? "gifted"
                    : input.event_kind === "lost"
                      ? "lost"
                      : input.event_kind === "restore"
                        ? "owned"
                        : current.ownership_state,
            eventId = nextId("owned_item_event");
          await database.execute(
            sql`insert into owned_item_revisions(owned_item_id,revision,snapshot,reason) values(${input.owned_item_id},${current.revision},${JSON.stringify(current.snapshot)}::jsonb,${`event:${input.event_kind}`})`,
          );
          await database.execute(
            sql`insert into owned_item_events(id,owned_item_id,subject_id,event_kind,occurred_on,note,cost_entry_id,document_library_item_id,document_library_revision) values(${eventId},${input.owned_item_id},${subjectId},${input.event_kind},${input.occurred_on},${input.note},${input.cost_entry_id ?? null},${input.document?.library_item_id ?? null},${input.document?.library_revision ?? null})`,
          );
          const updated = await database.execute<{ revision: number }>(
            sql`update owned_items set ownership_state=${nextState},revision=revision+1,updated_at=now() where id=${input.owned_item_id} returning revision`,
          );
          return {
            resources: [
              { type: "owned_item_event", id: eventId, revision: 1 },
              { type: "owned_item", id: input.owned_item_id, revision: updated.rows[0]!.revision },
            ],
            actualValues: {
              owned_item_id: input.owned_item_id,
              event_id: eventId,
              event_kind: input.event_kind,
              ownership_state: nextState,
              revision: updated.rows[0]!.revision,
            },
          };
        }
        case "life.generate_review":
          return generateReview(database, { subjectId, command, nextId });
        case "life.save_project": {
          const input = saveLifeProjectInputSchema.parse(command.input);
          for (const ref of input.links) {
            let found;
            if (ref.kind === "trip")
              found = await database.execute(
                sql`select 1 from trips trip where trip.id=${ref.id} and trip.revision=${ref.revision} and (trip.subject_id=${subjectId} or exists(select 1 from trip_members member where member.trip_id=trip.id and member.subject_id=${subjectId}))`,
              );
            else if (ref.kind === "health_plan")
              found = await database.execute(
                sql`select 1 from (select id,subject_id,revision from health_goals union all select id,subject_id,revision from health_habit_definitions union all select id,subject_id,revision from workout_plans) plan where id=${ref.id} and subject_id=${subjectId} and revision=${ref.revision}`,
              );
            else if (ref.kind === "recurring_plan")
              found = await database.execute(
                sql`select 1 from recurring_plans where id=${ref.id} and subject_id=${subjectId} and revision=${ref.revision}`,
              );
            else if (ref.kind === "owned_item")
              found = await database.execute(
                sql`select 1 from owned_items where id=${ref.id} and subject_id=${subjectId} and revision=${ref.revision}`,
              );
            else if (ref.kind === "library_item")
              found = await database.execute(
                sql`select 1 from library_items item join library_revisions revision on revision.item_id=item.id where item.id=${ref.id} and item.subject_id=${subjectId} and revision.revision=${ref.revision}`,
              );
            else if (ref.kind === "money_entry")
              found = await database.execute(
                sql`select 1 from money_entries entry join consumption_records record on record.id=entry.record_id where entry.id=${ref.id} and entry.subject_id=${subjectId} and entry.revision=${ref.revision} and record.state='confirmed'`,
              );
            else if (ref.kind === "meal")
              found = await database.execute(
                sql`select 1 from meals where id=${ref.id} and subject_id=${subjectId} and revision=${ref.revision} and state='active'`,
              );
            else
              found = await database.execute(
                sql`select 1 from recipes where id=${ref.id} and subject_id=${subjectId} and revision=${ref.revision} and state='active'`,
              );
            if (!found.rowCount)
              throw conflict(`project reference ${ref.kind}:${ref.id}@${ref.revision} is unavailable`);
          }
          const id = input.project_id ?? nextId("life_project");
          let revision = 1;
          if (input.project_id) {
            const current = await database.execute<{ revision: number; snapshot: unknown }>(
              sql`select project.revision,jsonb_build_object('project',to_jsonb(project),'milestones',coalesce((select jsonb_agg(to_jsonb(milestone) order by milestone.position) from life_project_milestones milestone where milestone.project_id=project.id),'[]'::jsonb),'links',coalesce((select jsonb_agg(to_jsonb(link) order by link.ref_kind,link.ref_id,link.role) from life_project_links link where link.project_id=project.id),'[]'::jsonb)) snapshot from life_projects project where project.id=${id} and project.subject_id=${subjectId} and project.revision=${input.expected_revision!} for update`,
            );
            if (!current.rowCount) throw conflict("life project revision changed or does not exist");
            await database.execute(
              sql`insert into life_project_revisions(project_id,revision,snapshot,reason) values(${id},${current.rows[0]!.revision},${JSON.stringify(current.rows[0]!.snapshot)}::jsonb,${input.reason!})`,
            );
            const updated = await database.execute<{ revision: number }>(
              sql`update life_projects set title=${input.title},goal=${input.goal},starts_on=${input.starts_on ?? null}::date,ends_on=${input.ends_on ?? null}::date,state=${input.state},revision=revision+1,updated_at=now() where id=${id} returning revision`,
            );
            revision = updated.rows[0]!.revision;
            await database.execute(sql`delete from life_project_milestones where project_id=${id}`);
            if (!input.preserve_links)
              await database.execute(sql`delete from life_project_links where project_id=${id}`);
          } else
            await database.execute(
              sql`insert into life_projects(id,subject_id,title,goal,starts_on,ends_on,state) values(${id},${subjectId},${input.title},${input.goal},${input.starts_on ?? null}::date,${input.ends_on ?? null}::date,${input.state})`,
            );
          for (const [position, milestone] of input.milestones.entries())
            await database.execute(
              sql`insert into life_project_milestones(id,project_id,title,due_on,state,position) values(${milestone.id ?? nextId("project_milestone")},${id},${milestone.title},${milestone.due_on ?? null}::date,${milestone.state},${position})`,
            );
          for (const ref of input.links)
            await database.execute(
              sql`insert into life_project_links(project_id,ref_kind,ref_id,ref_revision,role) values(${id},${ref.kind},${ref.id},${ref.revision},${ref.role})`,
            );
          return {
            resources: [{ type: "life_project", id, revision }],
            actualValues: {
              project_id: id,
              revision,
              state: input.state,
              milestones: input.milestones.length,
              ...(input.preserve_links ? { links_preserved: true } : { links: input.links.length }),
            },
          };
        }
        case "life.save_action_item": {
          const input = saveActionItemInputSchema.parse(command.input),
            project = await database.execute(
              sql`select 1 from life_projects where id=${input.project_id} and subject_id=${subjectId}`,
            );
          if (!project.rowCount) throw conflict("life project does not exist under this subject");
          if (input.recurring_occurrence_id) {
            const occurrence = await database.execute(
              sql`select 1 from recurring_occurrences occurrence join recurring_plans plan on plan.id=occurrence.plan_id where occurrence.id=${input.recurring_occurrence_id} and plan.subject_id=${subjectId}`,
            );
            if (!occurrence.rowCount)
              throw conflict("recurring occurrence does not exist under this subject");
          }
          if (input.health_habit_id) {
            const habit = await database.execute(
              sql`select 1 from health_habit_definitions where id=${input.health_habit_id} and subject_id=${subjectId}`,
            );
            if (!habit.rowCount) throw conflict("health habit does not exist under this subject");
          }
          const id = input.action_item_id ?? nextId("action_item");
          let revision = 1;
          if (input.action_item_id) {
            const updated = await database.execute<{ revision: number }>(
              sql`update action_items set project_id=${input.project_id},title=${input.title},due_on=${input.due_on ?? null}::date,scheduled_at=${input.scheduled_at === undefined ? sql`case when due_on is distinct from ${input.due_on ?? null}::date then null else scheduled_at end` : sql`${input.scheduled_at}::timestamptz`},scheduled_time_zone=${input.scheduled_time_zone === undefined ? sql`case when due_on is distinct from ${input.due_on ?? null}::date then null else scheduled_time_zone end` : sql`${input.scheduled_time_zone}`},state=${input.state},recurring_occurrence_id=${input.preserve_sources ? sql`recurring_occurrence_id` : (input.recurring_occurrence_id ?? null)},health_habit_id=${input.preserve_sources ? sql`health_habit_id` : (input.health_habit_id ?? null)},revision=revision+1,updated_at=now() where id=${id} and subject_id=${subjectId} and revision=${input.expected_revision!} returning revision`,
            );
            if (!updated.rowCount) throw conflict("action item revision changed or does not exist");
            revision = updated.rows[0]!.revision;
          } else
            await database.execute(
              sql`insert into action_items(id,project_id,subject_id,title,due_on,scheduled_at,scheduled_time_zone,state,recurring_occurrence_id,health_habit_id) values(${id},${input.project_id},${subjectId},${input.title},${input.due_on ?? null}::date,${input.scheduled_at ?? null}::timestamptz,${input.scheduled_time_zone ?? null},${input.state},${input.recurring_occurrence_id ?? null},${input.health_habit_id ?? null})`,
            );
          return {
            resources: [{ type: "action_item", id, revision }],
            actualValues: { action_item_id: id, project_id: input.project_id, state: input.state, revision },
          };
        }
        case "life.save_meal_plan": {
          const input = saveMealPlanInputSchema.parse(command.input),
            prepared: Array<{ input: (typeof input.entries)[number]; snapshot: unknown }> = [];
          for (const entry of input.entries) {
            let snapshot: null | Record<string, unknown> = null;
            if (entry.recipe_id) {
              const recipe = await database.execute<{
                id: string;
                title: string;
                servings: string;
                revision: number;
                state: string;
              }>(
                sql`select id,title,servings::text,revision,state from recipes where id=${entry.recipe_id} and subject_id=${subjectId} and revision=${entry.recipe_revision!}`,
              );
              if (!recipe.rowCount || recipe.rows[0]!.state !== "active")
                throw conflict(
                  "meal plan recipe revision is missing, archived, or belongs to another subject",
                );
              const items = await database.execute<{ snapshot: Record<string, unknown> }>(
                  sql`select snapshot from recipe_items where recipe_id=${entry.recipe_id} order by position`,
                ),
                planned = [];
              for (const row of items.rows) {
                const item = intakeItemInputSchema.parse(row.snapshot);
                let plannedQuantity = item.quantity;
                if (item.quantity) {
                  const scaled = await database.execute<{ value: string }>(
                    sql`select nullif(round(${item.quantity}::numeric*${entry.servings}::numeric/${recipe.rows[0]!.servings}::numeric,6),0)::text value`,
                  );
                  plannedQuantity = trimNumeric(scaled.rows[0]!.value) ?? undefined;
                }
                planned.push({ ...item, ...(plannedQuantity ? { planned_quantity: plannedQuantity } : {}) });
              }
              snapshot = {
                recipe: {
                  id: recipe.rows[0]!.id,
                  title: recipe.rows[0]!.title,
                  revision: recipe.rows[0]!.revision,
                  servings: trimNumeric(recipe.rows[0]!.servings),
                },
                items: planned,
              };
            }
            prepared.push({ input: entry, snapshot });
          }
          const id = input.meal_plan_id ?? nextId("meal_plan");
          let revision = 1;
          if (input.meal_plan_id) {
            const current = await database.execute<{ revision: number; snapshot: unknown }>(
              sql`select plan.revision,jsonb_build_object('plan',to_jsonb(plan),'entries',coalesce((select jsonb_agg(to_jsonb(entry) order by entry.plan_date,entry.position) from meal_plan_entries entry where entry.meal_plan_id=plan.id),'[]'::jsonb)) snapshot from meal_plans plan where plan.id=${id} and plan.subject_id=${subjectId} and plan.revision=${input.expected_revision!} for update`,
            );
            if (!current.rowCount) throw conflict("meal plan revision changed or does not exist");
            await database.execute(
              sql`insert into meal_plan_revisions(meal_plan_id,revision,snapshot,reason) values(${id},${current.rows[0]!.revision},${JSON.stringify(current.rows[0]!.snapshot)}::jsonb,${input.reason!})`,
            );
            const updated = await database.execute<{ revision: number }>(
              sql`update meal_plans set title=${input.title},starts_on=${input.starts_on},ends_on=${input.ends_on},time_zone=${input.time_zone},state=${input.state},revision=revision+1,updated_at=now() where id=${id} returning revision`,
            );
            revision = updated.rows[0]!.revision;
            await database.execute(sql`delete from meal_plan_entries where meal_plan_id=${id}`);
          } else
            await database.execute(
              sql`insert into meal_plans(id,subject_id,title,starts_on,ends_on,time_zone,state) values(${id},${subjectId},${input.title},${input.starts_on},${input.ends_on},${input.time_zone},${input.state})`,
            );
          for (const [position, value] of prepared.entries())
            await database.execute(
              sql`insert into meal_plan_entries(id,meal_plan_id,plan_date,meal_type,title,servings,recipe_id,recipe_revision,recipe_snapshot,position) values(${nextId("meal_plan_entry")},${id},${value.input.plan_date},${value.input.meal_type},${value.input.title},${value.input.servings},${value.input.recipe_id ?? null},${value.input.recipe_revision ?? null},${value.snapshot ? JSON.stringify(value.snapshot) : null}::jsonb,${position})`,
            );
          return {
            resources: [{ type: "meal_plan", id, revision }],
            actualValues: { meal_plan_id: id, revision, state: input.state, entries: prepared.length },
          };
        }
        case "life.recipe_stock":
          return writeRecipeStock(database, { subjectId, command, nextId });
        case "life.set_food_stock": {
          const input = setFoodStockInputSchema.parse(command.input);
          const origin = input.shopping_item_id ? { shopping_item_id: input.shopping_item_id } : {};
          if (input.shopping_item_id) {
            const source = await database.execute<{
              state: string;
              revision: number;
              purchase_item_id: string | null;
              list_state: string;
            }>(sql`
              select item.state,item.revision,item.purchase_item_id,list.state list_state
              from shopping_lists list join shopping_list_items item on item.shopping_list_id=list.id
              where list.subject_id=${subjectId} and item.id=${input.shopping_item_id} for update of item`);
            checkShoppingStockSource(
              source.rows[0],
              input.expected_shopping_item_revision!,
              input.purchase_item_id,
            );
          }
          if (input.purchase_item_id) {
            const source = await database.execute(sql`select 1 from purchase_items item
              join purchases purchase on purchase.id=item.purchase_id join consumption_records record on record.id=purchase.record_id
              where item.id=${input.purchase_item_id} and purchase.subject_id=${subjectId} and record.state='confirmed'
              and item.detail_role<>'folded_summary' for update of item`);
            if (!source.rowCount)
              throw conflict("purchase item does not exist under this subject or its purchase is not active");
          }
          if (input.shopping_item_id || input.purchase_item_id) {
            const existing = (
              await database.execute<{ id: string; revision: number; quantity: string; unit: string }>(sql`
              select id,revision,quantity::text,unit from food_stock_lots where subject_id=${subjectId}
                and (shopping_item_id=${input.shopping_item_id ?? null} or purchase_item_id=${input.purchase_item_id ?? null})
              order by (shopping_item_id=${input.shopping_item_id ?? null}) desc nulls last limit 1`)
            ).rows[0];
            if (existing)
              return {
                resources: [{ type: "food_stock_lot", id: existing.id, revision: existing.revision }],
                actualValues: {
                  ...origin,
                  lot_id: existing.id,
                  revision: existing.revision,
                  quantity: trimNumeric(existing.quantity),
                  unit: existing.unit,
                  reused: true,
                },
              };
          }
          const id = input.lot_id ?? nextId("food_stock_lot");
          let revision = 1;
          if (input.lot_id) {
            const current = (
              await database.execute<{ revision: number; snapshot: unknown }>(sql`
              select revision,to_jsonb(lot) snapshot from food_stock_lots lot
              where id=${id} and subject_id=${subjectId} and revision=${input.expected_revision!} for update`)
            ).rows[0];
            if (!current) throw conflict("stock lot revision changed or does not exist");
            if ((current.snapshot as { unit: string }).unit !== input.unit)
              await assertNoLinkedConsumption(database, subjectId, sql`u.stock_lot_id=${id}`);
            await database.execute(sql`insert into food_stock_lot_revisions(lot_id,revision,snapshot)
              values(${id},${current.revision},${JSON.stringify(current.snapshot)}::jsonb)`);
            const updated = await database.execute<{ revision: number }>(sql`update food_stock_lots set
              name=${input.name},quantity=${input.quantity}::numeric,unit=${input.unit},expires_on=${input.expires_on ?? null}::date,
              note=${input.note ?? null},revision=revision+1,updated_at=now()
              where id=${id} and subject_id=${subjectId} and revision=${input.expected_revision!} returning revision`);
            if (!updated.rowCount) throw conflict("stock lot revision changed or does not exist");
            revision = updated.rows[0]!.revision;
          } else
            await database.execute(sql`insert into food_stock_lots(id,subject_id,name,quantity,unit,expires_on,note,purchase_item_id,shopping_item_id)
            values(${id},${subjectId},${input.name},${input.quantity}::numeric,${input.unit},${input.expires_on ?? null}::date,${input.note ?? null},${input.purchase_item_id ?? null},${input.shopping_item_id ?? null})`);
          return {
            resources: [{ type: "food_stock_lot", id, revision }],
            actualValues: { ...origin, lot_id: id, revision, quantity: input.quantity, unit: input.unit },
          };
        }
        case "life.build_shopping_list": {
          const input = buildShoppingListInputSchema.parse(command.input),
            plan = await database.execute<{ revision: number; ends_on: string }>(
              sql`select revision,ends_on::text from meal_plans where id=${input.meal_plan_id} and subject_id=${subjectId} and revision=${input.expected_meal_plan_revision} and state in('draft','active') for share`,
            );
          if (!plan.rowCount) throw conflict("meal plan revision changed, is unavailable, or is terminal");
          const entries = await database.execute<{
              id: string;
              recipe_snapshot: { items?: Array<Record<string, unknown>> } | null;
            }>(
              sql`select id,recipe_snapshot from meal_plan_entries where meal_plan_id=${input.meal_plan_id} order by plan_date,position`,
            ),
            rawRows: Array<{ name: string; quantity?: string; unit?: string; sourceIds: string[] }> = [];
          for (const entry of entries.rows)
            for (const raw of entry.recipe_snapshot?.items ?? []) {
              const name = typeof raw.name === "string" ? raw.name : "",
                quantity = typeof raw.planned_quantity === "string" ? raw.planned_quantity : undefined,
                unit = typeof raw.unit === "string" ? raw.unit : undefined;
              if (name)
                rawRows.push({
                  name,
                  ...(quantity && unit ? { quantity, unit } : {}),
                  sourceIds: [entry.id],
                });
            }
          for (const extra of input.extras)
            rawRows.push({
              name: extra.name,
              ...(extra.quantity && extra.unit ? { quantity: extra.quantity, unit: extra.unit } : {}),
              sourceIds: [],
            });
          const grouped = new Map<
            string,
            { name: string; quantity?: string; unit?: string; sourceIds: string[] }
          >();
          for (const row of rawRows) {
            const key = `${row.name.trim().toLowerCase()}\u0000${row.unit ?? ""}\u0000${row.quantity === undefined ? "unquantified" : "quantity"}`,
              current = grouped.get(key);
            if (!current) {
              grouped.set(key, { ...row, sourceIds: [...row.sourceIds] });
              continue;
            }
            current.sourceIds = [...new Set([...current.sourceIds, ...row.sourceIds])];
            if (current.quantity && row.quantity) {
              const sum = await database.execute<{ value: string }>(
                sql`select (${current.quantity}::numeric+${row.quantity}::numeric)::text value`,
              );
              current.quantity = trimNumeric(sum.rows[0]!.value) ?? "0";
            }
          }
          const rows = input.shortfall_on
            ? await subtractStock(database, subjectId, input.shortfall_on, [...grouped.values()])
            : [...grouped.values()];
          if (!rows.length)
            throw conflict(
              input.shortfall_on
                ? "现有库存已满足餐单，无需采购"
                : "meal plan has no quantifiable ingredients and no extras",
            );
          const id = nextId("shopping_list");
          await database.execute(sql`insert into shopping_lists(
            id,subject_id,meal_plan_id,meal_plan_revision,title,state,required_on,shortfall_on)
            values(${id},${subjectId},${input.meal_plan_id},${input.expected_meal_plan_revision},${input.title},'open',
              ${input.shortfall_on ? null : plan.rows[0]!.ends_on}::date,${input.shortfall_on ?? null}::date)`);
          const resources: Array<{ type: "shopping_list_item"; id: string; revision: number }> = [];
          for (const row of rows) {
            const itemId = nextId("shopping_item");
            resources.push({ type: "shopping_list_item", id: itemId, revision: 1 });
            await database.execute(
              sql`insert into shopping_list_items(id,shopping_list_id,name,quantity,unit,source_entry_ids,state) values(${itemId},${id},${row.name},${row.quantity ?? null}::numeric,${row.unit ?? null},${JSON.stringify(row.sourceIds)}::jsonb,'needed')`,
            );
          }
          return {
            resources: [{ type: "shopping_list", id, revision: 1 }, ...resources],
            actualValues: {
              shopping_list_id: id,
              meal_plan_id: input.meal_plan_id,
              meal_plan_revision: input.expected_meal_plan_revision,
              items: rows.length,
              state: "open",
            },
          };
        }
        case "life.update_shopping_item": {
          const input = updateShoppingItemInputSchema.parse(command.input);
          // Every item transition serializes on its list before mutating children or reading remaining items.
          const parent = await database.execute(
            sql`select list.id from shopping_lists list join shopping_list_items item on item.shopping_list_id=list.id where item.id=${input.shopping_item_id} and list.subject_id=${subjectId} for update of list`,
          );
          if (!parent.rowCount) throw conflict("shopping item does not exist under this subject");
          if (input.purchase_item_id) {
            const purchase = await database.execute(
              sql`select 1 from purchase_items item join purchases purchase on purchase.id=item.purchase_id join consumption_records record on record.id=purchase.record_id where item.id=${input.purchase_item_id} and purchase.subject_id=${subjectId} and record.state='confirmed'`,
            );
            if (!purchase.rowCount)
              throw conflict("shopping purchase item does not exist under this subject or is not active");
          }
          const saved = await database.execute<{ shopping_list_id: string; revision: number }>(
            sql`update shopping_list_items item set state=${input.state},purchase_item_id=${input.purchase_item_id ?? null},revision=item.revision+1 from shopping_lists list where item.id=${input.shopping_item_id} and item.shopping_list_id=list.id and list.subject_id=${subjectId} and item.revision=${input.expected_revision} returning item.shopping_list_id,item.revision`,
          );
          if (!saved.rowCount) throw conflict("shopping item revision changed or does not exist");
          const listId = saved.rows[0]!.shopping_list_id,
            remaining = await database.execute<{ count: number }>(
              sql`select count(*)::int count from shopping_list_items where shopping_list_id=${listId} and state='needed'`,
            );
          const listState = (remaining.rows[0]?.count ?? 0) === 0 ? "completed" : "open",
            list = await database.execute<{ revision: number }>(
              sql`update shopping_lists set state=${listState},revision=revision+1,updated_at=now() where id=${listId} returning revision`,
            );
          return {
            resources: [
              { type: "shopping_list_item", id: input.shopping_item_id, revision: saved.rows[0]!.revision },
              { type: "shopping_list", id: listId, revision: list.rows[0]!.revision },
            ],
            actualValues: {
              shopping_item_id: input.shopping_item_id,
              shopping_list_id: listId,
              state: input.state,
              list_state: listState,
              revision: saved.rows[0]!.revision,
              list_revision: list.rows[0]!.revision,
            },
          };
        }
        case "money.record_foreign_entry": {
          const input = recordForeignEntryInputSchema.parse(command.input);
          const conversion = input.conversion;
          const check = await database.execute<{ valid: boolean; allocated: boolean }>(sql`
            select coalesce(abs(${conversion?.base_amount ?? null}::numeric-${input.amount}::numeric*${conversion?.rate ?? null}::numeric)<=0.000001::numeric,true) valid,
              coalesce((select sum(value::numeric) from jsonb_array_elements_text(${JSON.stringify(input.allocations.map((item) => item.original_amount))}::jsonb) value),0)<=${input.amount}::numeric allocated`);
          if (!check.rows[0]?.valid)
            throw invalidInput("base_amount does not match amount × rate within six decimals", [
              "conversion.base_amount",
            ]);
          if (!check.rows[0]?.allocated)
            throw invalidInput("shared allocations exceed the original amount", ["allocations"]);
          if (input.trip_id) {
            const trip = await database.execute(
              sql`select 1 from trips trip where trip.id=${input.trip_id} and (trip.subject_id=${subjectId} or exists(select 1 from trip_members member where member.trip_id=trip.id and member.subject_id=${subjectId}))`,
            );
            if (!trip.rowCount)
              throw conflict("foreign entry trip does not exist or is not visible to this subject");
          }
          const sourceId = await sourceFor(input.source);
          const recordId = await recordFor({
            kind: "money_only",
            occurredOn: input.occurred_on,
            occurredAt: input.occurred_at,
            timeZone: input.time_zone,
            note: input.note,
          });
          const moneyId = nextId("money"),
            fxId = conversion ? nextId("money_fx") : undefined;
          await database.insert(schema.moneyEntries).values({
            id: moneyId,
            recordId,
            subjectId,
            entryType: input.entry_type,
            amount: input.amount,
            currency: input.currency,
            occurredOn: input.occurred_on,
            occurredAt: input.occurred_at ? new Date(input.occurred_at) : undefined,
            timeZone: input.time_zone,
            counterparty: input.counterparty,
            category: input.category,
            paymentMethod: input.payment_method,
            note: input.note,
            sourceScale: input.source_scale,
            sourceId,
          });
          if (conversion && fxId)
            await database.execute(sql`
            insert into money_fx_snapshots(id,subject_id,money_entry_id,original_amount,original_currency,base_amount,base_currency,rate,quote_convention,quoted_at,source_kind,source_ref)
            values(${fxId},${subjectId},${moneyId},${input.amount},${input.currency},${conversion.base_amount},${conversion.base_currency},${conversion.rate},'base_per_original',${new Date(conversion.quoted_at)},${conversion.source_kind},${conversion.source_ref ?? null})`);
          if (input.trip_id)
            await database.execute(
              sql`insert into trip_money_links(trip_id,money_entry_id,subject_id) values(${input.trip_id},${moneyId},${subjectId})`,
            );
          const allocations = [];
          for (const value of input.allocations) {
            const id = nextId("shared_expense");
            allocations.push({ type: "shared_expense_allocation" as const, id, revision: 1 });
            await database.execute(sql`insert into shared_expense_allocations(id,money_entry_id,subject_id,participant_label,original_amount,state,settled_on)
              values(${id},${moneyId},${subjectId},${value.participant_label},${value.original_amount},${value.state},${value.settled_on ?? null}::date)`);
          }
          return {
            resources: [
              { type: "consumption_record", id: recordId, revision: 1 },
              { type: "money_entry", id: moneyId, revision: 1 },
              ...(fxId ? [{ type: "money_fx_snapshot" as const, id: fxId, revision: 1 }] : []),
              ...allocations,
            ],
            actualValues: {
              record_id: recordId,
              money_entry_id: moneyId,
              amount: input.amount,
              currency: input.currency,
              source_scale: input.source_scale,
              ...(conversion && fxId
                ? {
                    fx_snapshot_id: fxId,
                    base_amount: conversion.base_amount,
                    base_currency: conversion.base_currency,
                  }
                : {}),
              allocations: allocations.length,
            },
          };
        }
        case "money.settle_foreign_entry": {
          const input = settleForeignEntryInputSchema.parse(command.input);
          const parent = await database.execute(sql`
            select record.id from money_entries entry join consumption_records record on record.id=entry.record_id
            where entry.id=${input.money_entry_id} and entry.subject_id=${subjectId} for update of record`);
          if (!parent.rowCount) throw conflict("foreign entry does not exist");
          const result = await database.execute<{ revision: number; occurred_on: string }>(sql`
            select entry.revision,entry.occurred_on::text
            from money_entries entry join consumption_records record on record.id=entry.record_id
            where entry.id=${input.money_entry_id} and entry.subject_id=${subjectId}
              and entry.currency<>'CNY' and record.state='confirmed'`);
          const current = result.rows[0];
          if (!current || current.revision !== input.expected_revision)
            throw conflict("foreign entry is missing, is not confirmed, or its revision changed");
          if (input.settled_on < current.occurred_on)
            throw invalidInput("settlement cannot precede the original transaction", ["settled_on"]);
          const id = nextId("money_fx_settlement");
          const inserted = await database.execute(sql`
            insert into money_fx_settlements(id,subject_id,money_entry_id,amount,settled_on,source_ref)
            values(${id},${subjectId},${input.money_entry_id},${input.amount},${input.settled_on}::date,${input.source_ref ?? null})
            on conflict (money_entry_id) do nothing`);
          if (!inserted.rowCount) throw conflict("foreign entry already has a settlement");
          return {
            resources: [{ type: "money_fx_settlement", id, revision: 1 }],
            actualValues: {
              settlement_id: id,
              money_entry_id: input.money_entry_id,
              amount: input.amount,
              currency: "CNY",
              settled_on: input.settled_on,
            },
          };
        }
        case "money.update_shared_allocation": {
          const input = updateSharedExpenseAllocationInputSchema.parse(command.input);
          const parent = await database.execute(
            sql`select record.id from shared_expense_allocations allocation join money_entries entry on entry.id=allocation.money_entry_id join consumption_records record on record.id=entry.record_id where allocation.id=${input.allocation_id} and allocation.subject_id=${subjectId} and record.state='confirmed' for update of record`,
          );
          if (!parent.rowCount) throw conflict("allocation entry is not confirmed or does not exist");
          const saved = await database.execute<{ revision: number }>(
            sql`update shared_expense_allocations set state=${input.state},settled_on=${input.settled_on ?? null}::date,revision=revision+1,updated_at=now() where id=${input.allocation_id} and subject_id=${subjectId} and revision=${input.expected_revision} returning revision`,
          );
          if (!saved.rowCount) throw conflict("shared expense allocation revision changed or does not exist");
          return {
            resources: [
              {
                type: "shared_expense_allocation",
                id: input.allocation_id,
                revision: saved.rows[0]!.revision,
              },
            ],
            actualValues: {
              allocation_id: input.allocation_id,
              state: input.state,
              settled_on: input.settled_on ?? null,
              revision: saved.rows[0]!.revision,
            },
          };
        }
        default:
          throw new Error(`Unsupported domain capability ${command.capability}`);
      }
    },
    async listDomain(subjectId, domain, options) {
      const asOf =
        options.asOf ??
        (
          await database.execute<{ as_of: string }>(
            sql`select to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as as_of`,
          )
        ).rows[0]!.as_of;
      const pattern = literalPattern(options.query ?? ""),
        before = options.before
          ? sql`and (page_at,kind,id)<(${options.before.at}::timestamptz,${options.before.kind},${options.before.id})`
          : sql``;
      const finish = (
        rows: { kind: string; id: string; page_at: string; value: Record<string, unknown> }[],
      ) => ({
        items: rows.slice(0, options.limit).map(domainRecordSummary),
        hasMore: rows.length > options.limit,
        asOf,
      });
      if (domain === "money") {
        const occurrenceOrder = options.orderByOccurrence === true;
        const moneyBefore =
          occurrenceOrder && options.before?.on
            ? sql`and (occurred_on,page_at,kind,id)<(${options.before.on}::date,${options.before.at}::timestamptz,${options.before.kind},${options.before.id})`
            : before;
        const ordering = occurrenceOrder
          ? sql`occurred_on desc,page_at desc,kind desc,id desc`
          : sql`page_at desc,kind desc,id desc`;
        // The finite minimum sorts date-only facts after timed facts on the same day.
        const entryOrder = occurrenceOrder
          ? sql`coalesce(entry.occurred_at,'0001-01-01 00:00:00+00'::timestamptz)`
          : sql`record.created_at`;
        const purchaseOrder = occurrenceOrder
          ? sql`coalesce(purchase.occurred_at,'0001-01-01 00:00:00+00'::timestamptz)`
          : sql`record.created_at`;
        const result = await database.execute<{
          kind: string;
          id: string;
          page_at: string;
          value: Record<string, unknown>;
        }>(sql`
          select kind,id,to_char(page_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') page_at,value
          from (
            select 'money_entry'::text kind,entry.id,record.created_at,entry.occurred_on,${entryOrder} page_at,
              record.state,entry.currency,entry.entry_type,entry.category,
              to_jsonb(entry)||jsonb_build_object('title',${moneyTitle(options.includePurchase ?? false)},'amount',entry.amount::text,'record_id',record.id,'state',record.state,'revision',record.revision) value
            from money_entries entry join consumption_records record on record.id=entry.record_id where entry.subject_id=${subjectId}
            union all
            select 'purchase'::text kind,purchase.id,record.created_at,purchase.occurred_on,${purchaseOrder},
              record.state,purchase.currency,null::text,purchase.category,
              to_jsonb(purchase)||jsonb_build_object('title',coalesce(purchase.merchant,'购买记录'),'amount',null,'record_id',record.id,'state',record.state,'revision',record.revision)
            from purchases purchase join consumption_records record on record.id=purchase.record_id
            where purchase.subject_id=${subjectId} and ${options.includePurchase ?? false} and not exists(select 1 from money_entries entry where entry.record_id=record.id)
          ) page where created_at<=${asOf}::timestamptz ${moneyBefore}
          ${moneyDateFilter(sql`occurred_on`, options.period, options.on)}
          ${options.period ? sql`and state='confirmed'` : sql``}
          ${options.currency ? sql`and currency=${options.currency}` : sql``}
          ${options.entryType ? sql`and entry_type=${options.entryType}` : sql``}
          ${options.on ? sql`and kind='money_entry'` : sql``}
          ${options.category === undefined ? sql`` : sql`and coalesce(category,'')=${options.category}`}
          and (${options.query ?? null}::text is null or lower(value::text) like ${pattern})
          order by ${ordering} limit ${options.limit + 1}`);
        return finish(result.rows);
      }
      if (domain === "health") {
        const result = await database.execute<{
          kind: string;
          id: string;
          page_at: string;
          value: Record<string, unknown>;
        }>(sql`with limited as (select *, 'health:'||(value->>'raw_id')||':'||(value->>'raw_version') page_key from (
        select 'measurement'::text kind,id,created_at page_at,to_jsonb(value.*) value from health_measurements value where subject_id=${subjectId} and effective
        union all select 'observation',id,created_at,to_jsonb(value.*) from health_observations value where subject_id=${subjectId} and effective
        union all select 'daily_wellbeing',id,created_at,to_jsonb(value.*) from health_daily_wellbeing value where subject_id=${subjectId} and effective
        union all select 'sleep_session',id,created_at,to_jsonb(value.*) from health_sleep_sessions value where subject_id=${subjectId} and effective
        union all select 'workout_session',id,created_at,to_jsonb(value.*) from health_workout_sessions value where subject_id=${subjectId} and effective
        union all select 'daily_activity',id,created_at,to_jsonb(value.*) from health_daily_activity value where subject_id=${subjectId} and effective
        union all select 'habit_log',id,created_at,to_jsonb(value.*) from health_habit_logs value where subject_id=${subjectId} and effective
        union all select 'habit_plan',id,created_at,to_jsonb(value.*) from health_habit_definitions value where subject_id=${subjectId}
        union all select 'goal',id,created_at,to_jsonb(value.*) from health_goals value where subject_id=${subjectId}
        union all select 'workout_plan',id,created_at,to_jsonb(value.*) from workout_plans value where subject_id=${subjectId}
      ) page where (${options.id ?? null}::text is null or id=${options.id ?? null})
        ${
          options.itemTypes
            ? sql`and kind in (${sql.join(
                options.itemTypes.map((type) => sql`${type}`),
                sql`,`,
              )})`
            : sql``
        }
        and page_at<=${asOf}::timestamptz ${before} and (${options.query ?? null}::text is null or lower(value::text) like ${pattern} or lower(kind) like ${pattern}) order by page_at desc,kind desc,id desc limit ${options.limit + 1})
        select kind,limited.id,to_char(page_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') page_at,
          value||jsonb_build_object('batch_id',${healthBatchKey()}) value from limited
        left join timeline_upload_members member on member.subject_id=${subjectId} and member.resource_key=page_key
        left join health_raw_records raw on raw.subject_id=${subjectId} and raw.id=value->>'raw_id'
        left join health_source_instances source on source.id=raw.source_instance_id
        order by limited.page_at desc,kind desc,limited.id desc`);
        return finish(result.rows);
      }
      if (domain === "travel") {
        const result = await database.execute<{
          kind: string;
          id: string;
          page_at: string;
          value: Record<string, unknown>;
        }>(sql`with visible_trips as(select trip.* from trips trip where trip.subject_id=${subjectId} or exists(select 1 from trip_members member where member.trip_id=trip.id and member.subject_id=${subjectId})),page as(
        select 'trip'::text kind,trip.id,trip.created_at page_at,to_jsonb(trip) value from visible_trips trip
        union all select 'reservation',reservation.id,reservation.created_at,case when reservation.subject_id=${subjectId} then to_jsonb(reservation) else to_jsonb(reservation)-'fare_entry_id'-'source_id'-'confirmation_code'-'seat'-'note' end from reservations reservation join visible_trips trip on trip.id=reservation.trip_id where reservation.voided_at is null and (reservation.subject_id=${subjectId} or reservation.visibility='shared')
        union all select 'trip_segment',segment.id,segment.created_at,case when segment.subject_id=${subjectId} then to_jsonb(segment) else to_jsonb(segment)-'source_id'-'note' end from trip_segments segment join visible_trips trip on trip.id=segment.trip_id where segment.voided_at is null and (segment.subject_id=${subjectId} or segment.visibility='shared')
        union all select 'visit',visit.id,visit.created_at,case when visit.subject_id=${subjectId} then to_jsonb(visit) else to_jsonb(visit)-'source_id'-'note' end from active_visits visit join visible_trips trip on trip.id=visit.trip_id where visit.subject_id=${subjectId} or visit.visibility='shared'
        union all select 'visit',visit.id,visit.created_at,to_jsonb(visit) from active_visits visit where visit.subject_id=${subjectId} and visit.trip_id is null
        union all select 'day_plan',plan.id,plan.created_at,to_jsonb(plan) from trip_day_plans plan join visible_trips trip on trip.id=plan.trip_id
        union all select 'place',place.id,place.created_at,to_jsonb(place) from places place where place.subject_id=${subjectId}
      ) select kind,id,to_char(page_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') page_at,value from page where page_at<=${asOf}::timestamptz ${before} and (${options.query ?? null}::text is null or lower(value::text) like ${pattern} or lower(kind) like ${pattern}) order by page_at desc,kind desc,id desc limit ${options.limit + 1}`);
        return finish(result.rows);
      }
      const query = options.query ?? "";
      // Only the excerpt is displayed. Avoid transferring full revision bodies, tags and URLs for every row.
      const result = await database.execute<{
        kind: string;
        id: string;
        page_at: string;
        value: Record<string, unknown>;
      }>(sql`
        select 'library_item'::text kind,item.id,to_char(item.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') page_at,
          jsonb_build_object('title',item.title,'item_type',item.item_type,'state',item.state,'created_at',item.created_at,
            'revision',revision.revision,'reading_state',reading.state,'progress',reading.progress,
            'batch_id',(select 'screenshot:'||shot.batch_id from capture_screenshot_sources shot where shot.subject_id=item.subject_id and shot.item_id=item.id),
            'source_kind',source.kind,
            'image_version_id',(select version.id from asset_versions version join assets asset on asset.id=version.asset_id
              where version.id=source.asset_version_id and asset.subject_id=item.subject_id and asset.media_type like 'image/%'),
            'excerpt',${query ? sql`coalesce(hit.excerpt,${hitExcerpt(sql`revision.text`, query)})` : sql`left(revision.text,180)`}) value
        from library_items item join library_revisions revision on revision.item_id=item.id and revision.revision=item.current_revision
        left join sources source on source.id=item.source_id and source.subject_id=item.subject_id
        left join library_reading_states reading on reading.item_id=item.id and reading.subject_id=item.subject_id
          and reading.item_revision=item.current_revision
        ${
          query
            ? sql`left join lateral (
          select ${hitExcerpt(sql`snippet.text`, query)} excerpt from library_snippets snippet
          where snippet.item_id=item.id and snippet.item_revision=item.current_revision and snippet.subject_id=item.subject_id
            and lower(snippet.text) like ${pattern} order by snippet.id limit 1
        ) hit on true`
            : sql``
        }
        where item.state='active' and item.subject_id=${subjectId} and item.created_at<=${asOf}::timestamptz
        ${options.tag ? sql`and revision.tags @> ${JSON.stringify([options.tag])}::jsonb` : sql``}
        ${options.documentFrom ? sql`and revision.document_date>=${options.documentFrom}::date` : sql``}
        ${options.documentTo ? sql`and revision.document_date<=${options.documentTo}::date` : sql``}
        ${
          options.documentKind
            ? sql`and (strpos(item.title,${options.documentKind})>0
          or strpos(revision.category,${options.documentKind})>0 or revision.tags @> ${JSON.stringify([options.documentKind])}::jsonb)`
            : sql``
        }
        ${options.readingStatus ? sql`and coalesce(reading.state,'unread')=${options.readingStatus}` : sql``}
        ${
          options.itemTypes
            ? sql`and item.item_type in (${sql.join(
                options.itemTypes.map((type) => sql`${type}`),
                sql`,`,
              )})`
            : sql``
        }
        ${options.before ? sql`and (item.created_at,'library_item',item.id)<(${options.before.at}::timestamptz,${options.before.kind},${options.before.id})` : sql``}
        ${
          query
            ? sql`and (lower(item.title) like ${pattern} or lower(revision.text) like ${pattern}
          or lower(revision.tags::text) like ${pattern} or hit.excerpt is not null)`
            : sql``
        }
        order by item.created_at desc,item.id desc limit ${options.limit + 1}`);
      return finish(result.rows);
    },
    async captureCompletion(subjectId, name, input, context) {
      return readCaptureCompletion(database, subjectId, name, input, context);
    },
    async assistantHistory(subject, id, thread) {
      type Row = { title: string; text: string | null; updated_at: string };
      if (thread)
        return (
          await database.execute<Row>(sql`select case when m.role='user' then '我的消息' else '生活助手回复' end title,
        m.content text,to_char(m.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') updated_at from messages m
        join threads t on t.id=m.thread_id where t.subject_id=${subject} and t.id=${thread} and m.id=${id} and m.role in ('user','assistant')`)
        ).rows[0];
      return (
        await database.execute<Row>(sql`select title,null::text text,to_char(updated_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') updated_at
        from threads where id=${id} and subject_id=${subject}`)
      ).rows[0];
    },
    captureRecord(subject, kind, id) {
      return readCaptureRecord(database, subject, kind, id);
    },
    async captureWorkspace(subjectId, input, canReadMeals, canReadMoney) {
      return readCaptureWorkspace(database, subjectId, input, canReadMeals, canReadMoney);
    },
    async activitySource(subjectId, id) {
      const result = await database.execute(
        sql`select a.*,direct.id capture_order_id,direct.record_id consumption_record_id,
        coalesce(c.behavior,'unknown') behavior,coalesce(c.life_domain,'unknown') life_domain,coalesce(c.origin,'unknown') classification_origin,coalesce(c.revision,0) classification_revision,c.project_id,p.title project_title,to_char(started_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') started,to_char(ended_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') ended from activity_captures a
        left join lateral (select o.id,o.record_id from capture_orders o join capture_order_sources s on s.order_id=o.id
          where o.subject_id=a.subject_id and s.capture_id=a.id order by (o.record_id is not null) desc,o.id limit 1) direct on true
        left join capture_classifications c on c.capture_id=a.id and c.subject_id=a.subject_id left join life_projects p on p.id=c.project_id and p.subject_id=a.subject_id where a.subject_id=${subjectId} and a.id=${id} and a.deleted_at is null`,
      );
      const r = result.rows[0];
      if (!r) return;
      const order = await readOrderLinkForItem(database, subjectId, r.library_item_id);
      const payment = order ? undefined : (await readPaymentResults(database, subjectId, [id])).get(id);
      const recordId = order
        ? order.ledger?.record_id
        : payment
          ? payment.record_id
          : r.consumption_record_id;
      return {
        payment_result: payment,
        linked_ledger: order
          ? order.ledger
          : recordId
            ? ((
                await database.execute(
                  sql`select cr.id record_id,cr.occurred_on::text,to_jsonb(cr.occurred_at) occurred_at,cr.state,m.payment_method from consumption_records cr left join money_entries m on m.record_id=cr.id and m.subject_id=cr.subject_id where cr.subject_id=${subjectId} and cr.id=${String(recordId)}`,
                )
              ).rows[0] ?? null)
            : null,
        assistant_excluded: Boolean(r.assistant_excluded),
        capture_order_id: order?.orderId ?? r.capture_order_id ?? null,
        related_consumption_record_id: order ? null : await readRelatedPaymentRecord(database, subjectId, r),
        consumption_record_id: recordId ?? null,
        id: r.id,
        device_id: r.device_id,
        source_id: r.source_id,
        kind: r.kind,
        started_at: r.started,
        ended_at: r.ended,
        time_zone: r.time_zone,
        title: r.title,
        library_item_id: r.library_item_id,
        app_package: r.app_package,
        text: r.text,
        latitude: r.latitude,
        longitude: r.longitude,
        accuracy_m: r.accuracy_m,
        behavior: r.behavior,
        life_domain: r.life_domain,
        classification_origin: r.classification_origin,
        classification_revision: Number(r.classification_revision),
        revision: Number(r.revision),
        project_id: r.project_id,
        project_title: r.project_title,
        protected: r.protected,
      };
    },
    async activityMaterial(subjectId, id, includeExcluded = false) {
      const result =
        await database.execute(sql`select a.id,a.library_item_id,a.text,a.app_package,a.payment_context,a.started_at,a.time_zone,
      (select o.record_id from capture_orders o join capture_order_sources s on s.order_id=o.id where o.subject_id=a.subject_id and s.capture_id=a.id and o.record_id is not null and not o.conflict order by o.id limit 1) record_id
      from activity_captures a where a.subject_id=${subjectId} and a.id=${id} and a.deleted_at is null and (${includeExcluded} or not a.assistant_excluded)`);
      const row = result.rows[0];
      const order = await readOrderLinkForItem(database, subjectId, row?.library_item_id);
      return row
        ? {
            payment_result: order ? undefined : (await readPaymentResults(database, subjectId, [id])).get(id),
            id: String(row.id),
            captured_at: new Date(String(row.started_at)).toISOString(),
            time_zone: String(row.time_zone),
            record_id: order
              ? (order.ledger?.record_id ?? null)
              : row.record_id
                ? String(row.record_id)
                : null,
            text: row.text === null ? null : String(row.text),
            app_package: row.app_package === null ? null : String(row.app_package),
            automaticPayment: row.payment_context !== null,
            ...(row.payment_context
              ? { paymentPlatform: String((row.payment_context as { platform: string }).platform) }
              : {}),
          }
        : undefined;
    },
    async activities(subjectId, input, includeExcluded = false) {
      const result = await database.execute(
        sql`with bounds as (select ${input.date}::date::timestamp at time zone ${input.time_zone} lo, (${input.date}::date+1)::timestamp at time zone ${input.time_zone} hi), matched as (select a.* from activity_captures a,bounds b where a.subject_id=${subjectId} and a.deleted_at is null and (${includeExcluded} or not a.assistant_excluded) and a.started_at<b.hi and (a.ended_at>b.lo or (a.kind='screen_text' and a.started_at>=b.lo))), page as (select * from matched where (${input.before_id ?? null}::text is null or (started_at,id)<(select started_at,id from matched where id=${input.before_id ?? null})) order by started_at desc,id desc limit ${input.limit + 1}), ranges as (select range_agg(tstzrange(greatest(started_at,b.lo),least(ended_at,b.hi),'[)')) spans from matched,bounds b where kind='app_usage') select (select coalesce(jsonb_agg(jsonb_build_object('id',id,'device_id',device_id,'source_id',source_id,'kind',kind,'started_at',to_char(started_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'ended_at',to_char(ended_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'time_zone',time_zone,'title',title,'library_item_id',library_item_id,'app_package',app_package,'text',text,'latitude',latitude,'longitude',longitude,'accuracy_m',accuracy_m) order by started_at desc,id desc),'[]'::jsonb) from page) items,(select count(*)::int from matched) total,(select coalesce(sum(extract(epoch from upper(span)-lower(span))),0)::int from ranges,unnest(spans) span) usage_seconds`,
      );
      const row = result.rows[0]!;
      const items = row.items as Array<Record<string, unknown>>;
      const more = items.length > input.limit;
      const selected = items.slice(0, input.limit);
      return activitiesResultSchema.parse({
        items: selected,
        next_before_id: more ? selected.at(-1)!.id : null,
        total: row.total,
        usage_seconds: row.usage_seconds,
        coverage: "captured_intervals_only",
      });
    },
    async healthReleaseHistory(subjectId, input) {
      // Join the exact normalized revision: a pending provider correction must not change a visible fact.
      const result = await database.execute<{
        items: unknown[];
        total_count: number;
        recorded_days: number;
        latest_on: string | null;
        rows_count: number;
      }>(sql`
        with facts as (
          select h.id,h.occurred_on::text,h.time_zone,h.done_count,h.explicit_denial,h.note,h.revision,
            coalesce(source.source_type,'unknown') source_type,
            case when raw.record_type='workout' then revision.payload->>'started_at' end started_at,
            case when raw.record_type='workout' then (revision.payload->>'duration_minutes')::numeric end duration_minutes
          from health_habit_logs h
          join health_raw_records raw on raw.id=h.raw_id and raw.subject_id=h.subject_id
          join health_raw_revisions revision on revision.raw_id=h.raw_id and revision.record_version=h.raw_version
          left join health_source_instances source on source.id=raw.source_instance_id and source.subject_id=h.subject_id
          where h.subject_id=${subjectId} and h.effective and h.habit_key='release'
            and h.occurred_on between ${input.from}::date and ${input.to}::date
        ), page as (select * from facts order by occurred_on desc,started_at desc nulls last,id desc limit ${input.limit})
        select (select coalesce(jsonb_agg(to_jsonb(page) order by occurred_on desc,started_at desc nulls last,id desc),'[]'::jsonb) from page) items,
          coalesce(sum(done_count) filter(where not explicit_denial),0)::int total_count,
          count(distinct occurred_on) filter(where not explicit_denial and done_count>0)::int recorded_days,
          max(occurred_on) filter(where not explicit_denial and done_count>0) latest_on,count(*)::int rows_count from facts`);
      const row = result.rows[0]!;
      return {
        from: input.from,
        to: input.to,
        items: row.items,
        total_count: row.total_count,
        recorded_days: row.recorded_days,
        latest_on: row.latest_on,
        truncated: row.rows_count > input.limit,
        as_of: new Date().toISOString(),
      };
    },
    kitchenDay(subjectId, on, prices) {
      return readKitchenDay(database, subjectId, on, prices);
    },
    stockRecipes(subjectId, input) {
      return stockRecipes(database, subjectId, input);
    },
    purchasePrices(subjectId, input) {
      return readPrices(database, subjectId, input);
    },
    amountEvidence(subjectId, record, library, id) {
      return readAmountEvidence(database, subjectId, record, library, id);
    },
    intervalEvents(subjectId, input, cards, items, occurrenceId) {
      return readIntervals(database, subjectId, input, cards, items, occurrenceId);
    },
    dishPreferences(subjectId, input) {
      return readDishPreferences(database, subjectId, input);
    },
    destinations(subjectId, input) {
      return destinations(database, subjectId, input);
    },
    routeComparison(subjectId, input, effects) {
      return routeComparison(database, subjectId, input, effects);
    },
    eveningSleep(subjectId, input, effects) {
      return eveningSleep(database, subjectId, input, effects);
    },
    librarySavedFilters(subjectId, input, effects) {
      return librarySavedFilters(database, subjectId, input, effects);
    },
    tripDiary(subjectId, input, effects) {
      return tripDiary(database, subjectId, input, effects);
    },
    merchantMenu(subjectId, input, effects) {
      return merchantMenu(database, subjectId, input, effects);
    },
    returnCases(subjectId, input, effects) {
      return returnCases(database, subjectId, input, effects);
    },
    consumptionSources(subjectId, input, effects) {
      return consumptionSources(database, subjectId, input, effects);
    },
    railTicket(subjectId, input, effects) {
      return railTicket(database, subjectId, input, effects);
    },
    containers(subjectId, input, effects) {
      return containers(database, subjectId, input, effects);
    },
    labResults(subjectId, input, effects) {
      return labResults(database, subjectId, input, effects);
    },
    episodes(subjectId, input, effects) {
      return episodes(database, subjectId, input, effects);
    },
    clips(subjectId, input, effects) {
      return clips(database, subjectId, input, effects);
    },
    offlineDay(subjectId, input, effects) {
      return offlineDay(database, subjectId, input, effects);
    },
    reconcileExpenses(subjectId, input, effects) {
      return reconcileExpenses(database, subjectId, input, effects);
    },
    tripConnections(subjectId, tripId) {
      return readTripConnections(database, subjectId, tripId);
    },
    morningWindow(subjectId, to, timeZone) {
      return readMorningWindow(database, subjectId, to, timeZone);
    },
    async exerciseHistory(subjectId, exercise) {
      const result = await database.execute(sql`
        select session.id as record_id, session.occurred_on::text, item->'sets' as sets
        from health_workout_sessions session
        cross join lateral jsonb_array_elements(
          case when jsonb_typeof(session.detail->'strength_session'->'exercises') = 'array'
               then session.detail->'strength_session'->'exercises' else '[]'::jsonb end
        ) as item
        where session.subject_id = ${subjectId} and session.effective
          and session.session_type = 'strength_training' and session.detail->'strength_session'->>'version' = '1'
          and item->'exercise'->>'id' = ${exercise.id}
          and item->'exercise'->>'unit' = ${exercise.unit}
          and item->'exercise'->>'equipment' = ${exercise.equipment}
          ${
            exercise.before_session_id
              ? sql`and exists(select 1 from health_workout_sessions anchor
            where anchor.subject_id=${subjectId} and anchor.id=${exercise.before_session_id} and anchor.effective
              and (session.occurred_on,session.created_at,session.id)<(anchor.occurred_on,anchor.created_at,anchor.id))`
              : sql``
          }
        order by session.occurred_on desc, session.created_at desc, session.id desc
        limit 3`);
      return { sessions: result.rows };
    },
    async workoutProgressionPlans(subjectId, planId) {
      const plans = await database.execute<{ id: string; title: string; revision: number }>(
        sql`select id,title,revision from workout_plans where subject_id=${subjectId} and (${planId ?? null}::text is null and state='active' or id=${planId ?? null}) order by created_at desc,id desc limit 20`,
      );
      const ids = plans.rows.map((plan) => plan.id);
      if (!ids.length) return [];
      const rows = await database.execute<
        Record<string, unknown> & import("@shadow/kernel").WorkoutProgressionSession & { plan_id: string }
      >(
        sql`select id,plan_id,occurred_on::text,session_type,duration_minutes,rpe,revision from (select session.*,row_number() over(partition by plan_id order by occurred_on desc,created_at desc,id desc) rank from health_workout_sessions session where subject_id=${subjectId} and effective and plan_id in (${sql.join(
          ids.map((id) => sql`${id}`),
          sql`,`,
        )}) ) sessions where rank<=2 order by occurred_on desc,id desc`,
      );
      return plans.rows.map((plan) => ({
        id: plan.id,
        title: plan.title,
        revision: plan.revision,
        sessions: rows.rows.filter((row) => row.plan_id === plan.id),
      }));
    },
    healthTrend(subjectId, input) {
      return readHealthTrends(database, subjectId, { ...input, metric_keys: [input.metric_key] }).then(
        (result) => result.items[0],
      );
    },
    healthTrendBatch(subjectId, input) {
      return readHealthTrends(database, subjectId, input);
    },
    async healthSources(subjectId) {
      const sourceRows = await database
        .select()
        .from(schema.healthSourceInstances)
        .where(eq(schema.healthSourceInstances.subjectId, subjectId))
        .orderBy(schema.healthSourceInstances.id);
      if (sourceRows.length === 0) return { items: [], as_of: new Date().toISOString() };
      const cursorRows = await database
          .select()
          .from(schema.healthSyncCursors)
          .where(
            and(
              eq(schema.healthSyncCursors.subjectId, subjectId),
              inArray(
                schema.healthSyncCursors.sourceInstanceId,
                sourceRows.map((source) => source.id),
              ),
            ),
          )
          .orderBy(
            schema.healthSyncCursors.sourceInstanceId,
            schema.healthSyncCursors.deviceId,
            schema.healthSyncCursors.recordType,
          ),
        cursorsBySource = rowsBy(cursorRows, (row) => row.sourceInstanceId);
      return {
        items: sourceRows.map((source) => ({
          id: source.id,
          source_type: source.sourceType,
          instance_key: source.instanceKey,
          permission_state: source.permissionState,
          sync_epoch: source.syncEpoch,
          fingerprint: source.fingerprint,
          cursors: (cursorsBySource.get(source.id) ?? []).map((cursor) => ({
            device_id: cursor.deviceId,
            record_type: cursor.recordType,
            cursor: cursor.cursor,
            state: cursor.state,
            sync_epoch: cursor.syncEpoch,
            updated_at: cursor.updatedAt.toISOString(),
          })),
        })),
        as_of: new Date().toISOString(),
      };
    },
    async recurringPayments(subjectId, period) {
      const start = period + "-01";
      const result = await database.execute<
        Awaited<ReturnType<TransactionStore["recurringPayments"]>>[number]
      >(sql`
        with payments as (
          select m.id,m.record_id,m.payment_method,btrim(m.counterparty) merchant,m.occurred_on,m.amount
          from money_entries m join consumption_records r on r.id=m.record_id and r.subject_id=m.subject_id
          where m.subject_id=${subjectId} and r.state='confirmed' and m.entry_type='expense' and m.currency='CNY'
            and m.occurred_on>=${start}::date-interval '5 months' and m.occurred_on<${start}::date+interval '1 month'
            and length(btrim(m.counterparty)) between 1 and 200 and m.amount>0 and m.amount=round(m.amount,2)
            and not exists(select 1 from refunds f join money_entries back on back.id=f.refund_entry_id
              join consumption_records br on br.id=back.record_id and br.state='confirmed'
              where f.subject_id=m.subject_id and f.original_entry_id=m.id and f.link_state='linked')
        ), identities as (
          select c.linked_record_id, min(jsonb_build_array(c.platform,c.source_account)::text) channel,
            count(distinct (c.platform,c.source_account)) identities
          from money_import_candidates c join payments p on p.record_id=c.linked_record_id
          where c.subject_id=${subjectId} and c.status='confirmed' group by c.linked_record_id
        )
        select p.record_id,p.merchant,p.amount::numeric(20,2)::text amount,p.occurred_on::text occurred_on,
          coalesce(i.channel,jsonb_build_array('method',p.payment_method)::text) channel,
          (exists(select 1 from recurring_plans plan where plan.subject_id=${subjectId} and plan.active
            and lower(btrim(plan.title))=lower(p.merchant)) or exists(
              select 1 from recurring_occurrences o join recurring_plans plan on plan.id=o.plan_id
              where plan.subject_id=${subjectId} and plan.active and o.linked_record_id=p.record_id)) planned
        from payments p left join identities i on i.linked_record_id=p.record_id
        where i.identities=1 or (i.identities is null and p.payment_method is not null and p.payment_method not in ('cash','other'))
        order by p.occurred_on,p.record_id limit 10001`);
      return result.rows;
    },
    async lifeToday(subjectId, date, timeZone, domains, dueOffset = 0) {
      const include = (domain: "meals" | "money" | "health" | "travel" | "library") =>
        domains.includes(domain);
      const result = await database.execute<Record<string, unknown>>(sql`select
        case when ${include("meals")} then (select jsonb_build_object('count',count(*)::int,'freshness',max(created_at),'nutrition',(
          select jsonb_build_object(
            'energy_kcal',round(sum(item.energy_kcal * coalesce(item.consumed_fraction,1)),6)::text,'protein_g',round(sum(item.protein_g * coalesce(item.consumed_fraction,1)),6)::text,
            'carb_g',round(sum(item.carb_g * coalesce(item.consumed_fraction,1)),6)::text,'fat_g',round(sum(item.fat_g * coalesce(item.consumed_fraction,1)),6)::text,
            'total_items',count(*)::int,'known_energy_items',count(item.energy_kcal)::int,
            'complete_macros',coalesce(bool_and(
              (item.protein_g is not null and item.carb_g is not null and item.fat_g is not null)
            ),false) and not exists(
              select 1 from meals empty_meal where empty_meal.subject_id=${subjectId} and empty_meal.state='active' and empty_meal.occurred_on=${date}::date
              and not exists(select 1 from intake_items active_item where active_item.meal_id=empty_meal.id and active_item.subject_id=${subjectId} and active_item.effective)
            ))
          from intake_items item join meals meal on meal.id=item.meal_id
          where meal.subject_id=${subjectId} and meal.state='active' and meal.occurred_on=${date}::date and item.subject_id=${subjectId} and item.effective
        )) from meals where subject_id=${subjectId} and state='active' and occurred_on=${date}::date) end meals,
        case when ${include("money")} then (select jsonb_build_object('entries',coalesce(sum(entries),0)::int,'totals',coalesce(jsonb_agg(jsonb_build_object('currency',currency,'gross_expense',gross::text,'refund',refund::text,'income',income::text,'net_spending',(gross-refund)::text,'net_cashflow',(income-gross+refund)::text) order by currency),'[]'::jsonb),'freshness',max(freshness)) ||
          (with outstanding as (
            select occurrence.id,occurrence.due_on::text due_on,occurrence.effective_due_on::text effective_due_on,
              occurrence.state,plan.title,plan.amount::text amount,case when plan.amount is null then null else plan.currency end currency
            from recurring_occurrences occurrence join recurring_plans plan on plan.id=occurrence.plan_id
            where plan.subject_id=${subjectId} and occurrence.effective_due_on<=${date}::date
              and occurrence.state in ('pending','reminded','snoozed')
              and (occurrence.snoozed_until is null or
                (occurrence.snoozed_until at time zone ${timeZone})::date<=${date}::date and occurrence.snoozed_until<=now())
          ) select jsonb_build_object('due_count',(select count(*)::int from outstanding),
            'due_items',coalesce(jsonb_agg(to_jsonb(due) order by due.effective_due_on,due.id),'[]'::jsonb))
            from (select * from outstanding order by effective_due_on,id limit 20 offset ${dueOffset}) due) from (select entry.currency,count(*)::int entries,coalesce(sum(entry.amount) filter(where entry.entry_type='expense'),0) gross,coalesce(sum(entry.amount) filter(where entry.entry_type='refund'),0) refund,coalesce(sum(entry.amount) filter(where entry.entry_type='income'),0) income,max(record.created_at) freshness from money_entries entry join consumption_records record on record.id=entry.record_id where entry.subject_id=${subjectId} and record.state='confirmed' and entry.occurred_on=${date}::date group by entry.currency) totals) end money,
        case when ${include("health")} then (select jsonb_build_object('facts',count(*)::int,'sync_issues',(select coalesce(jsonb_agg(to_jsonb(issue) order by issue.source_type,issue.instance_key),'[]'::jsonb) from (select source.id,source.source_type,source.instance_key,source.permission_state,source.sync_epoch,coalesce(array_agg(distinct cursor.state) filter(where cursor.state is not null),'{}'::text[]) cursor_states,max(cursor.updated_at) last_sync_at from health_source_instances source left join health_sync_cursors cursor on cursor.source_instance_id=source.id and cursor.subject_id=source.subject_id where source.subject_id=${subjectId} and source.source_type in('health_connect','samsung','scale') group by source.id having source.permission_state<>'granted' or bool_or(cursor.state<>'active') order by source.source_type,source.instance_key limit 20) issue),'freshness',max(created_at)) from (select created_at from health_measurements where subject_id=${subjectId} and occurred_on=${date}::date and effective union all select created_at from health_observations where subject_id=${subjectId} and occurred_on=${date}::date and effective union all select created_at from health_daily_wellbeing where subject_id=${subjectId} and occurred_on=${date}::date and effective union all select created_at from health_sleep_sessions where subject_id=${subjectId} and wake_date=${date}::date and effective union all select created_at from health_workout_sessions where subject_id=${subjectId} and occurred_on=${date}::date and effective union all select created_at from health_daily_activity where subject_id=${subjectId} and occurred_on=${date}::date and effective union all select created_at from health_habit_logs where subject_id=${subjectId} and occurred_on=${date}::date and effective) facts) end health,
        case when ${include("travel")} then (select jsonb_build_object('visits',count(*)::int,'current_trips',(select coalesce(jsonb_agg(to_jsonb(current_trip) order by current_trip.starts_on,current_trip.id),'[]'::jsonb) from (select trip.id,trip.title,trip.starts_on::text starts_on,trip.ends_on::text ends_on,trip.time_zone from trips trip where trip.starts_on<=${date}::date and trip.ends_on>=${date}::date and (trip.subject_id=${subjectId} or exists(select 1 from trip_members member where member.trip_id=trip.id and member.subject_id=${subjectId})) order by trip.starts_on,trip.id limit 20) current_trip),'freshness',max(visit.created_at)) from active_visits visit where visit.occurred_on=${date}::date and (visit.subject_id=${subjectId} or (visit.visibility='shared' and exists(select 1 from trip_members member where member.trip_id=visit.trip_id and member.subject_id=${subjectId})))) end travel,
        case when ${include("library")} then (select jsonb_build_object('captured',count(*)::int,'freshness',max(created_at)) from library_items where subject_id=${subjectId} and (created_at at time zone ${timeZone})::date=${date}::date) end library`);
      const row = result.rows[0] ?? {},
        visible = Object.fromEntries(domains.map((domain) => [domain, row[domain]]));
      return { date, domains: visible, as_of: new Date().toISOString() };
    },
    async dailyRecordCheck(
      subjectId,
      date,
      timeZone,
      includeDiary = false,
    ): Promise<DailyRecordCheckRawData> {
      const result = await database.execute<Record<string, unknown>>(sql`select
        ${
          includeDiary
            ? sql`(select jsonb_build_object('statement',i.data->>'statement','recheck',${diaryRecheck(timeZone)})
          from agent_intentions i where i.subject_id=${subjectId} and i.scope='health'
            and i.data->>'state'='active' and i.data->>'assertion'='explicit'
            and i.data->>'kind'='preference' and i.data->>'category'='dietary'
            and i.data->>'valid_from'=${date} and i.business_key='wellness.diary.'||${date}||'.'||${timeZone}
          order by i.updated_at desc limit 1)`
            : sql`null`
        } diary,
        (select coalesce(jsonb_agg(jsonb_build_object('meal_type',meal.meal_type,'local_hour',case when meal.occurred_at is null then null else extract(hour from meal.occurred_at at time zone ${timeZone})::int end) order by coalesce(meal.occurred_at,meal.created_at),meal.id),'[]'::jsonb) from meals meal where meal.subject_id=${subjectId} and meal.state='active' and meal.occurred_on=${date}::date) meals,
        (select jsonb_build_object('records',count(*)::int,'with_payment',count(*) filter(where exists(select 1 from money_entries entry where entry.record_id=record.id and entry.subject_id=${subjectId}))::int) from purchases purchase join consumption_records record on record.id=purchase.record_id where purchase.subject_id=${subjectId} and record.state='confirmed' and purchase.occurred_on=${date}::date) purchases,
        (select jsonb_build_object('entries',count(*)::int,'expenses',count(*) filter(where entry.entry_type='expense')::int,'income',count(*) filter(where entry.entry_type='income')::int,'refunds',count(*) filter(where entry.entry_type='refund')::int) from money_entries entry join consumption_records record on record.id=entry.record_id where entry.subject_id=${subjectId} and record.state='confirmed' and entry.occurred_on=${date}::date) money,
        (select jsonb_build_object('facts',coalesce(sum(kind_count),0)::int,'by_kind',coalesce(jsonb_agg(jsonb_build_object('kind',kind,'count',kind_count) order by kind),'[]'::jsonb),'steps',(
          select (day.result #>> '{activity,steps}')::int from health_daily_summaries day
          where day.subject_id=${subjectId} and day.occurred_on=${date}::date
          order by day.updated_at desc,day.revision desc,day.algorithm_version limit 1
        ),'sleep_target_on',(${date}::date-1)::text,'sleep_sessions',(select count(*)::int from health_sleep_sessions sleep where sleep.subject_id=${subjectId} and sleep.wake_date=(${date}::date-1) and sleep.effective)) from (
          select kind,count(*)::int kind_count from (
            select 'measurement'::text kind from health_measurements where subject_id=${subjectId} and occurred_on=${date}::date and effective
            union all select 'observation' from health_observations where subject_id=${subjectId} and occurred_on=${date}::date and effective
            union all select 'wellbeing' from health_daily_wellbeing where subject_id=${subjectId} and occurred_on=${date}::date and effective
            union all select 'sleep' from health_sleep_sessions where subject_id=${subjectId} and wake_date=${date}::date and effective
            union all select 'workout' from health_workout_sessions where subject_id=${subjectId} and occurred_on=${date}::date and effective
            union all select 'activity' from health_daily_activity where subject_id=${subjectId} and occurred_on=${date}::date and effective
            union all select 'habit' from health_habit_logs where subject_id=${subjectId} and occurred_on=${date}::date and effective
          ) facts group by kind
        ) counts) health,
        (select coalesce(jsonb_agg(jsonb_build_object('source_type',source.source_type,'instance_key',source.instance_key,'permission_state',source.permission_state,'cursor_states',source.cursor_states,'last_sync_at',source.last_sync_at) order by source.source_type,source.instance_key),'[]'::jsonb) from (
          select instance.id,instance.source_type,instance.instance_key,instance.permission_state,coalesce(array_agg(distinct cursor.state) filter(where cursor.state is not null),'{}'::text[]) cursor_states,max(cursor.updated_at) last_sync_at
          from health_source_instances instance left join health_sync_cursors cursor on cursor.source_instance_id=instance.id and cursor.subject_id=instance.subject_id
          where instance.subject_id=${subjectId} and instance.source_type in('health_connect','samsung','scale') group by instance.id
        ) source) sources`),
        row = result.rows[0] ?? {};
      return {
        diary: row.diary as DailyRecordCheckRawData["diary"],
        meals: (row.meals ?? []) as DailyRecordCheckRawData["meals"],
        purchases: row.purchases as DailyRecordCheckRawData["purchases"],
        money: row.money as DailyRecordCheckRawData["money"],
        health: row.health as DailyRecordCheckRawData["health"],
        sources: (row.sources ?? []) as DailyRecordCheckRawData["sources"],
        as_of: new Date().toISOString(),
      };
    },
    async lifeTimeline(subjectId, domains, options) {
      const asOf =
        options.asOf ??
        String(
          (
            await database.execute(
              sql`select to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as_of`,
            )
          ).rows[0]!.as_of,
        );
      const include = (domain: "meals" | "money" | "health" | "travel" | "library") =>
        domains.includes(domain);
      const zone = options.timeZone ?? "UTC";
      const memories = options.anniversaries?.dates;
      const on = memories
        ? memories.length
          ? sql`and event_on in (${sql.join(
              memories.map((date) => sql`${date}::date`),
              sql`,`,
            )})`
          : sql`and false`
        : options.date
          ? sql`and event_on=${options.date}::date`
          : sql``;
      // The month projection needs only dates. Let PostgreSQL discard titles, amounts and batch lookups.
      const dayCounts = memories
        ? sql`select event_on,count(*)::int total from visible group by event_on`
        : options.includeMonth && options.date
          ? sql`
          select event_on,count(*)::int total from page where created_at<=${asOf}::timestamptz
            and event_on>=date_trunc('month',${options.date}::date::timestamp)::date
            and event_on<(date_trunc('month',${options.date}::date::timestamp)+interval '1 month')::date
          group by event_on`
          : null;
      const counts = dayCounts
        ? sql`, (select coalesce(jsonb_agg(jsonb_build_object('date',event_on::text,'total',total)
          order by event_on desc),'[]'::jsonb) from (${dayCounts}) day_counts) days`
        : sql``;
      const before = options.before
        ? sql`and (happened_at,domain,kind,id)<(${options.before.at}::timestamptz,${options.before.domain},${options.before.kind},${options.before.id})`
        : sql``;
      const result = await database.execute<{
        domain: string | null;
        kind: string | null;
        id: string | null;
        happened_at: string | null;
        happened_on: string | null;
        has_exact_time: boolean | null;
        title: string | null;
        amount: string | null;
        currency: string | null;
        record_id: string | null;
        batch_id: string | null;
        total: number;
        days?: Array<{ date: string; total: number }>;
      }>(sql`with page as not materialized (
        select 'meals'::text domain,'meal'::text kind,meal.id,coalesce(meal.occurred_at,meal.occurred_on::timestamp at time zone meal.time_zone) happened_at,meal.created_at,coalesce(meal.note,meal.meal_type,'餐次') title,null::text amount,null::text currency,null::text record_id,coalesce((meal.occurred_at at time zone ${zone})::date,meal.occurred_on) event_on,null::text resource_key,meal.occurred_at is not null has_exact_time from meals meal where ${include("meals")} and meal.subject_id=${subjectId} and meal.state='active'
        union all select 'money','money_entry',entry.id,coalesce(entry.occurred_at,entry.occurred_on::timestamp at time zone entry.time_zone),record.created_at,${moneyTitle(options.includePurchase ?? false)},entry.amount::text,entry.currency,record.id,coalesce((entry.occurred_at at time zone ${zone})::date,entry.occurred_on),null,entry.occurred_at is not null from money_entries entry join consumption_records record on record.id=entry.record_id where ${include("money")} and entry.subject_id=${subjectId} and record.state='confirmed'
        union all select 'health','measurement',measurement.id,coalesce(measurement.occurred_at,measurement.occurred_on::timestamp at time zone measurement.time_zone),measurement.created_at,coalesce(measurement.label,measurement.metric),null,null,null,coalesce((measurement.occurred_at at time zone ${zone})::date,measurement.occurred_on),null,measurement.occurred_at is not null from health_measurements measurement where ${include("health")} and measurement.subject_id=${subjectId} and measurement.effective
        union all select 'health','observation',case when ${options.view === "events"} then observation.raw_id else observation.id end,coalesce(observation.occurred_at,observation.occurred_on::timestamp at time zone observation.time_zone),observation.created_at,case when ${options.view === "events"} then '身体测量 · '||${healthPreviewNumber(sql`observation.value`, sql`observation.metric_key`)}||' '||observation.unit||' · '||(select count(*) from health_observations sibling where sibling.subject_id=observation.subject_id and sibling.raw_id=observation.raw_id and sibling.group_id=observation.group_id and sibling.raw_version=observation.raw_version and sibling.effective)::text||' 项指标' else coalesce(observation.original_field,observation.metric_key) end,null,null,null,coalesce((observation.occurred_at at time zone ${zone})::date,observation.occurred_on),'health:'||observation.raw_id||':'||observation.raw_version,observation.occurred_at is not null from health_observations observation where ${include("health")} and observation.subject_id=${subjectId} and observation.effective and (not ${options.view === "events"} or observation.id=(select sibling.id from health_observations sibling where sibling.subject_id=observation.subject_id and sibling.raw_id=observation.raw_id and sibling.group_id=observation.group_id and sibling.effective order by (sibling.metric_key='weight') desc,sibling.position,sibling.id limit 1))
        union all select 'health','daily_wellbeing',fact.id,fact.occurred_on::timestamp at time zone fact.time_zone,fact.created_at,'每日感受',null,null,null,fact.occurred_on,'health:'||fact.raw_id||':'||fact.raw_version,false from health_daily_wellbeing fact where ${include("health")} and fact.subject_id=${subjectId} and fact.effective
        union all select 'health','sleep_session',fact.id,fact.wake_date::timestamp at time zone fact.time_zone,fact.created_at,'睡眠',null,null,null,fact.wake_date,'health:'||fact.raw_id||':'||fact.raw_version,false from health_sleep_sessions fact where ${include("health")} and fact.subject_id=${subjectId} and fact.effective
        union all select 'health','workout_session',fact.id,coalesce(fact.started_at,fact.occurred_on::timestamp at time zone fact.time_zone),fact.created_at,fact.session_type,null,null,null,coalesce((fact.started_at at time zone ${zone})::date,fact.occurred_on),'health:'||fact.raw_id||':'||fact.raw_version,fact.started_at is not null from health_workout_sessions fact where ${include("health")} and fact.subject_id=${subjectId} and fact.effective
        union all select 'health','daily_activity',fact.id,fact.occurred_on::timestamp at time zone fact.time_zone,fact.created_at,'每日活动',null,null,null,fact.occurred_on,'health:'||fact.raw_id||':'||fact.raw_version,false from health_daily_activity fact where ${include("health")} and fact.subject_id=${subjectId} and fact.effective
        union all select 'health','habit_log',fact.id,fact.occurred_on::timestamp at time zone fact.time_zone,fact.created_at,fact.habit_key,null,null,null,fact.occurred_on,'health:'||fact.raw_id||':'||fact.raw_version,false from health_habit_logs fact where ${include("health")} and fact.subject_id=${subjectId} and fact.effective
        union all select 'travel','trip',trip.id,trip.starts_on::timestamp at time zone trip.time_zone,trip.created_at,trip.title,null,null,trip.id,trip.starts_on,null,false from trips trip where ${include("travel")} and (trip.subject_id=${subjectId} or exists(select 1 from trip_members member where member.trip_id=trip.id and member.subject_id=${subjectId}))
        union all select 'travel','reservation',reservation.id,coalesce(reservation.starts_at,reservation.created_at),reservation.created_at,reservation.title,null,null,trip.id,(reservation.starts_at at time zone ${zone})::date,null,reservation.starts_at is not null from reservations reservation join trips trip on trip.id=reservation.trip_id where ${include("travel")} and reservation.voided_at is null and (reservation.subject_id=${subjectId} or reservation.visibility='shared') and (trip.subject_id=${subjectId} or exists(select 1 from trip_members member where member.trip_id=trip.id and member.subject_id=${subjectId}))
        union all select 'travel','trip_segment',segment.id,coalesce(segment.starts_at,segment.created_at),segment.created_at,segment.origin||' → '||segment.destination,null,null,trip.id,(segment.starts_at at time zone ${zone})::date,null,segment.starts_at is not null from trip_segments segment join trips trip on trip.id=segment.trip_id where ${include("travel")} and segment.voided_at is null and (segment.subject_id=${subjectId} or segment.visibility='shared') and (trip.subject_id=${subjectId} or exists(select 1 from trip_members member where member.trip_id=trip.id and member.subject_id=${subjectId}))
        union all select 'travel','visit',visit.id,coalesce(visit.occurred_at,visit.occurred_on::timestamp at time zone visit.time_zone),visit.created_at,visit.place_name,null,null,visit.trip_id,coalesce((visit.occurred_at at time zone ${zone})::date,visit.occurred_on),null,visit.occurred_at is not null from active_visits visit where ${include("travel")} and (visit.subject_id=${subjectId} or visit.visibility='shared') and (visit.subject_id=${subjectId} or exists(select 1 from trip_members member where member.trip_id=visit.trip_id and member.subject_id=${subjectId}))
        union all select 'library','activity_capture',a.id,a.started_at,a.created_at,a.title,null,null,null,(a.started_at at time zone ${zone})::date,coalesce('screenshot:'||shot.batch_id,'capture:'||a.id),false from activity_captures a left join capture_screenshot_sources shot on shot.subject_id=a.subject_id and shot.item_id=a.library_item_id where ${include("library") && !options.excludeCaptures} and a.subject_id=${subjectId} and a.deleted_at is null and not a.assistant_excluded
        union all select 'library','library_item',item.id,item.created_at,item.created_at,item.title,null,null,null,coalesce(revision.document_date,(item.created_at at time zone ${zone})::date),'screenshot:'||shot.batch_id,false from library_items item left join capture_screenshot_sources shot on shot.subject_id=item.subject_id and shot.item_id=item.id join library_revisions revision on revision.item_id=item.id and revision.revision=item.current_revision where ${include("library")} and item.subject_id=${subjectId} and item.state='active'
        union all select 'items','owned_item',item.id,coalesce(item.started_on::timestamp at time zone ${zone},item.created_at),item.created_at,item.name,null,null,null,coalesce(item.started_on,(item.created_at at time zone ${zone})::date),null,false from owned_items item where ${options.includeItems ?? false} and item.subject_id=${subjectId} and item.ownership_state='owned'
        union all select 'items','owned_item_event',event.id,event.occurred_on::timestamp at time zone ${zone},event.created_at,item.name||' · '||event.event_kind,null,null,event.owned_item_id,event.occurred_on,null,false from owned_item_events event join owned_items item on item.id=event.owned_item_id where ${options.includeItems ?? false} and event.subject_id=${subjectId}
        union all select 'plans','action_completion',action.id,action.completed_at,action.completed_at,action.title,null,null,action.project_id,(action.completed_at at time zone ${zone})::date,null,false from action_items action where ${options.includePlans ?? false} and action.subject_id=${subjectId} and action.state='completed' and action.completed_at is not null
      ), visible as(select * from page where created_at<=${asOf}::timestamptz ${on}), summary as(select count(*)::int total ${counts} from visible)
      select visible.domain,visible.kind,visible.id,to_char(visible.happened_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') happened_at,visible.event_on::text happened_on,visible.has_exact_time,visible.title,visible.amount,visible.currency,visible.record_id,
        case when visible.domain='health' then ${healthBatchKey()}
             when page_key like 'screenshot:%' then page_key
             when visible.kind='money_entry' then (select candidate.batch_id from money_import_candidates candidate
               where candidate.subject_id=${subjectId} and candidate.linked_record_id=visible.record_id and candidate.status='confirmed'
               order by candidate.created_at,candidate.id limit 1)
             else member.batch_id end batch_id,summary.total ${dayCounts ? sql`,summary.days` : sql``}
      from summary left join lateral(
        ${
          memories
            ? sql`select * from (
          select *,row_number() over(partition by event_on order by happened_at desc,domain desc,kind desc,id desc) position_in_day
          from visible
        ) ranked where position_in_day<=${options.anniversaries!.limitPerDay}`
            : sql`select * from visible where true ${before}
          order by happened_at desc,domain desc,kind desc,id desc limit ${options.limit + 1}`
        }
      ) visible on true
      cross join lateral (select visible.resource_key page_key) keys
      left join health_raw_records raw on visible.domain='health' and raw.subject_id=${subjectId} and raw.id=split_part(page_key,':',2)
      left join health_source_instances source on source.id=raw.source_instance_id
      left join timeline_upload_members member on member.subject_id=${subjectId} and member.resource_key=visible.resource_key
      order by ${memories ? sql`visible.event_on desc,` : sql``} visible.happened_at desc,visible.domain desc,visible.kind desc,visible.id desc`);
      const rows = result.rows.filter((row) => row.id !== null);
      return {
        items: rows.slice(0, options.limit).map((row) => ({
          domain: row.domain! as "meals" | "money" | "health" | "travel" | "library" | "items" | "plans",
          kind: row.kind!,
          id: row.id!,
          happened_at: row.happened_at!,
          ...(row.happened_on ? { happened_on: row.happened_on } : {}),
          ...(row.has_exact_time ? { has_exact_time: true } : {}),
          title:
            row.kind === "workout_session"
              ? workoutSessionLabel(row.title!)
              : row.kind === "habit_log"
                ? healthHabitLabel(row.title!)
                : row.title!,
          ...(row.amount ? { amount: row.amount } : {}),
          ...(row.currency ? { currency: row.currency } : {}),
          ...(row.batch_id ? { batch_id: row.batch_id } : {}),
          ...(row.record_id ? { record_id: row.record_id } : {}),
        })),
        hasMore: rows.length > options.limit,
        asOf,
        total: result.rows[0]?.total ?? 0,
        ...(dayCounts ? { days: result.rows[0]?.days ?? [] } : {}),
      };
    },
    async lifeDayLinks(subjectId, items, effects) {
      if (!items.length) return {};
      const byDomain = rowsBy(items, (item) => item.domain);
      const money = (byDomain.get("money") ?? []).map((item) => item.id);
      const result: Record<
        string,
        Array<{
          domain: "meals" | "money" | "travel" | "library" | "items";
          kind: string;
          id: string;
          title: string;
        }>
      > = {};
      const add = (
        domain: string,
        id: string,
        link: {
          domain: "meals" | "money" | "travel" | "library" | "items";
          kind: string;
          id: string;
          title: string;
        },
      ) => {
        const key = `${domain}:${id}`;
        const list = result[key] ?? (result[key] = []);
        if (!list.some((item) => item.domain === link.domain && item.id === link.id) && list.length < 20)
          list.push(link);
      };
      if (effects.has("life.meal.read") && effects.has("money.entry.read")) {
        const meals = (byDomain.get("meals") ?? []).map((item) => item.id);
        if (meals.length || money.length) {
          const rows = await database.execute<{
            meal_id: string;
            meal_title: string;
            money_id: string;
            money_title: string;
          }>(sql`select meal.id meal_id,coalesce(meal.note,meal.meal_type) meal_title,entry.id money_id,coalesce(entry.counterparty,'账目') money_title from (
            select meal_id,money_entry_id from meal_money_links
            union all
            select linked.meal_id,paid.id from meal_consumption_links linked
            join money_entries paid on paid.record_id=linked.consumption_record_id and paid.subject_id=linked.subject_id
            where linked.subject_id=${subjectId}
          ) link join meals meal on meal.id=link.meal_id and meal.subject_id=${subjectId} and meal.state='active' join money_entries entry on entry.id=link.money_entry_id and entry.subject_id=${subjectId} join consumption_records record on record.id=entry.record_id and record.state='confirmed' where meal.id in (${sql.join(
            (meals.length ? meals : ["__none__"]).map((id) => sql`${id}`),
            sql`,`,
          )}) or entry.id in (${sql.join(
            (money.length ? money : ["__none__"]).map((id) => sql`${id}`),
            sql`,`,
          )})`);
          for (const row of rows.rows) {
            add("meals", row.meal_id, {
              domain: "money",
              kind: "money_entry",
              id: row.money_id,
              title: row.money_title,
            });
            add("money", row.money_id, {
              domain: "meals",
              kind: "meal",
              id: row.meal_id,
              title: row.meal_title,
            });
          }
        }
      }
      if (effects.has("travel.trip.read") && effects.has("money.entry.read")) {
        const trips = rowsBy(byDomain.get("travel") ?? [], (item) => item.record_id ?? item.id),
          tripIds = [...trips.keys()];
        if (tripIds.length || money.length) {
          const rows = await database.execute<{
            trip_id: string;
            trip_title: string;
            money_id: string;
            money_title: string;
          }>(
            sql`select trip.id trip_id,trip.title trip_title,entry.id money_id,coalesce(entry.counterparty,'旅费') money_title from trip_money_links link join trips trip on trip.id=link.trip_id and (trip.subject_id=${subjectId} or exists(select 1 from trip_members member where member.trip_id=trip.id and member.subject_id=${subjectId})) join money_entries entry on entry.id=link.money_entry_id and entry.subject_id=${subjectId} join consumption_records record on record.id=entry.record_id and record.state='confirmed' where trip.id in (${sql.join(
              (tripIds.length ? tripIds : ["__none__"]).map((id) => sql`${id}`),
              sql`,`,
            )}) or entry.id in (${sql.join(
              (money.length ? money : ["__none__"]).map((id) => sql`${id}`),
              sql`,`,
            )})`,
          );
          for (const row of rows.rows) {
            for (const item of trips.get(row.trip_id) ?? [])
              add("travel", item.id, {
                domain: "money",
                kind: "money_entry",
                id: row.money_id,
                title: row.money_title,
              });
            add("money", row.money_id, {
              domain: "travel",
              kind: "trip",
              id: row.trip_id,
              title: row.trip_title,
            });
          }
        }
      }
      if (effects.has("life.item.read") && effects.has("library.item.read")) {
        const objects = rowsBy(byDomain.get("items") ?? [], (item) => item.record_id ?? item.id),
          owned = [...objects.keys()];
        const library = (byDomain.get("library") ?? []).map((item) => item.id);
        if (owned.length || library.length) {
          const rows = await database.execute<{
            item_id: string;
            item_name: string;
            library_id: string;
            library_title: string;
          }>(
            sql`select owned.id item_id,owned.name item_name,library.id library_id,library.title library_title from owned_item_documents document join owned_items owned on owned.id=document.owned_item_id and owned.subject_id=${subjectId} join library_items library on library.id=document.library_item_id and library.subject_id=${subjectId} and library.state='active' where owned.id in (${sql.join(
              (owned.length ? owned : ["__none__"]).map((id) => sql`${id}`),
              sql`,`,
            )}) or library.id in (${sql.join(
              (library.length ? library : ["__none__"]).map((id) => sql`${id}`),
              sql`,`,
            )})`,
          );
          for (const row of rows.rows) {
            for (const item of objects.get(row.item_id) ?? [])
              add("items", item.id, {
                domain: "library",
                kind: "library_item",
                id: row.library_id,
                title: row.library_title,
              });
            add("library", row.library_id, {
              domain: "items",
              kind: "owned_item",
              id: row.item_id,
              title: row.item_name,
            });
          }
        }
      }
      return result;
    },
    async lifeSearch(subjectId, domains, options) {
      const asOf =
          options.asOf ??
          String(
            (
              await database.execute(
                sql`select to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as_of`,
              )
            ).rows[0]!.as_of,
          ),
        include = (domain: "meals" | "money" | "health" | "travel" | "library") => domains.includes(domain);
      const pattern = literalPattern(options.query);
      const excerpt = (source: SQL) => hitExcerpt(source, options.query);
      const libraryPreview = options.query
        ? sql`coalesce(
        case when revision.text ilike ${pattern} then ${excerpt(sql`revision.text`)} end,
        (select ${excerpt(sql`s.text`)} from library_snippets s where s.item_id=item.id and s.subject_id=${subjectId}
          and s.item_revision=item.current_revision and s.text ilike ${pattern} order by s.id limit 1),
        case when revision.url ilike ${pattern} then ${excerpt(sql`revision.url`)} end,
        case when revision.tags::text ilike ${pattern} then ${excerpt(sql`revision.tags::text`)} end,
        left(coalesce(revision.text,revision.url,''),240))`
        : sql`left(coalesce(revision.text,revision.url,''),240)`;
      const from = options.fromOn ? sql`and happened_on>=${options.fromOn}::date` : sql``,
        to = options.toOnExclusive ? sql`and happened_on<${options.toOnExclusive}::date` : sql``,
        before = options.before
          ? sql`and (happened_on,domain,kind,id)<(${options.before.on}::date,${options.before.domain},${options.before.kind},${options.before.id})`
          : sql``;
      const result = await database.execute<{
        domain: "meals" | "money" | "health" | "travel" | "library";
        kind: string;
        id: string;
        title: string;
        supporting: string | null;
        happened_on: string;
        amount: string | null;
        currency: string | null;
        record_id: string | null;
        capture_order_id: string | null;
      }>(sql`with searchable as(
        select 'meals'::text domain,'meal'::text kind,meal.id,coalesce(nullif((select string_agg(item.name,'、' order by item.position) from intake_items item where item.meal_id=meal.id and item.effective),''),meal.note,meal.meal_type) title,meal.note supporting,meal.occurred_on happened_on,null::text amount,null::text currency,null::text record_id,meal.created_at from meals meal where ${include("meals")} and meal.subject_id=${subjectId} and meal.state='active' and (meal.note ilike ${pattern} or meal.meal_type ilike ${pattern} or exists(select 1 from intake_items item where item.meal_id=meal.id and item.effective and coalesce(item.name,'')||' '||coalesce(item.free_text,'') ilike ${pattern}))
        union all select 'money','money_entry',entry.id,${moneyTitle(options.includePurchase ?? false)},
          case when ${options.query}<>'' then ${excerpt(sql`concat_ws(' · ',entry.counterparty,entry.category,entry.note)`)} else entry.note end,entry.occurred_on,entry.amount::text,entry.currency,record.id,record.created_at from money_entries entry join consumption_records record on record.id=entry.record_id where ${include("money")} and entry.subject_id=${subjectId} and record.state='confirmed' and (${moneyTitle(options.includePurchase ?? false)}||' '||coalesce(entry.counterparty,'')||' '||coalesce(entry.category,'')||' '||coalesce(entry.note,'')||' '||entry.entry_type ilike ${pattern})
        union all select 'health','measurement',measurement.id,coalesce(measurement.label,measurement.metric),${healthPreviewNumber(sql`measurement.value`, sql`measurement.metric`)}||' '||measurement.unit,measurement.occurred_on,null,null,null,measurement.created_at from health_measurements measurement where ${include("health")} and measurement.subject_id=${subjectId} and measurement.effective and (coalesce(measurement.label,'')||' '||measurement.metric||' '||measurement.value::text||' '||${healthPreviewNumber(sql`measurement.value`, sql`measurement.metric`)}||' '||measurement.unit||' '||coalesce(measurement.note,'') ilike ${pattern})
        union all select 'health','observation',case when ${options.view === "events"} then o.raw_id else o.id end,'身体测量 · '||${healthPreviewNumber(sql`o.value`, sql`o.metric_key`)}||' '||o.unit,(select string_agg(sibling.metric_key||' '||${healthPreviewNumber(sql`sibling.value`, sql`sibling.metric_key`)}||' '||sibling.unit,' · ' order by sibling.position) from health_observations sibling where sibling.subject_id=o.subject_id and sibling.raw_id=o.raw_id and sibling.group_id=o.group_id and sibling.raw_version=o.raw_version and sibling.effective),o.occurred_on,null,null,null,o.created_at from health_observations o where ${include("health")} and o.subject_id=${subjectId} and o.effective and (not ${options.view === "events"} or o.id=(select sibling.id from health_observations sibling where sibling.subject_id=o.subject_id and sibling.raw_id=o.raw_id and sibling.group_id=o.group_id and sibling.effective order by (sibling.metric_key='weight') desc,sibling.position,sibling.id limit 1)) and exists(select 1 from health_observations matched where matched.subject_id=o.subject_id and matched.raw_id=o.raw_id and matched.group_id=o.group_id and matched.raw_version=o.raw_version and matched.effective and (matched.metric_key||' '||coalesce(matched.original_field,'')||' '||matched.value::text||' '||${healthPreviewNumber(sql`matched.value`, sql`matched.metric_key`)}||' '||matched.unit||' '||case matched.metric_key when 'weight' then '体重 身体测量 小米 体脂秤' when 'body_fat' then '体脂率' when 'muscle_mass' then '肌肉量' when 'body_water' then '体水分' when 'bmi' then '身体质量指数' else '' end ilike ${pattern}))
        union all select 'travel','trip',trip.id,trip.title,trip.note,trip.starts_on,null,null,trip.id,trip.created_at from trips trip where ${include("travel")} and (trip.subject_id=${subjectId} or exists(select 1 from trip_members member where member.trip_id=trip.id and member.subject_id=${subjectId})) and (trip.title||' '||coalesce(trip.note,'') ilike ${pattern})
        union all select 'travel','visit',visit.id,visit.place_name,visit.note,visit.occurred_on,null,null,visit.trip_id,visit.created_at from active_visits visit where ${include("travel")} and (visit.subject_id=${subjectId} or (visit.visibility='shared' and exists(select 1 from trip_members member where member.trip_id=visit.trip_id and member.subject_id=${subjectId}))) and (visit.place_name||' '||coalesce(visit.note,'') ilike ${pattern})
        union all select 'library','activity_capture',a.id,a.title,${excerpt(sql`a.text`)},(a.started_at at time zone a.time_zone)::date,null,null,null,a.created_at from activity_captures a where ${include("library")} and a.subject_id=${subjectId} and a.deleted_at is null and not a.assistant_excluded and (a.title||' '||coalesce(a.text,'')||' '||coalesce(a.app_package,'') ilike ${pattern})
        union all select 'library','library_item',item.id,item.title,${libraryPreview},item.created_at::date,null,null,null,item.created_at from library_items item join library_revisions revision on revision.item_id=item.id and revision.revision=item.current_revision where ${include("library")} and item.state='active' and item.subject_id=${subjectId} and (item.title||' '||coalesce(revision.text,'')||' '||coalesce(revision.url,'')||' '||coalesce(revision.tags::text,'') ilike ${pattern} or exists(select 1 from library_snippets snippet where snippet.item_id=item.id and snippet.subject_id=${subjectId} and snippet.item_revision=item.current_revision and snippet.text ilike ${pattern}))
      ), matched as (
        select s.domain,s.kind,s.id,s.title,s.supporting,coalesce((shot.captured_at at time zone shot.time_zone)::date,s.happened_on) happened_on,
          s.amount,s.currency,s.record_id,shot.order_key capture_order_id
        from searchable s
        left join activity_captures source on s.kind='activity_capture' and source.id=s.id and source.subject_id=${subjectId}
        left join order_screenshot_sources shot on s.domain='library' and shot.subject_id=${subjectId}
          and shot.item_id=case when s.kind='library_item' then s.id else source.library_item_id end
          and shot.deleted_at is null and shot.item_state='active'
        where s.created_at<=${asOf}::timestamptz
      ), dated as (
        select * from matched where true ${from} ${to}
      ), hits as (
        ${
          options.view === "events" && include("library")
            ? sql`
          select distinct on (coalesce(capture_order_id,kind||':'||id)) * from dated
          order by coalesce(capture_order_id,kind||':'||id),happened_on desc,kind desc,id desc`
            : sql`select * from dated`
        }
      )
      select domain,kind,id,title,supporting,happened_on::text,amount,currency,record_id,capture_order_id from hits
      where true ${before} order by happened_on desc,domain desc,kind desc,id desc limit ${options.limit + 1}`);
      const page = result.rows.slice(0, options.limit);
      const links = await readOrderLedgerLinks(
        database,
        subjectId,
        options.includeLedger
          ? page.flatMap((row) => (row.capture_order_id ? [row.capture_order_id] : []))
          : [],
        "order",
      );
      return {
        items: page.map((row) => {
          const recordId = row.capture_order_id
            ? links.get(row.capture_order_id)?.ledger?.record_id
            : row.record_id;
          return {
            domain: row.domain,
            kind: row.kind,
            id: row.id,
            title: row.title,
            supporting: row.supporting,
            happened_on: row.happened_on,
            ...(row.capture_order_id ? { capture_order_id: row.capture_order_id } : {}),
            ...(row.amount ? { amount: row.amount } : {}),
            ...(row.currency ? { currency: row.currency } : {}),
            ...(recordId ? { record_id: recordId } : {}),
          };
        }),
        hasMore: result.rows.length > options.limit,
        asOf,
      };
    },
    ...moneyStore(database),
    async spendingIntents(subject, { id, q, state, scope, on, limit, offset }) {
      const dates =
        scope === "undated"
          ? sql`and intended_on is null`
          : scope === "due"
            ? sql`and intended_on<=${on}::date`
            : scope === "month"
              ? sql`and date_trunc('month',intended_on::timestamp)=date_trunc('month',${on}::timestamp)`
              : sql``;
      const result = await database.execute<{
        items: unknown[];
        total: number;
        unpriced: number;
        planned_totals: unknown[];
      }>(sql`
        with matches as (
          select id,title,expected_amount,currency,intended_on,state,linked_record_id,revision
          from spending_intents where subject_id=${subject} ${dates} ${id ? sql`and id=${id}` : sql``}
          ${state ? sql`and state=${state}` : sql``}
          ${q ? sql`and strpos(lower(normalize(title,NFKC)),lower(normalize(${q}::text,NFKC)))>0` : sql``}
        ), page as (
          select * from matches order by (state='planned') desc,intended_on nulls last,id limit ${limit} offset ${offset}
        ), totals as (
          select currency,sum(expected_amount)::text amount from matches
          where state='planned' and expected_amount is not null and currency is not null group by currency
        )
        select count(*)::int total,count(*) filter(where state='planned' and (expected_amount is null or currency is null))::int unpriced,
          coalesce((select jsonb_agg(t order by currency) from totals t),'[]'::jsonb) planned_totals,
          coalesce((select jsonb_agg(to_jsonb(p)||jsonb_build_object('expected_amount',p.expected_amount::text,'expense',
            (select jsonb_build_object('entry_id',m.id,'amount',m.amount::text,'currency',m.currency,'occurred_on',r.occurred_on::text)
              from money_entries m join consumption_records r on r.id=m.record_id and r.subject_id=m.subject_id
              where m.record_id=p.linked_record_id and m.subject_id=${subject} and r.state='confirmed' and m.entry_type='expense'))
            order by (p.state='planned') desc,p.intended_on nulls last,p.id) from page p),'[]'::jsonb) items
        from matches`);
      const row = result.rows[0]!;
      return {
        ...row,
        next_offset: offset + row.items.length < row.total ? offset + row.items.length : null,
      };
    },
    useCycles(subject, input) {
      return readUseCycles(database, subject, input);
    },
    dailyAttention(subject, options) {
      return readDailyAttention(database, subject, options);
    },
    async serviceCards(subjectId, input, useId) {
      return readServiceCards(database, subjectId, input, useId);
    },
    async moneyImportHistory(subjectId, input) {
      return readMoneyImportHistory(database, subjectId, input);
    },
    async moneyImportFile(subjectId, fileId) {
      return readMoneyImportFile(database, subjectId, fileId);
    },
    async moneyImportRules(subjectId, matchValue, after) {
      const limit = matchValue ? 2 : 100;
      const filter = matchValue
        ? sql`and lower(btrim(match_value))=lower(${matchValue})`
        : after
          ? sql`and id>${after}`
          : sql``;
      const result = await database.execute<{
        id: string;
        match_value: string;
        replacements: Record<string, unknown>;
        state: "active" | "disabled";
        revision: number;
      }>(sql`
        select id,match_value,replacements,state,revision from money_import_rules
        where subject_id=${subjectId} ${filter}
        order by id limit ${matchValue ? limit : limit + 1}`);
      const rules = result.rows.slice(0, limit);
      return { rules, ...(result.rows.length > limit ? { next_after: rules.at(-1)!.id } : {}) };
    },
    async moneyImportReview(subjectId, batchId) {
      const batchResult = await database.execute<{
          id: string;
          source_name: string;
          platform: string;
          source_account: string;
          parser_version: string;
          format: "csv" | "json" | "markdown";
          content_hash: string;
          status: "review" | "completed";
          created_at: string | Date;
          total: number;
          pending: number;
          confirmed: number;
          ignored: number;
          invalid: number;
        }>(
          sql`select batch.id,batch.source_name,batch.platform,batch.source_account,batch.parser_version,batch.format,batch.content_hash,batch.status,batch.created_at,count(candidate.id)::int total,count(*) filter(where candidate.status='pending')::int pending,count(*) filter(where candidate.status='confirmed')::int confirmed,count(*) filter(where candidate.status='ignored')::int ignored,count(*) filter(where candidate.status='invalid')::int invalid from money_import_batches batch left join money_import_candidates candidate on candidate.batch_id=batch.id where batch.id=${batchId} and batch.subject_id=${subjectId} group by batch.id`,
        ),
        batch = batchResult.rows[0];
      if (!batch) return undefined;
      const candidates = await database.execute(sql`
        select candidate.id,candidate.position,candidate.platform,candidate.source_account,candidate.identity_kind,candidate.external_id,
          candidate.raw,candidate.source_proposed,candidate.proposed,candidate.issues,
          case when duplicate.linked_record_id is not null and not candidate.warnings ? 'duplicate_external_id'
            then candidate.warnings||'["duplicate_external_id"]'::jsonb
            when duplicate.id is null then candidate.warnings-'duplicate_pending_external_id' else candidate.warnings end warnings,
          candidate.applied_rule_ids,candidate.status,duplicate.id duplicate_of_candidate_id,
          coalesce(duplicate.linked_record_id,candidate.duplicate_of_record_id) duplicate_of_record_id,candidate.linked_record_id,candidate.revision
        from money_import_candidates candidate
        left join lateral (select prior.id,prior.linked_record_id from money_import_candidates prior
          where prior.subject_id=candidate.subject_id and prior.platform=candidate.platform and prior.source_account=candidate.source_account
            and prior.external_id=candidate.external_id and (prior.identity_kind is not distinct from candidate.identity_kind or (prior.identity_kind in ('expense','income') and candidate.identity_kind in ('expense','income')) or prior.identity_kind is null or candidate.identity_kind is null)
            and prior.status<>'ignored' and (prior.status='confirmed' or prior.id=candidate.duplicate_of_candidate_id)
            and prior.id<>candidate.id and candidate.status in ('pending','invalid') order by (prior.status='confirmed') desc,prior.created_at,prior.id limit 1) duplicate on true
        where candidate.batch_id=${batchId} and candidate.subject_id=${subjectId} order by candidate.position,candidate.id`);
      const rules = await database.execute<{
        id: string;
        match_value: string;
        replacements: Record<string, unknown>;
        state: "active" | "disabled";
        revision: number;
      }>(
        sql`select id,match_value,replacements,state,revision from money_import_rules where subject_id=${subjectId} order by created_at,id limit 500`,
      );
      return {
        batch: { ...batch, created_at: new Date(batch.created_at).toISOString() },
        candidates: candidates.rows,
        rules: rules.rows,
      };
    },
    async moneyImportMonth(subjectId, period) {
      const result = await database.execute<{
        batches: unknown[];
        pending_preview: unknown[];
        total_batches: number;
        totals: Record<string, number>;
      }>(sql`
        with monthly_candidates as (
          select batch.id batch_id,batch.source_name,batch.status batch_status,batch.platform,batch.source_account,
            to_char(batch.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') created_at,
            candidate.id,candidate.position,candidate.status,candidate.proposed,
            candidate.status in ('pending','invalid') is_pending,
            (candidate.duplicate_of_record_id is not null or exists(
              select 1 from money_import_candidates prior
              where prior.subject_id=candidate.subject_id and prior.status<>'ignored' and (
                prior.id=candidate.duplicate_of_candidate_id or (prior.status='confirmed' and prior.id<>candidate.id
                  and prior.platform=candidate.platform and prior.source_account=candidate.source_account
                  and prior.external_id=candidate.external_id and (prior.identity_kind is not distinct from candidate.identity_kind
                    or (prior.identity_kind in ('expense','income') and candidate.identity_kind in ('expense','income'))
                    or prior.identity_kind is null or candidate.identity_kind is null))
              )
            )) is_duplicate,
            nullif(btrim(candidate.proposed->>'category'),'') is null category_missing,
            coalesce(candidate.proposed->>'entry_type'='refund',false) refund_unlinked
          from money_import_batches batch
          join money_import_candidates candidate on candidate.batch_id=batch.id and candidate.subject_id=${subjectId}
          where batch.subject_id=${subjectId} and (left(candidate.proposed->>'occurred_on',7)=${period}
            or (candidate.proposed->>'occurred_on' is null and to_char(batch.created_at at time zone batch.time_zone,'YYYY-MM')=${period}))
        ), matching as (
          select batch_id id,source_name,platform,source_account,batch_status status,created_at,
            count(*)::int total,count(*) filter(where is_pending)::int unconfirmed,
            count(*) filter(where is_pending and is_duplicate)::int duplicates,
            count(*) filter(where is_pending and category_missing)::int uncategorized,
            count(*) filter(where is_pending and refund_unlinked)::int refunds_unlinked
          from monthly_candidates group by batch_id,source_name,platform,source_account,batch_status,created_at
        ), page as (select * from matching order by created_at desc,id desc limit 100),
        pending as (
          select id,batch_id,source_name,platform,source_account,
            coalesce(proposed->>'counterparty','') counterparty,coalesce(proposed->>'occurred_on','') occurred_on,
            coalesce(proposed->>'amount','') amount,is_duplicate,category_missing,refund_unlinked,status='invalid' needs_data,
            created_at,position
          from monthly_candidates where is_pending order by created_at desc,batch_id,position,id limit 80
        )
        select coalesce((select jsonb_agg(to_jsonb(page) order by created_at desc,id desc) from page),'[]'::jsonb) batches,
          coalesce((select jsonb_agg(to_jsonb(pending)-'created_at'-'position' order by created_at desc,batch_id,position,id) from pending),'[]'::jsonb) pending_preview,
          count(*)::int total_batches,
          jsonb_build_object('unconfirmed',coalesce(sum(unconfirmed),0),'duplicates',coalesce(sum(duplicates),0),
            'uncategorized',coalesce(sum(uncategorized),0),'refunds_unlinked',coalesce(sum(refunds_unlinked),0)) totals from matching`);
      const value = result.rows[0]!;
      return { period, ...value, truncated: value.total_batches > 100, as_of: new Date().toISOString() };
    },
    mealDietEvidence(subjectId, mealId) {
      return readMealDietEvidence(database, subjectId, mealId);
    },
    dietReviewEvidence(subjectId, input, window, effects) {
      return readDietEvidence(database, subjectId, input, window, effects);
    },
    async wellnessReviewDays(subjectId, from, to) {
      return readWellnessDays(database, subjectId, from, to);
    },
    async healthWeek(subjectId, to, period) {
      const result = await database.execute(sql`
        select distinct on (day.occurred_on) day.occurred_on::text as occurred_on,
          jsonb_build_object('activity',day.result->'activity','sleep',
            case when day.result#>>'{sleep,id}' is null then day.result->'sleep' else
              jsonb_set(day.result->'sleep','{window}',jsonb_build_object(
                'started_at',session.started_at,'ended_at',session.ended_at,'time_zone',session.time_zone)) end) ||
          case when day.occurred_on=${to}::date then jsonb_build_object(
            'facts',jsonb_path_query_array(day.result,'$.facts[*] ? (@.key == "weight")'),
            'workouts',coalesce((select jsonb_agg(jsonb_build_object('id',w->'id','session_type',w->'session_type',
              'duration_minutes',w->'duration_minutes','distance_km',w->'distance_km','calories_kcal',w->'calories_kcal') order by n)
              from jsonb_array_elements(day.result->'workouts') with ordinality as workouts(w,n)),'[]'::jsonb))
            else '{}'::jsonb end result
        from health_daily_summaries day
        left join health_sleep_sessions session on session.id=day.result#>>'{sleep,id}'
          and session.subject_id=day.subject_id and session.wake_date=day.occurred_on and session.effective
        where day.subject_id=${subjectId} and day.occurred_on between ${to}::date-(${period}::int-1) and ${to}::date
        order by day.occurred_on,day.updated_at desc,day.revision desc,day.algorithm_version`);
      return result.rows;
    },
    async healthDaily(subjectId, date) {
      const result = await database.execute(sql`
        select day.subject_id,day.occurred_on,day.algorithm_version,day.source_set_hash,day.revision,day.updated_at,
          case when day.result#>>'{sleep,id}' is null then day.result else
            jsonb_set(day.result,'{sleep,window}',jsonb_build_object(
              'started_at',session.started_at,'ended_at',session.ended_at,'time_zone',session.time_zone)) end result
        from health_daily_summaries day
        left join health_sleep_sessions session on session.id=day.result#>>'{sleep,id}'
          and session.subject_id=day.subject_id and session.wake_date=day.occurred_on and session.effective
        where day.subject_id=${subjectId} and day.occurred_on=${date}
        order by day.updated_at desc limit 1`);
      return result.rows[0];
    },
    async healthSleepNights(subjectId, from, to) {
      const result = await database.execute<import("@shadow/kernel").SleepInsightNight>(
        sql`select distinct on (session.wake_date) session.wake_date::text wake_date,session.time_zone,session.started_at::text started_at,session.ended_at::text ended_at,session.total_minutes,session.deep_minutes,session.light_minutes,session.rem_minutes,coalesce(instance.source_type,'manual') source_type from health_sleep_sessions session left join health_raw_records raw on raw.id=session.raw_id left join health_source_instances instance on instance.id=raw.source_instance_id where session.subject_id=${subjectId} and session.wake_date between ${from}::date and ${to}::date and session.effective order by session.wake_date,${sql.raw(sleepDurationSql)} desc nulls last,session.revision desc,session.id`,
      );
      return result.rows;
    },
    async healthRecord(subjectId, id) {
      const result = await database.execute<{
        kind: string;
        fact: Record<string, unknown>;
        source: Record<string, unknown> | null;
        raw: Record<string, unknown> | null;
      }>(sql`with fact as(
      select 'measurement'::text kind,(to_jsonb(m)-'subject_id')||jsonb_build_object('value',m.value::text,'can_void',m.raw_id is null) fact,m.source_id,m.raw_id from health_measurements m where m.id=${id} and m.subject_id=${subjectId} and m.effective
      union all select 'observation',(to_jsonb(o)-'subject_id')||jsonb_build_object('value',o.value::text,'related_observations',coalesce((select jsonb_agg(jsonb_build_object('id',related.id,'metric_key',related.metric_key,'value',related.value::text,'unit',related.unit,'original_field',related.original_field,'autofilled',related.autofilled) order by related.position,related.id) from health_observations related where related.subject_id=o.subject_id and related.group_id=o.group_id and related.raw_id=o.raw_id and related.raw_version=o.raw_version and related.effective),'[]'::jsonb)),null,o.raw_id from (select * from health_observations candidate where (candidate.id=${id} or candidate.raw_id=${id}) and candidate.subject_id=${subjectId} and candidate.effective order by (candidate.id=${id}) desc,(candidate.metric_key='weight') desc,candidate.position,candidate.id limit 1) o
      union all select 'daily_wellbeing',to_jsonb(w)-'subject_id',null,w.raw_id from health_daily_wellbeing w where w.id=${id} and w.subject_id=${subjectId} and w.effective
      union all select 'sleep_session',to_jsonb(s)-'subject_id',null,s.raw_id from health_sleep_sessions s where s.id=${id} and s.subject_id=${subjectId} and s.effective
      union all select 'workout_session',to_jsonb(ws)-'subject_id',null,ws.raw_id from health_workout_sessions ws where ws.id=${id} and ws.subject_id=${subjectId} and ws.effective
      union all select 'daily_activity',(to_jsonb(a)-'subject_id')||jsonb_build_object('device_calories_kcal',a.device_calories_kcal::text,'workout_calories_kcal',a.workout_calories_kcal::text,'effective_calories_kcal',a.effective_calories_kcal::text),null,a.raw_id from health_daily_activity a where a.id=${id} and a.subject_id=${subjectId} and a.effective
      union all select 'habit_log',to_jsonb(h)-'subject_id',null,h.raw_id from health_habit_logs h where h.id=${id} and h.subject_id=${subjectId} and h.effective
    ) select fact.kind,fact.fact,coalesce((select to_jsonb(source)-'subject_id' from sources source where source.id=fact.source_id and source.subject_id=${subjectId}),(select jsonb_build_object('id',instance.id,'kind',instance.source_type,'external_id',null,'captured_on',null,'captured_at',null,'time_zone',null,'original_text',null,'asset_version_id',null,'revision',1) from health_raw_records raw join health_source_instances instance on instance.id=raw.source_instance_id and instance.subject_id=raw.subject_id where raw.id=fact.raw_id and raw.subject_id=${subjectId})) source,(select jsonb_build_object('id',raw.id,'record_type',raw.record_type,'client_record_id',raw.client_record_id,'current_version',raw.current_version,'state',raw.state,'parse_version',raw.parse_version,'source_instance_id',raw.source_instance_id,'source_type',instance.source_type,'source_instance_key',instance.instance_key) from health_raw_records raw left join health_source_instances instance on instance.id=raw.source_instance_id and instance.subject_id=raw.subject_id where raw.id=fact.raw_id and raw.subject_id=${subjectId}) raw from fact limit 1`);
      const row = result.rows[0];
      if (row && (row.kind === "sleep_session" || row.kind === "workout_session")) {
        Object.assign(row.fact, await readSamsungSession(database, subjectId, row.kind, row.fact, row.raw));
      }
      return row;
    },
    ...travelStore(database),
    async screenshotSource(subjectId, itemId, includeLedger) {
      const r = await database.execute<{
        app_package: string | null;
        text: string | null;
      }>(sql`select c.app_package,a.text
        from capture_screenshot_sources c left join activity_captures a on a.subject_id=c.subject_id and a.library_item_id=c.item_id
          and a.device_id='screenshot_capture' and a.deleted_at is null
        where c.subject_id=${subjectId} and c.item_id=${itemId} and c.deleted_at is null limit 1`);
      const row = r.rows[0];
      if (!row || !includeLedger) return row;
      const order = await readOrderLinkForItem(database, subjectId, itemId);
      return order ? { ...row, orderRecordId: order.ledger?.record_id ?? null } : row;
    },
    async screenshotRecord(subjectId, itemId, transactionId, amount) {
      // Only a captured activity explicitly attached to this original can supply the account binding.
      const matches = await database.execute<{ record_id: string }>(sql`with origins as (
        select o.record_id,o.platform,o.source_account from activity_captures a
        join capture_order_sources s on s.capture_id=a.id join capture_orders o on o.id=s.order_id and o.subject_id=a.subject_id
        where a.subject_id=${subjectId} and a.library_item_id=${itemId} and a.deleted_at is null and not o.conflict
          and s.fields->>'transaction_id'=${transactionId} and o.status='paid'
      ), candidates as (
        select record_id from origins where record_id is not null
        union select c.linked_record_id from origins o join money_import_candidates c
          on c.subject_id=${subjectId} and c.platform=o.platform and c.source_account=o.source_account
          and c.external_id=${transactionId} and c.identity_kind='expense' and c.status='confirmed'
        where c.linked_record_id is not null and o.platform in ('alipay','wechat')
      )
      select distinct candidate.record_id from candidates candidate
      join consumption_records r on r.id=candidate.record_id and r.subject_id=${subjectId} and r.state='confirmed'
      join money_entries m on m.record_id=r.id and m.subject_id=r.subject_id and m.entry_type='expense'
        and m.currency='CNY' and m.amount=${amount}::numeric
      limit 2`);
      return matches.rows.length === 1 ? matches.rows[0]!.record_id : null;
    },
    async libraryItem(subjectId, id) {
      const result = await database.execute(sql`select
      jsonb_build_object('id',item.id,'title',item.title,'item_type',item.item_type,'current_revision',item.current_revision,'source_id',item.source_id,'state',item.state,'created_at',to_char(item.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')) item,
      coalesce((select jsonb_agg(jsonb_build_object('item_id',revision.item_id,'revision',revision.revision,'text',revision.text,'url',revision.url,'tags',revision.tags,'document_date',revision.document_date::text,'category',revision.category,'source_processing_job_id',revision.source_processing_job_id,'reason',revision.reason,'created_at',to_char(revision.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')) order by revision.revision desc) from library_revisions revision where revision.item_id=item.id),'[]'::jsonb) revisions,
      coalesce((select jsonb_agg(jsonb_build_object('source',jsonb_build_object('id',source.id,'kind',source.kind,'external_id',source.external_id,'captured_on',source.captured_on::text,'captured_at',case when source.captured_at is null then null else to_char(source.captured_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') end,'time_zone',source.time_zone,'original_text',source.original_text,'asset_version_id',source.asset_version_id,'revision',source.revision),'asset',case when version.id is null then null else jsonb_build_object('id',version.id,'asset_id',version.asset_id,'media_type',asset.media_type,'sha256',version.sha256,'byte_size',version.byte_size::text,'created_at',to_char(version.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')) end)) from sources source left join asset_versions version on version.id=source.asset_version_id left join assets asset on asset.id=version.asset_id where source.subject_id=${subjectId} and source.id=item.source_id),'[]'::jsonb) sources,
      coalesce((select jsonb_agg(jsonb_build_object('id',annotation.id,'item_id',annotation.item_id,'anchor',annotation.anchor,'note',annotation.note,'revision',annotation.revision,'created_at',to_char(annotation.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')) order by annotation.created_at,annotation.id) from library_annotations annotation where annotation.item_id=item.id and annotation.subject_id=${subjectId}),'[]'::jsonb) annotations,
      coalesce((select jsonb_agg(jsonb_build_object('id',derivation.id,'item_id',derivation.item_id,'source_asset_version_id',derivation.source_asset_version_id,'derived_asset_version_id',derivation.derived_asset_version_id,'kind',derivation.kind,'processor_version',derivation.processor_version,'created_at',to_char(derivation.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')) order by derivation.created_at,derivation.id) from library_derivations derivation where derivation.item_id=item.id and derivation.subject_id=${subjectId}
        and (not exists(select 1 from order_screenshot_sources shot where shot.item_id=item.id)
          or exists(select 1 from library_processing_jobs safe where safe.item_id=item.id and safe.derived_asset_version_id=derivation.derived_asset_version_id and safe.order_text_redacted))),'[]'::jsonb) derivations,
      coalesce((select jsonb_agg(jsonb_build_object('id',proof.id,'item_id',proof.item_id,'revision',proof.revision,'content_hash',proof.content_hash,'asset_hashes',proof.asset_hashes,'created_at',to_char(proof.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')) order by proof.revision) from library_proofs proof where proof.item_id=item.id and proof.subject_id=${subjectId}),'[]'::jsonb) proofs,
      coalesce((select jsonb_agg(jsonb_build_object('id',job.id,'item_id',job.item_id,'source_asset_version_id',job.source_asset_version_id,'kind',job.kind,'requested_processor',job.requested_processor,'state',job.state,'attempts',job.attempts,'derived_asset_version_id',case when job.order_text_redacted or not exists(select 1 from order_screenshot_sources shot where shot.item_id=item.id) then job.derived_asset_version_id end,'processor_version',job.processor_version,'suggestion',job.suggestion,'last_error',job.last_error,'started_at',case when job.started_at is null then null else to_char(job.started_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') end,'finished_at',case when job.finished_at is null then null else to_char(job.finished_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') end,'lease_expires_at',case when job.lease_expires_at is null then null else to_char(job.lease_expires_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') end,'created_at',to_char(job.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'updated_at',to_char(job.updated_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')) order by job.created_at desc,job.id) from library_processing_jobs job where job.item_id=item.id and job.subject_id=${subjectId}),'[]'::jsonb) processing_jobs,
      coalesce((select jsonb_agg(jsonb_build_object('id',snippet.id,'item_id',snippet.item_id,'job_id',snippet.job_id,'item_revision',snippet.item_revision,'ordinal',snippet.ordinal,'text',snippet.text,'locator',snippet.locator,'created_at',to_char(snippet.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')) order by snippet.item_revision desc,snippet.ordinal) from library_snippets snippet where snippet.item_id=item.id and snippet.subject_id=${subjectId}),'[]'::jsonb) snippets,
      (select jsonb_build_object('item_id',reading.item_id,'item_revision',reading.item_revision,'locator',reading.locator,'progress',reading.progress,'state',reading.state,'updated_at',to_char(reading.updated_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')) from library_reading_states reading where reading.item_id=item.id and reading.subject_id=${subjectId}) reading_state,
      coalesce((select jsonb_agg(jsonb_build_object('id',link.id,'item_id',link.item_id,'legacy_uri',link.legacy_uri,'algorithm',link.algorithm,'source_asset_version_id',link.source_asset_version_id,'signed_content_sha256',link.signed_content_sha256,'verification_state',link.verification_state,'verification_error',link.verification_error,'checked_at',case when link.checked_at is null then null else to_char(link.checked_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') end,'created_at',to_char(link.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')) order by link.created_at,link.id) from library_legacy_links link where link.item_id=item.id and link.subject_id=${subjectId}),'[]'::jsonb) legacy_links,
      to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as_of
      from library_items item where item.id=${id} and item.subject_id=${subjectId}`);
      const row = result.rows[0];
      if (!row) return;
      const progress = (await readOrderScreenshotProgress(database, subjectId, [id])).get(id);
      return { ...row, ...(progress ? { order_screenshot: progress } : {}) };
    },
    async libraryProcessingQueue(subjectId, kind, limit) {
      const [result, clock] = await Promise.all([
        database.execute(
          sql`select job.id,job.item_id,job.source_asset_version_id,job.kind,job.requested_processor,job.state,job.attempts,case when job.lease_expires_at is null then null else to_char(job.lease_expires_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') end lease_expires_at,to_char(job.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') created_at,item.title,asset.media_type,version.sha256,version.byte_size::text byte_size from library_processing_jobs job join library_items item on item.id=job.item_id and item.subject_id=job.subject_id join asset_versions version on version.id=job.source_asset_version_id join assets asset on asset.id=version.asset_id where job.subject_id=${subjectId} and (job.state='queued' or (job.state='running' and job.lease_expires_at<=clock_timestamp())) and (${kind ?? null}::text is null or job.kind=${kind ?? null}) order by job.created_at,job.id limit ${limit}`,
        ),
        database.execute(
          sql`select to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as_of`,
        ),
      ]);
      return { items: result.rows, as_of: clock.rows[0]!.as_of };
    },
    async agentContextPack(subjectId, id, threadId) {
      const result = await database.execute(
        sql`select id,thread_id,object_refs,case when valid_from is null then null else to_char(valid_from at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') end valid_from,case when valid_to is null then null else to_char(valid_to at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') end valid_to,to_char(expires_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') expires_at,state,to_char(created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') created_at from agent_context_packs where id=${id} and subject_id=${subjectId} and state='active' and expires_at>now() and (thread_id is null or thread_id=${threadId ?? null}) and ${agentRefsAvailable(subjectId, sql`object_refs`)}`,
      );
      return result.rows[0];
    },
    async agentContext(subjectId, options) {
      return readAgentContext(database, subjectId, options);
    },
    async agentMemories(subjectId, category, limit) {
      const [result, clock] = await Promise.all([
        database.execute<Record<string, unknown>>(
          sql`select id,category,memory_key,value,evidence_refs,algorithm_version,state,revision,to_char(updated_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') updated_at from user_memories where subject_id=${subjectId} and state='active' and (${category ?? null}::text is null or category=${category ?? null}) and ${agentRefsAvailable(subjectId, sql`evidence_refs`)} order by updated_at desc,id desc limit ${limit}`,
        ),
        database.execute(
          sql`select to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as_of`,
        ),
      ]);
      return {
        items: result.rows.filter((memory) => {
          if (memory.category === "explicit_preference") return true;
          try {
            return (
              sha256Fingerprinter.fingerprint(memory.value) ===
              sha256Fingerprinter.fingerprint(
                computeAgentAggregate(
                  String(memory.algorithm_version),
                  memory.evidence_refs as Array<{ kind: string; id: string; revision: number }>,
                ),
              )
            );
          } catch {
            return false;
          }
        }),
        asOf: String(clock.rows[0]!.as_of),
      };
    },
    async notifications(subjectId, options) {
      const beforeAt = options.before?.at ?? null,
        beforeId = options.before?.id ?? null,
        snapshot =
          options.asOf ??
          String(
            (
              await database.execute(
                sql`select to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as_of`,
              )
            ).rows[0]!.as_of,
          );
      const result =
        await database.execute(sql`select notification.source_type _source_type,notification.source_id _source_id,
        (select job.item_id from library_processing_jobs job where job.id=notification.source_id and job.subject_id=notification.subject_id) _library_item_id,
        (select occurrence.due_on::text from recurring_occurrences occurrence join recurring_plans plan on plan.id=occurrence.plan_id where occurrence.id=notification.source_id and plan.subject_id=notification.subject_id) _due_on,
        notification.id,notification.kind,notification.redacted_title title,notification.redacted_body body,to_char(notification.scheduled_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') scheduled_at,notification.state,case when notification.snoozed_until is null then null else to_char(notification.snoozed_until at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') end snoozed_until,coalesce(read_state.state,'unread') read_state,case when not preference.enabled then 'disabled' when preference.quiet_start is not null and (case when preference.quiet_start<preference.quiet_end then (now() at time zone preference.time_zone)::time>=preference.quiet_start and (now() at time zone preference.time_zone)::time<preference.quiet_end else (now() at time zone preference.time_zone)::time>=preference.quiet_start or (now() at time zone preference.time_zone)::time<preference.quiet_end end) then 'quiet' when notification.state='snoozed' and notification.snoozed_until>now() then 'snoozed' when coalesce(notification.snoozed_until,notification.scheduled_at)>now() then 'scheduled' else 'ready' end delivery_state,coalesce((select jsonb_agg(jsonb_build_object('installation_id',delivery.installation_id,'state',delivery.state,'attempt',delivery.attempt,'revision',delivery.revision,'updated_at',to_char(delivery.updated_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')) order by delivery.updated_at desc) from notification_deliveries delivery where delivery.notification_id=notification.id and delivery.subject_id=${subjectId}),'[]'::jsonb) deliveries,to_char(coalesce(notification.snoozed_until,notification.scheduled_at) at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') _page_at from notifications notification left join notification_preferences stored on stored.subject_id=notification.subject_id left join notification_read_states read_state on read_state.notification_id=notification.id and read_state.subject_id=notification.subject_id cross join lateral(select coalesce(stored.enabled,true) enabled,stored.quiet_start,stored.quiet_end,coalesce(stored.time_zone,'UTC') time_zone) preference where notification.subject_id=${subjectId} and notification.state in('pending','snoozed') and notification.created_at<=${snapshot}::timestamptz
        ${options.readState ? sql`and coalesce(read_state.state,'unread')=${options.readState}` : sql``}
        ${
          options.timing
            ? sql`and coalesce(notification.snoozed_until,notification.scheduled_at)
          ${options.timing === "due" ? sql`<=` : sql`>`} ${snapshot}::timestamptz`
            : sql``
        }
        and (${beforeAt}::timestamptz is null or coalesce(notification.snoozed_until,notification.scheduled_at)>${beforeAt}::timestamptz or (coalesce(notification.snoozed_until,notification.scheduled_at)=${beforeAt}::timestamptz and notification.id>${beforeId})) order by coalesce(notification.snoozed_until,notification.scheduled_at),notification.id limit ${options.limit + 1}`);
      const preference = await database.execute(
        sql`select enabled,quiet_start::text,quiet_end::text,time_zone,revision,to_char(updated_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') updated_at from notification_preferences where subject_id=${subjectId}`,
      );
      return {
        items: result.rows.slice(0, options.limit),
        hasMore: result.rows.length > options.limit,
        preferences: preference.rows[0] ?? {
          enabled: true,
          quiet_start: null,
          quiet_end: null,
          time_zone: "UTC",
          revision: 0,
          updated_at: null,
        },
        asOf: snapshot,
      };
    },
    async ownedItems(subjectId, state, limit, visibility, id, query, page) {
      const window = page?.window;
      const deadline = !window
        ? sql``
        : window.kind === "past"
          ? sql`and item.ownership_state='owned' and (item.return_by<${window.on}::date or item.warranty_ends_on<${window.on}::date)`
          : sql`and item.ownership_state='owned' and ${window.kind === "return" ? sql`item.return_by` : sql`item.warranty_ends_on`}
            between ${window.on}::date and ${window.on}::date + ${window.days}::int`;
      const items = await database.execute<
          Record<string, unknown>
        >(sql`${storageTree(subjectId)} select item.id,item.name,item.ownership_state,
        case when item.acquisition_amount is not null then jsonb_build_object('amount',item.acquisition_amount::text,'currency',item.acquisition_currency) end acquisition_cost,
        item.location,coalesce(to_jsonb(tree.path),item.location_path) location_path,item.started_on::text,item.warranty_ends_on::text,item.return_by::text,item.purchase_item_id,item.revision,to_char(item.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') created_at,to_char(item.updated_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') updated_at from owned_items item left join tree on tree.id=item.container_id where item.subject_id=${subjectId} and (${id ?? null}::text is null or item.id=${id ?? null}) and (${state ?? null}::text is null or item.ownership_state=${state ?? null}) ${
          query
            ? sql`and strpos(lower(concat_ws(' ',item.name,array_to_string(tree.path,' '),case when tree.id is null then item.location end,case when tree.id is null then
          array_to_string(array(select jsonb_array_elements_text(item.location_path)),' ') end)),lower(${query}))>0`
            : sql``
        }
        ${deadline} order by item.updated_at desc,item.id desc limit ${limit} offset ${page?.offset ?? 0}`),
        ids = items.rows.map((item) => String(item.id));
      if (!ids.length) return { items: [], as_of: new Date().toISOString() };
      const [purchases, documents, events] = await Promise.all([
          visibility.purchase
            ? database.execute<Record<string, unknown>>(sql`select owned.id owned_item_id,
          jsonb_build_object('purchase_item_id',i.id,'purchase_id',p.id,'record_id',p.record_id,'raw_name',i.raw_name,
            'quantity',i.quantity::text,'unit',i.unit,'line_amount',i.line_amount::text)
          || case when r.state='confirmed' and i.detail_role<>'folded_summary' then jsonb_build_object('occurred_on',p.occurred_on::text)
            ${
              visibility.money
                ? sql`|| jsonb_build_object('pricing',jsonb_build_object('currency',p.currency,'discount',coalesce(s.discount,0)::text,
              'refund',coalesce(ref.line_refund,0)::text,'unallocated',coalesce(ref.unassigned,false),
              'pieces',trim_scale(case when s.unit='件' and trunc(s.pack_count*s.pack_size)=s.pack_count*s.pack_size then s.pack_count*s.pack_size
                when s.unit is null and (i.unit is null or i.unit in ('件','个','台','套','双','把','只','本','部','款','块','支','张','条','副','辆','顶','根','盒','包')) then i.quantity end)::text))`
                : sql``
            }
            else '{}'::jsonb end value
          from owned_items owned join purchase_items i on i.id=owned.purchase_item_id join purchases p on p.id=i.purchase_id and p.subject_id=${subjectId}
          join consumption_records r on r.id=p.record_id
          ${
            visibility.money
              ? sql`left join purchase_price_specs s on s.purchase_item_id=i.id and s.subject_id=p.subject_id
            ${lineRefunds()}`
              : sql``
          }
          where owned.id in (${sql.join(
            ids.map((id) => sql`${id}`),
            sql`,`,
          )})`)
            : Promise.resolve({ rows: [] }),
          database.execute<Record<string, unknown>>(
            sql`select document.owned_item_id,document.library_item_id,document.library_revision,document.role${visibility.library ? sql`,item.title` : sql``} from owned_item_documents document ${visibility.library ? sql`join library_items item on item.id=document.library_item_id and item.subject_id=${subjectId}` : sql``} where document.owned_item_id in (${sql.join(
              ids.map((id) => sql`${id}`),
              sql`,`,
            )}) order by document.owned_item_id,document.role,document.library_item_id`,
          ),
          database.execute<Record<string, unknown>>(
            sql`select event.id,event.owned_item_id,event.event_kind,event.occurred_on::text,event.note,event.revision,to_char(event.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') created_at,event.document_library_item_id,event.document_library_revision${
              visibility.money
                ? sql`,event.cost_entry_id,entry.amount::text cost_amount,entry.currency cost_currency,
          exists(select 1 from owned_items o join purchase_items l on l.id=o.purchase_item_id join purchases p on p.id=l.purchase_id
            where o.id=event.owned_item_id and p.record_id=entry.record_id) same_purchase`
                : sql``
            }${visibility.library ? sql`,document.title document_title` : sql``} from owned_item_events event ${
              visibility.money
                ? sql`left join money_entries entry on entry.id=event.cost_entry_id and entry.subject_id=${subjectId}
          and entry.entry_type='expense' and exists(select 1 from consumption_records r where r.id=entry.record_id and r.state='confirmed')`
                : sql``
            } ${visibility.library ? sql`left join library_items document on document.id=event.document_library_item_id and document.subject_id=${subjectId}` : sql``} where event.owned_item_id in (${sql.join(
              ids.map((id) => sql`${id}`),
              sql`,`,
            )}) order by event.owned_item_id,event.occurred_on desc,event.id desc`,
          ),
        ]),
        purchaseBy = new Map(purchases.rows.map((row) => [String(row.owned_item_id), row.value])),
        documentsBy = rowsBy(documents.rows, (row) => String(row.owned_item_id)),
        eventsBy = rowsBy(events.rows, (row) => String(row.owned_item_id));
      return {
        items: items.rows.map((item) => ({
          ...item,
          purchase: purchaseBy.get(String(item.id)) ?? null,
          documents: (documentsBy.get(String(item.id)) ?? []).map(
            ({ owned_item_id: _, ...document }) => document,
          ),
          events: (eventsBy.get(String(item.id)) ?? []).map(({ owned_item_id: _, ...event }) => event),
        })),
        as_of: new Date().toISOString(),
      };
    },
    lifeReviews: listReviews(database),
    async lifeProjects(subjectId, state, limit, authorizedKinds, id, filter) {
      const term = filter?.query,
        due = filter?.actionDue;
      const deadline =
        due === "overdue"
          ? sql`and a.due_on<${filter?.on}::date`
          : due === "today"
            ? sql`and a.due_on=${filter?.on}::date`
            : due === "undated"
              ? sql`and a.due_on is null`
              : sql``;
      const projects = await database.execute<Record<string, unknown>>(sql`
        select id,title,goal,starts_on::text,ends_on::text,state,revision,
          to_char(created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') created_at,
          to_char(updated_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') updated_at
        from life_projects p where subject_id=${subjectId} and (${id ?? null}::text is null or id=${id ?? null})
          and (${state ?? null}::text is null or state=${state ?? null})
          ${
            term
              ? sql`and (strpos(lower(concat_ws(' ',p.title,p.goal)),lower(${term}))>0
            or exists(select 1 from life_project_milestones m where m.project_id=p.id and strpos(lower(m.title),lower(${term}))>0)
            or exists(select 1 from action_items a where a.project_id=p.id and a.subject_id=p.subject_id
              and strpos(lower(a.title),lower(${term}))>0))`
              : sql``
          }
          ${
            due
              ? sql`and exists(select 1 from action_items a where a.project_id=p.id and a.subject_id=p.subject_id
            and a.state='open' ${deadline})`
              : sql``
          }
        order by p.updated_at desc,p.id desc limit ${limit} offset ${filter?.offset ?? 0}`),
        ids = projects.rows.map((row) => String(row.id));
      if (!ids.length) return { items: [], as_of: new Date().toISOString() };
      const [milestones, links, actions] = await Promise.all([
          database.execute<Record<string, unknown>>(
            sql`select id,project_id,title,due_on::text,state,position from life_project_milestones where project_id in (${sql.join(
              ids.map((id) => sql`${id}`),
              sql`,`,
            )}) order by project_id,position`,
          ),
          authorizedKinds.length
            ? database.execute<Record<string, unknown>>(
                sql`select link.project_id,link.ref_kind,link.ref_id,link.ref_revision,link.role from life_project_links link where link.project_id in (${sql.join(
                  ids.map((id) => sql`${id}`),
                  sql`,`,
                )}) and link.ref_kind in (${sql.join(
                  authorizedKinds.map((kind) => sql`${kind}`),
                  sql`,`,
                )}) and (link.ref_kind<>'trip' or exists(select 1 from trips trip where trip.id=link.ref_id and (trip.subject_id=${subjectId} or exists(select 1 from trip_members member where member.trip_id=trip.id and member.subject_id=${subjectId})))) order by link.project_id,link.ref_kind,link.ref_id,link.role`,
              )
            : Promise.resolve({ rows: [] }),
          database.execute<Record<string, unknown>>(
            sql`select action.id,action.project_id,action.title,action.due_on::text,to_char(action.scheduled_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') scheduled_at,action.scheduled_time_zone,action.state,action.recurring_occurrence_id,action.health_habit_id,action.revision,to_char(action.updated_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') updated_at,coalesce(occurrence.state,habit.state) source_state from action_items action left join recurring_occurrences occurrence on occurrence.id=action.recurring_occurrence_id left join health_habit_definitions habit on habit.id=action.health_habit_id where action.project_id in (${sql.join(
              ids.map((id) => sql`${id}`),
              sql`,`,
            )}) order by action.project_id,action.state,action.due_on nulls last,action.id`,
          ),
        ]),
        milestonesBy = rowsBy(milestones.rows, (row) => String(row.project_id)),
        linksBy = rowsBy(links.rows, (row) => String(row.project_id)),
        actionsBy = rowsBy(actions.rows, (row) => String(row.project_id)),
        canRecurring = authorizedKinds.includes("recurring_plan"),
        canHealth = authorizedKinds.includes("health_plan");
      return {
        items: projects.rows.map((project) => ({
          ...project,
          milestones: (milestonesBy.get(String(project.id)) ?? []).map(
            ({ project_id: _, ...value }) => value,
          ),
          links: (linksBy.get(String(project.id)) ?? []).map(({ project_id: _, ...value }) => value),
          actions: (actionsBy.get(String(project.id)) ?? []).map(({ project_id: _, ...raw }) => {
            const value = { ...raw };
            if (!canRecurring) {
              delete value.recurring_occurrence_id;
              if (raw.recurring_occurrence_id) delete value.source_state;
            }
            if (!canHealth) {
              delete value.health_habit_id;
              if (raw.health_habit_id) delete value.source_state;
            }
            return value;
          }),
        })),
        as_of: new Date().toISOString(),
      };
    },
    async planningAgenda(subjectId, input) {
      const result = await database.execute<{
        source_kind: "project_action" | "recurring_occurrence" | "health_habit";
        source_id: string;
        source_key: string;
        title: string;
        state:
          | "open"
          | "pending"
          | "reminded"
          | "snoozed"
          | "handled"
          | "completed"
          | "dismissed"
          | "cancelled"
          | "not_applicable";
        due_on: string;
        due_at: string | null;
        target_kind: "project" | "money_occurrence" | "health_habit";
        target_id: string;
        project_id: string | null;
        original_due_on: string | null;
        action_capability: "life.save_action_item" | "money.set_occurrence_state" | null;
        action_target_id: string | null;
        expected_revision: number | null;
      }>(sql`with agenda as(
        select 'project_action'::text source_kind,action.id source_id,'project_action:'||action.id source_key,
          action.title,action.state,action.due_on,action.scheduled_at due_at,'project'::text target_kind,
          action.project_id target_id,action.project_id,'life.save_action_item'::text action_capability,
          action.id action_target_id,action.revision expected_revision,null::date original_due_on
        from action_items action join life_projects project on project.id=action.project_id and project.subject_id=action.subject_id
        where ${input.includeProjects} and action.subject_id=${subjectId}
          and action.recurring_occurrence_id is null and action.health_habit_id is null
          and action.due_on>=${input.fromOn}::date and action.due_on<${input.toOnExclusive}::date
          ${input.openOnly ? sql`and project.state='active' and action.state='open'` : sql``}
        union all
        select 'recurring_occurrence',occurrence.id,'recurring_occurrence:'||occurrence.id,plan.title,occurrence.state,
          occurrence.effective_due_on,coalesce(occurrence.snoozed_until,
            (occurrence.effective_due_on+plan.local_time::time) at time zone plan.time_zone),
          'money_occurrence',occurrence.id,case when ${input.includeProjects} then action.project_id end,
          'money.set_occurrence_state',occurrence.id,occurrence.revision,occurrence.due_on
        from recurring_occurrences occurrence join recurring_plans plan on plan.id=occurrence.plan_id
        left join action_items action on action.recurring_occurrence_id=occurrence.id and action.subject_id=${subjectId}
        where ${input.includeMoney} and plan.subject_id=${subjectId}
          and occurrence.effective_due_on>=${input.fromOn}::date and occurrence.effective_due_on<${input.toOnExclusive}::date
          ${input.openOnly ? sql`and plan.state='active' and occurrence.state in ('pending','reminded','snoozed')` : sql``}
        union all
        select 'health_habit',action.health_habit_id,'health_habit:'||action.health_habit_id||':'||action.due_on::text,
          action.title,action.state,action.due_on,action.scheduled_at,'health_habit',action.health_habit_id,
          action.project_id,'life.save_action_item',action.id,action.revision,null::date
        from action_items action join health_habit_definitions habit on habit.id=action.health_habit_id and habit.subject_id=action.subject_id
        join life_projects project on project.id=action.project_id and project.subject_id=action.subject_id
        where ${input.includeHealth && input.includeProjects} and action.subject_id=${subjectId}
          and action.due_on>=${input.fromOn}::date and action.due_on<${input.toOnExclusive}::date
          ${input.openOnly ? sql`and habit.state='active' and project.state='active' and action.state='open'` : sql``}
          and not exists(select 1 from action_items newer where newer.subject_id=action.subject_id
            and newer.health_habit_id=action.health_habit_id and newer.due_on=action.due_on
            and (newer.updated_at,newer.id)>(action.updated_at,action.id))
      ) select source_kind,source_id,source_key,title,state,due_on::text,
          to_char(due_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') due_at,
          target_kind,target_id,project_id,action_capability,action_target_id,expected_revision,original_due_on::text
        from agenda order by case when state in('open','pending','reminded','snoozed') then 0 else 1 end,
          due_on,agenda.due_at nulls last,source_key limit ${input.limit + 1} offset ${input.offset}`);
      const rows = result.rows.slice(0, input.limit).map((row) => ({
        source_kind: row.source_kind,
        source_id: row.source_id,
        source_key: row.source_key,
        title: row.title,
        state: row.state,
        due_on: row.due_on,
        due_at: row.due_at,
        target: {
          kind: row.target_kind,
          id: row.target_id,
          project_id: row.project_id,
          ...(row.original_due_on ? { original_due_on: row.original_due_on } : {}),
        },
        primary_action:
          row.action_capability && row.action_target_id && row.expected_revision
            ? {
                capability: row.action_capability,
                target_id: row.action_target_id,
                expected_revision: row.expected_revision,
              }
            : null,
      }));
      return { items: rows, truncated: result.rows.length > input.limit, asOf: new Date().toISOString() };
    },
    async mealPlanning(subjectId, limit, exact, day, stockOffset = 0, filter) {
      const dayFilter = day
        ? sql`and exists(select 1 from meal_plan_entries entry where entry.meal_plan_id=meal_plans.id and entry.plan_date=${day.date}::date) ${day.after ? sql`and id>${day.after}` : sql``}`
        : sql``;
      const planOrder = day ? sql`id asc` : sql`updated_at desc,id desc`;
      let stockFilter =
        exact?.kind === "food_stock_lot" ? sql`and lot.id=${exact.id}` : exact ? sql`and false` : sql``;
      if (!exact && filter) {
        const { q, state, on, soonDays } = filter;
        if (q)
          stockFilter.append(
            sql` and strpos(lower(normalize(lot.name,NFKC)),lower(normalize(${q}::text,NFKC)))>0`,
          );
        // Limit only the lot list. Shopping deficits must continue to include all valid lots.
        if (state === "empty") stockFilter.append(sql` and lot.quantity=0`);
        else if (state) {
          stockFilter.append(sql` and lot.quantity>0`);
          if (state === "unknown") stockFilter.append(sql` and lot.expires_on is null`);
          if (state === "past") stockFilter.append(sql` and lot.expires_on<${on}::date`);
          if (state === "soon") stockFilter.append(sql` and lot.expires_on>=${on}::date`);
          if (state === "urgent" || state === "soon")
            stockFilter.append(sql` and lot.expires_on<=${on}::date+${soonDays}::int`);
        }
      }
      const planFilter = !exact
        ? sql``
        : exact.kind === "meal_plan"
          ? sql`and id=${exact.id}`
          : exact.kind === "shopping_list"
            ? sql`and id=(select meal_plan_id from shopping_lists where subject_id=${subjectId} and id=${exact.id})`
            : sql`and false`;
      const listFilter = !exact
        ? sql``
        : exact.kind === "shopping_list"
          ? sql`and id=${exact.id}`
          : sql`and false`;
      const stock = await database.execute<
        Record<string, unknown>
      >(sql`select lot.id,lot.name,lot.quantity::text,lot.unit,lot.expires_on::text,lot.note,lot.revision,purchase.record_id purchase_record_id
      from food_stock_lots lot left join purchase_items item on item.id=lot.purchase_item_id
      left join purchases purchase on purchase.id=item.purchase_id and purchase.subject_id=lot.subject_id
      where lot.subject_id=${subjectId} ${stockFilter} order by (lot.quantity>0) desc,lot.expires_on nulls last,lot.updated_at desc,lot.id desc limit 101 offset ${stockOffset}`);
      const stock_truncated = stock.rows.length > 100,
        stock_lots = stock.rows
          .slice(0, 100)
          .map((lot) => ({ ...lot, quantity: trimNumeric(String(lot.quantity)) }));
      const plans = await database.execute<Record<string, unknown>>(
          sql`select id,title,starts_on::text,ends_on::text,time_zone,state,revision,to_char(created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') created_at,to_char(updated_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') updated_at from meal_plans where subject_id=${subjectId} ${planFilter} ${dayFilter} order by ${planOrder} limit ${limit}`,
        ),
        ids = plans.rows.map((row) => String(row.id));
      if (!ids.length)
        return {
          meal_plans: [],
          shopping_lists: [],
          stock_lots,
          stock_truncated,
          as_of: new Date().toISOString(),
        };
      const [entries, lists] = await Promise.all([
          database.execute<Record<string, unknown>>(
            sql`select id,meal_plan_id,plan_date::text,meal_type,title,servings::text,recipe_id,recipe_revision,recipe_snapshot,position from meal_plan_entries where meal_plan_id in (${sql.join(
              ids.map((id) => sql`${id}`),
              sql`,`,
            )}) order by meal_plan_id,plan_date,position`,
          ),
          database.execute<Record<string, unknown>>(
            sql`select id,meal_plan_id,meal_plan_revision,title,state,revision,required_on::text,shortfall_on::text,to_char(created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') created_at,to_char(updated_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') updated_at from shopping_lists where subject_id=${subjectId} ${listFilter} and meal_plan_id in (${sql.join(
              ids.map((id) => sql`${id}`),
              sql`,`,
            )}) order by updated_at desc,id desc limit 100`,
          ),
        ]),
        listIds = lists.rows.map((row) => String(row.id)),
        items = await shoppingItems(database, subjectId, listIds),
        entriesBy = rowsBy(entries.rows, (row) => String(row.meal_plan_id)),
        itemsBy = rowsBy(items.rows, (row) => String(row.shopping_list_id));
      return {
        stock_lots,
        stock_truncated,
        meal_plans: plans.rows.map((plan) => ({
          ...plan,
          entries: (entriesBy.get(String(plan.id)) ?? []).map(({ meal_plan_id: _, ...value }) => value),
        })),
        shopping_lists: lists.rows.map((list) => ({
          ...list,
          items: (itemsBy.get(String(list.id)) ?? []).map(({ shopping_list_id: _, ...value }) => value),
        })),
        as_of: new Date().toISOString(),
      };
    },
    async purchaseItems(subjectId, query, limit) {
      const pattern = `%${query ?? ""}%`,
        result = await database.execute(
          sql`select item.id,item.raw_name title,item.quantity::text quantity,item.unit,item.line_amount::text line_amount,purchase.occurred_on::text occurred_on,record.revision from purchase_items item join purchases purchase on purchase.id=item.purchase_id and purchase.subject_id=${subjectId} join consumption_records record on record.id=purchase.record_id and record.state='confirmed' where (${query ?? null}::text is null or lower(item.raw_name) like ${pattern}) order by purchase.occurred_on desc,item.id desc limit ${limit}`,
        );
      return { items: result.rows, as_of: new Date().toISOString() };
    },
    async foreignEntries(subjectId, tripId, limit, includeTrip, settlementState, id) {
      const result =
          await database.execute(sql`select entry.id,entry.record_id,entry.entry_type,entry.amount::text,entry.currency,entry.source_scale,entry.occurred_on::text,case when entry.occurred_at is null then null else to_char(entry.occurred_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') end occurred_at,entry.time_zone,entry.counterparty,entry.category,entry.payment_method,entry.note,entry.revision,fx.id fx_snapshot_id,fx.base_amount::text,fx.base_currency,fx.rate::text,fx.quote_convention,to_char(fx.quoted_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') quoted_at,fx.source_kind,fx.source_ref,
        case when settlement.id is not null then jsonb_build_object('id',settlement.id,'amount',settlement.amount::text,
          'currency','CNY','settled_on',settlement.settled_on::text,'source_ref',settlement.source_ref) end settlement,
        ${includeTrip ? sql`link.trip_id` : sql`null::text trip_id`},coalesce((select jsonb_agg(jsonb_build_object('id',allocation.id,'participant_label',allocation.participant_label,'original_amount',allocation.original_amount::text,'state',allocation.state,'settled_on',allocation.settled_on::text,'revision',allocation.revision,'updated_at',to_char(allocation.updated_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')) order by allocation.participant_label,allocation.id) from shared_expense_allocations allocation where allocation.money_entry_id=entry.id),'[]'::jsonb) allocations from money_entries entry join consumption_records record on record.id=entry.record_id and record.state='confirmed' left join money_fx_snapshots fx on fx.money_entry_id=entry.id and fx.subject_id=entry.subject_id and fx.original_amount=entry.amount and fx.original_currency=entry.currency
        left join money_fx_settlements settlement on settlement.money_entry_id=entry.id and settlement.subject_id=entry.subject_id
        left join trip_money_links link on link.money_entry_id=entry.id and (${includeTrip} and exists(select 1 from trips trip where trip.id=link.trip_id and (trip.subject_id=${subjectId} or exists(select 1 from trip_members member where member.trip_id=trip.id and member.subject_id=${subjectId})))) where entry.subject_id=${subjectId} and (entry.currency<>'CNY' or fx.id is not null)
        ${settlementState === "pending" ? sql`and entry.currency<>'CNY' and settlement.id is null` : settlementState === "settled" ? sql`and settlement.id is not null` : sql``}
        ${id ? sql`and entry.id=${id}` : sql``} and (${tripId ?? null}::text is null or link.trip_id=${tripId ?? null}) order by entry.occurred_on desc,entry.id desc limit ${limit}`),
        clock = await database.execute(
          sql`select to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as_of`,
        );
      return { items: result.rows, as_of: clock.rows[0]!.as_of };
    },
    async agentPersonalContext(subjectId, aliasKinds, includeMealTemplates, includeArchivedTemplates) {
      const aliases = aliasKinds.length
        ? await database.execute<Record<string, unknown>>(sql`select alias,target_kind,target_value,revision
        from personal_aliases where subject_id=${subjectId} and target_kind in (${sql.join(
          aliasKinds.map((kind) => sql`${kind}`),
          sql`,`,
        )}) order by alias`)
        : { rows: [] };
      const stateColumn = includeArchivedTemplates ? sql`,template.state` : sql``;
      const stateFilter = includeArchivedTemplates ? sql`` : sql`and template.state='active'`;
      const mealTemplates = includeMealTemplates
        ? await database.execute<
            Record<string, unknown>
          >(sql`select template.id,template.name,template.revision
        ${stateColumn},jsonb_agg(item.snapshot order by item.position) items from meal_templates template
        join meal_template_items item on item.template_id=template.id where template.subject_id=${subjectId} ${stateFilter}
        group by template.id order by template.name`)
        : { rows: [] };
      return { aliases: aliases.rows, mealTemplates: mealTemplates.rows };
    },
  };
}

function stableCursorId(subjectId: string, deviceId: string, sourceId: string, recordType: string): string {
  return `cursor_${sha256Fingerprinter.fingerprint([subjectId, deviceId, sourceId, recordType]).slice(0, 24)}`;
}

function mapOperation(row: typeof schema.operations.$inferSelect): StoredOperation {
  return {
    executionId: row.executionId,
    subjectId: row.subjectId,
    commandId: row.commandId,
    capability: row.capability,
    ...(row.legacyCapabilityVersion === null ? {} : { legacyCapabilityVersion: row.legacyCapabilityVersion }),
    fingerprint: row.fingerprint,
    result: executionResultSchema.parse(row.result),
  };
}

export class PostgresUnitOfWork implements UnitOfWork {
  readonly pool: Pool;
  readonly database: Database;
  constructor(config: PoolConfig | Pool) {
    this.pool = config instanceof Pool ? config : new Pool(config);
    this.database = drizzle(this.pool, { schema });
  }
  transaction<T>(work: (store: TransactionStore) => Promise<T>): Promise<T> {
    return this.database.transaction((transaction) => work(storeFor(transaction)));
  }
  read<T>(work: (store: TransactionStore) => Promise<T>): Promise<T> {
    return work(storeFor(this.database));
  }
  snapshot<T>(work: (store: TransactionStore) => Promise<T>): Promise<T> {
    return this.database.transaction((transaction) => work(storeFor(transaction)), {
      isolationLevel: "repeatable read",
      accessMode: "read only",
    });
  }
  async ensurePrincipal(subjectId: string): Promise<void> {
    await this.database.insert(schema.principals).values({ id: subjectId }).onConflictDoNothing();
  }
  async close(): Promise<void> {
    await this.pool.end();
  }
}
