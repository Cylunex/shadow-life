import {lifeTodayResultSchema} from "@shadow/contracts";
export type DashboardDomain="meals"|"money"|"health"|"travel"|"library";
export type TodayOverview=ReturnType<typeof lifeTodayResultSchema.parse>;
export interface TimelineItem{domain:DashboardDomain;kind:string;id:string;happened_at:string;happened_on?:string;has_exact_time?:boolean;title:string;amount?:string;currency?:string;record_id?:string;batch_id?:string;}
export interface HealthTrend{metric_key:string;points:Array<{id:string;occurred_on:string;occurred_at:string|null;value:string;unit:string;source_kind:string;revision:number}>;coverage:{from:string|null;to:string|null;points:number;truncated:boolean};as_of:string;}
export interface HealthSource{source_type:string;instance_key:string;permission_state:string;sync_epoch:number;cursors:Array<{device_id:string;record_type:string;state:string;sync_epoch:number;updated_at:string}>;}
export interface HealthWorkspace{daily?:Record<string,unknown>;trend?:HealthTrend;sources?:HealthSource[];errors:Partial<Record<"daily"|"trend"|"sources",string>>;}
export interface DashboardLoad { data:Partial<Record<DashboardDomain,unknown[]>>; today?:TodayOverview; timeline?:{items:TimelineItem[];next_cursor:string|null;as_of:string}; health?:HealthWorkspace; capabilities:string[]; identity:{subjectId:string;clientId:string;issuer:string}; errors:Partial<Record<DashboardDomain|"today"|"timeline",string>>; epochHeader:string; }

const domainCapabilities:Record<DashboardDomain,string>={meals:"life.list_meals",money:"money.records",health:"health.records",travel:"travel.records",library:"library.records"};
const domainEndpoints:Record<DashboardDomain,string>={meals:"/api/meals",money:"/api/money",health:"/api/health",travel:"/api/travel",library:"/api/library"};

export type DashboardScope="today"|"timeline"|"health"|"access";
type DashboardAccess=Pick<DashboardLoad,"identity"|"capabilities"|"epochHeader">;
const allScopes=new Set<DashboardScope>(["today","timeline","health","access"]);

async function readAccess(fetcher:typeof fetch,headers:HeadersInit):Promise<DashboardAccess>{
  const [epochResponse,capabilityResponse]=await Promise.all([fetcher("/api/write-epochs",{headers}),fetcher("/api/capabilities",{headers})]);
  if(!capabilityResponse.ok)throw new Error(capabilityResponse.status===401?"登录已失效，请重新登录。":`读取授权能力失败（HTTP ${capabilityResponse.status}）`);
  const capabilityBody=await capabilityResponse.json() as {subject_id?:unknown;client_id?:unknown;issuer?:unknown;capabilities?:Array<{name?:unknown}>},visible=new Set((capabilityBody.capabilities??[]).flatMap(item=>typeof item.name==="string"?[item.name]:[]));
  if(typeof capabilityBody.subject_id!=="string"||!capabilityBody.subject_id||typeof capabilityBody.client_id!=="string"||!capabilityBody.client_id||typeof capabilityBody.issuer!=="string"||!capabilityBody.issuer)throw new Error("服务端没有返回完整的会话身份，写入功能已停用。");
  let epochHeader="";if(epochResponse.ok){const body=await epochResponse.json() as {items?:Array<{domain?:unknown;epoch?:unknown}>};epochHeader=(body.items??[]).filter((item):item is {domain:string;epoch:number}=>typeof item.domain==="string"&&Number.isSafeInteger(item.epoch)).map(item=>`${item.domain}=${item.epoch}`).join(",");}
  return {capabilities:[...visible].sort(),identity:{subjectId:capabilityBody.subject_id,clientId:capabilityBody.client_id,issuer:capabilityBody.issuer},epochHeader};
}

