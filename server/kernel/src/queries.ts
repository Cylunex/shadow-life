import { assistantRecordInputSchema,assistantRecordResultSchema,foundationListSchema } from "@shadow/contracts";
import { sha256Fingerprinter } from "./runtime.js";
import { recurringSuggestions } from "./recurring-suggestions.js";
import { moneyPlanningInputSchema,recurringSuggestionsResultSchema,moneyPlanningRecordInputSchema,moneyPlanningRecordResultSchema,moneyPlanningRecordFields } from "@shadow/contracts";
import { captureRecordInputSchema,captureRecordResultSchema } from "@shadow/contracts";
import { travelRecordInputSchema,travelRecordResultSchema } from "@shadow/contracts";
import { kitchenRecordInputSchema, kitchenRecordResultSchema } from "@shadow/contracts";
import { mealTemplatesInputSchema, mealTemplatesResultSchema, moneyImportRulesInputSchema, moneyImportRulesResultSchema } from "@shadow/contracts";
import { captureCompletionQueries } from "@shadow/contracts";
import { activitySourceResultSchema } from "@shadow/contracts";
import { moneyImportFileResultSchema } from "@shadow/contracts";
import { moneySummaryInputSchema, libraryRecordsInputSchema,domainRecordsInputSchema, healthRecordsInputSchema, moneyImportHistoryInputSchema, moneyImportHistoryResultSchema, instant, stableId } from "@shadow/contracts";
import { captureDateSchema, captureWorkspaceResultSchema } from "@shadow/contracts";
import { capturedPaymentPlatform, inspectActivityOrder } from "./activity-order.js";
import { inspectLibraryOrder } from "./library-order.js";
import { activityActionInputSchema, activityOrderResultSchema, activitiesInputSchema, activitiesResultSchema } from "@shadow/contracts";
import { dietReviewInputSchema, mealDietReviewInputSchema, wellnessReviewInputSchema } from "@shadow/contracts";
import { diningTakeout } from "./consumption-stats.js";
import {buildDietReview, buildMealDietReview, dietWindow} from "./diet-review.js";
import { buildWellnessReview, wellnessWindow } from "./wellness-review.js";
import { assessmentDate, returnDays, warrantyDays, buildItemAttention, buildStockAttention } from "./planning-attention.js";
import { queryFoundation } from "./foundation.js";
import type { FoundationQueryName } from "@shadow/contracts";
import { queryAgentContext, revalidateAgentContext } from "./agent-context.js";
import { buildWorkoutProgression } from "./workout-progression.js";
import { discoverAgentCapabilities, exportAgentCatalog, queryAgentGlossary, queryAgentScenarios, validateAgentTool } from "./agent-catalog.js";
import {stockRecipeQuerySchema,stockRecipesResultSchema} from "@shadow/contracts";
import { pricesInputSchema,pricesResultSchema } from "@shadow/contracts";
import { amountEvidenceInputSchema,amountEvidenceResultSchema } from "@shadow/contracts";
import {recordPartInputSchema,recordPartResultSchema,recordPartEffects} from "@shadow/contracts";
import { intervalQuerySchema,intervalResultSchema } from "@shadow/contracts";
import { dishPreferencesInputSchema, dishPreferencesResultSchema } from "@shadow/contracts";
import {destinationQuerySchema,destinationsResultSchema} from "@shadow/contracts";
import {routeComparisonInputSchema,routeComparisonResultSchema} from "@shadow/contracts";
import {eveningSleepInputSchema,eveningSleepResultSchema} from "@shadow/contracts";
import {savedFiltersInputSchema,savedFiltersResultSchema} from "@shadow/contracts";
import {tripDiaryInputSchema,tripDiaryResultSchema} from "@shadow/contracts";
import {merchantMenuInputSchema,merchantMenuResultSchema} from "@shadow/contracts";
import {returnCasesInputSchema,returnCasesResultSchema} from "@shadow/contracts";
import {consumptionSourcesInputSchema,consumptionSourcesResultSchema} from "@shadow/contracts";
import {railTicketInputSchema,railTicketResultSchema} from "@shadow/contracts";
import {containerQuerySchema,containerQueryResultSchema} from "@shadow/contracts";
import {labCompareInputSchema,labCompareResultSchema} from "@shadow/contracts";
import {episodesInputSchema,episodesResultSchema} from "@shadow/contracts";
import {clipsInputSchema,clipsResultSchema} from "@shadow/contracts";
import {offlineDayInputSchema,offlineDayResultSchema} from "@shadow/contracts";
import {reconciliationInputSchema,reconciliationResultSchema} from "@shadow/contracts";
import { tripConnectionsInputSchema, tripConnectionsResultSchema } from "@shadow/contracts";
import { morningWindowInputSchema, morningWindowResultSchema } from "@shadow/contracts";
import { exerciseHistoryInputSchema, exerciseHistoryResultSchema } from "@shadow/contracts";
import { workoutProgressionInputSchema, workoutProgressionResultSchema } from "@shadow/contracts";
import { healthReleaseHistoryInputSchema, healthReleaseHistoryResultSchema, consumptionStatsInputSchema, dailyRecordCheckInputSchema, domainRecordsResultSchema, foodCatalogInputSchema, foodCatalogResultSchema, healthDailyResultSchema, healthWeekInputSchema, healthWeekResultSchema, healthRecordResultSchema, healthSourcesResultSchema, healthTrendResultSchema,healthTrendBatchInputSchema,healthTrendBatchResultSchema, lifeRecordResultSchema, lifeSearchInputSchema, lifeSearchResultSchema, lifeTimelineInputSchema, lifeTimelineResultSchema, lifeTodayInputSchema, lifeTodayResultSchema, listMealsInputSchema, listMealsResultSchema, moneyImportReviewResultSchema, moneySummarySchema, travelExportInputSchema, travelExportResultSchema, resourceDetailInputSchema, standaloneVisitResultSchema, travelTripResultSchema, travelWorkspaceInputSchema, travelWorkspaceResultSchema, type DomainRecordSummary, type LifeOverviewDomain, type MoneySummary } from "@shadow/contracts";
import { previewTravelPortableInputSchema, previewTravelPortableResultSchema, travelBundleSchema } from "@shadow/contracts";
import { healthSleepInsightsInputSchema, healthSleepInsightsResultSchema } from "@shadow/contracts";
import { buildSleepInsights } from "./sleep-insights.js";
import { libraryItemResultSchema, libraryProcessingQueueInputSchema, libraryProcessingQueueResultSchema } from "@shadow/contracts";
import { moneyImportMonthInputSchema, moneyImportMonthResultSchema } from "@shadow/contracts";
import { agentContextPackInputSchema, agentContextPackResultSchema, agentMemoriesInputSchema, agentMemoriesResultSchema, notificationsInputSchema, notificationsResultSchema } from "@shadow/contracts";
import { lifeReviewsInputSchema, lifeReviewsResultSchema, ownedItemsInputSchema, ownedItemsResultSchema } from "@shadow/contracts";
import { foreignEntriesInputSchema, foreignEntriesResultSchema, lifeProjectsInputSchema, lifeProjectsResultSchema, mealPlanningInputSchema, mealPlanningResultSchema, moneyPlanningResultSchema } from "@shadow/contracts";
import { planningAgendaInputSchema, planningAgendaResultSchema } from "@shadow/contracts";
import { lifeDayInputSchema, lifeDayResultSchema, lifeMemoriesInputSchema, lifeMemoriesResultSchema } from "@shadow/contracts";
import { serviceCardsInputSchema, serviceCardsResultSchema } from "@shadow/contracts";
import { invalidInput, notFound, permissionDenied } from "./errors.js";
import type { RequestContext, UnitOfWork } from "./ports.js";
import { parseGpx, portableDocument, serializeGpx, serializeTravelBundle, serializeTripIcs, validateTravelBundleSemantics, type TravelTrackPoint } from "./travel-portable.js";
import { buildConsumptionStats } from "./consumption-stats.js";
import { buildDailyRecordCheck } from "./daily-record-check.js";

