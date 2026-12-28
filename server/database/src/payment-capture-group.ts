import { paymentCaptureContextSchema } from "@shadow/contracts";
import { relatedPaymentRecord } from "@shadow/kernel";
import { readPaymentResults } from "./payment-results.js";
import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

type DB = Pick<NodePgDatabase<any>, "execute">;
type Row = Record<string, unknown>;
export async function readRelatedPaymentRecord(db: DB, subject: string, source: Row) {
  if (source.consumption_record_id || !source.payment_context) return null;
  return (await readRelatedPaymentRecords(db, subject, [String(source.id)])).get(String(source.id)) ?? null;
}

// Scope the same 15-second rule to each visible source. One batch for evidence and
// one for all winning orders, including later corrections to the ledger.
export async function readRelatedPaymentRecords(db: DB, subject: string, ids: string[]) {
  const result = new Map<string, string>();
  if (!ids.length) return result;
  const { rows } = await db.execute(sql`
 with wanted as (
 select id,device_id,app_package,text,started_at,time_zone,payment_context from activity_captures a
 where subject_id=${subject} and id in (select jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb))
 and kind='screen_text' and deleted_at is null and not assistant_excluded and payment_context is not null and not expense_identity_conflict
 and left(device_id,8)<>'restore_' and not exists(select 1 from capture_order_sources s join capture_orders o on o.id=s.order_id
 where s.capture_id=a.id and o.subject_id=a.subject_id and o.record_id is not null)
 )
 select w.*, d.details from wanted w cross join lateral (
 select jsonb_agg(p order by p.id) details from (
 select a.id,a.device_id,a.app_package,a.text,a.started_at,a.time_zone,a.expense_identity_conflict,o.id order_id,o.record_id,o.platform,o.source_account
 from capture_orders o join capture_order_sources s on s.order_id=o.id
 join activity_captures a on a.id=s.capture_id and a.subject_id=o.subject_id
 join consumption_records r on r.id=o.record_id and r.subject_id=o.subject_id and r.state='confirmed'
 where o.subject_id=${subject} and o.platform=w.payment_context->>'platform' and o.source_account=w.payment_context->>'source_account'
 and a.device_id=w.device_id and a.deleted_at is null and not a.assistant_excluded and a.time_zone=w.time_zone
 and r.occurred_on between ((w.started_at-interval '15 seconds') at time zone w.time_zone)::date and (w.started_at at time zone w.time_zone)::date
 order by a.id limit 201) p having count(*) between 1 and 200) d`);
  const winners = new Map<string, { record: string; checks: string[] }>();
  for (const row of rows) {
    const ctx = paymentCaptureContextSchema.safeParse(row.payment_context);
    if (!ctx.success) continue;
    const details = row.details as Row[];
    const common = (r: Row) => ({
      id: String(r.id),
      device_id: String(r.device_id),
      app_package: String(r.app_package),
      text: String(r.text ?? ""),
      started_at: r.started_at instanceof Date ? r.started_at.toISOString() : String(r.started_at),
      time_zone: String(r.time_zone),
    });
    const record = relatedPaymentRecord(
      { ...common(row), ...ctx.data },
      details.map((r) => ({
        ...common(r),
        platform: String(r.platform),
        source_account: String(r.source_account),
        record_id: String(r.record_id),
        conflict: Boolean(r.expense_identity_conflict),
      })),
    );
    if (!record) continue;
    const orders = new Map<string, string>();
    for (const r of details) if (r.record_id === record) orders.set(String(r.order_id), String(r.id));
    if (orders.size) winners.set(String(row.id), { record, checks: [...orders.values()] });
  }
  const payments = await readPaymentResults(db, subject, [
    ...new Set([...winners.values()].flatMap((w) => w.checks)),
  ]);
  for (const [id, { record, checks }] of winners)
    if (
      checks.every((k) => {
        const p = payments.get(k);
        return p?.outcome === "linked" && p.record_id === record;
      })
    )
      result.set(id, record);
  return result;
}