export async function loadDashboard(fetcher:typeof fetch,headers:HeadersInit,options:{
  date?:string;timeZone?:string;scope?:DashboardScope;access?:DashboardAccess
}={}):Promise<DashboardLoad>{
  const access=options.access??await readAccess(fetcher,headers),visible=new Set(access.capabilities);
  const scopes=options.scope?new Set([options.scope]):allScopes;
  const data:Partial<Record<DashboardDomain,unknown[]>>={},errors:Partial<Record<DashboardDomain|"today"|"timeline",string>>={};
  await Promise.all((Object.keys(domainCapabilities) as DashboardDomain[]).filter(domain=>
    visible.has(domainCapabilities[domain])&&(!options.scope||options.scope==="health"&&domain==="health"||
      options.scope==="today"&&!visible.has("life.timeline"))
  ).map(async domain=>{try{const response=await fetcher(domainEndpoints[domain],{headers});if(!response.ok)throw new Error(response.status===401?"登录已失效，请重新登录。":`HTTP ${response.status}`);const body=await response.json() as {items?:unknown};if(!Array.isArray(body.items))throw new Error("响应格式无效");data[domain]=body.items;}catch(error){errors[domain]=error instanceof Error?error.message:"读取失败";}}));
  const date=options.date??new Intl.DateTimeFormat("en-CA").format(new Date()),timeZone=options.timeZone??Intl.DateTimeFormat().resolvedOptions().timeZone;
  let today:TodayOverview|undefined,timeline:DashboardLoad["timeline"],daily:Record<string,unknown>|undefined,trend:HealthTrend|undefined,sources:HealthSource[]|undefined;const healthErrors:HealthWorkspace["errors"]={};
  await Promise.all([
    scopes.has("today")&&visible.has("life.today")?(async()=>{try{const response=await fetcher(`/api/today?date=${encodeURIComponent(date)}&time_zone=${encodeURIComponent(timeZone)}`,{headers});if(!response.ok)throw new Error(`HTTP ${response.status}`);const parsed=lifeTodayResultSchema.safeParse(await response.json());
      if(!parsed.success||parsed.data.date!==date)throw new Error("概览数据不完整或日期不匹配");
      today=parsed.data;}catch(error){errors.today=error instanceof Error?error.message:"读取失败";}})():Promise.resolve(),
    (scopes.has("today")||scopes.has("timeline"))&&visible.has("life.timeline")?(async()=>{try{const response=await fetcher(`/api/timeline?view=events&limit=30&time_zone=${encodeURIComponent(timeZone)}`,{headers});if(!response.ok)throw new Error(`HTTP ${response.status}`);timeline=await response.json() as DashboardLoad["timeline"];}catch(error){errors.timeline=error instanceof Error?error.message:"读取失败";}})():Promise.resolve(),
    !options.scope&&visible.has("health.daily")?(async()=>{try{const response=await fetcher(`/api/health/daily/${encodeURIComponent(date)}`,{headers});if(response.status===404)return;if(!response.ok)throw new Error(`HTTP ${response.status}`);daily=await response.json() as Record<string,unknown>;}catch(error){healthErrors.daily=error instanceof Error?error.message:"读取失败";}})():Promise.resolve(),
    scopes.has("today")&&visible.has("health.trend")?(async()=>{try{trend=await loadHealthTrend(fetcher,headers,"weight");}catch(error){healthErrors.trend=error instanceof Error?error.message:"读取失败";}})():Promise.resolve(),
    scopes.has("health")&&visible.has("health.sources")?(async()=>{try{const response=await fetcher("/api/health/sources",{headers});if(!response.ok)throw new Error(`HTTP ${response.status}`);sources=(await response.json() as {items:HealthSource[]}).items;}catch(error){healthErrors.sources=error instanceof Error?error.message:"读取失败";}})():Promise.resolve()
  ]);
  const health=visible.has("health.daily")||visible.has("health.trend")||visible.has("health.sources")?{...(daily?{daily}:{}),...(trend?{trend}:{}),...(sources?{sources}:{}),errors:healthErrors}:undefined;
  return{data,...(today?{today}:{}),...(timeline?{timeline}:{}),...(health?{health}:{}),...access,errors};
}

export async function loadHealthTrend(fetcher:typeof fetch,headers:HeadersInit,metric:string,range?:{from:string;to:string;signal:AbortSignal}):Promise<HealthTrend>{
  const query=`metric_key=${encodeURIComponent(metric)}&limit=90`+(range?`&${new URLSearchParams({from:range.from,to:range.to})}`:"");
  const response=await fetcher(`/api/health/trend?${query}`,{headers,...(range?{signal:range.signal}:{})});
  if(!response.ok)throw new Error(`HTTP ${response.status}`);
  return response.json() as Promise<HealthTrend>;
}

export function timelineDate(item:Pick<TimelineItem,"kind"|"happened_at"|"happened_on"|"has_exact_time">,compact=false){
  const timed=item.has_exact_time??["activity_capture","action_completion"].includes(item.kind);
  if(!timed&&item.happened_on)return item.happened_on;
  const instant=new Date(item.happened_at);
  if(!Number.isFinite(instant.valueOf()))return item.happened_on??"日期未知";
  return new Intl.DateTimeFormat("zh-CN",{
    ...(compact?{}:{year:"numeric"}),month:"short",day:"numeric",
    ...(timed?{hour:"2-digit",minute:"2-digit"}:{})
  }).format(instant);
}
