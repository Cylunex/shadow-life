import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { syncRecurringNotifications } from "./recurring-notifications.js";
import { sql } from "drizzle-orm";
import { cycleFields, cycleStatuses, replenish } from "./use-cycle-query.js";
import { createHash } from "node:crypto";
import type { Pool } from "pg";
import type { UseCycleRaw } from "@shadow/kernel";

function notificationId(subjectId: string, sourceType: string, sourceId: string, kind: string): string {
  return `notification_${createHash("sha256").update(`${subjectId}:${sourceType}:${sourceId}:${kind}`).digest("hex").slice(0, 24)}`;
}

export async function materializeNotifications(
  pool: Pool,
  scope: "startup" | "window" = "window",
): Promise<number> {
  const db = drizzle(pool);
  const recurring = await syncRecurringNotifications(db, scope);
  // Skip known failures on each worker tick, preserving any user action on their notices.
  // Lock only eligible jobs so a concurrent retry cannot be overtaken by a stale insert.
  const failed = await pool.query(`
    with missing as (
      select j.subject_id, j.id, j.updated_at
      from library_processing_jobs j
      where j.state='failed' and j.updated_at >= now() - interval '7 days'
        and not exists (
          select 1 from notifications n where n.subject_id=j.subject_id
            and n.source_type='library_processing_job' and n.source_id=j.id and n.kind='processing_failed'
        )
      order by j.id for share of j skip locked
    )
    insert into notifications(id,subject_id,source_type,source_id,kind,redacted_title,redacted_body,scheduled_at)
    select 'notification_' || left(encode(sha256(convert_to(subject_id || ':library_processing_job:' || id ||
      ':processing_failed', 'UTF8')), 'hex'), 24),
      subject_id, 'library_processing_job', id, 'processing_failed',
      '资料处理需要留意', '打开 Shadow Life 查看失败状态并决定是否重试。', updated_at
    from missing
    on conflict(subject_id,source_type,source_id,kind) do nothing`);
  return recurring + (failed.rowCount ?? 0) + (await syncReplenishment(pool, db));
}

// Keep the inbox in sync after corrections without overriding snoozes or explicit dismissals.
async function syncReplenishment(pool: Pool, db: NodePgDatabase) {
  const { rows } = await db.execute<{ subject_id: string; value: UseCycleRaw }>(sql`
    select cycle.subject_id,${cycleFields} value from use_cycles cycle
    where cycle.state='active' and cycle.reminder_enabled and cycle.usage_state='in_use'`);
  if (!rows.length) return 0;
  const statuses = await cycleStatuses(
    db,
    rows.map((r) => r.value),
    new Date().toISOString(),
  );
  const decisions = statuses.map((c, i) => ({
    id: c.id,
    revision: c.revision,
    due: replenish(c),
    notice: notificationId(rows[i]!.subject_id, "use_cycle", c.id, "replenishment"),
  }));
  const {
    rows: [result],
  } = await pool.query<{ created: number }>(
    `
    with checked as (
      select c.subject_id,c.id,d.due,d.notice from use_cycles c
      join jsonb_to_recordset($1::jsonb) d(id text,revision int,due boolean,notice text)
        on c.id=d.id and c.revision=d.revision
      where c.state='active' and c.reminder_enabled and c.usage_state='in_use'
      order by c.id for share of c
    ), withdrawn as (
      update notifications n set state='dismissed',resolved_by_source=true,snoozed_until=null,updated_at=now()
      from checked c where not c.due and n.subject_id=c.subject_id and n.source_type='use_cycle'
        and n.source_id=c.id and n.kind='replenishment' and n.state in ('pending','snoozed')
    ), raised as (
      insert into notifications(id,subject_id,source_type,source_id,kind,redacted_title,redacted_body,scheduled_at)
      select notice,subject_id,'use_cycle',id,'replenishment','消耗品需要补货','打开 Shadow Life 查看确认后的剩余量。',now()
      from checked where due
      on conflict(subject_id,source_type,source_id,kind) do update
        set state='pending',resolved_by_source=false,scheduled_at=now(),updated_at=now()
        where notifications.resolved_by_source
      returning subject_id,id
    ), unread as (
      update notification_read_states r set state='unread',revision=r.revision+1,updated_at=now()
      from raised where r.subject_id=raised.subject_id and r.notification_id=raised.id and r.state='read'
    )
    select count(*)::int created from raised`,
    [JSON.stringify(decisions)],
  );
  return result!.created;
}