type Domain="money"|"health"|"travel"|"library";
type Cursor={domain:Domain;query:string;filter?:string;on?:string;at:string;kind:string;id:string;as_of:string};
type LifeRecordSection="meal"|"purchase"|"money"|"sources";
type TimelineCursor={domains:string;at:string;domain:string;kind:string;id:string;as_of:string};
type SearchCursor={signature:string;on:string;domain:LifeOverviewDomain;kind:string;id:string;as_of:string};
type NotificationCursor={at:string;id:string;as_of:string;filter?:string};
type MealCursor={on:string;at:string;id:string;as_of:string;occurred_on?:string};
const overviewEffects:Record<LifeOverviewDomain,string>={meals:"life.meal.read",money:"money.entry.read",health:"health.measurement.read",travel:"travel.trip.read",library:"library.item.read"};
function objectEffect(kind:string):string{return kind==="meal"||kind==="purchase"?"life.meal.read":kind==="money_entry"?"money.entry.read":kind==="health_measurement"||kind==="health_workout"?"health.measurement.read":kind==="trip"?"travel.trip.read":"library.item.read";}
function lifeRecordWire(raw:unknown):unknown{
  const value=JSON.parse(JSON.stringify(raw)) as Record<string,unknown>;
  const object=(item:unknown):Record<string,unknown>=>item!==null&&typeof item==="object"&&!Array.isArray(item)?item as Record<string,unknown>:{};
  const rows=(item:unknown):Record<string,unknown>[]=>Array.isArray(item)?item.map(object):[];
  const pick=(item:Record<string,unknown>,keys:readonly string[])=>Object.fromEntries(keys.filter(key=>key in item).map(key=>[key,item[key]]));
  const times=(item:Record<string,unknown>,keys:readonly string[])=>{const result={...item};for(const key of keys)if(result[key]!==null&&result[key]!==undefined)result[key]=new Date(String(result[key])).toISOString();return result;};
  const intakeKeys=["id","meal_id","position","name","food_ref_id","free_text","quantity","unit","amount_g","weight_basis","energy_kcal","protein_g","fat_g","carb_g","fiber_g","sodium_mg","calcium_mg","iron_mg","consumed_fraction","provenance","grouping_origin","estimate","evidence_note","revision"] as const;
  const moneyKeys=["id","record_id","entry_type","amount","currency","occurred_on","occurred_at","time_zone","note","category","counterparty","source_id","payment_method","source_scale","revision"] as const;
  const sourceKeys=["id","kind","external_id","captured_on","captured_at","time_zone","original_text","asset_version_id","revision","role"] as const;
  const money=(item:Record<string,unknown>)=>times(pick(item,moneyKeys),["occurred_at"]);
  const sources=(item:unknown)=>rows(item).map(row=>times(pick(row,sourceKeys),["captured_at"]));
  const intakes=(item:unknown)=>rows(item).map(row=>pick(row,intakeKeys));
  if("meal_id" in value){
    const result:Record<string,unknown>={kind:"meal",...times(pick(value,["meal_id","occurred_on","occurred_at","time_zone","meal_type","note","revision","state"]),["occurred_at"])};
    if(result.state==="deleted")result.state="voided";
    if("items" in value)result.items=intakes(value.items);
    if("payments" in value)result.payments=rows(value.payments).map(money);
    if("sources" in value)result.sources=sources(value.sources);
  if("related_records" in value)result.related_records=value.related_records;
    return result;
  }
  const result:Record<string,unknown>={kind:"record",...times(pick(value,["record_id","state","occurred_on","occurred_at","time_zone","note","revision"]),["occurred_at"])};
  if("purchase" in value)result.purchase=value.purchase===null?null:times(pick(object(value.purchase),["id","record_id","merchant","amount","currency","category","occurred_on","occurred_at","time_zone","note","source_id","scene","channel_name_raw","place_ref","rating","would_repeat","revision"]),["occurred_at"]);
  if("purchase_items" in value)result.purchase_items=rows(value.purchase_items).map(row=>pick(row,["id","purchase_id","position","raw_name","quantity","unit_price","unit","line_amount","category_key"]));
  if("money_entry" in value)result.money_entry=value.money_entry===null?null:money(object(value.money_entry));
  if("meals" in value)result.meals=rows(value.meals).map(row=>({...pick(row,["id","occurred_on","meal_type","revision"]),items:intakes(row.items)}));
  if("sources" in value)result.sources=sources(value.sources);
  if("related_records" in value)result.related_records=value.related_records;
  return result;
}
function healthRecordWire(raw:unknown):unknown{
  const value=JSON.parse(JSON.stringify(raw)) as Record<string,unknown>;
  const object=(item:unknown):Record<string,unknown>=>item!==null&&typeof item==="object"&&!Array.isArray(item)?item as Record<string,unknown>:{};
  const rows=(item:unknown):Record<string,unknown>[]=>Array.isArray(item)?item.map(object):[];
  const pick=(item:Record<string,unknown>,keys:readonly string[])=>Object.fromEntries(keys.filter(key=>key in item).map(key=>[key,item[key]]));
  const times=(item:Record<string,unknown>,keys:readonly string[])=>{const result={...item};for(const key of keys)if(result[key]!==null&&result[key]!==undefined)result[key]=new Date(String(result[key])).toISOString();return result;};
  const decimal=(item:unknown)=>item===null||item===undefined?null:String(item);
  const fact=object(value.fact),kind=String(value.kind);
  const keys:Record<string,readonly string[]>={
    measurement:["id","metric","value","unit","label","occurred_on","occurred_at","time_zone","note","source_id","raw_id","group_id","autofilled","effective","revision","created_at"],
    observation:["id","raw_id","raw_version","metric_key","position","value","unit","occurred_on","occurred_at","time_zone","group_id","group_kind","original_field","autofilled","effective","revision","created_at","related_observations"],
    daily_wellbeing:["id","raw_id","raw_version","occurred_on","time_zone","mood_score","energy_level","sleep_quality","morning_erection","notes","effective","revision","created_at"],
    sleep_session:["stage_intervals","provider_sleep_score","id","raw_id","raw_version","wake_date","time_zone","started_at","ended_at","total_minutes","deep_minutes","light_minutes","rem_minutes","awake_minutes","effective","revision","created_at"],
    workout_session:["route_points","exercise_samples","id","raw_id","raw_version","plan_id","occurred_on","time_zone","session_type","started_at","duration_minutes","distance_km","calories_kcal","rpe","heart_rate_avg","detail","effective","revision","created_at"],
    daily_activity:["id","raw_id","raw_version","occurred_on","time_zone","steps","active_minutes","device_calories_kcal","workout_calories_kcal","effective_calories_kcal","field_sources","effective","revision","created_at","steps_started_at","steps_ended_at","steps_origin"],
    habit_log:["id","raw_id","raw_version","occurred_on","time_zone","habit_key","done_count","explicit_denial","note","effective","revision","created_at"]
  };
  const mapped=times(pick(fact,keys[kind]??[]),["occurred_at","started_at","ended_at","created_at","steps_started_at","steps_ended_at"]);
  if(kind==="observation")mapped.related_observations=rows(fact.related_observations).map(item=>pick(item,["id","metric_key","value","unit","original_field","autofilled"]));
  if(kind==="workout_session"){mapped.distance_km=decimal(fact.distance_km);mapped.calories_kcal=decimal(fact.calories_kcal);}
  const source=value.source===null?null:times(pick(object(value.source),["id","kind","external_id","captured_on","captured_at","time_zone","original_text","asset_version_id","revision"]),["captured_at"]);
  const rawView=value.raw===null?null:pick(object(value.raw),["id","record_type","client_record_id","current_version","state","parse_version","source_instance_id","source_type","source_instance_key"]);
  return{kind,fact:mapped,source,raw:rawView};
}
function travelTripWire(raw:unknown):unknown{
  const value=JSON.parse(JSON.stringify(raw)) as Record<string,unknown>;
  const object=(item:unknown):Record<string,unknown>=>item!==null&&typeof item==="object"&&!Array.isArray(item)?item as Record<string,unknown>:{};
  const rows=(item:unknown):Record<string,unknown>[]=>Array.isArray(item)?item.map(object):[];
  const pick=(item:Record<string,unknown>,keys:readonly string[])=>Object.fromEntries(keys.filter(key=>key in item).map(key=>[key,item[key]]));
  const decimal=(item:unknown)=>item===null||item===undefined?null:String(item);
  const tripKeys=["id","title","starts_on","ends_on","time_zone","note","revision","created_at"] as const;
  const reservationKeys=["id","trip_id","reservation_type","title","starts_at","ends_at","state","visibility","origin","destination","service_number","revision","created_at","confirmation_code","seat","fare_entry_id","source_id"] as const;
  const segmentKeys=["id","trip_id","mode","origin","destination","starts_at","ends_at","distance_km","visibility","revision","voided_at","created_at","source_id","note"] as const;
  const visitKeys=["id","trip_id","place_name","latitude","longitude","occurred_on","occurred_at","time_zone","visibility","revision","created_at","source_id","note"] as const;
  const planKeys=["id","trip_id","plan_date","items","revision","created_at"] as const;
  const versionKeys=["id","trip_id","version","label","note","snapshot","content_hash","created_at"] as const;
  const outcomeKeys=["stop_id","state","occurred_at","note","revision","updated_at"] as const;
  return{
    trip:pick(object(value.trip),tripKeys),
    reservations:rows(value.reservations).map(item=>pick(item,reservationKeys)),
    segments:rows(value.segments).map(item=>({...pick(item,segmentKeys),distance_km:decimal(item.distance_km)})),
    visits:rows(value.visits).map(item=>({...pick(item,visitKeys),latitude:decimal(item.latitude),longitude:decimal(item.longitude)})),
    day_plans:rows(value.day_plans).map(item=>pick(item,planKeys)),
    members:rows(value.members).map(item=>({member_id:item.subject_id,role:item.role,visibility:item.visibility,created_at:item.created_at})),
    plan_versions:rows(value.plan_versions).map(item=>pick(item,versionKeys)),
    my_runs:rows(value.my_runs).map(item=>({...pick(item,["id","trip_id","plan_version_id","state","started_at","completed_at"]),outcomes:rows(item.outcomes).map(outcome=>pick(outcome,outcomeKeys))})),
    revisions:rows(value.revisions).map(item=>({trip_id:item.trip_id,revision:item.revision,snapshot:pick(object(item.snapshot),tripKeys),reason:item.reason,created_at:item.created_at})),
    as_of:value.as_of
  };
}

