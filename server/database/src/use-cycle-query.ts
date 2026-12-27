import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { UseCyclesInput, UseCycleStatus } from "@shadow/contracts";
import { buildUseCycleStatus, type UseCycleIntakeRaw, type UseCycleRaw } from "@shadow/kernel";
import { rowsBy } from "./postgres-values.js";

type Database = Pick<NodePgDatabase, "execute">;
export const cycleFields = sql`jsonb_build_object('id',cycle.id,
  'purchase_record_id',cycle.purchase_record_id,'purchase_item_id',cycle.purchase_item_id,'item_name',cycle.item_name,'started_on',cycle.started_on::text,'ended_on',cycle.ended_on::text,'state',cycle.state,'revision',cycle.revision,'initial_quantity',cycle.initial_quantity::text,'quantity_unit',cycle.quantity_unit,'expected_daily_usage',cycle.expected_daily_usage::text,'replenish_threshold',cycle.replenish_threshold::text,'replenish_lead_days',cycle.replenish_lead_days,'time_zone',cycle.time_zone,'match_mode',cycle.match_mode,'match_value',cycle.match_value,'reminder_enabled',cycle.reminder_enabled,'usage_state',cycle.usage_state,'quantity_label',cycle.quantity_label,'note',cycle.note,'manual_consumed_quantity',(select coalesce(sum(quantity),0)::text from consumable_uses where cycle_id=cycle.id and state='active'))`;
export const cycleDetails = sql`jsonb_build_object(
  'uses',coalesce((select jsonb_agg(
    jsonb_build_object('id',u.id,'occurred_on',u.occurred_on::text,'quantity',u.quantity::text,
      'state',u.state,'note',u.note,'revision',u.revision)
    ||jsonb_strip_nulls(jsonb_build_object('intake_item_id',u.intake_item_id,'stock_lot_id',u.stock_lot_id,'stock_revision',lot.revision))
    order by u.occurred_on desc,u.id desc)
    from (select * from consumable_uses where cycle_id=cycle.id order by occurred_on desc,id desc limit 50) u
    left join food_stock_lots lot on lot.id=u.stock_lot_id and lot.subject_id=u.subject_id),'[]'::jsonb),
  'uses_truncated',exists(select 1 from consumable_uses where cycle_id=cycle.id offset 50))`;

export async function cycleStatuses(database: Database, cycles: UseCycleRaw[], asOf: string) {
  const cycleIds = cycles
    .filter((c) => c.usage_state === "in_use" && c.match_mode !== "none")
    .map((c) => c.id);
  let intakeRows: Array<UseCycleIntakeRaw & { cycle_id: string }> = [];
  if (cycleIds.length) {
    const candidates = await database.execute<UseCycleIntakeRaw & { cycle_id: string }>(
      sql`select cycle.id cycle_id,item.id,item.name,item.food_ref_id,item.quantity::text,item.unit,item.amount_g::text,item.consumed_fraction::text from use_cycles cycle join meals meal on meal.subject_id=cycle.subject_id and meal.state='active' join intake_items item on item.meal_id=meal.id and item.subject_id=cycle.subject_id and item.effective where not exists(select 1 from consumable_uses assigned where assigned.intake_item_id=item.id and assigned.state='active') and cycle.id in (select jsonb_array_elements_text(${JSON.stringify(cycleIds)}::jsonb)) and cycle.usage_state='in_use' and ((cycle.match_mode='exact_name' and lower(btrim(regexp_replace(normalize(item.name,NFKC),'[[:space:]]+',' ','g')))=lower(btrim(regexp_replace(normalize(cycle.match_value,NFKC),'[[:space:]]+',' ','g')))) or (cycle.match_mode='food_ref' and item.food_ref_id=cycle.match_value)) and (case when meal.occurred_at is null then meal.occurred_on else (meal.occurred_at at time zone cycle.time_zone)::date end)>=cycle.started_on and (case when meal.occurred_at is null then meal.occurred_on else (meal.occurred_at at time zone cycle.time_zone)::date end)<=coalesce(cycle.ended_on,(${asOf}::timestamptz at time zone cycle.time_zone)::date) order by cycle.id,item.id`,
    );
    intakeRows = candidates.rows;
  }
  const byCycle = rowsBy(intakeRows, (item) => item.cycle_id);
  return cycles.map((cycle) => buildUseCycleStatus(cycle, byCycle.get(cycle.id) ?? [], asOf));
}

export function replenish(c: UseCycleStatus) {
  return c.balance_status === "replenish_now" || c.balance_status === "depleted";
}

// Filter the derived balance before paging. Fetch the expensive use history only for visible rows.
export async function matchingCycles(db: Database, subject: string, input: UseCyclesInput, asOf: string) {
  const { q, state, usage_state } = input;
  const rows = await db.execute<{ value: UseCycleRaw }>(sql`select ${cycleFields} value from use_cycles cycle
    where cycle.subject_id=${subject}
      ${state && state !== "all" ? sql`and cycle.state=${state}` : sql``}
      ${usage_state ? sql`and cycle.usage_state=${usage_state}` : sql``}
      ${q ? sql`and (strpos(lower(cycle.item_name),lower(${q}))>0 or strpos(lower(cycle.note),lower(${q}))>0)` : sql``}
    order by cycle.started_on desc,cycle.id`);
  return cycleStatuses(
    db,
    rows.rows.map((r) => r.value),
    asOf,
  );
}

export async function readUseCycles(db: Database, subject: string, input: UseCyclesInput) {
  const asOf = new Date().toISOString(),
    { offset = 0, limit = 30, balance_status: balance } = input;
  const cycles = await matchingCycles(db, subject, input, asOf);
  const filtered = cycles.filter(
    (c) => !balance || (balance === "replenish" ? replenish(c) : c.balance_status === balance),
  );
  const page = filtered.slice(offset, offset + limit);
  if (page.length) {
    const details = await db.execute<{
      id: string;
      value: Pick<UseCycleStatus, "uses" | "uses_truncated">;
    }>(sql`
      select cycle.id,${cycleDetails} value from use_cycles cycle where cycle.subject_id=${subject}
      and cycle.id in (${sql.join(
        page.map((c) => sql`${c.id}`),
        sql`,`,
      )})`);
    const byId = new Map(details.rows.map((r) => [r.id, r.value]));
    for (const c of page) Object.assign(c, byId.get(c.id));
  }
  return {
    items: page,
    as_of: asOf,
    replenish_count: cycles.filter(replenish).length,
    total: filtered.length,
    next_offset: offset + limit < filtered.length ? offset + limit : null,
  };
}
