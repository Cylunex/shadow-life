import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { paymentCaptureContextSchema, paymentResultsSchema, type PaymentResult } from "@shadow/contracts";
import {
  alipayRefundDetail,
  capturedPaymentPlatform,
  describePayment,
  describeRefund,
  inspectActivityOrder,
  mergeOrderObservations,
  screenOrderParserVersion,
  type RequestContext,
} from "@shadow/kernel";
type DB = Pick<NodePgDatabase<any>, "execute">;

// Old snapshots are only reinterpreted in memory. Without a visible original we keep the snapshot.
export const orderObservations = sql`jsonb_agg(case when a.text<>'' and s.fields->>'parser_version' is distinct from ${screenOrderParserVersion}
 then jsonb_build_object('original',a.text,'platform',o.platform,'payment_context',a.payment_context)
 else s.fields end order by a.started_at,a.id)`;
export function mergeCapturedOrder(observations: unknown) {
  type Observation =
    | ReturnType<typeof inspectActivityOrder>
    | { original: string; platform: string; payment_context: unknown };
  return mergeOrderObservations(
    (observations as Observation[]).map((o) =>
      "original" in o
        ? inspectActivityOrder(
            o.original,
            o.platform,
            paymentCaptureContextSchema.safeParse(o.payment_context).success,
          )
        : o,
    ),
  );
}

// Resolve one current projection per visible source. Group once per order, including
// other days, so revisiting the first frame after a later correction stays accurate.
export async function readPaymentResults(
  db: DB,
  subject: string,
  ids: string[],
  created = new Set<string>(),
) {
  const results = new Map<string, PaymentResult>();
  if (!ids.length) return results;
  const rows = await db.execute(sql`
  with selected as (
   select a.id,a.source_id,a.app_package,a.text,a.payment_context,a.expense_requested,a.device_id,
          -- A linked ledger may have been corrected since the last capture.
          -- Keep unresolved import holds, recheck linked bills against live evidence.
          o.id order_id,o.platform,o.record_id,a.time_zone,(((o.record_id is null or o.identity_kind='refund') and o.conflict) or a.expense_identity_conflict) conflict
   from activity_captures a
   left join capture_order_sources s on s.capture_id=a.id
   left join capture_orders o on o.id=s.order_id and o.subject_id=a.subject_id
   where a.id in (${sql.join(
     ids.map((id) => sql`${id}`),
     sql`,`,
   )}) and a.subject_id=${subject}
    and a.deleted_at is null and a.kind='screen_text'
    and (o.id is not null or a.expense_requested is not null or a.payment_context is not null)
  ), evidence as (
   select o.id,${orderObservations} observations,bool_or(a.expense_requested) intent
   from capture_orders o join capture_order_sources s on s.order_id=o.id
   join activity_captures a on a.id=s.capture_id and a.subject_id=o.subject_id and a.deleted_at is null
   where o.subject_id=${subject} and o.id in (select order_id from selected) group by o.id
  )
  select p.*,e.observations,e.intent,r.revision,m.entry_type,m.category,m.payment_method,m.currency,
    original.record_id original_record_id,to_char(m.occurred_at at time zone p.time_zone,'YYYY-MM-DD HH24:MI:SS') ledger_clock,
    case when m.amount=round(m.amount,2) then round(m.amount,2)::text else m.amount::text end ledger_amount
  from selected p left join evidence e on e.id=p.order_id
  left join consumption_records r on r.id=p.record_id and r.subject_id=${subject} and r.state='confirmed'
  left join money_entries m on m.record_id=r.id and m.subject_id=r.subject_id
  left join refunds f on f.refund_entry_id=m.id and f.subject_id=m.subject_id and f.link_state='linked'
  left join money_entries original on original.id=f.original_entry_id and original.subject_id=m.subject_id and original.entry_type='expense'
  order by p.id,p.order_id`);
  const orders = new Map<string, ReturnType<typeof mergeCapturedOrder>>();
  for (const row of rows.rows) {
    const capture_id = String(row.id),
      ctx = paymentCaptureContextSchema.safeParse(row.payment_context);
    const platform = String(
      row.platform ?? ctx.data?.platform ?? capturedPaymentPlatform(String(row.app_package)) ?? "generic",
    );
    const own = inspectActivityOrder(String(row.text ?? ""), platform, ctx.success);
    const key = String(row.order_id ?? capture_id);
    const order =
      orders.get(key) ??
      (row.observations ? mergeCapturedOrder(row.observations) : mergeOrderObservations([own]));
    orders.set(key, order);
    const ledger = row.ledger_amount
      ? {
          id: String(row.record_id),
          revision: Number(row.revision),
          amount: String(row.ledger_amount),
          entry_type: String(row.entry_type),
          currency: String(row.currency),
          category: row.category as string | null,
          payment_method: row.payment_method as string | null,
        }
      : null;
    const refund = platform === "alipay" && alipayRefundDetail(String(row.text));
    if (refund) {
      results.set(
        capture_id,
        describeRefund({ source_id: String(row.source_id), capture_id, platform }, refund, ledger, {
          conflict: !!row.conflict || order.conflict,
          hasRecord: !!row.record_id,
          originalId: row.original_record_id as string | null,
          clock: row.ledger_clock as string | null,
          issued: created.has(capture_id),
          requested: Boolean(row.expense_requested),
        }),
      );
      continue;
    }
    results.set(
      capture_id,
      describePayment(
        { source_id: String(row.source_id), capture_id, platform },
        { ...order, conflict: order.conflict || Boolean(row.conflict) },
        ledger,
        {
          created: created.has(capture_id),
          missingRecord: Boolean(row.record_id) && !ledger,
          sourceAmount: own.paid_amount,
          requested:
            Boolean(row.expense_requested ?? row.intent ?? ctx.success) &&
            !String(row.device_id).startsWith("restore_"),
        },
      ),
    );
  }
  return results;
}

export async function paymentReceipt(
  db: DB,
  subject: string,
  context: RequestContext | undefined,
  ids: string[],
  created: Set<string>,
) {
  if (!context?.effects.has("money.entry.read") || !context.effects.has("library.item.read")) return {};
  const results = await readPaymentResults(db, subject, ids, created);
  if (!results.size) return {};
  return {
    payment_results: JSON.stringify(paymentResultsSchema.parse(ids.flatMap((id) => results.get(id) ?? []))),
  };
}
