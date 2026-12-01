import test from "node:test";
import assert from "node:assert/strict";
import {materializeRecurringOccurrences} from "../src/planning-worker.js";
import {pgOnly,reviewFixture} from "./review-fixture.js";

test("exact planning cards resolve each owned record without a caller-supplied month or page",pgOnly,async t=>{
  const {queries,run,context,pool}=await reviewFixture(t);
  const budget=await run("money.set_budget",{period:"2024-02",category:"通勤",currency:"CNY",amount:"120.00",if_absent:true});
  await assert.rejects(()=>run("money.set_budget",{period:"2024-02",category:"通勤",currency:"CNY",amount:"30.00",if_absent:true}),/revision/);
  const plan=await run("money.set_recurring_plan",{title:"订阅",cadence:"monthly",next_due_on:"2024-02-29",amount:"12.30",currency:"CNY",time_zone:"Asia/Tokyo"});
  const wish=await run("money.set_spending_intent",{title:"心愿",state:"planned",expected_amount:"15.20",currency:"USD"});
  const supply=await run("money.set_use_cycle",{item_name:"纸巾",started_on:"2024-01-01",state:"active",initial_quantity:"4",quantity_unit:"count"});
  await materializeRecurringOccurrences(pool,"2024-02-29");
  const occurrence=(await pool.query("select o.id from recurring_occurrences o join recurring_plans p on p.id=o.plan_id where p.subject_id=$1",[context.subjectId])).rows[0]?.id;
  const cases=[["budget",budget.resources[0]!.id],["recurring_plan",plan.resources.find(r=>r.type==="recurring_plan")!.id],
    ["recurring_occurrence",occurrence],["spending_intent",wish.resources[0]!.id],["use_cycle",supply.resources[0]!.id]] as const;
  for(const [kind,id] of cases){
    assert.ok(id,kind);
    const exact=await queries.moneyPlanningRecord(context,{kind,id});
    assert.equal(exact.kind,kind);assert.equal(exact.record.id,id);assert.ok(exact.record.revision>0);
    await assert.rejects(()=>queries.moneyPlanningRecord({...context,subjectId:"subject_other"},{kind,id}),/not found/);
    await assert.rejects(()=>queries.moneyPlanningRecord({...context,effects:new Set()},{kind,id}),/permission/i);
  }
  const b=await queries.moneyPlanningRecord(context,{kind:"budget",id:budget.resources[0]!.id});
  assert.equal(b.period,"2024-02");
  await assert.rejects(()=>queries.moneyPlanningRecord(context,{kind:"use_cycle",id:b.id}),/not found/);
});

test("old foreign entries resolve by the owner's money ID independently of the list limit",pgOnly,async t=>{
  const {queries,run,context}=await reviewFixture(t);
  const input={occurred_on:"2020-03-01",time_zone:"Asia/Tokyo",entry_type:"expense",currency:"EUR",source_scale:3,amount:"15.000",
    allocations:[{participant_label:"同行人",original_amount:"4.500",state:"unsettled"}]};
  const first=await run("money.record_foreign_entry",input);
  await run("money.record_foreign_entry",{...input,occurred_on:"2026-10-22"});
  const id=String(first.actual_values.money_entry_id);
  assert.notEqual((await queries.foreignEntries(context,{limit:1})).items[0]?.id,id);
  const exact=(await queries.foreignEntries(context,{id,limit:1})).items;
  assert.equal(exact.length,1);assert.equal(exact[0]!.id,id);assert.equal(exact[0]!.allocations[0]!.participant_label,"同行人");
  assert.deepEqual((await queries.foreignEntries({...context,subjectId:"subject_other_foreign"},{id})).items,[]);
  await assert.rejects(()=>queries.foreignEntries({...context,effects:new Set()},{id}),/permission/i);
});
