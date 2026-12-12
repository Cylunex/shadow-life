import assert from "node:assert/strict";
import test from "node:test";
import {pgOnly,reviewFixture} from "./review-fixture.js";
import {materializeRecurringOccurrences} from "../src/index.js";

test("weekly chart reads seven dates, picks the latest projection, keeps end-day readings and excludes private notes",pgOnly,async t=>{
  const {pool,queries,context}=await reviewFixture(t);
  const workout={id:"workout_example",session_type:"跑步",duration_minutes:20,distance_km:"3",calories_kcal:"180"};
  const weight={id:"weight_example",kind:"measurement",key:"weight",value:"55",unit:"kg"};
  const activity={steps:0,steps_reconciliation:{steps:0,selected_origin:null,policy:"nonoverlap-origin-max-v1",day_attribution:"interval_start"},
    active_minutes:null,device_summary_calories_kcal:null,workout_sum_calories_kcal:null,calories_kcal:null,calories_source:null};
  for(const [date,version] of [["2026-11-30",1],["2026-12-01",1],["2026-12-07",1],["2026-12-07",2],["2026-12-08",1]] as const){
    const result={activity:version===1?null:activity,sleep:null,workouts:[{...workout,detail:{note:"private"}}],
      facts:[weight,{...weight,key:"other"}],wellbeing:[{notes:"private"}]};
    await pool.query(`insert into health_daily_summaries(subject_id,occurred_on,algorithm_version,result,source_set_hash,updated_at)
      values($1,$2,$3,$4,$5,$6)`,[context.subjectId,date,"v"+version,result,"1".repeat(64),"2026-12-0"+version]);
  }
  const input={to:"2026-12-07"};
  const week=await queries.healthWeek(context,input);
  assert.deepEqual(week.days.map(d=>d.occurred_on),["2026-12-01","2026-12-07"]);
  assert.deepEqual(week.days[0]?.result,{activity:null,sleep:null});
  assert.deepEqual(week.days[1]?.result,{activity,sleep:null,facts:[weight],workouts:[workout]});
  assert.deepEqual((await queries.healthWeek({...context,subjectId:"subject_other"},input)).days,[]);
  await assert.rejects(queries.healthWeek({...context,effects:new Set()},input));
  await assert.rejects(queries.healthWeek(context,{to:"2026-02-29"}));
});

test("recurring suggestions respect owner, refunds, existing plans and payment channel",pgOnly,async t=>{
  const {queries,run,context}=await reviewFixture(t);
  const time_zone="Asia/Shanghai",input={period:"2026-12"};
  const read=()=>queries.recurringSuggestions(context,input);
  for(const counterparty of ["合成月刊","合成会员","不同渠道"]){
    for(const month of [10,11,12]){
      const fact={occurred_on:"2026-"+month+"-04",time_zone,currency:"CNY",amount:"30.00"};
      const receipt=await run("money.record_entry",{...fact,counterparty,entry_type:"expense",
        payment_method:counterparty==="不同渠道"&&month===11?"wechat":"alipay"});
      if(month===11&&counterparty==="合成会员")await run("money.record_refund",{...fact,amount:"1.00",original_entry_id:receipt.actual_values.money_entry_id});
    }
  }
  assert.deepEqual((await read()).items.map(i=>i.title),["合成月刊"]);
  assert.deepEqual((await queries.recurringSuggestions({...context,subjectId:"subject_other"},input)).items,[]);
  await assert.rejects(queries.recurringSuggestions({...context,effects:new Set()},input));
  await run("money.set_recurring_plan",{title:"合成月刊",cadence:"monthly",next_due_on:"2027-01-04",time_zone});
  assert.deepEqual((await read()).items,[]);
});

test("today follows effective day across month boundaries and suppresses a still-snoozed reminder",pgOnly,async t=>{
  const {pool,run,queries,context}=await reviewFixture(t);
  const time_zone="Asia/Shanghai";
  await run("money.set_recurring_plan",{title:"跨月原账单",cadence:"monthly",next_due_on:"2020-11-30",time_zone});
  await materializeRecurringOccurrences(pool,"2020-11-30");
  const occurrence=(await queries.moneyPlanning(context,"2020-11")).occurrences[0]!;
  const change=(revision:number,until:string)=>run("money.set_occurrence_state",{occurrence_id:occurrence.id,expected_revision:revision,
    state:"snoozed",effective_due_on:"2020-12-12",snoozed_until:until});
  const today=async(date:string)=>(await queries.lifeToday(context,{date,time_zone})).domains.money!;
  await change(1,"2020-12-11T19:00:00Z");
  assert.equal((await today("2020-12-11")).due_count,0);
  const item=(await today("2020-12-12")).due_items[0]!;
  assert.equal(item.effective_due_on,"2020-12-12");
  assert.equal(item.due_on,"2020-11-30");
  await change(2,"2099-12-12T02:00:00Z");
  assert.equal((await today("2020-12-12")).due_count,0);
});