export class QueryService {
  async foundation(context:RequestContext,name:FoundationQueryName,input:unknown){return queryFoundation(this.unitOfWork,context,name,input);}
  async revalidateFoundation(context:RequestContext,name:FoundationQueryName,input:unknown,result:unknown):Promise<boolean>{
    const strip=(value:unknown):unknown=>Array.isArray(value)?value.map(strip):value&&typeof value==="object"?Object.fromEntries(Object.entries(value).filter(([key])=>!["as_of","result_bytes"].includes(key)).map(([key,item])=>[key,strip(item)])):value;
    try{return JSON.stringify(strip(await this.foundation(context,name,input)))===JSON.stringify(strip(result));}catch{return false;}
  }
  constructor(private readonly unitOfWork:UnitOfWork) {}
  revalidateAgentContext(context:RequestContext,value:unknown){return revalidateAgentContext(this.unitOfWork,context,value);}
  agentContext(context:RequestContext,input:unknown){return queryAgentContext(this.unitOfWork,context,input);}
  agentDiscover(context: RequestContext, input: unknown = {}) { return discoverAgentCapabilities(context, input); }
  agentGlossary(context: RequestContext, input: unknown = {}) { return queryAgentGlossary(context, input); }
  agentScenarios(context: RequestContext, input: unknown = {}) { return queryAgentScenarios(context, input); }
  agentCatalog(context: RequestContext, input: unknown = {}) { return exportAgentCatalog(context, input); }
  validateAgentTool(context: RequestContext, input: unknown) { return validateAgentTool(context, input); }
  async listMeals(context:RequestContext,input:unknown={}){
    if(!context.effects.has("life.meal.read"))throw permissionDenied("life.meal.read");const parsed=listMealsInputSchema.safeParse(input);if(!parsed.success)throw invalidInput("meal list query is invalid",parsed.error.issues.map(issue=>issue.path.join(".")));let before:MealCursor|undefined;
    if(parsed.data.cursor){try{before=JSON.parse(Buffer.from(parsed.data.cursor,"base64url").toString("utf8")) as MealCursor;}catch{throw invalidInput("meal cursor is invalid",["cursor"]);}if(!before.on||!before.at||!before.id||!before.as_of||before.occurred_on!==parsed.data.occurred_on)throw invalidInput("meal cursor is invalid",["cursor"]);}
    const page=await this.unitOfWork.read(store=>store.listMeals(context.subjectId,{limit:parsed.data.limit,includeMoney:context.effects.has("money.entry.read"),includeEvidence:parsed.data.with_evidence==="1",...(parsed.data.occurred_on?{occurredOn:parsed.data.occurred_on}:{}),...(before?{asOf:before.as_of,before:{on:before.on,at:before.at,id:before.id}}:{})})),last=page.items.at(-1),next=page.hasMore&&last?Buffer.from(JSON.stringify({on:last.occurred_on,at:last._page_at,id:last.id,as_of:page.asOf,...(parsed.data.occurred_on?{occurred_on:parsed.data.occurred_on}:{})} satisfies MealCursor)).toString("base64url"):null,items=page.items.map(({_page_at,...item})=>item);
    return listMealsResultSchema.parse({items,next_cursor:next,as_of:page.asOf});
  }
  async mealTemplates(context: RequestContext, input:unknown={}) {
    if (!context.effects.has("life.meal.read")) throw permissionDenied("life.meal.read");
    const {include_archived} = mealTemplatesInputSchema.parse(input);
    const {mealTemplates} = await this.unitOfWork.read(store => include_archived
      ? store.agentPersonalContext(context.subjectId, [], true, true)
      : store.agentPersonalContext(context.subjectId, [], true));
    return mealTemplatesResultSchema.parse({items: mealTemplates});
  }
  async foodCatalog(context:RequestContext,input:unknown){if(!context.effects.has("life.meal.read"))throw permissionDenied("life.meal.read");const parsed=foodCatalogInputSchema.safeParse(input);if(!parsed.success)throw invalidInput("food catalog query is invalid",parsed.error.issues.map(issue=>issue.path.join(".")));return foodCatalogResultSchema.parse(await this.unitOfWork.read(store=>store.foodCatalog(context.subjectId,parsed.data.query,parsed.data.limit)));}
  async summarizeMoney(context:RequestContext,input:unknown={}):Promise<MoneySummary>{
    if(!context.effects.has("money.summary.read"))throw permissionDenied("money.summary.read");
    const {period}=moneySummaryInputSchema.parse(input);
    const value=await this.unitOfWork.read(store=>store.summarizeMoney(context.subjectId,period));
    if(context.effects.has("money.entry.read"))return moneySummarySchema.parse(value);
    const {days:_days,categories:_categories,...summary}=value;
    return moneySummarySchema.parse(summary);
  }
  async listDomain(context:RequestContext,domain:Domain,input:unknown={}):Promise<{items:readonly DomainRecordSummary[];next_cursor:string|null;as_of:string}>{
    const effect=`${domain}.${domain==="library"?"item":domain==="health"?"measurement":domain==="travel"?"trip":"entry"}.read`;if(!context.effects.has(effect))throw permissionDenied(effect);
    const options = domain === "health" ? {...healthRecordsInputSchema.parse(input), reading_status:undefined}
      : domain === "library" ? {...libraryRecordsInputSchema.parse(input), id:undefined}
      : {...domainRecordsInputSchema.parse(input), id:undefined, reading_status:undefined};
    const readingStatus=options.reading_status;
    const {period,currency,entry_type:entryType,item_types:itemTypes,on,category}=options;
    if((domain!=="money"&&(period||currency||entryType||on||category!==undefined))||(domain!=="library"&&itemTypes))throw invalidInput("filters do not match this domain",["filters"]);
    const filters=[period,currency,entryType,itemTypes?.slice().sort()];
    if(on||category!==undefined)filters.push(on,category);
    if(options.id)filters.push(options.id);
    if(readingStatus)filters.push(readingStatus);
    const filter=filters.some(value=>value!==undefined)?JSON.stringify(filters):undefined;
    const limit=options.limit;
    const query=options.query?.trim().toLocaleLowerCase()??"";
    const monthlyMoney=domain==="money"&&period!==undefined;
    let before:Cursor|undefined;
    if(options.cursor){
      try{before=JSON.parse(Buffer.from(options.cursor,"base64url").toString("utf8")) as Cursor;}
      catch{throw invalidInput("cursor is invalid",["cursor"]);}
      if(!before||before.domain!==domain||before.query!==query||before.filter!==filter||!before.at||!before.kind||!before.id||!before.as_of||
        (before.on!==undefined&&(!monthlyMoney||!domainRecordsInputSchema.shape.on.safeParse(before.on).success))){
        throw invalidInput("cursor does not match this query",["cursor"]);
      }
    }
    // Cursors issued before occurrence ordering must finish in their original order.
    const orderByOccurrence=monthlyMoney&&(!before||before.on!==undefined);
    const page=await this.unitOfWork.read(store=>store.listDomain(context.subjectId,domain,{
      includePurchase:context.effects.has("life.meal.read"), ...(options.id ? {id:options.id} : {}),
      ...(query?{query}:{}),...(period?{period}:{}),...(currency?{currency}:{}),...(entryType?{entryType}:{}),
      ...(itemTypes?{itemTypes}:{}),...(readingStatus?{readingStatus}:{}),...(on?{on}:{}),...(category===undefined?{}:{category}),
      orderByOccurrence,limit,
      ...(before?{asOf:before.as_of,before:{at:before.at,kind:before.kind,id:before.id,...(before.on?{on:before.on}:{})}}:{})
    }));
    const items=page.items.map(({_page_at,...item})=>item);
    const last=page.items.at(-1);
    const next=page.hasMore&&last?Buffer.from(JSON.stringify({
      domain,query,...(filter?{filter}:{}),...(orderByOccurrence&&last.happened_on?{on:last.happened_on}:{}),
      at:last._page_at,kind:last.kind,id:last.id,as_of:page.asOf
    } satisfies Cursor)).toString("base64url"):null;
    return domainRecordsResultSchema.parse({items,next_cursor:next,as_of:page.asOf});
  }
  async healthReleaseHistory(context:RequestContext,input:unknown){if(!context.effects.has("health.measurement.read"))throw permissionDenied("health.measurement.read");const parsed=healthReleaseHistoryInputSchema.parse(input);return healthReleaseHistoryResultSchema.parse(await this.unitOfWork.read(store=>store.healthReleaseHistory(context.subjectId,parsed)));}
  async stockRecipes(context:RequestContext,input:unknown){
    for(const effect of ["life.meal.read","life.meal_plan.read"])if(!context.effects.has(effect))throw permissionDenied(effect);
    const filters=stockRecipeQuerySchema.parse(input);
    return stockRecipesResultSchema.parse(await this.unitOfWork.read(store=>store.stockRecipes(context.subjectId,filters)));
  }
  async purchasePrices(context:RequestContext,input:unknown){
    for(const effect of ["life.meal.read","money.entry.read"])if(!context.effects.has(effect))throw permissionDenied(effect);
    const filters=pricesInputSchema.parse(input);
    return pricesResultSchema.parse(await this.unitOfWork.read(store=>store.purchasePrices(context.subjectId,filters)));
  }
  async amountEvidence(context:RequestContext,input:unknown){
    if(!context.effects.has("money.entry.read"))throw permissionDenied("money.entry.read");
    if(!context.effects.has("life.meal.read"))throw permissionDenied("life.meal.read");
    const {record_id,id}=amountEvidenceInputSchema.parse(input);
    return amountEvidenceResultSchema.parse(await this.unitOfWork.read(store=>store.amountEvidence(context.subjectId,record_id,context.effects.has("library.item.read"),id)));
  }
  async intervalEvents(context:RequestContext,input:unknown){
    if(!context.effects.has("life.project.read"))throw permissionDenied("life.project.read");
    const options=intervalQuerySchema.parse(input);
    return intervalResultSchema.parse(await this.unitOfWork.read(store=>store.intervalEvents(context.subjectId,options,context.effects.has("money.entry.read"),context.effects.has("life.item.read"))));
  }
  async dishPreferences(context:RequestContext,input:unknown){
    if(!context.effects.has("life.meal.read"))throw permissionDenied("life.meal.read");
    const filters=dishPreferencesInputSchema.parse(input);
    return dishPreferencesResultSchema.parse(await this.unitOfWork.read(store=>store.dishPreferences(context.subjectId,filters)));
  }
  async destinations(context:RequestContext,input:unknown){
    if(!context.effects.has("travel.trip.read"))throw permissionDenied("travel.trip.read");
    const filters=destinationQuerySchema.parse(input);return destinationsResultSchema.parse(await this.unitOfWork.read(store=>store.destinations(context.subjectId,filters)));
  }
  async routeComparison(context:RequestContext,input:unknown){
    for(const effect of ["health.measurement.read"])if(!context.effects.has(effect))throw permissionDenied(effect);
    const filters=routeComparisonInputSchema.parse(input);
    return routeComparisonResultSchema.parse(await this.unitOfWork.read(store=>store.routeComparison(context.subjectId,filters,context.effects)));
  }
  async eveningSleep(context:RequestContext,input:unknown){
    for(const effect of ["health.measurement.read"])if(!context.effects.has(effect))throw permissionDenied(effect);
    const filters=eveningSleepInputSchema.parse(input);
    return eveningSleepResultSchema.parse(await this.unitOfWork.read(store=>store.eveningSleep(context.subjectId,filters,context.effects)));
  }
  async librarySavedFilters(context:RequestContext,input:unknown){
    for(const effect of ["library.item.read"])if(!context.effects.has(effect))throw permissionDenied(effect);
    const filters=savedFiltersInputSchema.parse(input);
    return savedFiltersResultSchema.parse(await this.unitOfWork.read(store=>store.librarySavedFilters(context.subjectId,filters,context.effects)));
  }
  async tripDiary(context:RequestContext,input:unknown){
    for(const effect of ["travel.trip.read"])if(!context.effects.has(effect))throw permissionDenied(effect);
    const filters=tripDiaryInputSchema.parse(input);
    return tripDiaryResultSchema.parse(await this.unitOfWork.read(store=>store.tripDiary(context.subjectId,filters,context.effects)));
  }
  async merchantMenu(context:RequestContext,input:unknown){
    for(const effect of ["life.meal.read"])if(!context.effects.has(effect))throw permissionDenied(effect);
    const filters=merchantMenuInputSchema.parse(input);
    return this.unitOfWork.read(async store=>{
      const result=merchantMenuResultSchema.parse(await store.merchantMenu(context.subjectId,filters,context.effects));
      if(!result.directory)return result;
      const timeZone=filters.time_zone??"UTC";
      const end=new Date(result.directory.to+"T00:00:00Z");
      end.setUTCDate(end.getUTCDate()+1);
      const raw=await store.consumptionStatsData(context.subjectId,{
        fromOn:result.directory.from,toOnExclusive:end.toISOString().slice(0,10),timeZone,includeMoney:false
      });
      const orders=diningTakeout(raw,timeZone,filters.merchant);
      const byRecord=new Map(result.directory.takeout.flatMap(order=>order.record_id?[[order.record_id,order] as const]:[]));
      const takeout=[
        ...orders.map(order=>{
          const capture=byRecord.get(order.record_id);
          return capture?{...order,source_id:capture.source_id,items:order.items.length?order.items:capture.items}:order;
        }),
        ...result.directory.takeout.filter(order=>!orders.some(known=>known.record_id===order.record_id))
      ].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,30);
      return merchantMenuResultSchema.parse({...result,directory:{...result.directory,takeout}});
    });
  }
  async returnCases(context:RequestContext,input:unknown){
    for(const effect of ["money.entry.read"])if(!context.effects.has(effect))throw permissionDenied(effect);
    const filters=returnCasesInputSchema.parse(input);
    const read=filters.case_id && this.unitOfWork.snapshot ? this.unitOfWork.snapshot.bind(this.unitOfWork) : this.unitOfWork.read.bind(this.unitOfWork);
    return returnCasesResultSchema.parse(await read(store=>store.returnCases(context.subjectId,filters,context.effects)));
  }
  async consumptionSources(context:RequestContext,input:unknown){
    for(const effect of ["money.entry.read"])if(!context.effects.has(effect))throw permissionDenied(effect);
    const filters=consumptionSourcesInputSchema.parse(input);
    return consumptionSourcesResultSchema.parse(await this.unitOfWork.read(store=>store.consumptionSources(context.subjectId,filters,context.effects)));
  }
  async railTicket(context:RequestContext,input:unknown){
    for(const effect of ["travel.trip.read", "library.item.read"])if(!context.effects.has(effect))throw permissionDenied(effect);
    const filters=railTicketInputSchema.parse(input);
    return railTicketResultSchema.parse(await this.unitOfWork.read(store=>store.railTicket(context.subjectId,filters,context.effects)));
  }
  async containers(context:RequestContext,input:unknown){
    for(const effect of ["life.item.read"])if(!context.effects.has(effect))throw permissionDenied(effect);
    const filters=containerQuerySchema.parse(input);
    return containerQueryResultSchema.parse(await this.unitOfWork.read(store=>store.containers(context.subjectId,filters,context.effects)));
  }
  async labResults(context:RequestContext,input:unknown){
    for(const effect of ["health.measurement.read", "library.item.read"])if(!context.effects.has(effect))throw permissionDenied(effect);
    const filters=labCompareInputSchema.parse(input);
    return labCompareResultSchema.parse(await this.unitOfWork.read(store=>store.labResults(context.subjectId,filters,context.effects)));
  }
  async episodes(context:RequestContext,input:unknown){
    for(const effect of ["health.measurement.read"])if(!context.effects.has(effect))throw permissionDenied(effect);
    const filters=episodesInputSchema.parse(input);
    return episodesResultSchema.parse(await this.unitOfWork.read(store=>store.episodes(context.subjectId,filters,context.effects)));
  }
  async clips(context:RequestContext,input:unknown){
    for(const effect of ["library.item.read"])if(!context.effects.has(effect))throw permissionDenied(effect);
    const filters=clipsInputSchema.parse(input);
    return clipsResultSchema.parse(await this.unitOfWork.read(store=>store.clips(context.subjectId,filters,context.effects)));
  }
  async offlineDay(context:RequestContext,input:unknown){
    for(const effect of ["library.item.read"])if(!context.effects.has(effect))throw permissionDenied(effect);
    const filters=offlineDayInputSchema.parse(input);
    return offlineDayResultSchema.parse(await this.unitOfWork.read(store=>store.offlineDay(context.subjectId,filters,context.effects)));
  }
  async reconcileExpenses(context:RequestContext,input:unknown){
    for(const effect of ["money.entry.read"])if(!context.effects.has(effect))throw permissionDenied(effect);
    const filters=reconciliationInputSchema.parse(input);
    return reconciliationResultSchema.parse(await this.unitOfWork.read(store=>store.reconcileExpenses(context.subjectId,filters,context.effects)));
  }
  async tripConnections(context:RequestContext,input:unknown) {
    if (!context.effects.has("travel.trip.read")) throw permissionDenied("travel.trip.read");
    const {trip_id}=tripConnectionsInputSchema.parse(input);
    return tripConnectionsResultSchema.parse(await this.unitOfWork.read(store=>store.tripConnections(context.subjectId,trip_id)));
  }
  async morningWindow(context:RequestContext, input:unknown) {
    if (!context.effects.has("health.measurement.read")) throw permissionDenied("health.measurement.read");
    const {to, time_zone} = morningWindowInputSchema.parse(input);
    return morningWindowResultSchema.parse(await this.unitOfWork.read(store => store.morningWindow(context.subjectId,to,time_zone)));
  }
  async exerciseHistory(context:RequestContext, input:unknown) {
    if (!context.effects.has("health.measurement.read")) throw permissionDenied("health.measurement.read");
    const exercise = exerciseHistoryInputSchema.parse(input);
    const result = await this.unitOfWork.read(store => store.exerciseHistory(context.subjectId, exercise));
    return exerciseHistoryResultSchema.parse(result);
  }
  async workoutProgression(context:RequestContext,input:unknown){if(!context.effects.has("health.measurement.read"))throw permissionDenied("health.measurement.read");const parsed=workoutProgressionInputSchema.parse(input);return workoutProgressionResultSchema.parse(buildWorkoutProgression(await this.unitOfWork.read(store=>store.workoutProgressionPlans(context.subjectId,parsed.plan_id))));}
  async healthTrendBatch(context:RequestContext,input:unknown){
    if(!context.effects.has("health.measurement.read"))throw permissionDenied("health.measurement.read");
    const parsed=healthTrendBatchInputSchema.safeParse(input);
    if(!parsed.success)throw invalidInput("health trend batch is invalid",parsed.error.issues.map(issue=>issue.path.join(".")));
    return healthTrendBatchResultSchema.parse(await this.unitOfWork.read(store=>store.healthTrendBatch(context.subjectId,parsed.data)));
  }
  async healthTrend(context:RequestContext,input:{metric_key:string;from?:string|undefined;to?:string|undefined;limit:number}){if(!context.effects.has("health.measurement.read"))throw permissionDenied("health.measurement.read");return healthTrendResultSchema.parse(await this.unitOfWork.read(store=>store.healthTrend(context.subjectId,input)));}
  async healthSources(context:RequestContext){if(!context.effects.has("health.measurement.read"))throw permissionDenied("health.measurement.read");return healthSourcesResultSchema.parse(await this.unitOfWork.read(store=>store.healthSources(context.subjectId)));}
  async lifeToday(context:RequestContext,input:unknown){const parsed=lifeTodayInputSchema.safeParse(input);if(!parsed.success)throw invalidInput("today query is invalid",parsed.error.issues.map(issue=>issue.path.join(".")));const domains=this.overviewDomains(context,parsed.data.domains);return lifeTodayResultSchema.parse(await this.unitOfWork.read(store=>store.lifeToday(context.subjectId,parsed.data.date,parsed.data.time_zone,domains,parsed.data.due_offset)));}
  async dailyRecordCheck(context:RequestContext,input:unknown){for(const effect of ["life.meal.read","money.entry.read","health.measurement.read"])if(!context.effects.has(effect))throw permissionDenied(effect);const parsed=dailyRecordCheckInputSchema.safeParse(input);if(!parsed.success)throw invalidInput("daily record check is invalid",parsed.error.issues.map(issue=>issue.path.join(".")));const raw=await this.unitOfWork.read(store=>store.dailyRecordCheck(context.subjectId,parsed.data.date,parsed.data.time_zone,context.effects.has("agent.run")));return buildDailyRecordCheck(raw,parsed.data);}
  async lifeTimeline(context:RequestContext,input:unknown){
    const parsed=lifeTimelineInputSchema.safeParse(input);
    if(!parsed.success)throw invalidInput("timeline query is invalid",parsed.error.issues.map(issue=>issue.path.join(".")));
    const query=parsed.data,domains=this.overviewDomains(context,query.domains),timeZone=query.time_zone??"UTC";
    // Older timeline cursors implicitly used UTC. Other zones can change both event dates and sort keys.
    const signature=domains.join(",")+(query.exclude_captures?"|no-captures":"")+(query.view?`|${query.view}`:"")+
      (timeZone==="UTC"?"":`|zone=${timeZone}`);
    let before:TimelineCursor|undefined;
    if(query.cursor){
      try{before=JSON.parse(Buffer.from(query.cursor,"base64url").toString("utf8")) as TimelineCursor;}
      catch{throw invalidInput("timeline cursor is invalid",["cursor"]);}
      if(!before||before.domains!==signature||!before.at||!before.domain||!before.kind||!before.id||!before.as_of)
        throw invalidInput("timeline cursor does not match this query",["cursor"]);
    }
    const page=await this.unitOfWork.read(store=>store.lifeTimeline(context.subjectId,domains,{
      timeZone,excludeCaptures:query.exclude_captures??false,...(query.view?{view:query.view}:{}),
      includePurchase:context.effects.has("life.meal.read"),limit:query.limit,
      ...(before?{asOf:before.as_of,before:{at:before.at,domain:before.domain,kind:before.kind,id:before.id}}:{})
    }));
    const last=page.items.at(-1);
    const next=page.hasMore&&last?Buffer.from(JSON.stringify({domains:signature,at:last.happened_at,domain:last.domain,kind:last.kind,id:last.id,as_of:page.asOf} satisfies TimelineCursor)).toString("base64url"):null;
    return lifeTimelineResultSchema.parse({items:page.items,next_cursor:next,as_of:page.asOf});
  }
  private historyScope(context:RequestContext,domain?:LifeOverviewDomain|"items"|"plans"){
    const available=this.overviewDomains(context);
    const authorized:Array<LifeOverviewDomain|"items"|"plans">=[...available];
    if(context.effects.has("life.item.read"))authorized.push("items");
    if(context.effects.has("life.project.read"))authorized.push("plans");
    if(domain&&!authorized.includes(domain)){
      throw permissionDenied(domain==="items"?"life.item.read":domain==="plans"?"life.project.read":overviewEffects[domain]);
    }
    const selected=domain?[domain]:authorized;
    return {authorized,domains:available.filter(value=>selected.includes(value)),flags:{
      includePurchase:context.effects.has("life.meal.read"),
      includeItems:selected.includes("items"),includePlans:selected.includes("plans")
    }};
  }
  async lifeDay(context:RequestContext,input:unknown){
    const parsed=lifeDayInputSchema.parse(input),{authorized,domains,flags}=this.historyScope(context,parsed.domain);
    const signature=`${parsed.date}|${parsed.time_zone}|${parsed.view??"facts"}|${domains.join(",")}|${flags.includeItems}|${flags.includePlans}`+
      (parsed.domain?`|${parsed.domain}|${flags.includePurchase}`:"");
    let before:{signature:string;at:string;domain:string;kind:string;id:string;as_of:string}|undefined;
    if(parsed.cursor){
      try{before=JSON.parse(Buffer.from(parsed.cursor,"base64url").toString("utf8"));}
      catch{throw invalidInput("day cursor is invalid",["cursor"]);}
      if(!before||before.signature!==signature||!before.at||!before.domain||!before.kind||!before.id||!before.as_of)
        throw invalidInput("day cursor does not match this query",["cursor"]);
    }
    const {page,links}=await this.unitOfWork.read(async store=>{
      const page=await store.lifeTimeline(context.subjectId,domains,{
        ...flags,view:parsed.view??"facts",limit:parsed.limit,date:parsed.date,timeZone:parsed.time_zone,
        includeMonth:parsed.include_month??false,
        ...(before?{asOf:before.as_of,before:{at:before.at,domain:before.domain,kind:before.kind,id:before.id}}:{})
      });
      return {page,links:await store.lifeDayLinks(context.subjectId,page.items,context.effects)};
    });
    const last=page.items.at(-1),next=page.hasMore&&last?Buffer.from(JSON.stringify({
      signature,at:last.happened_at,domain:last.domain,kind:last.kind,id:last.id,as_of:page.asOf
    })).toString("base64url"):null;
    return lifeDayResultSchema.parse({date:parsed.date,time_zone:parsed.time_zone,authorized_domains:authorized,
      items:page.items.map(item=>({...item,related:links[`${item.domain}:${item.id}`]??[]})),total:page.total,
      next_cursor:next,as_of:page.asOf,...(parsed.include_month?{month_days:page.days??[]}:{})});
  }
  async lifeMemories(context:RequestContext,input:unknown){
    const parsed=lifeMemoriesInputSchema.parse(input),{authorized,domains,flags}=this.historyScope(context,parsed.domain);
    const year=Number(parsed.date.slice(0,4)),memoryDates:string[]=[];
    for(let ago=1;ago<=5&&year>ago;ago++){
      const date=String(year-ago).padStart(4,"0")+parsed.date.slice(4);
      if(lifeMemoriesInputSchema.shape.date.safeParse(date).success)memoryDates.push(date);
    }
    const page=await this.unitOfWork.read(store=>store.lifeTimeline(context.subjectId,domains,{
      ...flags,view:parsed.view??"facts",anniversaries:{dates:memoryDates,limitPerDay:20},timeZone:parsed.time_zone,limit:100
    }));
    return lifeMemoriesResultSchema.parse({date:parsed.date,time_zone:parsed.time_zone,authorized_domains:authorized,
      items:page.items.map(item=>({...item,years_ago:year-Number(item.happened_on!.slice(0,4))})),
      days:page.days??[],as_of:page.asOf});
  }
  async lifeSearch(context:RequestContext,input:unknown){
    const parsed=lifeSearchInputSchema.safeParse(input);if(!parsed.success)throw invalidInput("search query is invalid",parsed.error.issues.map(issue=>issue.path.join(".")));
    const domains=this.overviewDomains(context,parsed.data.types);
    const {q,view,from_on,to_on_exclusive,limit,cursor}=parsed.data;
    const includePurchase=context.effects.has("life.meal.read"),query=q.toLocaleLowerCase();
    const filters={q:query,types:domains,...(view?{view}:{}),from_on:from_on??null,to_on_exclusive:to_on_exclusive??null};
    // Keep the cursor below its wire limit even for 200 multi-byte characters.
    const signature=sha256Fingerprinter.fingerprint({...filters,includePurchase,subject:context.subjectId});
    let before:SearchCursor|undefined;
    if(cursor){
      try{before=JSON.parse(Buffer.from(cursor,"base64url").toString("utf8")) as SearchCursor;}
      catch{throw invalidInput("search cursor is invalid",["cursor"]);}
      if(!before||before.signature!==signature&&before.signature!==JSON.stringify(filters)||!before.on||!before.domain||!before.kind||!before.id||!before.as_of)
        throw invalidInput("search cursor does not match this query",["cursor"]);
    }
    const page=await this.unitOfWork.read(store=>store.lifeSearch(context.subjectId,domains,{
      ...(view?{view}:{}),includePurchase,query,...(from_on?{fromOn:from_on}:{}),...(to_on_exclusive?{toOnExclusive:to_on_exclusive}:{}),limit,
      ...(before?{asOf:before.as_of,before:{on:before.on,domain:before.domain,kind:before.kind,id:before.id}}:{})
    }));
    const last=page.items.at(-1);
    const next=page.hasMore&&last?Buffer.from(JSON.stringify({signature,on:last.happened_on,domain:last.domain,kind:last.kind,id:last.id,as_of:page.asOf} satisfies SearchCursor)).toString("base64url"):null;
    return lifeSearchResultSchema.parse({items:page.items,next_cursor:next,as_of:page.asOf,applied_filters:{q:parsed.data.q,types:domains,from_on:parsed.data.from_on??null,to_on_exclusive:parsed.data.to_on_exclusive??null}});
  }
  async consumptionStats(context:RequestContext,input:unknown){
    if(!context.effects.has("life.meal.read"))throw permissionDenied("life.meal.read");const parsed=consumptionStatsInputSchema.safeParse(input);if(!parsed.success)throw invalidInput("consumption stats query is invalid",parsed.error.issues.map(issue=>issue.path.join(".")));
    const monetary=parsed.data.merchant_rank_by!=="orders"||parsed.data.item_rank_by==="line_spend";if(monetary&&!context.effects.has("money.entry.read"))throw permissionDenied("money.entry.read");const includeMoney=context.effects.has("money.entry.read");
    const data=await this.unitOfWork.read(store=>store.consumptionStatsData(context.subjectId,{fromOn:parsed.data.from_on,toOnExclusive:parsed.data.to_on_exclusive,timeZone:parsed.data.time_zone,includeMoney}));return buildConsumptionStats(data,parsed.data,includeMoney);
  }
  async lifeRecord(context:RequestContext,id:string,requested?:readonly LifeRecordSection[]){
    const sections=[...new Set(requested??[...(context.effects.has("life.meal.read")?["meal","purchase","sources"] as const:[]),...(context.effects.has("money.entry.read")?["money"] as const:[])])];
    if(!sections.length)throw permissionDenied("life.meal.read");
    if(sections.some(section=>section!=="money")&&!context.effects.has("life.meal.read"))throw permissionDenied("life.meal.read");
    if(sections.includes("money")&&!context.effects.has("money.entry.read"))throw permissionDenied("money.entry.read");
    const value=await this.unitOfWork.read(store=>store.lifeRecord(context.subjectId,id,sections,context.effects.has("travel.trip.read")));if(value===undefined)throw notFound("life record was not found");return lifeRecordResultSchema.parse(lifeRecordWire(value));
  }
  async serviceCards(context:RequestContext,input:unknown){
    if(!context.effects.has("money.entry.read"))throw permissionDenied("money.entry.read");
    const parsed=serviceCardsInputSchema.parse(input);
    return serviceCardsResultSchema.parse(await this.unitOfWork.read(store=>store.serviceCards(context.subjectId,parsed)));
  }
  async moneyPlanningRecord(context:RequestContext,input:unknown){
    if(!context.effects.has("money.entry.read"))throw permissionDenied("money.entry.read");
    const parsed=moneyPlanningRecordInputSchema.parse(input);
    const data=await this.unitOfWork.read(store=>store.moneyPlanning(context.subjectId,parsed));
    if(!data)throw notFound("planning record was not found");
    const page=moneyPlanningResultSchema.parse(data);
    const record=page[moneyPlanningRecordFields[parsed.kind]].find(row=>row.id===parsed.id);
    if(!record)throw notFound("planning record was not found");
    return moneyPlanningRecordResultSchema.parse({...parsed,period:page.period,record});
  }
  async recurringSuggestions(context:RequestContext,input:unknown){
    if(!context.effects.has("money.entry.read"))throw permissionDenied("money.entry.read");
    const query=moneyPlanningInputSchema.safeParse(input);
    if(!query.success||query.data.period<"0002-01")throw invalidInput("invalid period",["period"]);
    const rows=await this.unitOfWork.read(store=>store.recurringPayments(context.subjectId,query.data.period));
    if(rows.length>10000)throw invalidInput("too many transactions for recurring detection",["period"]);
    const items=recurringSuggestions(rows,query.data.period);
    return recurringSuggestionsResultSchema.parse({items:items.slice(0,50),truncated:items.length>50});
  }
  async moneyPlanning(context:RequestContext,period:string){if(!context.effects.has("money.entry.read"))throw permissionDenied("money.entry.read");if(!/^(?:0{3}[1-9]|0{2}[1-9]\d|0[1-9]\d{2}|[1-9]\d{3})-(0[1-9]|1[0-2])$/u.test(period))throw invalidInput("period must be a valid YYYY-MM",["period"]);return moneyPlanningResultSchema.parse(await this.unitOfWork.read(store=>store.moneyPlanning(context.subjectId,period)));}
  async moneyImportHistory(context:RequestContext,input:unknown={}){
    if(!context.effects.has("money.entry.read"))throw permissionDenied("money.entry.read");
    const {cursor,...parsed}=moneyImportHistoryInputSchema.parse(input);
    const signature=JSON.stringify([context.subjectId,parsed.platform??null,parsed.source_account??null,parsed.status??null]);
    let before:{at:string;id:string;as_of:string}|undefined;
    if(cursor){
      try{
        const value=JSON.parse(Buffer.from(cursor,"base64url").toString("utf8")) as Record<string,unknown>;
        if(value===null||value.version!==1||value.signature!==signature)throw new Error("mismatch");
        before={at:instant.parse(value.at),id:stableId.parse(value.id),as_of:instant.parse(value.as_of)};
        if(before.at.startsWith("0000-")||before.as_of.startsWith("0000-")||Date.parse(before.at)>Date.parse(before.as_of))throw new Error("invalid window");
      }catch{throw invalidInput("import history cursor is invalid or does not match this query",["cursor"]);}
    }
    const page=await this.unitOfWork.read(store=>store.moneyImportHistory(context.subjectId,{...parsed,...(before?{asOf:before.as_of,before:{at:before.at,id:before.id}}:{})}));
    const last=page.items.at(-1);
    const next=page.hasMore&&last?Buffer.from(JSON.stringify({version:1,signature,at:last.created_at,id:last.id,as_of:page.asOf})).toString("base64url"):null;
    return moneyImportHistoryResultSchema.parse({items:page.items,next_cursor:next,as_of:page.asOf});
  }
  async moneyImportFile(context:RequestContext,fileId:string){if(!context.effects.has("money.entry.read"))throw permissionDenied("money.entry.read");const read=this.unitOfWork.snapshot?.bind(this.unitOfWork)??this.unitOfWork.read.bind(this.unitOfWork);const value=await read(store=>store.moneyImportFile(context.subjectId,fileId));if(value===undefined)throw notFound("statement file was not found");return moneyImportFileResultSchema.parse(value);}
  async moneyImportRules(context:RequestContext,input:unknown){
    if(!context.effects.has("money.entry.read"))throw permissionDenied("money.entry.read");
    const {match_value,after}=moneyImportRulesInputSchema.parse(input);
    return moneyImportRulesResultSchema.parse(await this.unitOfWork.read(store=>store.moneyImportRules(context.subjectId,match_value,after)));
  }
  async moneyImportReview(context:RequestContext,batchId:string){if(!context.effects.has("money.entry.read"))throw permissionDenied("money.entry.read");const read=this.unitOfWork.snapshot?.bind(this.unitOfWork)??this.unitOfWork.read.bind(this.unitOfWork);const value=await read(store=>store.moneyImportReview(context.subjectId,batchId));if(value===undefined)throw notFound("money import batch was not found");return moneyImportReviewResultSchema.parse(value);}
  async moneyImportMonth(context:RequestContext,input:unknown){if(!context.effects.has("money.entry.read"))throw permissionDenied("money.entry.read");const {period}=moneyImportMonthInputSchema.parse(input);return moneyImportMonthResultSchema.parse(await this.unitOfWork.read(store=>store.moneyImportMonth(context.subjectId,period)));}
  async captureCompletion(context:RequestContext,name:string,input:unknown){
    if(!context.effects.has("library.item.read"))throw permissionDenied("library.item.read");
    const schema=captureCompletionQueries[name as keyof typeof captureCompletionQueries];if(!schema)throw notFound("Capture query");const parsed=schema.input.parse(input);
    const result:any=await this.unitOfWork.read(store=>{if(!store.captureCompletion)throw notFound("Capture storage");return store.captureCompletion(context.subjectId,name,parsed,context);});
    if(name==="life.capture_insights"){
      const date=(parsed as {date:string}).date;const today=await this.lifeToday(context,{date,time_zone:(parsed as {time_zone:string}).time_zone});const facts:Array<{label:string;value:string;unit:string}>=[];
      if(today.domains.meals)facts.push({label:"当天已记录餐次",value:String(today.domains.meals.count),unit:"次"});
      for(const total of today.domains.money?.totals??[])facts.push({label:"当天净支出",value:total.net_spending,unit:total.currency});
      if(today.domains.health)facts.push({label:"当天健康记录",value:String(today.domains.health.facts),unit:"项"});result.daily_facts=facts;
    }
    return schema.result.parse(result);
  }
  async activitySource(context:RequestContext,input:unknown){
    if(!context.effects.has("library.item.read"))throw permissionDenied("library.item.read");const parsed=activityActionInputSchema.parse(input);
    return this.unitOfWork.read(async store=>{const source=await store.activitySource?.(context.subjectId,parsed.id);if(!source)throw notFound("Activity source");const result=activitySourceResultSchema.parse(source);if(!context.effects.has("money.entry.read")){result.consumption_record_id=null;result.related_consumption_record_id=null;delete result.linked_ledger;}if(!context.effects.has("life.project.read")){result.project_id=null;result.project_title=null;}return result;});
  }
  async captureRecord(context:RequestContext,input:unknown){
    if(!context.effects.has("library.item.read"))throw permissionDenied("library.item.read");
    const q=captureRecordInputSchema.parse(input);
    const read=this.unitOfWork.snapshot?.bind(this.unitOfWork)??this.unitOfWork.read.bind(this.unitOfWork);
    const row=await read(store=>store.captureRecord?.(context.subjectId,q.kind,q.id)??Promise.resolve(undefined));
    if(!row)throw notFound("capture record was not found");
    const value=captureRecordResultSchema.parse({kind:q.kind,record:row});
    if(value.record.id!==q.id)throw notFound("capture record was not found");
    if(value.kind==="capture_order"&&!context.effects.has("money.entry.read")){value.record.record_id=null;value.record.related_record_id=null;}
    return value;
  }
  async captureWorkspace(context:RequestContext,input:unknown){
    if(!context.effects.has("library.item.read"))throw permissionDenied("library.item.read");
    const parsed=captureDateSchema.parse(input);
    const read=this.unitOfWork.snapshot?.bind(this.unitOfWork)??this.unitOfWork.read.bind(this.unitOfWork);
    return read(async store=>{
      if(!store.captureWorkspace)throw invalidInput("Capture storage unavailable",[]);
      const result=captureWorkspaceResultSchema.parse(await store.captureWorkspace(context.subjectId,parsed,context.effects.has("life.meal.read")));
      if(!context.effects.has("money.entry.read"))for(const order of result.orders){order.record_id=null;order.related_record_id=null;}
      return result;
    });
  }
  async activityOrder(context:RequestContext,input:unknown){
    if(!context.effects.has("library.item.read"))throw permissionDenied("library.item.read");
    const parsed=activityActionInputSchema.parse(input);
    const material=await this.unitOfWork.read(async store=>store.activityMaterial?.(context.subjectId,parsed.id));
    if(!material)throw notFound("Activity is unavailable");
    return activityOrderResultSchema.parse({activity_id:material.id,captured_at:material.captured_at,time_zone:material.time_zone,...(context.effects.has("money.entry.read")?{consumption_record_id:material.record_id??null}:{}),...inspectActivityOrder(material.text??"",material.paymentPlatform??capturedPaymentPlatform(material.app_package??""),material.automaticPayment===true)});
  }
  async activities(context:RequestContext,input:unknown){
    if(!context.effects.has("library.item.read"))throw permissionDenied("library.item.read");
    const parsed=activitiesInputSchema.parse(input);
    return this.unitOfWork.read(async store=>{if(!store.activities)throw invalidInput("Activity storage is unavailable",[]);return activitiesResultSchema.parse(await store.activities(context.subjectId,parsed));});
  }
  async mealDietReview(context:RequestContext,input:unknown){
    if(!context.effects.has("life.meal.read"))throw permissionDenied("life.meal.read");
    const {meal_id}=mealDietReviewInputSchema.parse(input);
    const raw=await this.unitOfWork.read(store=>store.mealDietEvidence(context.subjectId,meal_id));
    if(!raw)throw notFound("meal was not found");
    return buildMealDietReview(raw);
  }
  async dietReview(context:RequestContext,input:unknown){
    if(!context.effects.has("life.meal.read"))throw permissionDenied("life.meal.read");
    const parsed=dietReviewInputSchema.parse(input);
    const raw=await this.unitOfWork.read(store=>store.dietReviewEvidence(context.subjectId,parsed,dietWindow(parsed),context.effects));
    return buildDietReview(raw,parsed,context.effects.has("health.measurement.read"));
  }
  async wellnessReview(context:RequestContext,input:unknown){for(const effect of ["life.meal.read","health.measurement.read"])if(!context.effects.has(effect))throw permissionDenied(effect);const parsed=wellnessReviewInputSchema.parse(input),window=wellnessWindow(parsed);const raw=await this.unitOfWork.read(store=>store.wellnessReviewDays(context.subjectId,window.previousFrom,parsed.to));return buildWellnessReview(raw.days,parsed,raw.as_of);}
  async healthWeek(context:RequestContext,input:unknown){
    if(!context.effects.has("health.measurement.read"))throw permissionDenied("health.measurement.read");
    const parsed=healthWeekInputSchema.safeParse(input);
    if(!parsed.success)throw invalidInput("health week is invalid",["to"]);
    const {to}=parsed.data;
    const days=await this.unitOfWork.read(store=>store.healthWeek(context.subjectId,to));
    return healthWeekResultSchema.parse({to,days});
  }
  async healthDaily(context:RequestContext,date:string){if(!context.effects.has("health.measurement.read"))throw permissionDenied("health.measurement.read");const value=await this.unitOfWork.read(store=>store.healthDaily(context.subjectId,date));if(value===undefined)throw notFound("health day was not found");const wire=JSON.parse(JSON.stringify(value)) as Record<string,unknown>;return healthDailyResultSchema.parse({occurred_on:wire.occurred_on,algorithm_version:wire.algorithm_version,result:wire.result,source_set_hash:wire.source_set_hash,revision:wire.revision,updated_at:new Date(String(wire.updated_at)).toISOString()});}
  async healthSleepInsights(context:RequestContext,input:unknown){if(!context.effects.has("health.measurement.read"))throw permissionDenied("health.measurement.read");const parsed=healthSleepInsightsInputSchema.parse(input);const end=new Date(`${parsed.to}T00:00:00.000Z`);const from=new Date(end.getTime()-(parsed.days-1)*86_400_000).toISOString().slice(0,10);const rows=await this.unitOfWork.read(store=>store.healthSleepNights(context.subjectId,from,parsed.to));return healthSleepInsightsResultSchema.parse(buildSleepInsights(rows,from,parsed.to));}
  async healthRecord(context:RequestContext,id:string){if(!context.effects.has("health.measurement.read"))throw permissionDenied("health.measurement.read");const value=await this.unitOfWork.read(store=>store.healthRecord(context.subjectId,id));if(value===undefined)throw notFound("health record was not found");return healthRecordResultSchema.parse(healthRecordWire(value));}
  async standaloneVisit(context:RequestContext,id:string){
    if(!context.effects.has("travel.trip.read"))throw permissionDenied("travel.trip.read");
    const input=resourceDetailInputSchema.safeParse({id});
    if(!input.success)throw invalidInput("visit id is invalid",["id"]);
    const visit=await this.unitOfWork.read(store=>store.standaloneVisit(context.subjectId,input.data.id));
    if(visit===undefined)throw notFound("visit was not found");
    return standaloneVisitResultSchema.parse(visit);
  }
  async travelTrip(context:RequestContext,id:string){if(!context.effects.has("travel.trip.read"))throw permissionDenied("travel.trip.read");const value=await this.unitOfWork.read(store=>store.travelTrip(context.subjectId,id));if(value===undefined)throw notFound("trip was not found");const wire=travelTripResultSchema.parse(travelTripWire(value));if(!context.effects.has("money.entry.read"))for(const reservation of wire.reservations)delete reservation.fare_entry_id;return wire;}
  async recordPart(context:RequestContext,input:unknown){
    const {kind,id,parent_id}=recordPartInputSchema.parse(input);
    const effect=recordPartEffects[kind];
    if(!context.effects.has(effect))throw permissionDenied(effect);
    return this.unitOfWork.read(async store=>{
      if(kind==="library_annotation"){
        const value=await store.libraryItem(context.subjectId,parent_id);
        if(value!==undefined){
          const detail=libraryItemResultSchema.parse(value);
          const row=detail.annotations.find(entry=>entry.id===id && entry.item_id===parent_id);
          if(detail.item.state==="active" && detail.item.id===parent_id && row)
            return recordPartResultSchema.parse({kind,parent_id,parent_title:detail.item.title,record:row});
        }
      }else if(kind==="service_card_use"){
        const result=await store.serviceCards(context.subjectId,{id:parent_id,limit:1},id);
        const card=serviceCardsResultSchema.parse(result).items[0], row=card?.uses.find(entry=>entry.id===id);
        if(card?.id===parent_id && row)
          return recordPartResultSchema.parse({kind,parent_id,parent_title:card.name,unit_label:card.unit_label,record:row});
      }else{
        const result=await store.intervalEvents(context.subjectId,{event_id:parent_id,limit:1,history_limit:1,offset:0,as_of:"9999-12-31"},
          context.effects.has("money.entry.read"),context.effects.has("life.item.read"),id);
        const event=intervalResultSchema.parse(result).events[0], occurrence=event?.history.find(entry=>entry.id===id);
        if(event?.id===parent_id && occurrence){
          const {days_ago:_,...record}=occurrence;
          return recordPartResultSchema.parse({kind,parent_id,parent_title:event.name,record});
        }
      }
      throw notFound("record part not found");
    });
  }
  async assistantRecord(context:RequestContext,untrusted:unknown){
    if(!context.effects.has("agent.run"))throw permissionDenied("agent.run");
    const {id,kind,thread_id}=assistantRecordInputSchema.parse(untrusted);
    if(kind==="assistant_thread" || kind==="assistant_message"){
      const row=await this.unitOfWork.read(store=>store.assistantHistory(context.subjectId,id,thread_id));
      if(!row)throw notFound("assistant record not found");
      return assistantRecordResultSchema.parse({...row,kind,id,thread_id:thread_id??null,state:null,revision:null});
    }
    const name=kind==="assistant_task"?"agent.tasks":kind==="assistant_intention"?"agent.intentions":"agent.learning";
    const args=kind==="assistant_task"?{id,limit:1,include_terminal:true}:{id,limit:1,include_inactive:true,on:new Date().toISOString().slice(0,10)};
    const page=foundationListSchema.parse(await this.foundation(context,name,args));
    const row=page.items[0];
    if(page.items.length!==1||row?.id!==id)throw notFound("assistant record not found");
    return assistantRecordResultSchema.parse({kind,id,thread_id:null,title:row.title??row.statement??row.key??id,
      text:row.statement??row.next_step??row.method??null,state:row.state??null,updated_at:row.updated_at,revision:row.revision});
  }
  async travelRecord(context:RequestContext,input:unknown){
    if(!context.effects.has("travel.trip.read"))throw permissionDenied("travel.trip.read");
    const query=travelRecordInputSchema.safeParse(input);
    if(!query.success)throw invalidInput("invalid travel record",query.error.issues.map(issue=>issue.path.join(".")));
    const read=this.unitOfWork.snapshot?.bind(this.unitOfWork)??this.unitOfWork.read.bind(this.unitOfWork);
    const q=query.data,record=await read(store=>store.travelRecord(context.subjectId,q,context.effects));
    if(!record)throw notFound("travel record was not found");
    const value=travelRecordResultSchema.parse({kind:q.kind,trip_id:q.trip_id??null,record});
    if(value.record.id!==q.id||("trip_id" in value.record&&value.record.trip_id!==q.trip_id))throw notFound("travel record was not found");
    return value;
  }
  async travelWorkspace(context:RequestContext,input:unknown={}){if(!context.effects.has("travel.trip.read"))throw permissionDenied("travel.trip.read");const parsed=travelWorkspaceInputSchema.safeParse(input);if(!parsed.success)throw invalidInput("travel workspace query is invalid",parsed.error.issues.map(issue=>issue.path.join(".")));const value=await this.unitOfWork.read(store=>store.travelWorkspace(context.subjectId,parsed.data.trip_id));if(value===undefined)throw notFound("trip was not found");return travelWorkspaceResultSchema.parse(value);}
  async travelExport(context:RequestContext,input:unknown){if(!context.effects.has("travel.trip.read"))throw permissionDenied("travel.trip.read");const parsed=travelExportInputSchema.safeParse(input);if(!parsed.success)throw invalidInput("travel export query is invalid",parsed.error.issues.map(issue=>issue.path.join(".")));const raw=await this.unitOfWork.read(store=>store.travelExportData(context.subjectId,parsed.data.trip_id)) as {trip:{id:string;title:string;starts_on:string;ends_on:string;note?:string|null};tracks:Array<{name:string;points:TravelTrackPoint[]}>}|undefined;if(!raw)throw notFound("trip was not found");let content:string,mimeType:string,extension:string;if(parsed.data.format==="bundle"){content=serializeTravelBundle({format:"shadow-life.travel-bundle.v1",exported_trip:raw});mimeType="application/json";extension="json";}else if(parsed.data.format==="gpx"){content=serializeGpx(raw.trip.title,raw.tracks);mimeType="application/gpx+xml";extension="gpx";}else{content=serializeTripIcs(raw.trip);mimeType="text/calendar";extension="ics";}return travelExportResultSchema.parse(portableDocument(parsed.data.format,`${raw.trip.id}.${extension}`,mimeType,content));}
  async previewTravelPortable(context:RequestContext,input:unknown){if(!context.effects.has("travel.trip.read"))throw permissionDenied("travel.trip.read");const parsed=previewTravelPortableInputSchema.safeParse(input);if(!parsed.success)throw invalidInput("portable travel input is invalid",parsed.error.issues.map(issue=>issue.path.join(".")));if(Buffer.byteLength(parsed.data.content,"utf8")>900_000)throw invalidInput("portable travel input exceeds 900000 bytes",["content"]);if(parsed.data.format==="gpx"){let track;try{track=parseGpx(parsed.data.content);}catch(error){throw invalidInput(error instanceof Error?error.message:"GPX is invalid",["content"]);}const latitudes=track.points.map(point=>point.latitude),longitudes=track.points.map(point=>point.longitude);return previewTravelPortableResultSchema.parse({format:"gpx",sha256:portableDocument("gpx","preview.gpx","application/gpx+xml",parsed.data.content).sha256,name:track.name,points:track.points.length,bounds:{south:Math.min(...latitudes),west:Math.min(...longitudes),north:Math.max(...latitudes),east:Math.max(...longitudes)}});}let decoded:unknown;try{decoded=JSON.parse(parsed.data.content);}catch{throw invalidInput("Travel Bundle is not valid JSON",["content"]);}const bundle=travelBundleSchema.safeParse(decoded);if(!bundle.success)throw invalidInput("Travel Bundle structure is invalid",bundle.error.issues.map(issue=>`content.${issue.path.join(".")}`));try{validateTravelBundleSemantics(bundle.data);}catch(error){throw invalidInput(error instanceof Error?error.message:"Travel Bundle semantics are invalid",["content"]);}const value=bundle.data.exported_trip;return previewTravelPortableResultSchema.parse({format:"bundle",sha256:portableDocument("bundle","preview.json","application/json",parsed.data.content).sha256,trip:{id:value.trip.id,title:value.trip.title,starts_on:value.trip.starts_on,ends_on:value.trip.ends_on,time_zone:value.trip.time_zone},counts:{places:value.places.length,maps:value.maps.length,reservations:value.reservations.length,segments:value.segments.length,visits:value.visits.length,day_plans:value.day_plans.length,plan_versions:value.plan_versions.length,tracks:value.tracks.length}});}
  async libraryItem(context:RequestContext,id:string){
    if(!context.effects.has("library.item.read"))throw permissionDenied("library.item.read");
    return this.unitOfWork.read(async store=>{
      const value=await store.libraryItem(context.subjectId,id);
      if(value===undefined)throw notFound("library item was not found");
      const detail=libraryItemResultSchema.parse(value);
      const revision=detail.revisions.find(r=>r.revision===detail.item.current_revision);
      const source=detail.sources[0]?.source;
      if(detail.item.state!=="active" || detail.item.item_type!=="image" || !revision || !source?.asset_version_id)return detail;
      const capture=await store.screenshotSource?.(context.subjectId,id);
      if(!capture)return detail;
      const job=detail.processing_jobs.find(j=>j.id===revision.source_processing_job_id && j.source_asset_version_id===source.asset_version_id);
      const text=job?.suggestion?.content??revision.text??(revision.revision===1?capture.text:null)??"";
      const fields=inspectLibraryOrder(text,capturedPaymentPlatform(capture.app_package??""));
      const recordId=context.effects.has("money.entry.read") && fields.transaction_id
        ? await store.screenshotRecord?.(context.subjectId,id,fields.transaction_id) : undefined;
      detail.payment_observation={source_id:source.id,asset_version_id:source.asset_version_id,item_revision:revision.revision,
        processing_job_id:revision.source_processing_job_id,captured_at:source.captured_at,time_zone:source.time_zone,
        merchant:fields.merchant,product:fields.product,paid_amount:fields.paid_amount,payment_time:fields.payment_time,
        transaction_id:fields.transaction_id,issues:fields.issues,order_id:fields.order_id,order_time:fields.order_time,
        ...(fields.price_check?{price_check:fields.price_check}:{}),...(recordId?{consumption_record_id:recordId}:{})};
      return detail;
    });
  }
  async libraryProcessingQueue(context:RequestContext,input:unknown={}){if(!context.effects.has("library.processor.write"))throw permissionDenied("library.processor.write");if(!context.effects.has("library.asset.read"))throw permissionDenied("library.asset.read");const parsed=libraryProcessingQueueInputSchema.safeParse(input);if(!parsed.success)throw invalidInput("library processing queue query is invalid",parsed.error.issues.map(issue=>issue.path.join(".")));return libraryProcessingQueueResultSchema.parse(await this.unitOfWork.read(store=>store.libraryProcessingQueue(context.subjectId,parsed.data.kind,parsed.data.limit)));}
  async agentContextPack(context:RequestContext,input:unknown,threadId?:string){if(!context.effects.has("agent.run"))throw permissionDenied("agent.run");const parsed=agentContextPackInputSchema.safeParse(input);if(!parsed.success)throw invalidInput("context pack query is invalid",parsed.error.issues.map(issue=>issue.path.join(".")));const value=await this.unitOfWork.read(store=>store.agentContextPack(context.subjectId,parsed.data.context_pack_id,threadId)) as {object_refs?:Array<{kind:string}>}|undefined;if(!value)throw notFound("active context pack was not found");for(const ref of value.object_refs??[]){const effect=objectEffect(ref.kind);if(!context.effects.has(effect))throw permissionDenied(effect);}return agentContextPackResultSchema.parse(value);}
  async agentMemories(context:RequestContext,input:unknown={}){if(!context.effects.has("agent.run"))throw permissionDenied("agent.run");const parsed=agentMemoriesInputSchema.safeParse(input);if(!parsed.success)throw invalidInput("memory query is invalid",parsed.error.issues.map(issue=>issue.path.join(".")));const page=await this.unitOfWork.read(store=>store.agentMemories(context.subjectId,parsed.data.category,parsed.data.limit));return agentMemoriesResultSchema.parse({items:page.items.filter(value=>Array.isArray(value.evidence_refs)&&value.evidence_refs.every(ref=>ref&&typeof ref==="object"&&context.effects.has(objectEffect(String((ref as {kind?:unknown}).kind))))),as_of:page.asOf});}
  async notifications(context:RequestContext,input:unknown={}){
    if(!context.effects.has("notifications.read"))throw permissionDenied("notifications.read");
    const parsed=notificationsInputSchema.safeParse(input);if(!parsed.success)throw invalidInput("notification query is invalid",parsed.error.issues.map(issue=>issue.path.join(".")));
    const {read_state:readState,timing}=parsed.data;
    const filter=readState||timing?JSON.stringify([readState,timing]):undefined;
    let before:NotificationCursor|undefined;
    if(parsed.data.cursor){try{before=JSON.parse(Buffer.from(parsed.data.cursor,"base64url").toString("utf8")) as NotificationCursor;}catch{throw invalidInput("notification cursor is invalid",["cursor"]);}if(!before||before.filter!==filter||!before.at||!before.id||!before.as_of)throw invalidInput("notification cursor is invalid",["cursor"]);}
    const page=await this.unitOfWork.read(store=>store.notifications(context.subjectId,{limit:parsed.data.limit,...(readState?{readState}:{}),...(timing?{timing}:{}),...(before?{asOf:before.as_of,before:{at:before.at,id:before.id}}:{})})) as {items:Array<Record<string,unknown>&{id:string;_page_at:string}>;hasMore:boolean;preferences:unknown;asOf:string};
    const last=page.items.at(-1),next=page.hasMore&&last?Buffer.from(JSON.stringify({at:last._page_at,id:last.id,as_of:page.asOf,...(filter?{filter}:{})} satisfies NotificationCursor)).toString("base64url"):null,items=page.items.map(({_page_at,_source_type,_source_id,_library_item_id,_due_on,...item})=>{
      const money=context.effects.has("money.entry.read"),library=context.effects.has("library.item.read");
      const target=_source_type==="library_processing_job"&&library&&typeof _library_item_id==="string"?{kind:"library_item",id:_library_item_id,on:null}:
        (_source_type==="recurring_occurrence"||_source_type==="use_cycle")&&money&&typeof _source_id==="string"?{kind:_source_type,id:_source_id,on:typeof _due_on==="string"?_due_on:null}:null;
      return target?{...item,target}:item;
    });
    return notificationsResultSchema.parse({items,next_cursor:next,preferences:page.preferences,as_of:page.asOf});
  }
  async ownedItems(context:RequestContext,input:unknown={}){
    if(!context.effects.has("life.item.read"))throw permissionDenied("life.item.read");
    const parsed=ownedItemsInputSchema.safeParse(input);
    if(!parsed.success)throw invalidInput("owned item query is invalid",parsed.error.issues.map(issue=>issue.path.join(".")));
    const {state,limit,id,query,offset=0,deadline,time_zone}=parsed.data;
    const on=deadline?assessmentDate(new Date().toISOString(),time_zone,parsed.data.on):parsed.data.on;
    const page={offset,...(deadline&&on?{window:{kind:deadline,on,days:deadline==="return"?returnDays:warrantyDays}}:{})};
    const raw=ownedItemsResultSchema.parse(await this.unitOfWork.read(store=>store.ownedItems(context.subjectId,state,limit+1,{
      purchase:context.effects.has("life.meal.read"),library:context.effects.has("library.item.read"),money:context.effects.has("money.entry.read")
    },id,query,page)));
    const items=raw.items.slice(0,parsed.data.limit);
    return ownedItemsResultSchema.parse({...raw,items,truncated:raw.items.length>parsed.data.limit,attention:buildItemAttention(items,raw.as_of,time_zone,on)});}
  async lifeReviews(context:RequestContext,input:unknown={}){
    if(!context.effects.has("life.review.read"))throw permissionDenied("life.review.read");
    const parsed=lifeReviewsInputSchema.safeParse(input);
    if(!parsed.success)throw invalidInput("life review query is invalid",parsed.error.issues.map(issue=>issue.path.join(".")));
    const effects={money:"money.entry.read",meals:"life.meal.read",health:"health.measurement.read",items:"life.item.read",library:"library.item.read"};
    const authorized=Object.entries(effects).filter(([,effect])=>context.effects.has(effect)).map(([domain])=>domain);
    const {id,limit,...filters}=parsed.data;
    const page=lifeReviewsResultSchema.parse(await this.unitOfWork.read(store=>
      store.lifeReviews(context.subjectId,limit+1,authorized,id,filters)));
    return {...page,items:page.items.slice(0,limit),...(page.items.length>limit?{next_offset:(filters.offset??0)+limit}:{})};
  }
  async lifeProjects(context:RequestContext,input:unknown={}){if(!context.effects.has("life.project.read"))throw permissionDenied("life.project.read");const parsed=lifeProjectsInputSchema.safeParse(input);if(!parsed.success)throw invalidInput("life project query is invalid",parsed.error.issues.map(issue=>issue.path.join(".")));const effects={trip:"travel.trip.read",health_plan:"health.measurement.read",recurring_plan:"money.entry.read",owned_item:"life.item.read",library_item:"library.item.read",money_entry:"money.entry.read",meal:"life.meal.read",recipe:"life.meal.read"} as const,kinds=Object.entries(effects).filter(([,effect])=>context.effects.has(effect)).map(([kind])=>kind);
    const {offset=0,query,action_due,on,id,state,limit}=parsed.data;
    const result=lifeProjectsResultSchema.parse(await this.unitOfWork.read(store=>store.lifeProjects(context.subjectId,state,limit+1,kinds,id,{
      offset,...(query?{query}:{}),...(action_due?{actionDue:action_due}:{}),...(on?{on}:{})
    })));
    return {...result,items:result.items.slice(0,limit),...(result.items.length>limit?{next_offset:offset+limit}:{})};
  }
  async planningAgenda(context:RequestContext,input:unknown){const parsed=planningAgendaInputSchema.safeParse(input);if(!parsed.success)throw invalidInput("planning agenda query is invalid",parsed.error.issues.map(issue=>issue.path.join(".")));const visibility={includeProjects:context.effects.has("life.project.read"),includeMoney:context.effects.has("money.entry.read"),includeHealth:context.effects.has("health.measurement.read")};if(!Object.values(visibility).some(Boolean))throw permissionDenied("life.project.read");const value=await this.unitOfWork.read(store=>store.planningAgenda(context.subjectId,{openOnly:parsed.data.view==="open",offset:parsed.data.offset??0,fromOn:parsed.data.from_on,toOnExclusive:parsed.data.to_on_exclusive,timeZone:parsed.data.time_zone,limit:parsed.data.limit,...visibility}));return planningAgendaResultSchema.parse({from_on:parsed.data.from_on,to_on_exclusive:parsed.data.to_on_exclusive,time_zone:parsed.data.time_zone,items:value.items,truncated:value.truncated,as_of:value.asOf});}
  async kitchenRecord(context:RequestContext,input:unknown) {
    const parsed=kitchenRecordInputSchema.safeParse(input);
    if(!parsed.success) throw invalidInput("invalid kitchen record",parsed.error.issues.map(issue=>issue.path.join(".")));
    const {kind,id}=parsed.data;
    const permission=kind==="recipe"?"life.meal.read":"life.meal_plan.read";
    if(!context.effects.has(permission)) throw permissionDenied(permission);
    const row=await this.unitOfWork.read(async store=>{
      if(kind==="recipe") return foodCatalogResultSchema.parse(await store.foodCatalog(context.subjectId,undefined,1,id)).recipes.find(r=>r.id===id);
      const data=mealPlanningResultSchema.parse(await store.mealPlanning(context.subjectId,1,{kind,id}));
      const rows=kind==="meal_plan"?data.meal_plans:kind==="shopping_list"?data.shopping_lists:data.stock_lots;
      return rows.find(r=>r.id===id);
    });
    if(!row) throw notFound("kitchen record was not found");
    return kitchenRecordResultSchema.parse({kind,record:row});
  }
  async mealPlanning(context:RequestContext,input:unknown={}){if(!context.effects.has("life.meal_plan.read"))throw permissionDenied("life.meal_plan.read");const parsed=mealPlanningInputSchema.safeParse(input);if(!parsed.success)throw invalidInput("meal planning query is invalid",parsed.error.issues.map(issue=>issue.path.join(".")));const {plan_date,after_plan_id,limit}=parsed.data;
    const raw=mealPlanningResultSchema.parse(await this.unitOfWork.read(store=>store.mealPlanning(context.subjectId,plan_date?limit+1:limit,undefined,plan_date?{date:plan_date,after:after_plan_id}:undefined,parsed.data.stock_offset)));
    const attention=buildStockAttention(raw.stock_lots,raw.as_of,parsed.data.time_zone,parsed.data.on);
    if(!plan_date) return {...raw,stock_attention:attention};
    const plans=raw.meal_plans.slice(0,limit),ids=new Set(plans.map(plan=>plan.id));
    return {...raw,meal_plans:plans,shopping_lists:raw.shopping_lists.filter(list=>ids.has(list.meal_plan_id)),stock_attention:attention,
      plan_date,next_plan_id:raw.meal_plans.length>limit?plans.at(-1)!.id:null};
  }
  async purchaseItems(context:RequestContext,query:string|undefined,limit=50){if(!context.effects.has("life.meal.read"))throw permissionDenied("life.meal.read");if(!Number.isInteger(limit)||limit<1||limit>100)throw invalidInput("limit must be between 1 and 100",["limit"]);if(query!==undefined&&query.length>200)throw invalidInput("query is too long",["q"]);return this.unitOfWork.read(store=>store.purchaseItems(context.subjectId,query?.trim().toLocaleLowerCase()||undefined,limit));}
  async foreignEntries(context:RequestContext,input:unknown={}){if(!context.effects.has("money.entry.read"))throw permissionDenied("money.entry.read");const parsed=foreignEntriesInputSchema.safeParse(input);if(!parsed.success)throw invalidInput("foreign entry query is invalid",parsed.error.issues.map(issue=>issue.path.join(".")));const includeTrip=context.effects.has("travel.trip.read");if(parsed.data.trip_id&&!includeTrip)throw permissionDenied("travel.trip.read");return foreignEntriesResultSchema.parse(await this.unitOfWork.read(store=>store.foreignEntries(context.subjectId,parsed.data.trip_id,parsed.data.limit,includeTrip,parsed.data.settlement_state,parsed.data.id)));}
  async agentPersonalContext(context:RequestContext){const aliasKinds=[...(context.effects.has("life.meal.read")?["food","meal_template"]:[]),...(context.effects.has("money.entry.read")?["merchant","payment_method"]:[])],includeMealTemplates=context.effects.has("life.meal.read");if(!aliasKinds.length&&!includeMealTemplates)return{aliases:[],mealTemplates:[]};return this.unitOfWork.read(store=>store.agentPersonalContext(context.subjectId,aliasKinds,includeMealTemplates));}
  private overviewDomains(context:RequestContext,requested?:readonly LifeOverviewDomain[]):LifeOverviewDomain[]{const available=(Object.keys(overviewEffects) as LifeOverviewDomain[]).filter(domain=>context.effects.has(overviewEffects[domain])).sort();if(!requested)return available;for(const domain of requested)if(!available.includes(domain))throw permissionDenied(overviewEffects[domain]);return[...new Set(requested)].sort();}
}
