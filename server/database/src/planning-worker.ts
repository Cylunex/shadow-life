import { createHash } from "node:crypto";
import type { Pool } from "pg";
import { nextRecurrenceDate, type MissingDatePolicy } from "@shadow/kernel";

type DuePlan = {
  id: string;
  next_due_on: string;
  anchor_on: string;
  recurrence_rule: string;
  missing_date_policy: MissingDatePolicy;
};

export async function materializeRecurringOccurrences(
  pool: Pool,
  today?: string,
  limit = 100,
): Promise<number> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    // An explicit cutoff is a calendar date for every plan. Live runs use each plan's local day.
    const { rows } = await client.query<DuePlan>(
      `select id, next_due_on::text, anchor_on::text, recurrence_rule, missing_date_policy
       from recurring_plans
       where active and state = 'active'
         and next_due_on <= coalesce($1::date, (now() at time zone time_zone)::date)
       order by recurring_plans.next_due_on, id
       for update skip locked limit $2`,
      [today, limit],
    );
    const batch = rows.map((plan) => ({
      plan_id: plan.id,
      occurrence_id:
        "occurrence_" +
        createHash("sha256").update(`${plan.id}:${plan.next_due_on}`).digest("hex").slice(0, 24),
      due_on: plan.next_due_on,
      next_due_on: nextRecurrenceDate({
        recurrenceRule: plan.recurrence_rule,
        currentDueOn: plan.next_due_on,
        anchorOn: plan.anchor_on,
        missingDatePolicy: plan.missing_date_policy,
      }),
    }));

    let created = 0;
    if (batch.length) {
      // A plan may be edited back to an existing occurrence. Advance it once and keep the user's state.
      const saved = await client.query(
        `with batch as (
           select * from jsonb_to_recordset($1::jsonb)
             as b(plan_id text, occurrence_id text, due_on date, next_due_on date)
         ), advanced as (
           update recurring_plans p set next_due_on = b.next_due_on, revision = p.revision + 1
           from batch b where p.id = b.plan_id
           returning b.occurrence_id, b.plan_id, b.due_on
         )
         insert into recurring_occurrences(id, plan_id, due_on, original_due_on, effective_due_on, state)
         select occurrence_id, plan_id, due_on, due_on, due_on, 'pending' from advanced
         on conflict (plan_id, due_on) do nothing`,
        [JSON.stringify(batch)],
      );
      created = saved.rowCount ?? 0;
    }
    await client.query("commit");
    return created;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}
