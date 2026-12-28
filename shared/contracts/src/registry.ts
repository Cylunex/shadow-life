import {
  spendingIntentsInputSchema,
  spendingIntentsResultSchema,
  useCyclesInputSchema,
  useCyclesResultSchema,
  dailyAttentionInputSchema,
  dailyAttentionResultSchema,
  moneyPlanningRecordInputSchema,
  moneyPlanningRecordResultSchema,
  kitchenRecordInputSchema,
  kitchenRecordResultSchema,
  moneyImportRulesInputSchema,
  moneyImportRulesResultSchema,
  importMoneyFileInputSchema,
  moneyImportFileInputSchema,
  moneyImportFileResultSchema,
  moneyImportHistoryInputSchema,
  moneyImportHistoryResultSchema,
  kitchenDayInputSchema,
  kitchenDaySchema,
  recipeStockInputSchema,
  stockRecipeQuerySchema,
  stockRecipesResultSchema,
  purchasePriceSpecSchema,
  pricesInputSchema,
  pricesResultSchema,
  saveAmountEvidenceSchema,
  amountEvidenceInputSchema,
  amountEvidenceResultSchema,
  intervalEventSchema,
  intervalOccurrenceSchema,
  intervalQuerySchema,
  intervalResultSchema,
  saveDishPreferenceSchema,
  dishPreferencesInputSchema,
  dishPreferencesResultSchema,
  destinationCardSchema,
  destinationQuerySchema,
  destinationsResultSchema,
  saveWorkoutRouteSchema,
  saveRestDaySchema,
  routeComparisonInputSchema,
  routeComparisonResultSchema,
  eveningSleepInputSchema,
  eveningSleepResultSchema,
  savedFilterSchema,
  tripDiaryEntrySchema,
  savedFiltersInputSchema,
  savedFiltersResultSchema,
  tripDiaryInputSchema,
  tripDiaryResultSchema,
  rememberMerchantDishSchema,
  merchantMenuInputSchema,
  merchantMenuResultSchema,
  saveReturnCaseSchema,
  returnCasesInputSchema,
  returnCasesResultSchema,
  consumptionSourcesInputSchema,
  consumptionSourcesResultSchema,
  saveContainerSchema,
  placeItemSchema,
  railTicketInputSchema,
  railTicketResultSchema,
  containerQuerySchema,
  containerQueryResultSchema,
  labResultInputSchema,
  saveEpisodeSchema,
  labCompareInputSchema,
  labCompareResultSchema,
  episodesInputSchema,
  episodesResultSchema,
  saveClipSchema,
  saveOfflineIntervalSchema,
  clipsInputSchema,
  clipsResultSchema,
  offlineDayInputSchema,
  offlineDayResultSchema,
  reconciliationInputSchema,
  reconciliationResultSchema,
  saveTripConnectionSchema,
  tripConnectionsInputSchema,
  tripConnectionsResultSchema,
  saveMorningCheckinSchema,
  morningWindowInputSchema,
  morningWindowResultSchema,
  workoutProgressionInputSchema,
  workoutProgressionResultSchema,
  setFoodStockInputSchema,
  recordConsumableUseInputSchema,
  saveServiceCardInputSchema,
  recordServiceCardUseInputSchema,
  serviceCardsInputSchema,
  serviceCardsResultSchema,
  healthSleepInsightsInputSchema,
  healthSleepInsightsResultSchema,
  enrichPurchaseInputSchema,
  addIntakeInputSchema,
  annotateLibraryItemInputSchema,
  addMealPaymentInputSchema,
  addReservationInputSchema,
  attachMealSourceInputSchema,
  captureLibraryItemInputSchema,
  commandId,
  consumptionStatsInputSchema,
  consumptionStatsResultSchema,
  correctHealthMeasurementInputSchema,
  correctIntakeInputSchema,
  correctMealInputSchema,
  correctMoneyEntryInputSchema,
  correctPurchaseInputSchema,
  correctReservationInputSchema,
  correctTripInputSchema,
  createTripInputSchema,
  dailyRecordCheckInputSchema,
  dailyRecordCheckResultSchema,
  libraryRecordsInputSchema,
  domainRecordsInputSchema,
  healthRecordsInputSchema,
  domainRecordsResultSchema,
  executionResultSchema,
  foodCatalogInputSchema,
  foodCatalogResultSchema,
  getOperationInputSchema,
  findOperationInputSchema,
  healthReleaseHistoryInputSchema,
  healthReleaseHistoryResultSchema,
  healthDailyInputSchema,
  healthDailyResultSchema,
  healthRecordResultSchema,
  healthSourcesInputSchema,
  healthSourcesResultSchema,
  healthTrendInputSchema,
  healthTrendResultSchema,
  importTravelTrackInputSchema,
  ingestHealthBatchInputSchema,
  ingestHealthRawInputSchema,
  lifeRecordInputSchema,
  lifeRecordResultSchema,
  lifeSearchInputSchema,
  lifeSearchResultSchema,
  lifeTimelineInputSchema,
  lifeTimelineResultSchema,
  lifeTodayInputSchema,
  lifeTodayResultSchema,
  linkMealConsumptionInputSchema,
  listMealsInputSchema,
  listMealsResultSchema,
  moneyImportReviewInputSchema,
  moneyImportReviewResultSchema,
  moneyPlanningInputSchema,
  moneyPlanningResultSchema,
  moneySummaryInputSchema,
  moneySummarySchema,
  notificationsResultSchema,
  publishTripPlanInputSchema,
  recordDiningInputSchema,
  recordHealthMeasurementInputSchema,
  recordMealCommandEnvelopeSchema,
  recordMealFromRecipeInputSchema,
  recordMealFromTemplateInputSchema,
  recordMealInputSchema,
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
  resourceDetailInputSchema,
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
  travelExportInputSchema,
  travelExportResultSchema,
  standaloneVisitResultSchema,
  travelTripResultSchema,
  travelWorkspaceInputSchema,
  travelWorkspaceResultSchema,
  reviseLibraryItemInputSchema,
  voidMealInputSchema,
  voidRecordInputSchema,
  voidReservationInputSchema,
  previewTravelPortableInputSchema,
  previewTravelPortableResultSchema,
  restoreTravelBundleInputSchema,
  renewLibraryProcessingInputSchema,
  claimLibraryProcessingInputSchema,
  completeLibraryProcessingInputSchema,
  failLibraryProcessingInputSchema,
  libraryItemResultSchema,
  libraryProcessingQueueInputSchema,
  libraryProcessingQueueResultSchema,
  queueLibraryProcessingInputSchema,
  retryLibraryProcessingInputSchema,
  setLibraryReadingStateInputSchema,
  agentContextPackInputSchema,
  agentContextPackResultSchema,
  agentMemoriesInputSchema,
  agentMemoriesResultSchema,
  createAgentContextPackInputSchema,
  notificationsInputSchema,
  registerNotificationDeviceInputSchema,
  revokeAgentContextPackInputSchema,
  setAgentMemoryInputSchema,
  setNotificationDeliveryStateInputSchema,
  setNotificationPreferencesInputSchema,
  updateNotificationInputSchema,
  generateLifeReviewInputSchema,
  lifeReviewsInputSchema,
  ownedItemsInputSchema,
  recordOwnedItemEventInputSchema,
  saveOwnedItemInputSchema,
  buildShoppingListInputSchema,
  foreignEntriesInputSchema,
  foreignEntriesResultSchema,
  lifeProjectsInputSchema,
  lifeProjectsResultSchema,
  lifeReviewsResultSchema,
  mealPlanningInputSchema,
  mealPlanningResultSchema,
  ownedItemsResultSchema,
  planningAgendaInputSchema,
  planningAgendaResultSchema,
  recordForeignEntryInputSchema,
  settleForeignEntryInputSchema,
  saveActionItemInputSchema,
  saveLifeProjectInputSchema,
  saveMealPlanInputSchema,
  updateSharedExpenseAllocationInputSchema,
  updateShoppingItemInputSchema,
  updatePurchaseItemsInputSchema,
  setTripChecklistInputSchema,
  moneyImportMonthInputSchema,
  moneyImportMonthResultSchema,
  lifeDayInputSchema,
  lifeDayResultSchema,
  lifeMemoriesInputSchema,
  lifeMemoriesResultSchema,
} from "./schemas.js";
import { assistantRecordInputSchema, assistantRecordResultSchema } from "./assistant-record.js";
import {
  captureRecordInputSchema,
  captureRecordResultSchema,
  captureScreenshotSchema,
  recordingSegmentSchema,
  recordingJobSchema,
  completeRecordingSchema,
  failRecordingSchema,
  recordingActionSchema,
  reviseTranscriptSchema,
  orderCaptureRuleSchema,
  activityReviewInputSchema,
  captureDateSchema,
  captureWorkspaceResultSchema,
} from "./capture-suite-schemas.js";
import { recordPartInputSchema, recordPartResultSchema, recordPartEffects } from "./record-part.js";
import { travelRecordInputSchema, travelRecordResultSchema } from "./travel-record.js";
import { captureCompletionWrites, captureCompletionQueries } from "./capture-completion-schemas.js";
import {
  activitySourceResultSchema,
  paymentResultsSchema,
  activityOrderResultSchema,
  activityActionInputSchema,
  recordCapturedExpensesInputSchema,
  ingestActivityInputSchema,
  activitiesInputSchema,
  activitiesResultSchema,
} from "./activity-schemas.js";
import {
  dietReviewInputSchema,
  dietReviewResultSchema,
  mealDietReviewInputSchema,
  mealDietReviewResultSchema,
} from "./diet-review-schemas.js";
import { wellnessReviewInputSchema, wellnessReviewResultSchema } from "./wellness-schemas.js";
import { agentContextInputSchema, agentContextResultSchema } from "./agent-context-schemas.js";
import { exerciseHistoryInputSchema, exerciseHistoryResultSchema } from "./workout-menu.js";
import { z } from "zod";
import { foundationEffects, foundationWriteSchemas, foundationQueries } from "./foundation-schemas.js";
import {
  agentCatalogInputSchema,
  agentCatalogSnapshotSchema,
  agentDiscoverInputSchema,
  agentDiscoverResultSchema,
  agentGlossaryInputSchema,
  agentGlossaryResultSchema,
  agentScenariosInputSchema,
  agentScenariosResultSchema,
} from "./agent-schemas.js";

const captureReceiptSchema = executionResultSchema
  .extend({
    actual_values: executionResultSchema.shape.actual_values.describe(
      "可含 payment_results，值为按来源返回的付款结果数组的 JSON 字符串。仅 created 表示本次新增。当前状态请按 capture_id 回查 life.activity_source 的 payment_result。",
    ),
  })
  .refine(
    (receipt) => {
      const encoded = receipt.actual_values.payment_results;
      if (encoded === undefined) return true;
      if (typeof encoded !== "string") return false;
      const sources = new Set(
        receipt.resources.filter((r) => r.type === "activity_capture").map((r) => r.id),
      );
      try {
        return paymentResultsSchema.parse(JSON.parse(encoded)).every((row) => sources.delete(row.capture_id));
      } catch {
        return false;
      }
    },
    { message: "Payment results must refer to distinct captures from this receipt" },
  );

function write(name: string, description: string, inputSchema: any, effects: readonly string[]) {
  const resultSchema =
    name === "life.ingest_activity" || name === "life.record_captured_expenses"
      ? captureReceiptSchema
      : executionResultSchema;
  return {
    name,
    description,
    inputSchema,
    commandSchema: z
      .object({
        protocol: z.literal("shadow.command"),
        capability: z.literal(name),
        command_id: commandId,
        input: inputSchema,
      })
      .strict(),
    resultSchema,
    possibleEffects: effects,
    idempotency: "required" as const,
    statusQuery: "operations.get",
    resolveEffects: () => effects,
  };
}
function contextEffects(value: {
  object_refs?: readonly { kind: string }[];
  evidence_refs?: readonly { kind: string }[];
}): string[] {
  const refs = value.object_refs ?? value.evidence_refs ?? [],
    effects = new Set<string>(["agent.run"]);
  for (const ref of refs) {
    if (ref.kind === "meal" || ref.kind === "purchase") effects.add("life.meal.read");
    else if (ref.kind === "money_entry") effects.add("money.entry.read");
    else if (ref.kind === "health_measurement" || ref.kind === "health_workout")
      effects.add("health.measurement.read");
    else if (ref.kind === "trip") effects.add("travel.trip.read");
    else if (ref.kind === "library_item") effects.add("library.item.read");
  }
  return [...effects].sort();
}
const reviewDomainEffect = {
  money: "money.entry.read",
  meals: "life.meal.read",
  health: "health.measurement.read",
  items: "life.item.read",
  library: "library.item.read",
} as const;
const projectRefEffect = {
  trip: "travel.trip.read",
  health_plan: "health.measurement.read",
  recurring_plan: "money.entry.read",
  owned_item: "life.item.read",
  library_item: "library.item.read",
  money_entry: "money.entry.read",
  meal: "life.meal.read",
  recipe: "life.meal.read",
} as const;

