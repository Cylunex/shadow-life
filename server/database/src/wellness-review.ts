import { sleepDurationSql, sleepSourcesSql } from "./sleep-duration.js";
import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { wellnessDaySchema, wellnessNutrients } from "@shadow/contracts";
import type * as schema from "./schema.js";

// Aggregate inside one SQL statement: a bounded response and one MVCC snapshot,
// even when an import or a correction commits during the read.
export async function readWellnessDays(
  database: NodePgDatabase<typeof schema>,
  subjectId: string,
  from: string,
  to: string,
  options = { health: true, consumedOnly: false },
) {
  const consumed = options.consumedOnly ? sql`and coalesce(item.consumed_fraction,1)>0` : sql``;
  const nutrientFields = wellnessNutrients.flatMap((key) => [
    sql`${key}::text`,
    sql`jsonb_build_object('known_total',round(sum(${sql.raw(`item.${key}`)} * coalesce(item.consumed_fraction,1)),6)::text,
      'known_items',count(${sql.raw(`item.${key}`)})::int,
      'estimated_items',count(*) filter(where ${sql.raw(`item.${key}`)} is not null and (item.estimate or item.provenance='estimated' or (${options.consumedOnly} and item.weight_basis='payment_derived')))::int)`,
  ]);
  const result = await database.execute<{ day_value: unknown; as_of: string }>(sql`
    with calendar as (select (${from}::date+n)::date date from generate_series(0,${to}::date-${from}::date) n),
    active_meals as (
      select id,occurred_on from meals where subject_id=${subjectId} and state='active' and occurred_on between ${from} and ${to}
    ), meal_counts as (
      select occurred_on date,count(*)::int meals from active_meals group by occurred_on
    ), nutrition as (
      select meal.occurred_on date,count(*)::int items,count(distinct meal.id)::int populated,
        jsonb_build_object(${sql.join(nutrientFields, sql`,`)}) nutrients
      from active_meals meal join intake_items item on item.meal_id=meal.id
      where item.subject_id=${subjectId} and item.effective ${consumed} group by meal.occurred_on
    ), nights as (
      select session.wake_date date,session.id,session.revision,${sql.raw(sleepDurationSql)} minutes
      from ${sql.raw(sleepSourcesSql)} where session.subject_id=${subjectId} and ${options.health}
        and session.effective and session.wake_date between ${from} and ${to}
    ), sleep as (
      select distinct on (date) date,jsonb_build_object('id',id,'revision',revision,'minutes',minutes) value
      from nights where minutes is not null order by date,minutes desc,revision desc,id
    ), weight as (
      select distinct on (occurred_on) occurred_on date,jsonb_build_object('id',id,'revision',revision,'value',value::text,'unit',unit,'kind',kind) value
      from (select occurred_on,id,revision,value,unit,'measurement' kind,occurred_at,created_at from health_measurements
        where subject_id=${subjectId} and ${options.health} and effective and not autofilled and metric='weight' and unit='kg' and occurred_on between ${from} and ${to}
        union all select occurred_on,id,revision,value,unit,'observation',occurred_at,created_at from health_observations
        where subject_id=${subjectId} and ${options.health} and effective and not autofilled and metric_key='weight' and unit='kg' and occurred_on between ${from} and ${to}) weights
      order by occurred_on,coalesce(occurred_at,created_at) desc,id desc
    ), workouts as (
      select occurred_on date,jsonb_build_object('sessions',count(*)::int,'known_duration_sessions',count(duration_minutes)::int,
        'minutes',sum(duration_minutes)::int) value from health_workout_sessions
      where subject_id=${subjectId} and ${options.health} and effective and occurred_on between ${from} and ${to} group by occurred_on
    )
    select jsonb_build_object('date',calendar.date::text,
      'meals',coalesce(meal_counts.meals,0),'empty_meals',coalesce(meal_counts.meals,0)-coalesce(nutrition.populated,0),
      'items',coalesce(nutrition.items,0),'nutrients',coalesce(nutrition.nutrients,${JSON.stringify(Object.fromEntries(wellnessNutrients.map((key) => [key, { known_total: null, known_items: 0, estimated_items: 0 }])))}::jsonb),
      'sleep',sleep.value,'weight',weight.value,'workouts',coalesce(workouts.value,jsonb_build_object('sessions',0,'known_duration_sessions',0,'minutes',null))) as day_value,
      statement_timestamp()::text as_of
    from calendar left join meal_counts using(date) left join nutrition using(date)
    left join sleep using(date) left join weight using(date) left join workouts using(date)
    order by calendar.date`);
  return {
    days: result.rows.map((row) => wellnessDaySchema.parse(row.day_value)),
    as_of: new Date(result.rows[0]!.as_of).toISOString(),
  };
}
