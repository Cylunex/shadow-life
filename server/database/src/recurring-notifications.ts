import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

type Scope = "startup" | "window" | { subjectId: string; occurrenceId: string };

// The worker creates new notices. An occurrence edit only reschedules an existing,
// untouched notice, even if the new date falls outside the worker's lookahead.
export async function syncRecurringNotifications(database: Pick<NodePgDatabase, "execute">, scope: Scope) {
  const localDay = sql`(now() at time zone plan.time_zone)::date`;
  const inWindow = sql`occurrence.effective_due_on between ${localDay}-1 and ${localDay}+7`;
  const schedule = sql`coalesce(occurrence.snoozed_until,
    (occurrence.effective_due_on + coalesce(plan.local_time,time '09:00')) at time zone plan.time_zone)`;
  // Bound the periodic scan by the indexed date before applying each plan's zone.
  // At startup also repair pending notices moved out of the window by older versions.
  const filter =
    typeof scope === "object"
      ? sql`and occurrence.id=${scope.occurrenceId} and plan.subject_id=${scope.subjectId}`
      : scope === "window"
        ? sql`and occurrence.effective_due_on between (now() at time zone 'UTC')::date-2 and (now() at time zone 'UTC')::date+8`
        : sql``;
  const due = sql`select plan.subject_id,occurrence.id,n.id as notice_id,${schedule} scheduled_at
    from recurring_occurrences occurrence join recurring_plans plan on plan.id=occurrence.plan_id
    left join notifications n on n.subject_id=plan.subject_id and n.source_type='recurring_occurrence'
      and n.source_id=occurrence.id and n.kind='due'
    where occurrence.state in ('pending','reminded','snoozed') ${filter}
      and ((n.state='pending' and n.scheduled_at is distinct from ${schedule})
        ${typeof scope === "object" ? sql`` : sql`or (n.id is null and ${inWindow})`})`;
  const reschedule = sql`update notifications n set scheduled_at=due.scheduled_at,updated_at=now()
    from due where n.id=due.notice_id and n.state='pending' and n.scheduled_at is distinct from due.scheduled_at`;
  if (typeof scope === "object") {
    await database.execute(sql`with due as (${due}) ${reschedule}`);
    return 0;
  }
  // Keep the original deterministic IDs. Count only new rows, not schedule repairs.
  const inserted = await database.execute(sql`
    with due as (${due} order by occurrence.id for share of occurrence skip locked),
      repaired as (${reschedule})
    insert into notifications(id,subject_id,source_type,source_id,kind,redacted_title,redacted_body,scheduled_at)
    select 'notification_'||left(encode(sha256(convert_to(subject_id||':recurring_occurrence:'||id||':due','UTF8')),'hex'),24),
      subject_id,'recurring_occurrence',id,'due','有一项计划即将到期','打开 Shadow Life 查看详情。',scheduled_at
    from due where notice_id is null
    on conflict(subject_id,source_type,source_id,kind) do nothing`);
  return inserted.rowCount ?? 0;
}