const personalRefEffects: Record<string, string> = foundationEffects;
const personalEffects = (input: any) => [
  ...new Set([
    "agent.run",
    ...(input.object_refs ?? []).map((ref: any) => personalRefEffects[ref.kind]),
    ...(input.project_ref ? [personalRefEffects[input.project_ref.kind]] : []),
  ]),
];
const foundationDescriptions: Record<string, string> = {
  "agent.set_intention":
    "保存用户明确的目标、偏好或临时限制，包含场景和生效日期。时间上限用 minutes，预算用精确金额与币种；观察另用 save_learning。更正必须读取当前修订。",
  "agent.save_task":
    "保存跨会话任务检查点、下一步、缺失材料和真实操作回执。task_key 标识同一任务；运行时 claim_seconds 返回独占 lease_token，续写需原 token 和当前修订。任务完成不代表餐次或支付发生。",
  "agent.save_learning":
    "保存有证据的观察或做事经验，记录环境、流程版本、适用范围与限制；成功经验需真实操作回执。派生内容不更新业务事实或明确偏好。",
  "agent.set_subscription":
    "保存消费者关注的场景或稳定对象；变化读取只通知数据发生变化，不发送外部消息，也不自动执行支付。",
  "agent.ack_changes":
    "按 expected_cursor 比较并推进一个消费者的变化游标；其他消费者独立，重复读取不等于再次执行业务操作。",
  "agent.restore":
    "将导出的个人目标、任务或经验作为新副本原子恢复，最多五十项，证据必须仍可读取；保留已有记录，拒绝复制活动租约。",
  "agent.workspace":
    "按明确日期窗口取得个人规划上下文：有效目标偏好、实际记录、项目与行动、餐单库存、设备来源、未完成任务和有证据的经验。全结果处于一致数据库快照，字节预算截断保持未知。",
  "agent.intentions":
    "读取指定日期和场景下有效的个人目标、明确偏好和限制；可用 keys 精确查找并包含未生效及归档项用于更正。goal_outcome 仅表示用户明确回报的执行情况。",
  "agent.objects":
    "按精确对象修订或字面查询、个人别名查找对象，按明确关系展开至两步。权限在读取前过滤；来源更正或作废返回不可用，相似名字只返回候选，关联需明确身份。",
  "agent.tasks":
    "读取跨 Agent 的任务检查点、当前步骤、下一步和依据是否仍有效；调用现有回执读取确认已完成写入。",
  "agent.learning":
    "按日期、场景、环境与流程版本读取带依据的观察和经验，旧修订或不可读依据不进入结果；这种推导不等同于生活事实。",
  "agent.changes":
    "按消费者的独立游标读取有权限的变化和失效引用；每次重新验证当前来源，has_more 包含后续扫描，游标不是业务记录数量。",
  "agent.export":
    "分页导出个人意图、任务、经验、订阅、修订历史或来源元数据。原件字节通过受保护资产下载，结果明确 original_assets_included=false。",
};
const foundationCapabilityRegistry = {
  ...Object.fromEntries(
    Object.entries(foundationWriteSchemas).map(([name, schema]) => [
      name,
      {
        ...write(name, foundationDescriptions[name]!, schema, ["agent.run"]),
        resolveEffects: personalEffects,
      },
    ]),
  ),
  ...Object.fromEntries(
    Object.entries(foundationQueries).map(([name, schema]) => [
      name,
      {
        name,
        description: foundationDescriptions[name]!,
        inputSchema: schema.input,
        commandSchema: schema.input,
        resultSchema: schema.result,
        possibleEffects: ["agent.run"],
        resolveEffects: () => ["agent.run"],
        idempotency: "not-applicable" as const,
        statusQuery: "operations.get",
      },
    ]),
  ),
} as unknown as Record<
  keyof typeof foundationWriteSchemas | keyof typeof foundationQueries,
  {
    name: string;
    description: string;
    inputSchema: any;
    commandSchema: any;
    resultSchema: any;
    possibleEffects: readonly string[];
    resolveEffects: (input?: any) => readonly string[];
    idempotency: "required" | "not-applicable";
    statusQuery: string;
  }
>;

type DomainCapabilityName =
  | keyof typeof captureCompletionWrites
  | keyof typeof captureCompletionQueries
  | "agent.context"
  | "agent.create_context_pack"
  | "agent.get_context_pack"
  | "agent.memories"
  | "agent.revoke_context_pack"
  | "agent.set_memory"
  | "health.correct_measurement"
  | "health.daily"
  | "health.get_record"
  | "health.ingest_batch"
  | "health.ingest_raw"
  | "health.record_measurement"
  | "health.record_workout"
  | "health.records"
  | "health.release_history"
  | "health.set_plan"
  | "health.set_source_state"
  | "health.sleep_insights"
  | "health.sources"
  | "health.trend"
  | "health.save_morning_checkin"
  | "health.morning_window"
  | "health.exercise_history"
  | "health.workout_progression"
  | "library.annotate"
  | "library.capture"
  | "library.claim_processing"
  | "library.complete_processing"
  | "library.fail_processing"
  | "library.get_item"
  | "library.processing_queue"
  | "library.queue_processing"
  | "library.records"
  | "library.register_derivation"
  | "library.renew_processing"
  | "library.retry_processing"
  | "library.revise"
  | "library.set_reading_state"
  | "life.activities"
  | "life.activity_order"
  | "life.activity_source"
  | "life.add_intake"
  | "life.add_meal_payment"
  | "life.archive_activity"
  | "life.attach_meal_source"
  | "life.enrich_purchase"
  | "life.build_shopping_list"
  | "life.capture_export"
  | "life.capture_insights"
  | "life.capture_policy"
  | "life.capture_screenshot"
  | "life.capture_search"
  | "life.capture_record"
  | "life.capture_workspace"
  | "life.claim_recording"
  | "life.classify_activity"
  | "life.cleanup_captures"
  | "life.complete_recording"
  | "life.consumption_stats"
  | "life.correct_intake"
  | "life.correct_meal"
  | "life.void_meal"
  | "life.kitchen_day"
  | "life.recipe_stock"
  | "life.stock_recipes"
  | "life.set_price_spec"
  | "life.purchase_prices"
  | "life.save_amount_evidence"
  | "life.amount_evidence"
  | "life.save_interval_event"
  | "life.record_occurrence"
  | "life.interval_events"
  | "life.save_dish_preference"
  | "life.dish_preferences"
  | "life.correct_purchase"
  | "life.daily_record_check"
  | "life.day"
  | "life.delete_activity"
  | "life.delete_recording"
  | "life.fail_recording"
  | "life.food_catalog"
  | "life.generate_activity_review"
  | "life.generate_review"
  | "life.get_record"
  | "life.ingest_activity"
  | "life.record_captured_expenses"
  | "life.link_meal_consumption"
  | "life.list_meals"
  | "life.kitchen_record"
  | "life.meal_planning"
  | "life.memories"
  | "life.owned_items"
  | "life.planning_agenda"
  | "life.projects"
  | "life.protect_capture"
  | "life.reclassify_activities"
  | "life.record_dining"
  | "life.record_meal"
  | "life.record_meal_from_recipe"
  | "life.record_meal_from_template"
  | "life.record_owned_item_event"
  | "life.record_purchase"
  | "life.register_recording"
  | "life.remove_intake"
  | "life.restore_activities"
  | "life.retry_recording"
  | "life.reviews"
  | "life.revise_transcript"
  | "life.save_action_item"
  | "life.save_food"
  | "life.save_meal_plan"
  | "life.save_meal_template"
  | "life.save_owned_item"
  | "life.save_project"
  | "life.save_recipe"
  | "life.search"
  | "life.set_capture_goal"
  | "life.set_capture_policy"
  | "life.set_food_stock"
  | "life.set_order_capture"
  | "life.set_personal_alias"
  | "life.timeline"
  | "life.today"
  | "life.update_purchase_items"
  | "life.update_shopping_item"
  | "life.void_purchase"
  | "life.meal_diet_review"
  | "life.diet_review"
  | "life.wellness_review"
  | "money.correct_entry"
  | "money.foreign_entries"
  | "money.import_file"
  | "money.import_file_status"
  | "money.import_history"
  | "money.import_month"
  | "money.import_review"
  | "money.import_rules"
  | "money.planning"
  | "money.spending_intents"
  | "money.use_cycles"
  | "life.daily_attention"
  | "money.planning_record"
  | "money.record_consumable_use"
  | "money.record_entry"
  | "money.record_foreign_entry"
  | "money.settle_foreign_entry"
  | "money.record_refund"
  | "money.record_service_card_use"
  | "money.records"
  | "money.resolve_import_candidate"
  | "money.save_service_card"
  | "money.service_cards"
  | "money.set_budget"
  | "money.set_import_rule"
  | "money.set_occurrence_state"
  | "money.set_recurring_plan"
  | "money.set_spending_intent"
  | "money.set_use_cycle"
  | "money.stage_import"
  | "money.summarize"
  | "money.update_shared_allocation"
  | "money.void_entry"
  | "notifications.list"
  | "notifications.register_device"
  | "notifications.set_delivery_state"
  | "notifications.set_preferences"
  | "notifications.update"
  | "operations.find"
  | "operations.get"
  | "travel.add_reservation"
  | "travel.correct_reservation"
  | "travel.correct_trip"
  | "travel.create_trip"
  | "travel.export"
  | "travel.get_visit"
  | "life.record_part"
  | "life.assistant_record"
  | "travel.get_record"
  | "travel.get_trip"
  | "travel.import_track"
  | "travel.preview_portable"
  | "travel.publish_plan"
  | "travel.record_segment"
  | "travel.correct_visit"
  | "travel.void_visit"
  | "health.void_measurement"
  | "travel.record_visit"
  | "travel.records"
  | "travel.restore_bundle"
  | "travel.save_map"
  | "travel.save_place"
  | "travel.save_destination"
  | "travel.destinations"
  | "health.set_workout_route"
  | "health.set_rest_day"
  | "health.route_comparison"
  | "health.evening_sleep"
  | "library.save_filter"
  | "travel.save_diary_entry"
  | "library.saved_filters"
  | "travel.diary"
  | "life.remember_merchant_dish"
  | "life.merchant_menu"
  | "money.save_return_case"
  | "money.return_cases"
  | "money.consumption_sources"
  | "life.save_container"
  | "life.place_item"
  | "travel.rail_ticket"
  | "life.containers"
  | "health.save_lab_result"
  | "health.save_episode"
  | "health.lab_results"
  | "health.episodes"
  | "life.save_clip"
  | "life.save_offline_interval"
  | "life.clips"
  | "life.offline_day"
  | "money.reconcile_expenses"
  | "travel.save_connection"
  | "travel.connections"
  | "travel.set_checklist"
  | "travel.set_day_plan"
  | "travel.set_member"
  | "travel.set_stop_outcome"
  | "travel.start_run"
  | "travel.void_reservation"
  | "travel.workspace";
