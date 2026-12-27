import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { trainingPreview, type TrainingPlanRow, type TransactionStore } from "@shadow/kernel";
import type { DailyAttention } from "@shadow/contracts";
import { matchingCycles, replenish } from "./use-cycle-query.js";
import { expiringCard } from "./service-cards.js";

type Options = Parameters<TransactionStore["dailyAttention"]>[1];
type Urgent = DailyAttention["urgent"][number];
export async function readDailyAttention(
  db: Pick<NodePgDatabase, "execute">,
  subject: string,
  options: Options,
) {
  const { asOf, on } = options;
  const result: DailyAttention = { on, as_of: asOf, urgent: [] };
  if (options.money) {
    const cycles = await matchingCycles(db, subject, { state: "active", usage_state: "in_use" }, asOf);
    const low = cycles.filter(replenish);
    result.supplies = low.length;
    for (const c of low) {
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: c.time_zone }).format(new Date(asOf));
      const due = c.projected_depletion_on;
      result.urgent.push({
        id: c.id,
        name: c.item_name,
        kind: c.balance_status === "depleted" ? "depleted" : "replenish_now",
        due_on: due,
        days_left: due ? (Date.parse(due) - Date.parse(today)) / 86400000 : null,
      });
    }
    const cards = await db.execute<Urgent & { total: number }>(sql`with balances as (
      select id,name,state,total_units,expires_on,(${asOf}::timestamptz at time zone time_zone)::date today,
        (select coalesce(sum(units),0) from service_card_uses where card_id=card.id and state='active') used_units
      from service_cards card where subject_id=${subject}
    ) select id,name,'card' kind,expires_on::text due_on,expires_on-today days_left,count(*) over()::int total
      from balances where ${expiringCard} order by days_left,id limit 2`);
    result.cards = cards.rows[0]?.total ?? 0;
    for (const { total, ...entry } of cards.rows) result.urgent.push(entry);
  }
  if (options.owned) {
    const items = await db.execute<Urgent & { total: number }>(sql`with deadlines as (
      select id,name,case when return_by between ${on}::date and ${on}::date+${options.returnDays}::int then return_by end r,
        case when warranty_ends_on between ${on}::date and ${on}::date+${options.warrantyDays}::int then warranty_ends_on end w
      from owned_items where subject_id=${subject} and ownership_state='owned'
    ) select id,name,case when r=least(r,w) then 'return' else 'warranty' end kind,
      least(r,w)::text due_on,least(r,w)-${on}::date days_left,count(*) over()::int total
      from deadlines where least(r,w) is not null order by days_left,id limit 2`);
    result.owned = items.rows[0]?.total ?? 0;
    for (const { total, ...entry } of items.rows) result.urgent.push(entry);
  }
  if (options.training) {
    const workouts = await db.execute<{
      plan_id: string | null;
    }>(sql`select plan_id from health_workout_sessions
      where subject_id=${subject} and effective and occurred_on=${on}::date`);
    const recorded = new Set(workouts.rows.map((row) => row.plan_id));
    const plans = await db.execute<
      Omit<TrainingPlanRow, "recorded">
    >(sql`select id,title,schedule->'days' days,
      detail->'workout_menu' menu from workout_plans where subject_id=${subject} and state='active' order by title,id`);
    result.training = trainingPreview(
      plans.rows.map((p) => ({ ...p, recorded: recorded.has(p.id) })),
      on,
      workouts.rows.length,
    );
  }
  const rank = (row: Urgent) => (row.kind === "depleted" ? -1 : (row.days_left ?? 0));
  result.urgent = result.urgent.sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id)).slice(0, 2);
  return result;
}