interface DomainCapability {
  name: string;
  description: string;
  inputSchema: z.ZodType<any>;
  commandSchema: z.ZodType<any>;
  resultSchema: z.ZodType<any>;
  possibleEffects: readonly string[];
  idempotency: "required" | "not-applicable";
  statusQuery: string;
  resolveEffects: (input?: any) => readonly string[];
}
const domainCapabilityRegistry: Record<DomainCapabilityName, DomainCapability> = {
  "life.record_meal": {
    name: "life.record_meal",
    description:
      "记录实际吃下的一餐。已有付款用 existing_consumption 指定消费编号和当前修订，在同一事务关联。分次吃可复用原消费，请填写实际时间或各次摄入量。新付款使用 payment。购买或赠品不证明摄入。未知营养与时刻省略，估算需 estimate=true 和 evidence_note。订单、商家和多张图片一起录入优先用 life.record_dining。",
    inputSchema: recordMealInputSchema,
    commandSchema: recordMealCommandEnvelopeSchema,
    resultSchema: executionResultSchema,
    possibleEffects: [
      "life.meal.write",
      "money.entry.write",
      "library.source.link",
      "money.entry.read",
      "life.purchase.write",
    ] as const,
    idempotency: "required" as const,
    statusQuery: "operations.get",
    resolveEffects(input: unknown): readonly string[] {
      const parsed = recordMealInputSchema.parse(input);
      return [
        "life.meal.write",
        ...(parsed.payment === undefined ? [] : ["money.entry.write"]),
        ...(parsed.source === undefined ? [] : ["library.source.link"]),
        ...(parsed.existing_consumption === undefined ? [] : ["money.entry.read", "life.purchase.write"]),
      ];
    },
  },
  "life.capture_screenshot": {
    ...write(
      "life.capture_screenshot",
      "收录本人已上传的截图原件，并在视觉处理器可用时排入识别任务。",
      captureScreenshotSchema,
      ["library.item.write", "money.entry.write", "life.purchase.write"],
    ),
    resolveEffects: () => ["library.item.write"],
  },
  ...(Object.fromEntries(
    Object.entries(captureCompletionWrites).map(([name, input]) => [
      name,
      {
        ...write(
          name,
          (
            {
              "life.restore_recording": "恢复用户选择的音频与转写为新来源，不覆盖原会话。",
              "life.restore_screenshot": "恢复用户选择的采集图片并关联恢复后的材料，不自动记账。",
              "life.set_capture_policy": "设置采集处理预算、原件保留与自动清理策略。",
              "life.set_takeout_reminder":
                "按版本保存工作日晚间外卖提醒偏好。只设置时间、平台和工作日，不授予手机读取权限或操作订单。",
              "life.classify_activity": "用户更正活动分类与项目，可保存应用默认规则。",
              "life.reclassify_activities": "对明确选定的活动按当前规则重算，保留用户更正。",
              "life.set_capture_goal": "复用个人意图保存明确的活动时间目标。",
              "life.set_capture_visibility": "排除或恢复一份活动材料在片段、回顾及助手检索中的可见性。",
              "life.protect_capture": "将活动或录音设为长期保留或解除保留。",
              "life.restore_activities": "恢复明确选择的导出材料为有来源的新副本，不还原业务付款。",
              "life.cleanup_captures": "按本人已启用的保留策略清理已同步材料，保留手动保护和独立业务事实。",
            } as Record<string, string>
          )[name]!,
          input,
          [
            "library.item.write",
            ...(name === "life.set_capture_goal" ? ["agent.run"] : []),
            ...(["life.classify_activity", "life.set_capture_goal"].includes(name)
              ? ["life.project.write"]
              : []),
          ],
        ),
        resolveEffects: (raw: unknown) => [
          "library.item.write",
          ...(name === "life.set_capture_goal" ? ["agent.run"] : []),
          ...((raw as { project_id?: string }).project_id ? ["life.project.write"] : []),
        ],
      },
    ]),
  ) as unknown as { [K in keyof typeof captureCompletionWrites]: ReturnType<typeof write> }),
  ...(Object.fromEntries(
    Object.entries(captureCompletionQueries).map(([name, schemas]) => [
      name,
      {
        name,
        description: (
          {
            "life.capture_insights": "按日周月统计实际采集区间、分类与项目投入，和明确的个人目标对照。",
            "life.capture_policy": "读取本人处理预算、保留策略、积压与存储状态。",
            "life.capture_takeout":
              "读取本人外卖提醒规则及指定晚间的晚餐记录标志。无餐次读取权限时返回未知。日期指跨午夜时段开始日。",
            "life.capture_moments":
              "检索手机浏览片段和回顾，按原始来源展开上下文。仅已确认的 record_id 可回查原账，相关线索不可入账。",
            "life.capture_search": "按日期、关键词、应用、地点、内容、分类或项目搜索本人可见采集原文。",
            "life.capture_export": "分页导出本人可见材料、时间、分类、修订和校验值，原件只提供受保护引用。",
          } as Record<string, string>
        )[name]!,
        inputSchema: schemas.input,
        commandSchema: schemas.input,
        resultSchema: schemas.result,
        possibleEffects: ["library.item.read"],
        resolveEffects: () => ["library.item.read"],
        idempotency: "not-applicable" as const,
        statusQuery: "operations.get",
      },
    ]),
  ) as unknown as {
    [K in keyof typeof captureCompletionQueries]: {
      name: string;
      description: string;
      inputSchema: any;
      commandSchema: any;
      resultSchema: any;
      possibleEffects: readonly string[];
      resolveEffects: () => readonly string[];
      idempotency: "not-applicable";
      statusQuery: string;
    };
  }),
  "life.register_recording": write(
    "life.register_recording",
    "注册已上传的本人录音片段并排入带租约的转写队列。",
    recordingSegmentSchema,
    ["library.item.write"],
  ),
  "life.claim_recording": write(
    "life.claim_recording",
    "处理器领取录音转写任务，返回新的 attempt。",
    recordingJobSchema,
    ["library.processor.write"],
  ),
  "life.complete_recording": write(
    "life.complete_recording",
    "处理器提交带时间戳的转写；旧 attempt 与过期租约被拒绝。",
    completeRecordingSchema,
    ["library.processor.write"],
  ),
  "life.fail_recording": write(
    "life.fail_recording",
    "处理器报告转写失败，保留原音频。",
    failRecordingSchema,
    ["library.processor.write"],
  ),
  "life.retry_recording": write("life.retry_recording", "重试失败的录音转写。", recordingActionSchema, [
    "library.item.write",
  ]),
  "life.delete_recording": write(
    "life.delete_recording",
    "删除录音和转写的可见来源；重传不恢复。",
    recordingActionSchema,
    ["library.item.write"],
  ),
  "life.revise_transcript": write(
    "life.revise_transcript",
    "按修订更正转写，保留历史文本。",
    reviseTranscriptSchema,
    ["library.item.write"],
  ),
  "life.set_order_capture": {
    ...write(
      "life.set_order_capture",
      "按应用配置明确的平台账号范围和自动关联／记账规则。",
      orderCaptureRuleSchema,
      ["library.item.write", "money.entry.write", "life.purchase.write"],
    ),
    resolveEffects: (input: unknown) =>
      orderCaptureRuleSchema.parse(input).auto_accounting
        ? ["library.item.write", "money.entry.write", "life.purchase.write"]
        : ["library.item.write"],
  },
  "life.generate_activity_review": write(
    "life.generate_activity_review",
    "按日、周、月生成来源可追溯的采集回顾，含十分钟与小时层级。",
    activityReviewInputSchema,
    ["library.item.write", "library.item.read"],
  ),
  "life.activity_source": {
    name: "life.activity_source",
    description: "读取一条本人仍可见的采集原文与地点精度，用于回顾来源回溯。",
    inputSchema: activityActionInputSchema,
    commandSchema: activityActionInputSchema,
    resultSchema: activitySourceResultSchema,
    possibleEffects: ["library.item.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["library.item.read"] as const,
  },
  "life.capture_record": {
    name: "life.capture_record",
    description:
      "按编号读取本人仍可见的录音原段、转写或合并订单与来源。订单截图按批次与段序合并，coverage 标明缺段，missing_fields 标明缺失事实。可在任一分段通过 library.revise 保留原内容并补充标签「订单商户：已核实名称」。",
    inputSchema: captureRecordInputSchema,
    commandSchema: captureRecordInputSchema,
    resultSchema: captureRecordResultSchema,
    possibleEffects: ["library.item.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["library.item.read"] as const,
  },
  "life.capture_workspace": {
    name: "life.capture_workspace",
    description: "按日分列原始图片凭据与获准读取的正式餐次，读取录音、转写、订单与分层回顾。",
    inputSchema: captureDateSchema,
    commandSchema: captureDateSchema,
    resultSchema: captureWorkspaceResultSchema,
    possibleEffects: ["library.item.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["library.item.read"] as const,
  },
  "life.delete_activity": write(
    "life.delete_activity",
    "删除采集记录并保留来源删除标记，重传不恢复；用户另存的资料保留。",
    activityActionInputSchema,
    ["library.item.write"],
  ),
  "life.archive_activity": write(
    "life.archive_activity",
    "将采集材料另存为一份可检索资料，重复归档返回同一份。",
    activityActionInputSchema,
    ["library.item.write"],
  ),
  "life.ingest_activity": {
    ...write(
      "life.ingest_activity",
      "批量保存授权采集材料；record_expenses 表示用户主动摇一摇、补录或已开启付款后识别，完整付款记为消费，主动采集的支付宝退款成功详情核对原支出后记为退款，按平台账号及交易去重；后台采集仍遵循自动记账规则。",
      ingestActivityInputSchema,
      ["library.item.write", "money.entry.write", "life.purchase.write"],
    ),
    resolveEffects: (input: unknown) =>
      ingestActivityInputSchema.parse(input).record_expenses
        ? ["library.item.write", "money.entry.write", "life.purchase.write"]
        : ["library.item.write"],
  },
  "life.record_captured_expenses": write(
    "life.record_captured_expenses",
    "将本人既有采集账单补记为消费或关联原支出的支付宝退款，重新识别完整凭证，保留原平台账号及来源，沿用交易去重，缺失或冲突不入账。",
    recordCapturedExpensesInputSchema,
    ["library.item.read", "library.item.write", "money.entry.write", "life.purchase.write"],
  ),
  "life.activity_order": {
    name: "life.activity_order",
    description: "读取有来源的商品说明、商户、实付、支付与采集时间；获准时返回关联消费编号用于核对文件账单。",
    inputSchema: activityActionInputSchema,
    commandSchema: activityActionInputSchema,
    resultSchema: activityOrderResultSchema,
    possibleEffects: ["library.item.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["library.item.read"] as const,
  },
  "life.activities": {
    name: "life.activities",
    description: "按本地日期读取采集活动及已捕获应用区间并集时长，不代表全天覆盖。",
    inputSchema: activitiesInputSchema,
    commandSchema: activitiesInputSchema,
    resultSchema: activitiesResultSchema,
    possibleEffects: ["library.item.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["library.item.read"] as const,
  },
  "life.record_purchase": {
    ...write(
      "life.record_purchase",
      "记录购买商品与可选付款。多张订单图与付款凭证用 sources 保存，可用 consumables 按 item_position 同时建立待启用消耗品（数量未知可省略），不代表已经消耗。未知单项金额省略而非 null；实际摄入另记并关联，避免重复付款。",
      recordPurchaseInputSchema,
      ["life.purchase.write", "money.entry.write", "money.plan.write"],
    ),
    resolveEffects(input: unknown) {
      const value = recordPurchaseInputSchema.parse(input);
      return [
        "life.purchase.write",
        ...(value.payment ? ["money.entry.write"] : []),
        ...(value.consumables?.length ? ["money.plan.write"] : []),
      ];
    },
  },
  "life.enrich_purchase": write(
    "life.enrich_purchase",
    "为已有正式支出补建购买商品与关联Library原件或用户原文source，不新增付款、不改变金额或原支付时间。先读现有record与资料的当前修订；无截图时source保留用户原话，不要另建未付款购买；已有purchase时用update_purchase_items。备注不能代替商品和原件关联。",
    enrichPurchaseInputSchema,
    ["life.purchase.write", "money.entry.read", "library.item.read", "library.source.link"],
  ),
  "life.record_dining": {
    ...write(
      "life.record_dining",
      "原子记录实际用餐、购买明细、独立付款和多张原图。consumed_items 只放确认吃下的内容，purchased_items 放订单内容；赠品不自动计摄入，sources 用上传返回的 asset_version_id 和正确角色。核验全部原图时，用回执 consumption_record_id 调 life.get_record；meal_id 用于核对实际摄入。",
      recordDiningInputSchema,
      [
        "life.meal.write",
        "life.purchase.write",
        "money.entry.write",
        "travel.visit.write",
        "library.source.link",
      ],
    ),
    resolveEffects(input: unknown) {
      const value = recordDiningInputSchema.parse(input);
      return [
        "life.meal.write",
        "life.purchase.write",
        ...(value.payment ? ["money.entry.write"] : []),
        ...(value.visit ? ["travel.visit.write"] : []),
        ...(value.sources.length ? ["library.source.link"] : []),
      ];
    },
  },
  "life.correct_meal": write(
    "life.correct_meal",
    "按版本修正餐次时间、类型和备注并保留快照。",
    correctMealInputSchema,
    ["life.meal.write"],
  ),
  "life.void_meal": write(
    "life.void_meal",
    "软作废重复或误录的餐次并保留修订快照。已有实付时传 retained_meal_id，确认同日保留餐次已关联每笔付款。",
    voidMealInputSchema,
    ["life.meal.write"],
  ),
  "life.add_intake": write("life.add_intake", "向既有餐次追加食物。", addIntakeInputSchema, [
    "life.meal.write",
  ]),
  "life.remove_intake": write(
    "life.remove_intake",
    "从餐次移除误录食物并保留修正历史。",
    removeIntakeInputSchema,
    ["life.meal.write"],
  ),
  "life.add_meal_payment": write(
    "life.add_meal_payment",
    "事后为餐次补记付款并正式关联。",
    addMealPaymentInputSchema,
    ["life.meal.write", "money.entry.write"],
  ),
  "life.attach_meal_source": write(
    "life.attach_meal_source",
    "为既有餐次关联原图；source.asset_version_id 来自上传结果，使用最新 expected_meal_revision。餐照用 meal_photo、订单用 order_screenshot，其余证据用 evidence。",
    attachMealSourceInputSchema,
    ["life.meal.write", "library.source.link"],
  ),
  "life.set_personal_alias": write(
    "life.set_personal_alias",
    "保存个人食物、商家、模板或支付方式别名。",
    setPersonalAliasInputSchema,
    ["life.meal.write"],
  ),
  "life.correct_intake": write(
    "life.correct_intake",
    "先 life.get_record 查摄入条目与当前版本。只改实际食用比例时提交 consumed_fraction（半份填 0.5）；其他更正提交完整 item。",
    correctIntakeInputSchema,
    ["life.meal.write"],
  ),
  "life.kitchen_day": {
    name: "life.kitchen_day",
    description: "按指定日期查看全部启用餐单、逐批建议和实际扣减。可读购买与账目时附带缺口估价和月度预算。",
    inputSchema: kitchenDayInputSchema,
    commandSchema: kitchenDayInputSchema,
    resultSchema: kitchenDaySchema,
    possibleEffects: ["life.meal_plan.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["life.meal_plan.read"] as const,
  },
  "life.recipe_stock": write(
    "life.recipe_stock",
    "take 按餐单食谱实际扣减，传 entry_id、on、expected_plan_revision 和 lots。undo 只传 take_id。两者均不产生摄入或付款。",
    recipeStockInputSchema,
    ["life.meal_plan.write", "life.meal_plan.read"],
  ),
  "life.stock_recipes": {
    name: "life.stock_recipes",
    description: "从本人现有食品批次查找用得上的食谱、可做份数基准和当前缺项。",
    inputSchema: stockRecipeQuerySchema,
    commandSchema: stockRecipeQuerySchema,
    resultSchema: stockRecipesResultSchema,
    possibleEffects: ["life.meal.read", "life.meal_plan.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["life.meal.read", "life.meal_plan.read"] as const,
  },
  "life.set_price_spec": write(
    "life.set_price_spec",
    "为本人确认的商品行补充同款名称、包装规格、已知行优惠和价格口径。",
    purchasePriceSpecSchema,
    ["life.purchase.write", "life.meal.read", "money.entry.read"],
  ),
  "life.purchase_prices": {
    name: "life.purchase_prices",
    description:
      "按 query 查找商品或原名。仅指定 product 时，按币种、单位和行价口径返回全历史的最近价、最低价与更早订单中位价。",
    inputSchema: pricesInputSchema,
    commandSchema: pricesInputSchema,
    resultSchema: pricesResultSchema,
    possibleEffects: ["life.meal.read", "money.entry.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["life.meal.read", "money.entry.read"] as const,
  },
  "life.save_amount_evidence": write(
    "life.save_amount_evidence",
    "为实付、优惠或配送费标注来源原件、页码、原图像素选区或文字依据。",
    saveAmountEvidenceSchema,
    ["life.purchase.write", "life.meal.read", "money.entry.read"],
  ),
  "life.amount_evidence": {
    name: "life.amount_evidence",
    description: "核对确认消费中每个金额的原件版本、定位与原文。",
    inputSchema: amountEvidenceInputSchema,
    commandSchema: amountEvidenceInputSchema,
    resultSchema: amountEvidenceResultSchema,
    possibleEffects: ["life.meal.read", "money.entry.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["life.meal.read", "money.entry.read"] as const,
  },
  "life.save_interval_event": write(
    "life.save_interval_event",
    "新建、更名或归档本人要记住上次日期的事项。",
    intervalEventSchema,
    ["life.project.write"],
  ),
  "life.record_occurrence": {
    ...write(
      "life.record_occurrence",
      "记录、更正或撤销某次实际发生，可关联已有核销或维护记录。",
      intervalOccurrenceSchema,
      ["life.project.write", "life.project.read", "money.entry.read", "life.item.read"],
    ),
    resolveEffects: (input: unknown) => {
      const { source_kind: kind, expected_due_on } = intervalOccurrenceSchema.parse(input);
      return [
        "life.project.write",
        ...(expected_due_on ? ["life.project.read"] : []),
        ...(kind ? [kind === "service_card_use" ? "money.entry.read" : "life.item.read"] : []),
      ];
    },
  },
  "life.interval_events": {
    name: "life.interval_events",
    description: "按本地日历查询上次发生、距今天数和相邻间隔，只计算当前可读且有效的来源。",
    inputSchema: intervalQuerySchema,
    commandSchema: intervalQuerySchema,
    resultSchema: intervalResultSchema,
    possibleEffects: ["life.project.read", "life.item.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: (input: unknown) =>
      intervalQuerySchema.parse(input).owned_item_id
        ? (["life.project.read", "life.item.read"] as const)
        : (["life.project.read"] as const),
  },
  "life.save_dish_preference": {
    ...write(
      "life.save_dish_preference",
      "按本人选择的门店、来源和菜品标记还会点、避开或想试。",
      saveDishPreferenceSchema,
      ["life.purchase.write", "life.meal.read"],
    ),
    resolveEffects: (input: unknown) =>
      saveDishPreferenceSchema.parse(input).purchase_item_id
        ? ["life.purchase.write", "life.meal.read"]
        : ["life.purchase.write"],
  },
  "life.dish_preferences": {
    name: "life.dish_preferences",
    description: "按最近标记分页查看本人门店菜品偏好。",
    inputSchema: dishPreferencesInputSchema,
    commandSchema: dishPreferencesInputSchema,
    resultSchema: dishPreferencesResultSchema,
    possibleEffects: ["life.meal.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["life.meal.read"] as const,
  },
  "life.correct_purchase": write(
    "life.correct_purchase",
    "按预期版本修正消费描述并保留聚合快照。",
    correctPurchaseInputSchema,
    ["life.purchase.write"],
  ),
  "life.update_purchase_items": write(
    "life.update_purchase_items",
    "按消费记录版本安全追加或修正商品明细；保留折叠来源行、完整修订快照且不新建订单或金额。",
    updatePurchaseItemsInputSchema,
    ["life.purchase.write"],
  ),
  "life.void_purchase": write(
    "life.void_purchase",
    "撤销一条消费；有关联退款时拒绝破坏金额关系。",
    voidRecordInputSchema,
    ["life.purchase.write", "money.entry.write"],
  ),
  "life.link_meal_consumption": write(
    "life.link_meal_consumption",
    "使用明确证据关联用餐与消费，同笔采购可关联多次独立摄入，不分摊或重复金额。",
    linkMealConsumptionInputSchema,
    ["life.meal.write", "life.purchase.write"],
  ),
  "life.save_meal_template": write(
    "life.save_meal_template",
    "新建或按版本更新用餐模板；历史实际摄入不随模板变化。",
    saveMealTemplateInputSchema,
    ["life.meal.write"],
  ),
  "life.record_meal_from_template": {
    ...write(
      "life.record_meal_from_template",
      "按个人模板快照创建一餐，可补付款和来源。",
      recordMealFromTemplateInputSchema,
      ["life.meal.write", "money.entry.write", "library.source.link"],
    ),
    resolveEffects(input: unknown) {
      const value = recordMealFromTemplateInputSchema.parse(input);
      return [
        "life.meal.write",
        ...(value.payment ? ["money.entry.write"] : []),
        ...(value.source ? ["library.source.link"] : []),
      ];
    },
  },
  "life.save_food": write(
    "life.save_food",
    "新建或按版本维护个人常用食物与有来源的营养事实。",
    saveFoodInputSchema,
    ["life.meal.write"],
  ),
  "life.save_recipe": write(
    "life.save_recipe",
    "新建或按版本维护食谱快照；历史餐次不会随食谱变化。",
    saveRecipeInputSchema,
    ["life.meal.write"],
  ),
  "life.record_meal_from_recipe": write(
    "life.record_meal_from_recipe",
    "按明确食谱版本和实际食用比例快照生成餐次。",
    recordMealFromRecipeInputSchema,
    ["life.meal.write"],
  ),
  "money.record_entry": write(
    "money.record_entry",
    "记录一笔明确发生的收入或支出。",
    recordMoneyEntryInputSchema,
    ["money.entry.write"],
  ),
  "money.record_refund": write(
    "money.record_refund",
    "记录针对原始账目的退款并保持关联。",
    recordRefundInputSchema,
    ["money.refund.write"],
  ),
  "money.correct_entry": write(
    "money.correct_entry",
    "按预期版本更正账目；省略的可选字段保留原值，清空须指定 clear_fields；保留历史并重新校验退款余额。",
    correctMoneyEntryInputSchema,
    ["money.entry.write"],
  ),
  "money.void_entry": write(
    "money.void_entry",
    "撤销金额事实；汇总立即排除，历史仍保留。",
    voidRecordInputSchema,
    ["money.entry.write"],
  ),
  "money.set_budget": write("money.set_budget", "设置月度分类预算。", setBudgetInputSchema, [
    "money.budget.write",
  ]),
  "money.set_recurring_plan": write(
    "money.set_recurring_plan",
    "保存周期收支计划；到期不会自动造账。",
    setRecurringPlanInputSchema,
    ["money.plan.write"],
  ),
  "money.set_spending_intent": write(
    "money.set_spending_intent",
    "保存消费意向并关联实际消费，不自动造账。",
    setSpendingIntentInputSchema,
    ["money.plan.write"],
  ),
  "money.save_service_card": {
    ...write(
      "money.save_service_card",
      "创建或完整更新理发卡、洗车卡、课时包等次卡，关联已有购买记录；总次数不代表已经使用，不新增付款。更新需当前卡片版本与原因。",
      saveServiceCardInputSchema,
      ["money.plan.write", "life.meal.read"],
    ),
    resolveEffects(input: unknown) {
      const value = saveServiceCardInputSchema.parse(input);
      return ["money.plan.write", ...(value.purchase_record_id ? ["life.meal.read"] : [])];
    },
  },
  "money.record_service_card_use": write(
    "money.record_service_card_use",
    "记录明确发生的一次或多次用卡；传 use_id 可更正或撤销误扣。按卡片版本防止重复/超额扣次，保留历史，不新增支出。",
    recordServiceCardUseInputSchema,
    ["money.plan.write"],
  ),
  "money.service_cards": {
    name: "money.service_cards",
    description:
      "查询次卡、总次数、已记录使用、剩余次数与有效期；用 id 读取逐次明细，按 next_after_id/next_uses_before_id 翻页。余额始终来自全部有效使用记录。",
    inputSchema: serviceCardsInputSchema,
    commandSchema: serviceCardsInputSchema,
    resultSchema: serviceCardsResultSchema,
    possibleEffects: ["money.entry.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get" as const,
    resolveEffects: () => ["money.entry.read"] as const,
  },
  "money.record_consumable_use": {
    ...write(
      "money.record_consumable_use",
      "记录手动周期消耗，不新增支出。先查 money.use_cycles。可用 intake_item_id 指向本次采购已关联餐次的摄入行，quantity 填实际消耗量（含壳按毛重克数），可食净重留在摄入行。显式提供 stock 才扣同一商品库存。更正或撤销时传 use_id、reason、原关联和最新版本。",
      recordConsumableUseInputSchema,
      ["money.plan.write", "life.meal.read", "life.meal_plan.write"],
    ),
    resolveEffects(input: unknown) {
      const value = recordConsumableUseInputSchema.parse(input);
      return [
        "money.plan.write",
        ...(value.intake_item_id ? ["life.meal.read"] : []),
        ...(value.stock ? ["life.meal_plan.write"] : []),
      ];
    },
  },
  "money.set_use_cycle": write(
    "money.set_use_cycle",
    "创建或按版本更新消耗品；usage_state=pending 表示尚未确认启用，in_use 的 started_on 必须是真实启用日。quantity_label 可为袋/卷/个，日用量仅估算；明确摄入匹配、规格与补货提醒；state=replenished 可完成本包装的补货周期。",
    setUseCycleInputSchema,
    ["money.plan.write"],
  ),
  "money.set_occurrence_state": write(
    "money.set_occurrence_state",
    "处理、延期或忽略一个周期事项实例。",
    setRecurringOccurrenceInputSchema,
    ["money.plan.write"],
  ),
  "money.import_file": write(
    "money.import_file",
    "处理已上传的原始账单文件：服务端解密、解析、分批、防重并自动记入正常明细，异常保留待核对。",
    importMoneyFileInputSchema,
    ["money.entry.write", "money.entry.read"],
  ),
  "money.stage_import": write(
    "money.stage_import",
    "确定性解析 CSV、JSON 或 Markdown 账单并生成待复核候选，不直接写入账目。",
    stageMoneyImportInputSchema,
    ["money.entry.write"],
  ),
  "money.resolve_import_candidate": write(
    "money.resolve_import_candidate",
    "确认或忽略一个账单候选；退款必须明确关联原交易。",
    resolveMoneyImportCandidateInputSchema,
    ["money.entry.write"],
  ),
  "money.set_import_rule": write(
    "money.set_import_rule",
    "新建、修正或停用精确匹配交易对方的确定性导入规则。",
    setMoneyImportRuleInputSchema,
    ["money.entry.write"],
  ),
  "health.record_measurement": write(
    "health.record_measurement",
    "记录一项带单位的健康测量。",
    recordHealthMeasurementInputSchema,
    ["health.measurement.write"],
  ),
  "health.correct_measurement": write(
    "health.correct_measurement",
    "按版本修正手工健康测量并保留原快照；设备事实必须经来源版本更新。",
    correctHealthMeasurementInputSchema,
    ["health.measurement.write"],
  ),
  "health.record_workout": write(
    "health.record_workout",
    "记录一次手工训练执行，可明确关联训练计划；力量训练可用 detail.strength_session v1 保存实际动作快照与每组次数/秒数、每只哑铃公斤数，不伪造设备原始记录。",
    recordWorkoutInputSchema,
    ["health.measurement.write"],
  ),
  "health.ingest_raw": write(
    "health.ingest_raw",
    "接收带稳定来源身份和版本的健康原始记录。",
    ingestHealthRawInputSchema,
    ["health.raw.ingest"],
  ),
  "health.ingest_batch": write(
    "health.ingest_batch",
    "原子接收一页设备变更，并在全部持久化后推进按类型 cursor。",
    ingestHealthBatchInputSchema,
    ["health.raw.ingest"],
  ),
  "health.set_source_state": write(
    "health.set_source_state",
    "记录设备权限撤销、cursor 过期或受控重扫状态。",
    setHealthSourceStateInputSchema,
    ["health.raw.ingest"],
  ),
  "health.set_plan": write(
    "health.set_plan",
    "新建或更新习惯、目标和训练计划。workout 可在 detail.workout_menu v1 保存部位优先级、每周主题与自选动作菜单；菜单不代表完成。",
    setHealthPlanInputSchema,
    ["health.measurement.write"],
  ),
  "travel.create_trip": write("travel.create_trip", "创建一个有日期边界的旅程。", createTripInputSchema, [
    "travel.trip.write",
  ]),
  "travel.correct_trip": write(
    "travel.correct_trip",
    "按版本修正旅程边界并保留快照。",
    correctTripInputSchema,
    ["travel.trip.write"],
  ),
  "travel.add_reservation": {
    ...write(
      "travel.add_reservation",
      "向现有旅程添加预订，可在同一事务关联票价付款。",
      addReservationInputSchema,
      ["travel.reservation.write", "money.entry.write", "library.source.link"],
    ),
    resolveEffects(input: unknown) {
      const value = addReservationInputSchema.parse(input);
      return [
        "travel.reservation.write",
        ...(value.fare ? ["money.entry.write"] : []),
        ...(value.source ? ["library.source.link"] : []),
      ];
    },
  },
  "travel.correct_reservation": {
    ...write(
      "travel.correct_reservation",
      "修正预订详情及候补、兑现、改签、取消或退款状态。",
      correctReservationInputSchema,
      ["travel.reservation.write", "library.source.link"],
    ),
    resolveEffects(input: unknown) {
      const value = correctReservationInputSchema.parse(input);
      return ["travel.reservation.write", ...(value.source ? ["library.source.link"] : [])];
    },
  },
  "travel.void_reservation": write(
    "travel.void_reservation",
    "作废误录预订并保留修订历史。",
    voidReservationInputSchema,
    ["travel.reservation.write"],
  ),
  "travel.record_segment": {
    ...write("travel.record_segment", "记录步行、骑行、打车、铁路等旅程段。", recordTripSegmentInputSchema, [
      "travel.trip.write",
      "library.source.link",
    ]),
    resolveEffects(input: unknown) {
      const value = recordTripSegmentInputSchema.parse(input);
      return ["travel.trip.write", ...(value.source ? ["library.source.link"] : [])];
    },
  },
  "travel.correct_visit": write(
    "travel.correct_visit",
    "按版本更正本人到访的地点名称和备注，保留坐标和原时间。",
    correctVisitInputSchema,
    ["travel.visit.write"],
  ),
  "travel.void_visit": write("travel.void_visit", "作废本人误录的到访并保留历史。", voidRecordInputSchema, [
    "travel.visit.write",
  ]),
  "health.void_measurement": write(
    "health.void_measurement",
    "作废手动测量并保留原快照，不修改设备读数。",
    voidRecordInputSchema,
    ["health.measurement.write"],
  ),
  "travel.record_visit": {
    ...write("travel.record_visit", "记录实际到访地点，可关联旅程。", recordVisitInputSchema, [
      "travel.visit.write",
      "library.source.link",
    ]),
    resolveEffects(input: unknown) {
      const value = recordVisitInputSchema.parse(input);
      return ["travel.visit.write", ...(value.source ? ["library.source.link"] : [])];
    },
  },
  "travel.save_place": write("travel.save_place", "保存稳定地点、标签和收藏状态。", savePlaceInputSchema, [
    "travel.trip.write",
  ]),
  "travel.set_day_plan": write("travel.set_day_plan", "设置旅程某日的有序计划。", setTripDayPlanInputSchema, [
    "travel.trip.write",
  ]),
  "travel.save_destination": write(
    "travel.save_destination",
    "从当天住宿或自选地点保存个人目的地卡、当地名称与入口提示。",
    destinationCardSchema,
    ["travel.trip.write"],
  ),
  "travel.destinations": {
    name: "travel.destinations",
    description: "按旅程日期读取本人可见的有效住宿目的地与手选地址。",
    inputSchema: destinationQuerySchema,
    commandSchema: destinationQuerySchema,
    resultSchema: destinationsResultSchema,
    possibleEffects: ["travel.trip.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["travel.trip.read"] as const,
  },
  "health.set_workout_route": write(
    "health.set_workout_route",
    "为本人运动标记路线和用时口径。",
    saveWorkoutRouteSchema,
    ["health.measurement.write"],
  ),
  "health.set_rest_day": write(
    "health.set_rest_day",
    "明确标记或取消本人当地日期的休息日。",
    saveRestDaySchema,
    ["health.measurement.write"],
  ),
  "health.route_comparison": {
    name: "health.route_comparison",
    description: "按个人路线、运动类型和用时口径查看实际运动记录。",
    inputSchema: routeComparisonInputSchema,
    commandSchema: routeComparisonInputSchema,
    resultSchema: routeComparisonResultSchema,
    possibleEffects: ["health.measurement.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["health.measurement.read"] as const,
  },
  "health.evening_sleep": {
    name: "health.evening_sleep",
    description: "对照晚间运动和明确休息日之后的主睡眠、样本和缺测。",
    inputSchema: eveningSleepInputSchema,
    commandSchema: eveningSleepInputSchema,
    resultSchema: eveningSleepResultSchema,
    possibleEffects: ["health.measurement.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["health.measurement.read"] as const,
  },
  "library.save_filter": write("library.save_filter", "为现有资料检索保存命名条件。", savedFilterSchema, [
    "library.item.write",
  ]),
  "travel.save_diary_entry": write(
    "travel.save_diary_entry",
    "按旅程本地日期保存私人小记和有权使用的实际到访或材料。",
    tripDiaryEntrySchema,
    ["travel.trip.write"],
  ),
  "library.saved_filters": {
    name: "library.saved_filters",
    description: "读取个人命名筛选，用 query 打开当前资料检索。",
    inputSchema: savedFiltersInputSchema,
    commandSchema: savedFiltersInputSchema,
    resultSchema: savedFiltersResultSchema,
    possibleEffects: ["library.item.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["library.item.read"] as const,
  },
  "travel.diary": {
    name: "travel.diary",
    description: "按日期和顺序回看本人的旅行小记及当前可见材料。",
    inputSchema: tripDiaryInputSchema,
    commandSchema: tripDiaryInputSchema,
    resultSchema: tripDiaryResultSchema,
    possibleEffects: ["travel.trip.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["travel.trip.read"] as const,
  },
  "life.remember_merchant_dish": {
    ...write(
      "life.remember_merchant_dish",
      "按门店复用食品编号并追加出处，可记档口价目、主食固定费与生效期。",
      rememberMerchantDishSchema,
      ["life.meal.write", "life.meal.read", "library.item.read", "agent.run"],
    ),
    resolveEffects: (raw: unknown) => {
      const v = rememberMerchantDishSchema.parse(raw);
      return [
        "life.meal.write",
        ...(!v.merchant ? ["agent.run"] : []),
        ...(v.evidence.kind === "meal_intake"
          ? ["life.meal.read"]
          : v.evidence.kind === "menu_photo"
            ? ["library.item.read"]
            : []),
      ];
    },
  },
  "life.merchant_menu": {
    name: "life.merchant_menu",
    description:
      "分页查门店菜品与摄入可用的 food ID；browse=1 查看门店目录与外卖，stats=1 按全部或指定门店、菜名分页统计近 30 天实吃菜品和不同餐次数。",
    inputSchema: merchantMenuInputSchema,
    commandSchema: merchantMenuInputSchema,
    resultSchema: merchantMenuResultSchema,
    possibleEffects: ["life.meal.read", "agent.run"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: (raw: unknown) => {
      const input = merchantMenuInputSchema.parse(raw);
      return input.food_id || input.merchant || input.browse || input.stats
        ? ["life.meal.read"]
        : ["life.meal.read", "agent.run"];
    },
  },
  "money.save_return_case": write(
    "money.save_return_case",
    "跟踪购买行的预计退款和寄回日期，将已关联的实际到账退款分配给售后事项。",
    saveReturnCaseSchema,
    ["money.entry.write", "money.entry.read"],
  ),
  "money.return_cases": {
    name: "money.return_cases",
    description: "查看购买行的售后、退款到账与差额。",
    inputSchema: returnCasesInputSchema,
    commandSchema: returnCasesInputSchema,
    resultSchema: returnCasesResultSchema,
    possibleEffects: ["money.entry.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["money.entry.read"] as const,
  },
  "money.consumption_sources": {
    name: "money.consumption_sources",
    description: "从消费记录追溯入账来源、导入候选、疑似重复及安卓订单冲突。",
    inputSchema: consumptionSourcesInputSchema,
    commandSchema: consumptionSourcesInputSchema,
    resultSchema: consumptionSourcesResultSchema,
    possibleEffects: ["money.entry.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["money.entry.read"] as const,
  },
  "life.save_container": write(
    "life.save_container",
    "创建或移动个人收纳容器，按当前父链显示路径。",
    saveContainerSchema,
    ["life.item.write"],
  ),
  "life.place_item": write("life.place_item", "将本人物品放入或移出指定收纳容器。", placeItemSchema, [
    "life.item.write",
  ]),
  "travel.rail_ticket": {
    name: "travel.rail_ticket",
    description: "从中文铁路确认材料提取预订候选，定位同旅程内本人已有预订。",
    inputSchema: railTicketInputSchema,
    commandSchema: railTicketInputSchema,
    resultSchema: railTicketResultSchema,
    possibleEffects: ["travel.trip.read", "library.item.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["travel.trip.read", "library.item.read"] as const,
  },
  "life.containers": {
    name: "life.containers",
    description: "扫码、搜索或浏览当前收纳位置及物品。",
    inputSchema: containerQuerySchema,
    commandSchema: containerQuerySchema,
    resultSchema: containerQueryResultSchema,
    possibleEffects: ["life.item.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["life.item.read"] as const,
  },
  "health.save_lab_result": write(
    "health.save_lab_result",
    "按原报告版本和页码记录体检原始结果、单位及参考范围。",
    labResultInputSchema,
    ["health.measurement.write", "library.item.read"],
  ),
  "health.save_episode": write(
    "health.save_episode",
    "记录、更正或结束本人不适发作及期间的进展。",
    saveEpisodeSchema,
    ["health.measurement.write"],
  ),
  "health.lab_results": {
    name: "health.lab_results",
    description: "按报告查看检验结果，或手选两条结果原样对照。",
    inputSchema: labCompareInputSchema,
    commandSchema: labCompareInputSchema,
    resultSchema: labCompareResultSchema,
    possibleEffects: ["health.measurement.read", "library.item.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["health.measurement.read", "library.item.read"] as const,
  },
  "health.episodes": {
    name: "health.episodes",
    description: "查询期间内有交集的本人发作，保留日期精度。",
    inputSchema: episodesInputSchema,
    commandSchema: episodesInputSchema,
    resultSchema: episodesResultSchema,
    possibleEffects: ["health.measurement.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["health.measurement.read"] as const,
  },
  "life.save_clip": write("life.save_clip", "按音频时间保存精选片段和当时可用转写。", saveClipSchema, [
    "library.item.write",
    "library.item.read",
  ]),
  "life.save_offline_interval": write(
    "life.save_offline_interval",
    "添加或更正本人补记的线下活动区间。",
    saveOfflineIntervalSchema,
    ["library.item.write"],
  ),
  "life.clips": {
    name: "life.clips",
    description: "读取一日或一周选取的录音片段和可用原声。",
    inputSchema: clipsInputSchema,
    commandSchema: clipsInputSchema,
    resultSchema: clipsResultSchema,
    possibleEffects: ["library.item.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["library.item.read"] as const,
  },
  "life.offline_day": {
    name: "life.offline_day",
    description: "查看采集与手工区间及其不重复累计时间。",
    inputSchema: offlineDayInputSchema,
    commandSchema: offlineDayInputSchema,
    resultSchema: offlineDayResultSchema,
    possibleEffects: ["library.item.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["library.item.read"] as const,
  },
  "money.reconcile_expenses": {
    name: "money.reconcile_expenses",
    description: "按正式账发生日统计期间支出，显示同日同额疑似重复、渠道及身份凭证；不调整总额。",
    inputSchema: reconciliationInputSchema,
    commandSchema: reconciliationInputSchema,
    resultSchema: reconciliationResultSchema,
    possibleEffects: ["money.entry.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["money.entry.read"] as const,
  },
  "travel.save_connection": write(
    "travel.save_connection",
    "为当天停留点与下一站或预订保存计划离开时刻、交通估时和到站提前量。",
    saveTripConnectionSchema,
    ["travel.trip.write"],
  ),
  "travel.connections": {
    name: "travel.connections",
    description: "核对可见行程衔接的目的时刻、机动分钟和端点状态。",
    inputSchema: tripConnectionsInputSchema,
    commandSchema: tripConnectionsInputSchema,
    resultSchema: tripConnectionsResultSchema,
    possibleEffects: ["travel.trip.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["travel.trip.read"] as const,
  },
  "travel.set_checklist": write(
    "travel.set_checklist",
    "按版本维护旅程清单，计划状态与实际到访独立。",
    setTripChecklistInputSchema,
    ["travel.trip.write"],
  ),
  "travel.set_member": write("travel.set_member", "设置旅程成员角色和可见范围。", setTripMemberInputSchema, [
    "travel.trip.write",
  ]),
  "travel.publish_plan": write(
    "travel.publish_plan",
    "将当前日程发布为不可变版本，运行不会隐式切换。",
    publishTripPlanInputSchema,
    ["travel.trip.write"],
  ),
  "travel.start_run": write(
    "travel.start_run",
    "从一个明确的已发布计划版本开始或恢复本人旅程运行。",
    startTripRunInputSchema,
    ["travel.trip.write"],
  ),
  "travel.set_stop_outcome": write(
    "travel.set_stop_outcome",
    "记录本人运行中某个稳定停留点的到达或跳过结果。",
    setTripStopOutcomeInputSchema,
    ["travel.trip.write"],
  ),
  "travel.save_map": write(
    "travel.save_map",
    "保存个人主题地图与地点状态；收藏、候选和锚点不会生成到访事实。",
    saveTravelMapInputSchema,
    ["travel.trip.write"],
  ),
  "travel.import_track": write(
    "travel.import_track",
    "将有界 GPX 轨迹关联到可编辑旅程，不推断行程段或到访。",
    importTravelTrackInputSchema,
    ["travel.trip.write"],
  ),
  "travel.restore_bundle": write(
    "travel.restore_bundle",
    "将已预检的可携带 Bundle 恢复为新的个人旅程副本，不覆盖现有事实。",
    restoreTravelBundleInputSchema,
    ["travel.trip.write"],
  ),
  "library.capture": {
    ...write("library.capture", "保存可追溯的资料条目和来源。", captureLibraryItemInputSchema, [
      "library.item.write",
      "library.source.link",
    ]),
    resolveEffects(input: unknown) {
      const value = captureLibraryItemInputSchema.parse(input);
      return ["library.item.write", ...(value.source ? ["library.source.link"] : [])];
    },
  },
  "library.revise": write("library.revise", "新增资料修订并生成内容证明。", reviseLibraryItemInputSchema, [
    "library.item.write",
  ]),
  "library.annotate": write(
    "library.annotate",
    "为资料的明确位置添加批注。",
    annotateLibraryItemInputSchema,
    ["library.item.write"],
  ),
  "library.register_derivation": write(
    "library.register_derivation",
    "登记资料派生文件及处理器版本。",
    registerLibraryDerivationInputSchema,
    ["library.item.write"],
  ),
  "library.queue_processing": write(
    "library.queue_processing",
    "为固定原件版本排入文本提取、OCR 或转写任务；排队本身不生成识别结果。",
    queueLibraryProcessingInputSchema,
    ["library.item.write"],
  ),
  "library.retry_processing": write(
    "library.retry_processing",
    "显式重试失败的资料处理任务，保留尝试次数与错误。",
    retryLibraryProcessingInputSchema,
    ["library.item.write"],
  ),
  "library.claim_processing": write(
    "library.claim_processing",
    "按预期尝试次数认领排队或租约过期任务，返回当前代次与到期时间。",
    claimLibraryProcessingInputSchema,
    ["library.processor.write"],
  ),
  "library.renew_processing": write(
    "library.renew_processing",
    "延长仍有效的当前处理代次租约；过期后须重新认领。",
    renewLibraryProcessingInputSchema,
    ["library.processor.write"],
  ),
  "library.fail_processing": write(
    "library.fail_processing",
    "由获准处理器记录本次处理失败，等待用户显式重试。",
    failLibraryProcessingInputSchema,
    ["library.processor.write"],
  ),
  "library.complete_processing": write(
    "library.complete_processing",
    "由获准处理器登记派生文件和可引用片段，不修改原件。",
    completeLibraryProcessingInputSchema,
    ["library.processor.write"],
  ),
  "library.set_reading_state": write(
    "library.set_reading_state",
    "按明确资料修订保存个人阅读位置和进度。",
    setLibraryReadingStateInputSchema,
    ["library.item.write"],
  ),
  "agent.create_context_pack": {
    ...write(
      "agent.create_context_pack",
      "创建最多一小时有效的授权对象引用包；只保存身份、版本与时间范围，不复制事实正文。",
      createAgentContextPackInputSchema,
      [
        "agent.run",
        "life.meal.read",
        "money.entry.read",
        "health.measurement.read",
        "travel.trip.read",
        "library.item.read",
      ],
    ),
    resolveEffects(input: unknown) {
      return contextEffects(createAgentContextPackInputSchema.parse(input));
    },
  },
  "agent.revoke_context_pack": write(
    "agent.revoke_context_pack",
    "立即撤销本人短期对象上下文包。",
    revokeAgentContextPackInputSchema,
    ["agent.run"],
  ),
  "agent.set_memory": {
    ...write(
      "agent.set_memory",
      "保存显式偏好或有算法和证据的确定性聚合；模型推断不属于可持久化类别。",
      setAgentMemoryInputSchema,
      [
        "agent.run",
        "life.meal.read",
        "money.entry.read",
        "health.measurement.read",
        "travel.trip.read",
        "library.item.read",
      ],
    ),
    resolveEffects(input: unknown) {
      return contextEffects(setAgentMemoryInputSchema.parse(input));
    },
  },
  "notifications.set_preferences": write(
    "notifications.set_preferences",
    "设置通知总开关、时区和可跨午夜的静默时间。",
    setNotificationPreferencesInputSchema,
    ["notifications.write"],
  ),
  "notifications.update": write(
    "notifications.update",
    "忽略、延期或修改本人通知的独立已读状态。",
    updateNotificationInputSchema,
    ["notifications.write"],
  ),
  "notifications.register_device": write(
    "notifications.register_device",
    "绑定当前主体的 Android 安装与系统通知授权状态。",
    registerNotificationDeviceInputSchema,
    ["notifications.write"],
  ),
  "notifications.set_delivery_state": write(
    "notifications.set_delivery_state",
    "记录一条通知在指定本人设备上的投递结果，不改变业务或已读状态。",
    setNotificationDeliveryStateInputSchema,
    ["notifications.write"],
  ),
  "life.save_owned_item": {
    ...write(
      "life.save_owned_item",
      "显式创建或更新本人持有物品，可记录单件净购入成本、关联一条购买明细和精确版本的资料凭证；不会从购买记录自动生成库存。",
      saveOwnedItemInputSchema,
      ["life.item.write", "life.meal.read", "library.item.read"],
    ),
    resolveEffects(input: unknown) {
      const value = saveOwnedItemInputSchema.parse(input);
      return [
        "life.item.write",
        ...(value.purchase_item_id ? ["life.meal.read"] : []),
        ...(value.documents?.length ? ["library.item.read"] : []),
      ];
    },
  },
  "life.record_owned_item_event": {
    ...write(
      "life.record_owned_item_event",
      "记录维护、维修、退货、赠予、丢失或处置事件，并按事件显式推进物品状态。",
      recordOwnedItemEventInputSchema,
      ["life.item.write", "money.entry.read", "library.item.read"],
    ),
    resolveEffects(input: unknown) {
      const value = recordOwnedItemEventInputSchema.parse(input);
      return [
        "life.item.write",
        ...(value.cost_entry_id ? ["money.entry.read"] : []),
        ...(value.document ? ["library.item.read"] : []),
      ];
    },
  },
  "life.generate_review": {
    ...write(
      "life.generate_review",
      "用固定算法重算指定期间的跨领域指标、覆盖率和有界证据集合；不生成生活总分或健康因果结论。",
      generateLifeReviewInputSchema,
      [
        "life.review.write",
        "money.entry.read",
        "life.meal.read",
        "health.measurement.read",
        "life.item.read",
        "library.item.read",
      ],
    ),
    resolveEffects(input: unknown) {
      const value = generateLifeReviewInputSchema.parse(input);
      return ["life.review.write", ...value.domains.map((domain) => reviewDomainEffect[domain])];
    },
  },
  "life.save_project": {
    ...write(
      "life.save_project",
      "用稳定引用组织一个轻量生活项目的目标、期间和里程碑，不复制其他领域事实。",
      saveLifeProjectInputSchema,
      [
        "life.project.write",
        "travel.trip.read",
        "health.measurement.read",
        "money.entry.read",
        "life.item.read",
        "library.item.read",
        "life.meal.read",
      ],
    ),
    resolveEffects(input: unknown) {
      const value = saveLifeProjectInputSchema.parse(input),
        effects = new Set<string>(["life.project.write"]);
      for (const ref of value.links) effects.add(projectRefEffect[ref.kind]);
      return [...effects];
    },
  },
  "life.save_action_item": {
    ...write(
      "life.save_action_item",
      "保存项目行动项；可明确镜像一个周期实例或习惯定义，避免重复到期事实。",
      saveActionItemInputSchema,
      ["life.project.write", "money.entry.read", "health.measurement.read"],
    ),
    resolveEffects(input: unknown) {
      const value = saveActionItemInputSchema.parse(input);
      return [
        "life.project.write",
        ...(value.recurring_occurrence_id ? ["money.entry.read"] : []),
        ...(value.health_habit_id ? ["health.measurement.read"] : []),
      ];
    },
  },
  "life.save_meal_plan": {
    ...write(
      "life.save_meal_plan",
      "按精确食谱版本保存餐单快照；计划不代表已经购买或摄入。",
      saveMealPlanInputSchema,
      ["life.meal_plan.write", "life.meal.read"],
    ),
    resolveEffects(input: unknown) {
      const value = saveMealPlanInputSchema.parse(input);
      return [
        "life.meal_plan.write",
        ...(value.entries.some((entry) => entry.recipe_id) ? ["life.meal.read"] : []),
      ];
    },
  },
  "life.set_food_stock": {
    ...write(
      "life.set_food_stock",
      "显式维护食品库存。从已买项入库时传购物项及版本、实际数量和原关联购买明细，已有批次不会重复增加。",
      setFoodStockInputSchema,
      ["life.meal_plan.write", "life.meal_plan.read"],
    ),
    resolveEffects(input: unknown) {
      return setFoodStockInputSchema.parse(input).shopping_item_id
        ? ["life.meal_plan.write", "life.meal_plan.read"]
        : ["life.meal_plan.write"];
    },
  },
  "life.build_shopping_list": {
    ...write(
      "life.build_shopping_list",
      "从精确餐单修订汇总购物清单；可指定 shortfall_on 只加入当天库存缺项。",
      buildShoppingListInputSchema,
      ["life.meal_plan.write", "life.meal_plan.read"],
    ),
    resolveEffects: (v: unknown) =>
      buildShoppingListInputSchema.parse(v).shortfall_on
        ? ["life.meal_plan.write", "life.meal_plan.read"]
        : ["life.meal_plan.write"],
  },
  "life.update_shopping_item": {
    ...write(
      "life.update_shopping_item",
      "更新清单项状态；买到时可关联明确购买明细，但不会生成餐次。",
      updateShoppingItemInputSchema,
      ["life.meal_plan.write", "life.meal.read"],
    ),
    resolveEffects(input: unknown) {
      const value = updateShoppingItemInputSchema.parse(input);
      return ["life.meal_plan.write", ...(value.purchase_item_id ? ["life.meal.read"] : [])];
    },
  },
  "money.record_foreign_entry": {
    ...write(
      "money.record_foreign_entry",
      "记录原币金额、源精度和交易日，可稍后按银行账单补实际人民币结算。",
      recordForeignEntryInputSchema,
      ["money.entry.write", "travel.trip.read", "library.source.link"],
    ),
    resolveEffects(input: unknown) {
      const value = recordForeignEntryInputSchema.parse(input);
      return [
        "money.entry.write",
        ...(value.trip_id ? ["travel.trip.read"] : []),
        ...(value.source?.asset_version_id ? ["library.source.link"] : []),
      ];
    },
  },
  "money.settle_foreign_entry": write(
    "money.settle_foreign_entry",
    "按银行账单为已有外币交易登记实际人民币结算金额与日期。",
    settleForeignEntryInputSchema,
    ["money.entry.write"],
  ),
  "money.update_shared_allocation": write(
    "money.update_shared_allocation",
    "以乐观版本更新共同费用份额的待结算、已结算或免除状态。",
    updateSharedExpenseAllocationInputSchema,
    ["money.entry.write"],
  ),
  "life.today": {
    name: "life.today",
    description: "按实际发生日读取获准领域的今日指标与数据新鲜度。",
    inputSchema: lifeTodayInputSchema,
    commandSchema: lifeTodayInputSchema,
    resultSchema: lifeTodayResultSchema,
    possibleEffects: [
      "life.meal.read",
      "money.entry.read",
      "health.measurement.read",
      "travel.trip.read",
      "library.item.read",
    ] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () =>
      [
        "life.meal.read",
        "money.entry.read",
        "health.measurement.read",
        "travel.trip.read",
        "library.item.read",
      ] as const,
  },
  "life.daily_record_check": {
    name: "life.daily_record_check",
    description:
      "一次核对指定日期的用餐、购买、收支和健康同步记录；只按显式记录期望判定遗漏，不推测餐次、习惯或健康目标。",
    inputSchema: dailyRecordCheckInputSchema,
    commandSchema: dailyRecordCheckInputSchema,
    resultSchema: dailyRecordCheckResultSchema,
    possibleEffects: ["life.meal.read", "money.entry.read", "health.measurement.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["life.meal.read", "money.entry.read", "health.measurement.read"] as const,
  },
  "life.timeline": {
    name: "life.timeline",
    description: "从一个数据库快照按真实发生时间分页读取获准领域的统一时间线。",
    inputSchema: lifeTimelineInputSchema,
    commandSchema: lifeTimelineInputSchema,
    resultSchema: lifeTimelineResultSchema,
    possibleEffects: [
      "life.meal.read",
      "money.entry.read",
      "health.measurement.read",
      "travel.trip.read",
      "library.item.read",
    ] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () =>
      [
        "life.meal.read",
        "money.entry.read",
        "health.measurement.read",
        "travel.trip.read",
        "library.item.read",
      ] as const,
  },
  "life.day": {
    name: "life.day",
    description:
      "按用户本地日期分页读取授权的真实记录。可按 domain 过滤，include_month 返回本月有记录的日期和数量。",
    inputSchema: lifeDayInputSchema,
    commandSchema: lifeDayInputSchema,
    resultSchema: lifeDayResultSchema,
    possibleEffects: [
      "life.meal.read",
      "money.entry.read",
      "health.measurement.read",
      "travel.trip.read",
      "library.item.read",
      "life.item.read",
      "life.project.read",
    ] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () =>
      [
        "life.meal.read",
        "money.entry.read",
        "health.measurement.read",
        "travel.trip.read",
        "library.item.read",
        "life.item.read",
        "life.project.read",
      ] as const,
  },
  "life.memories": {
    name: "life.memories",
    description: "查看过去五年同日的授权记录，按年返回总数和每年最多 20 条来源，更多可用 life.day 查看。",
    inputSchema: lifeMemoriesInputSchema,
    commandSchema: lifeMemoriesInputSchema,
    resultSchema: lifeMemoriesResultSchema,
    possibleEffects: [
      "life.meal.read",
      "money.entry.read",
      "health.measurement.read",
      "travel.trip.read",
      "library.item.read",
      "life.item.read",
      "life.project.read",
    ] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () =>
      [
        "life.meal.read",
        "money.entry.read",
        "health.measurement.read",
        "travel.trip.read",
        "library.item.read",
        "life.item.read",
        "life.project.read",
      ] as const,
  },
  "life.search": {
    name: "life.search",
    description:
      "按当前权限跨领域搜索生活事实。订单截图可按商户和商品检索，view=events 按批次合并命中，capture_order_id 用于 life.capture_record 读取整单。",
    inputSchema: lifeSearchInputSchema,
    commandSchema: lifeSearchInputSchema,
    resultSchema: lifeSearchResultSchema,
    possibleEffects: [
      "life.meal.read",
      "money.entry.read",
      "health.measurement.read",
      "travel.trip.read",
      "library.item.read",
    ] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () =>
      [
        "life.meal.read",
        "money.entry.read",
        "health.measurement.read",
        "travel.trip.read",
        "library.item.read",
      ] as const,
  },
  "life.consumption_stats": {
    name: "life.consumption_stats",
    description:
      "按时间、时区、消费场景与商品类别读取确定性的门店、订单商品、实际进食和覆盖率统计；币种分开且不把配送一律当作餐饮外卖。",
    inputSchema: consumptionStatsInputSchema,
    commandSchema: consumptionStatsInputSchema,
    resultSchema: consumptionStatsResultSchema,
    possibleEffects: ["life.meal.read", "money.entry.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: (input: unknown) => {
      const value = consumptionStatsInputSchema.parse(input);
      return value.merchant_rank_by !== "orders" || value.item_rank_by === "line_spend"
        ? (["life.meal.read", "money.entry.read"] as const)
        : (["life.meal.read"] as const);
    },
  },
  "life.list_meals": {
    name: "life.list_meals",
    description: "List the subject's meals from the shared life facts.",
    inputSchema: listMealsInputSchema,
    commandSchema: listMealsInputSchema,
    resultSchema: listMealsResultSchema,
    possibleEffects: ["life.meal.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["life.meal.read"] as const,
  },
  "life.food_catalog": {
    name: "life.food_catalog",
    description: "搜索当前主体的个人食物与食谱，返回有界快照。",
    inputSchema: foodCatalogInputSchema,
    commandSchema: foodCatalogInputSchema,
    resultSchema: foodCatalogResultSchema,
    possibleEffects: ["life.meal.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["life.meal.read"] as const,
  },
  "money.summarize": {
    name: "money.summarize",
    description: "Return the exact CNY expense summary from MoneyEntry facts.",
    inputSchema: moneySummaryInputSchema,
    commandSchema: moneySummaryInputSchema,
    resultSchema: moneySummarySchema,
    possibleEffects: ["money.summary.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["money.summary.read"] as const,
  },
  "money.records": {
    name: "money.records",
    description: "读取当前主体的收支记录。",
    inputSchema: domainRecordsInputSchema,
    commandSchema: domainRecordsInputSchema,
    resultSchema: domainRecordsResultSchema,
    possibleEffects: ["money.entry.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["money.entry.read"] as const,
  },
  "health.records": {
    name: "health.records",
    description: "读取手工与来源归一化后的健康事实及计划，可按业务 ID 精确回读。",
    inputSchema: healthRecordsInputSchema,
    commandSchema: healthRecordsInputSchema,
    resultSchema: domainRecordsResultSchema,
    possibleEffects: ["health.measurement.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["health.measurement.read"] as const,
  },
  "health.get_record": {
    name: "health.get_record",
    description: "读取一条健康事实及其原始来源身份，不回传设备游标。",
    inputSchema: resourceDetailInputSchema,
    commandSchema: resourceDetailInputSchema,
    resultSchema: healthRecordResultSchema,
    possibleEffects: ["health.measurement.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["health.measurement.read"] as const,
  },
  "health.release_history": {
    name: "health.release_history",
    description: "按日期读取私密起飞记录、次数和覆盖，不计入运动。",
    inputSchema: healthReleaseHistoryInputSchema,
    commandSchema: healthReleaseHistoryInputSchema,
    resultSchema: healthReleaseHistoryResultSchema,
    possibleEffects: ["health.measurement.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["health.measurement.read"] as const,
  },
  "health.save_morning_checkin": write(
    "health.save_morning_checkin",
    "按醒来日与本人时区保存或更正手工晨起感受，保留首次填写时间。",
    saveMorningCheckinSchema,
    ["health.measurement.write"],
  ),
  "health.morning_window": {
    name: "health.morning_window",
    description: "逐日对照截至指定日期的十四天主睡眠与本人晨评。",
    inputSchema: morningWindowInputSchema,
    commandSchema: morningWindowInputSchema,
    resultSchema: morningWindowResultSchema,
    possibleEffects: ["health.measurement.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["health.measurement.read"] as const,
  },
  "health.exercise_history": {
    name: "health.exercise_history",
    description: "按动作、器械与单位读取最近三次有效力量训练的实际完成组。",
    inputSchema: exerciseHistoryInputSchema,
    commandSchema: exerciseHistoryInputSchema,
    resultSchema: exerciseHistoryResultSchema,
    possibleEffects: ["health.measurement.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["health.measurement.read"] as const,
  },
  "health.workout_progression": {
    name: "health.workout_progression",
    description: "根据关联计划的实际训练和强度给出有证据的下一次时长建议；数据不足时不推断。",
    inputSchema: workoutProgressionInputSchema,
    commandSchema: workoutProgressionInputSchema,
    resultSchema: workoutProgressionResultSchema,
    possibleEffects: ["health.measurement.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["health.measurement.read"] as const,
  },
  "health.trend": {
    name: "health.trend",
    description: "按类型读取健康趋势、日期覆盖和来源，不补造缺失点。",
    inputSchema: healthTrendInputSchema,
    commandSchema: healthTrendInputSchema,
    resultSchema: healthTrendResultSchema,
    possibleEffects: ["health.measurement.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["health.measurement.read"] as const,
  },
  "health.sources": {
    name: "health.sources",
    description: "读取健康来源、权限状态和按设备/类型的同步状态。",
    inputSchema: healthSourcesInputSchema,
    commandSchema: healthSourcesInputSchema,
    resultSchema: healthSourcesResultSchema,
    possibleEffects: ["health.measurement.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["health.measurement.read"] as const,
  },
  "life.get_record": {
    name: "life.get_record",
    description: "按显式分区读取一条用餐、消费、付款或来源聚合；未指定时只返回调用方获准的分区。",
    inputSchema: lifeRecordInputSchema,
    commandSchema: lifeRecordInputSchema,
    resultSchema: lifeRecordResultSchema,
    possibleEffects: ["life.meal.read", "money.entry.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects(input: unknown) {
      const value = lifeRecordInputSchema.parse(input);
      if (!value.sections) return ["life.meal.read", "money.entry.read"] as const;
      return [
        ...(value.sections.some((section) => section !== "money") ? ["life.meal.read"] : []),
        ...(value.sections.includes("money") ? ["money.entry.read"] : []),
      ];
    },
  },
  "money.spending_intents": {
    name: "money.spending_intents",
    description:
      "按名称、状态和日期范围分页查消费心愿，含未定日期。due 为截至 on 的有日期心愿，month 为 on 当月。匹配的计划中金额按原币汇总，不计为已支出。",
    inputSchema: spendingIntentsInputSchema,
    commandSchema: spendingIntentsInputSchema,
    resultSchema: spendingIntentsResultSchema,
    possibleEffects: ["money.entry.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["money.entry.read"] as const,
  },
  "money.use_cycles": {
    name: "money.use_cycles",
    description:
      "分页查本人消耗品。默认全部状态，按名称或备注、使用状态和余量筛选。balance_status=replenish 合并建议补货与已耗尽。",
    inputSchema: useCyclesInputSchema,
    commandSchema: useCyclesInputSchema,
    resultSchema: useCyclesResultSchema,
    possibleEffects: ["money.entry.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["money.entry.read"] as const,
  },
  "life.daily_attention": {
    name: "life.daily_attention",
    description: "按权限查看今日补货、临期次卡、退货保修数量与最急两项，或查询当日训练和下一次排期。",
    inputSchema: dailyAttentionInputSchema,
    commandSchema: dailyAttentionInputSchema,
    resultSchema: dailyAttentionResultSchema,
    possibleEffects: ["money.entry.read", "life.item.read", "health.measurement.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => [] as const,
  },
  "money.planning_record": {
    name: "money.planning_record",
    description:
      "按本人记录类型与稳定编号精确读取预算、周期计划、期次、心愿或消耗品；返回所属查询期间与原记录。",
    inputSchema: moneyPlanningRecordInputSchema,
    commandSchema: moneyPlanningRecordInputSchema,
    resultSchema: moneyPlanningRecordResultSchema,
    possibleEffects: ["money.entry.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["money.entry.read"] as const,
  },
  "money.planning": {
    name: "money.planning",
    description:
      "读取一个月的预算、周期事项、消费意向，以及基于当前有效摄入事实重算的可消耗物余量与补货状态。",
    inputSchema: moneyPlanningInputSchema,
    commandSchema: moneyPlanningInputSchema,
    resultSchema: moneyPlanningResultSchema,
    possibleEffects: ["money.entry.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["money.entry.read"] as const,
  },
  "money.import_history": {
    name: "money.import_history",
    description: "按平台、账号标签和处理状态分页读取账单导入历史、候选数量与日期覆盖。",
    inputSchema: moneyImportHistoryInputSchema,
    commandSchema: moneyImportHistoryInputSchema,
    resultSchema: moneyImportHistoryResultSchema,
    possibleEffects: ["money.entry.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["money.entry.read"] as const,
  },
  "money.import_file_status": {
    name: "money.import_file_status",
    description: "检查账单原件的处理结果、当前入账/跳过/待核对数量及批次，不返回解压密码。",
    inputSchema: moneyImportFileInputSchema,
    commandSchema: moneyImportFileInputSchema,
    resultSchema: moneyImportFileResultSchema,
    possibleEffects: ["money.entry.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["money.entry.read"] as const,
  },
  "money.import_rules": {
    name: "money.import_rules",
    description: "按商户原始名称核对消费分类规则及版本。",
    inputSchema: moneyImportRulesInputSchema,
    commandSchema: moneyImportRulesInputSchema,
    resultSchema: moneyImportRulesResultSchema,
    possibleEffects: ["money.entry.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["money.entry.read"] as const,
  },
  "money.import_review": {
    name: "money.import_review",
    description: "读取一个账单导入批次及其原始行、问题、重复提示和复核状态。",
    inputSchema: moneyImportReviewInputSchema,
    commandSchema: moneyImportReviewInputSchema,
    resultSchema: moneyImportReviewResultSchema,
    possibleEffects: ["money.entry.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["money.entry.read"] as const,
  },
  "money.import_month": {
    name: "money.import_month",
    description: "按账单候选发生月读取批次和未确认、重复、未分类、退款待关联数量。",
    inputSchema: moneyImportMonthInputSchema,
    commandSchema: moneyImportMonthInputSchema,
    resultSchema: moneyImportMonthResultSchema,
    possibleEffects: ["money.entry.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["money.entry.read"] as const,
  },
  "life.meal_diet_review": {
    name: "life.meal_diet_review",
    description: "按餐次查看实吃食物组、份量、热量和各字段覆盖，区分估算与实称。",
    inputSchema: mealDietReviewInputSchema,
    commandSchema: mealDietReviewInputSchema,
    resultSchema: mealDietReviewResultSchema,
    possibleEffects: ["life.meal.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["life.meal.read"] as const,
  },
  "life.diet_review": {
    name: "life.diet_review",
    description:
      "复盘实吃饮食、食物组与食堂午餐，按权限返回记录完整性、目标判断、同秤早晚体重与活动睡眠背景。",
    inputSchema: dietReviewInputSchema,
    commandSchema: dietReviewInputSchema,
    resultSchema: dietReviewResultSchema,
    possibleEffects: ["life.meal.read", "health.measurement.read", "agent.run"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["life.meal.read"] as const,
  },
  "life.wellness_review": {
    name: "life.wellness_review",
    description:
      "联合复盘 1 至 1096 天饮食营养、体重、睡眠和实际训练，对照前期并提供逐项覆盖、估算数量与来源；不推断因果或热量缺口。",
    inputSchema: wellnessReviewInputSchema,
    commandSchema: wellnessReviewInputSchema,
    resultSchema: wellnessReviewResultSchema,
    possibleEffects: ["life.meal.read", "health.measurement.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["life.meal.read", "health.measurement.read"] as const,
  },
  "health.daily": {
    name: "health.daily",
    description: "读取指定日期可追溯的健康日汇总。",
    inputSchema: healthDailyInputSchema,
    commandSchema: healthDailyInputSchema,
    resultSchema: healthDailyResultSchema,
    possibleEffects: ["health.measurement.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["health.measurement.read"] as const,
  },
  "health.sleep_insights": {
    name: "health.sleep_insights",
    description: "按主睡眠会话统计近 7、30 或 90 天睡眠；不足三晚不推断入睡规律。",
    inputSchema: healthSleepInsightsInputSchema,
    commandSchema: healthSleepInsightsInputSchema,
    resultSchema: healthSleepInsightsResultSchema,
    possibleEffects: ["health.measurement.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["health.measurement.read"] as const,
  },
  "travel.records": {
    name: "travel.records",
    description: "分页读取当前主体可见的旅程、预订、行程段、到访、日程和地点。",
    inputSchema: domainRecordsInputSchema,
    commandSchema: domainRecordsInputSchema,
    resultSchema: domainRecordsResultSchema,
    possibleEffects: ["travel.trip.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["travel.trip.read"] as const,
  },
  "travel.get_visit": {
    name: "travel.get_visit",
    description: "按编号读取本人未归入旅程的一次实际到访。",
    inputSchema: resourceDetailInputSchema,
    commandSchema: resourceDetailInputSchema,
    resultSchema: standaloneVisitResultSchema,
    possibleEffects: ["travel.trip.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["travel.trip.read"] as const,
  },
  "travel.get_trip": {
    name: "travel.get_trip",
    description: "读取可见旅程的完整上下文、日程和成员。",
    inputSchema: resourceDetailInputSchema,
    commandSchema: resourceDetailInputSchema,
    resultSchema: travelTripResultSchema,
    possibleEffects: ["travel.trip.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["travel.trip.read"] as const,
  },
  "life.record_part": {
    name: "life.record_part",
    description: "通过所属资料、次卡或间隔事项读取指定批注或一次使用、发生记录。",
    inputSchema: recordPartInputSchema,
    commandSchema: recordPartInputSchema,
    resultSchema: recordPartResultSchema,
    possibleEffects: ["library.item.read", "money.entry.read", "life.project.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: (input: unknown) => [recordPartEffects[recordPartInputSchema.parse(input).kind]],
  },
  "life.assistant_record": {
    name: "life.assistant_record",
    description: "用本人记录编号精确读取一个助手会话、消息、任务、意向或经验。",
    inputSchema: assistantRecordInputSchema,
    commandSchema: assistantRecordInputSchema,
    resultSchema: assistantRecordResultSchema,
    possibleEffects: ["agent.run"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["agent.run"] as const,
  },
  "travel.get_record": {
    name: "travel.get_record",
    description: "按稳定编号及所属旅程精确回读可见旅行记录。",
    inputSchema: travelRecordInputSchema,
    commandSchema: travelRecordInputSchema,
    resultSchema: travelRecordResultSchema,
    possibleEffects: ["travel.trip.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["travel.trip.read"] as const,
  },
  "travel.workspace": {
    name: "travel.workspace",
    description: "读取个人主题地图、地点收集和可见旅程的在途状态。",
    inputSchema: travelWorkspaceInputSchema,
    commandSchema: travelWorkspaceInputSchema,
    resultSchema: travelWorkspaceResultSchema,
    possibleEffects: ["travel.trip.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["travel.trip.read"] as const,
  },
  "travel.export": {
    name: "travel.export",
    description: "以脱敏后的 Bundle、GPX 或 ICS 导出可见旅程。",
    inputSchema: travelExportInputSchema,
    commandSchema: travelExportInputSchema,
    resultSchema: travelExportResultSchema,
    possibleEffects: ["travel.trip.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["travel.trip.read"] as const,
  },
  "travel.preview_portable": {
    name: "travel.preview_portable",
    description: "只读验证 GPX 或 Travel Bundle 并返回有界摘要，不写入事实。",
    inputSchema: previewTravelPortableInputSchema,
    commandSchema: previewTravelPortableInputSchema,
    resultSchema: previewTravelPortableResultSchema,
    possibleEffects: ["travel.trip.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["travel.trip.read"] as const,
  },
  "library.records": {
    name: "library.records",
    description:
      "按类型、精确标签、常用文档、资料日期区间和当前修订的阅读状态分页检索资料，可搜索标题、正文和标签。",
    inputSchema: libraryRecordsInputSchema,
    commandSchema: libraryRecordsInputSchema,
    resultSchema: domainRecordsResultSchema,
    possibleEffects: ["library.item.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["library.item.read"] as const,
  },
  "library.get_item": {
    name: "library.get_item",
    description: "读取资料的修订、批注、派生产物和内容证明。",
    inputSchema: resourceDetailInputSchema,
    commandSchema: resourceDetailInputSchema,
    resultSchema: libraryItemResultSchema,
    possibleEffects: ["library.item.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["library.item.read"] as const,
  },
  "library.processing_queue": {
    name: "library.processing_queue",
    description: "让获准处理器读取当前主体的有界待处理任务和固定原件元数据。",
    inputSchema: libraryProcessingQueueInputSchema,
    commandSchema: libraryProcessingQueueInputSchema,
    resultSchema: libraryProcessingQueueResultSchema,
    possibleEffects: ["library.processor.write", "library.asset.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["library.processor.write", "library.asset.read"] as const,
  },
  "agent.context": {
    name: "agent.context",
    description:
      "按显式任务条件读取获准的当前生活事实、相关偏好和有效聚合；来源带修订，UTF-8 JSON 有界。缺失保持未知，购买、进餐和支付分开；日期端点需完整。",
    inputSchema: agentContextInputSchema,
    commandSchema: agentContextInputSchema,
    resultSchema: agentContextResultSchema,
    possibleEffects: ["agent.run"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["agent.run"] as const,
  },
  "agent.get_context_pack": {
    name: "agent.get_context_pack",
    description: "读取仍有效且当前权限仍覆盖全部引用的短期上下文包。",
    inputSchema: agentContextPackInputSchema,
    commandSchema: agentContextPackInputSchema,
    resultSchema: agentContextPackResultSchema,
    possibleEffects: ["agent.run"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["agent.run"] as const,
  },
  "agent.memories": {
    name: "agent.memories",
    description: "读取显式偏好和确定性聚合记忆；模型推断不会出现在此列表。",
    inputSchema: agentMemoriesInputSchema,
    commandSchema: agentMemoriesInputSchema,
    resultSchema: agentMemoriesResultSchema,
    possibleEffects: ["agent.run"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["agent.run"] as const,
  },
  "notifications.list": {
    name: "notifications.list",
    description: "分页读取脱敏通知，可按 read_state 和 timing 筛选已读、未读、已到时间或稍后提醒。",
    inputSchema: notificationsInputSchema,
    commandSchema: notificationsInputSchema,
    resultSchema: notificationsResultSchema,
    possibleEffects: ["notifications.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["notifications.read"] as const,
  },
  "life.owned_items": {
    name: "life.owned_items",
    description:
      "读取本人显式加入的物品、售后截止日期、资料引用、维护事件和按币种的日均持有成本；按 on/time_zone 给出退货 7 天与保修 30 天期限状态，可按 query、state 和 deadline 筛选，再按 offset 翻页，truncated 标明列表覆盖。不会把所有购买记录当作库存。",
    inputSchema: ownedItemsInputSchema,
    commandSchema: ownedItemsInputSchema,
    resultSchema: ownedItemsResultSchema,
    possibleEffects: ["life.item.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["life.item.read"] as const,
  },
  "life.reviews": {
    name: "life.reviews",
    description:
      "按 on 所在日期或 domain 筛选复盘，按 next_offset 翻页。from_on、to_on、time_zone、domains 精确匹配复盘口径，id 加 revision 可读取重算前的版本。",
    inputSchema: lifeReviewsInputSchema,
    commandSchema: lifeReviewsInputSchema,
    resultSchema: lifeReviewsResultSchema,
    possibleEffects: ["life.review.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["life.review.read"] as const,
  },
  "life.projects": {
    name: "life.projects",
    description:
      "按 query、项目状态和行动期限筛选生活项目，返回里程碑、可见引用和行动。按今日或逾期筛选需传 on，使用 next_offset 继续。",
    inputSchema: lifeProjectsInputSchema,
    commandSchema: lifeProjectsInputSchema,
    resultSchema: lifeProjectsResultSchema,
    possibleEffects: ["life.project.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["life.project.read"] as const,
  },
  "life.planning_agenda": {
    name: "life.planning_agenda",
    description:
      "按本地日期窗口读取去重后的项目行动、周期事项和健康习惯安排。view=open 仅看进行中的待办，offset 用于翻页。只填日期的安排没有具体时刻。",
    inputSchema: planningAgendaInputSchema,
    commandSchema: planningAgendaInputSchema,
    resultSchema: planningAgendaResultSchema,
    possibleEffects: ["life.project.read", "money.entry.read", "health.measurement.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => [] as const,
  },
  "life.kitchen_record": {
    name: "life.kitchen_record",
    description: "按明确类型和编号回读本人餐单、购物清单、食材批次或食谱。",
    inputSchema: kitchenRecordInputSchema,
    commandSchema: kitchenRecordInputSchema,
    resultSchema: kitchenRecordResultSchema,
    possibleEffects: ["life.meal_plan.read", "life.meal.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects(input: unknown) {
      return kitchenRecordInputSchema.parse(input).kind === "recipe"
        ? (["life.meal.read"] as const)
        : (["life.meal_plan.read"] as const);
    },
  },
  "life.meal_planning": {
    name: "life.meal_planning",
    description:
      "读取餐单快照、购物清单与显式食品库存；按 on/time_zone 给出未来 7 天到期、已过期、未知日期和用完状态。库存分页前可用 stock_q 按名称搜索、stock_state 按状态筛选，urgent 包含过期和临期。stock_offset 仅翻页库存，stock_truncated 标明是否还有批次。普通清单按 required_on 核对全部库存，shortfall_on 表示已扣库存的缺口，两者均空时保留旧数量。",
    inputSchema: mealPlanningInputSchema,
    commandSchema: mealPlanningInputSchema,
    resultSchema: mealPlanningResultSchema,
    possibleEffects: ["life.meal_plan.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["life.meal_plan.read"] as const,
  },
  "money.foreign_entries": {
    name: "money.foreign_entries",
    description: "读取原币交易、报价和实际人民币结算，可筛选待结算或已结算。",
    inputSchema: foreignEntriesInputSchema,
    commandSchema: foreignEntriesInputSchema,
    resultSchema: foreignEntriesResultSchema,
    possibleEffects: ["money.entry.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["money.entry.read"] as const,
  },
  "operations.find": {
    name: "operations.find",
    description: "按原 command_id 找回当前主体的执行回执；超时后先查询，未找到也不能换新键重复写入。",
    inputSchema: findOperationInputSchema,
    commandSchema: findOperationInputSchema,
    resultSchema: executionResultSchema,
    possibleEffects: ["operations.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["operations.read"] as const,
  },
  "operations.get": {
    name: "operations.get",
    description: "Read a visible deterministic execution receipt.",
    inputSchema: getOperationInputSchema,
    commandSchema: getOperationInputSchema,
    resultSchema: executionResultSchema,
    possibleEffects: ["operations.read"] as const,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => ["operations.read"] as const,
  },
} as const;

const discoveryEffects = [
  ...new Set(Object.values(domainCapabilityRegistry).flatMap((item) => [...item.possibleEffects])),
];
const discovery = <const Name extends string, Input extends z.ZodType, Result extends z.ZodType>(
  name: Name,
  description: string,
  inputSchema: Input,
  resultSchema: Result,
) => ({
  name,
  description,
  inputSchema,
  commandSchema: inputSchema,
  resultSchema,
  possibleEffects: discoveryEffects,
  idempotency: "not-applicable" as const,
  statusQuery: "operations.get",
  resolveEffects: () => [] as readonly string[],
});
const discoveryCapabilityRegistry = {
  "agent.discover": discovery(
    "agent.discover",
    "按业务术语、任务或场景检索当前获准工具；先发现再执行。返回使用口径、示例和可选 Schema，不读取或写入生活事实。",
    agentDiscoverInputSchema,
    agentDiscoverResultSchema,
  ),
  "agent.glossary": discovery(
    "agent.glossary",
    "查询生活业务术语、同义词、统计口径及事实边界；个人实体别名通过返回的目录工具查询。",
    agentGlossaryInputSchema,
    agentGlossaryResultSchema,
  ),
  "agent.scenarios": discovery(
    "agent.scenarios",
    "列出日常、消费、健康、旅行、资料和规划场景下当前获准工具与操作指引；场景不授予额外权限。",
    agentScenariosInputSchema,
    agentScenariosResultSchema,
  ),
  "agent.catalog": {
    name: "agent.catalog",
    description:
      "导出当前获准业务术语、场景与完整合同的目录快照，用于调试、差异比较和发布核对；日常任务优先用 agent.discover。",
    inputSchema: agentCatalogInputSchema,
    commandSchema: agentCatalogInputSchema,
    resultSchema: agentCatalogSnapshotSchema,
    possibleEffects: discoveryEffects,
    idempotency: "not-applicable" as const,
    statusQuery: "operations.get",
    resolveEffects: () => [] as readonly string[],
  },
};
export const capabilityRegistry: typeof foundationCapabilityRegistry &
  typeof domainCapabilityRegistry &
  typeof discoveryCapabilityRegistry = {
  ...foundationCapabilityRegistry,
  ...domainCapabilityRegistry,
  ...discoveryCapabilityRegistry,
};
export type CapabilityName = keyof typeof capabilityRegistry;
