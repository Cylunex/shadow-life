import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { ExecutionResult, UniversalCommandEnvelope } from "@shadow/contracts";
import {
  alipayMerchantOrder,
  alipayRefundDetail,
  inspectActivityOrder,
  mergeOrderObservations,
  normalizeMoneyImportDate,
  statementAmount,
  type StatementCandidate,
  type ExistingRefund,
  type AlipayReceipt,
  decideCapturedRefund,
} from "@shadow/kernel";

type DB = Pick<NodePgDatabase<any>, "execute">;
type Resources = ExecutionResult["resources"];
type Input = {
  subject: string;
  account: string;
  captureId: string;
  zone: string;
  receipt: AlipayReceipt;
  observation: ReturnType<typeof inspectActivityOrder>;
  created: Set<string>;
  commandId: string;
  nextId: (kind: string) => string;
  nested: (
    command: UniversalCommandEnvelope,
  ) => Promise<{ resources: Resources; actualValues: ExecutionResult["actual_values"] }>;
  deferred: Map<string, string> | undefined;
};

// The capture writer holds the subject's order lock. Keep each refund separate
// from the debit even though the wallet labels both with the same 订单号.
export async function associateAlipayRefund(db: DB, input: Input): Promise<Resources | undefined> {
  const {
    subject,
    account,
    captureId,
    receipt: r,
    observation,
    created,
    nextId,
    nested,
    commandId,
    zone,
    deferred,
  } = input;
  const date = normalizeMoneyImportDate(r.clock, zone);
  if (!date?.occurred_at) return;
  const fields = mergeOrderObservations([observation]).fields;
  const order = (
    await db.execute(sql`insert into capture_orders(id,subject_id,platform,source_account,external_id,identity_kind,fields,status)
 values(${nextId("capture_order")},${subject},'alipay',${account},${r.key},'refund',${JSON.stringify(fields)}::jsonb,'refunded')
 on conflict(subject_id,platform,source_account,external_id,identity_kind) do update set status=excluded.status
 returning id,record_id`)
  ).rows[0]!;
  const id = String(order.id);
  await db.execute(sql`insert into capture_order_sources(order_id,capture_id,fields)
 values(${id},${captureId},${JSON.stringify(observation)}::jsonb) on conflict do nothing`);
  if (deferred) {
    if (!deferred.has("refund:" + id)) deferred.set("refund:" + id, captureId);
    return;
  }
  async function dispute() {
    await db.execute(sql`update capture_orders set conflict=true where id=${id}`);
    return undefined;
  }
  const copies =
    await db.execute(sql`select a.text,a.time_zone from capture_order_sources s join activity_captures a
 on a.id=s.capture_id and a.subject_id=${subject} and a.deleted_at is null where s.order_id=${id}`);
  for (const copy of copies.rows) {
    const prior = alipayRefundDetail(String(copy.text))?.receipt;
    if (
      !prior ||
      prior.amount !== r.amount ||
      prior.original !== r.original ||
      prior.clock !== r.clock ||
      prior.merchantOrder !== r.merchantOrder ||
      copy.time_zone !== zone
    )
      return dispute();
  }
  // Only a confirmed wallet identity in the same account can select a payment.
  // A merchant number, the purchase date or the amount alone is insufficient.
  const originals = await db.execute(sql`select distinct m.id,m.record_id,m.amount::text,
     c.raw->'rows'->0->>'商家订单号' merchant_order,
     m.amount=(c.source_proposed->>'amount')::numeric and
     m.occurred_on<=${date.occurred_on}::date and (m.occurred_at is null or m.occurred_at<=${date.occurred_at}::timestamptz) valid
 from money_import_candidates c join money_entries m on m.record_id=c.linked_record_id and m.subject_id=c.subject_id
 join consumption_records cr on cr.id=m.record_id and cr.subject_id=m.subject_id and cr.state='confirmed'
 where c.subject_id=${subject} and c.platform='alipay' and c.source_account=${account}
 and c.status='confirmed' and c.identity_kind='expense' and c.external_id=${r.original}
 and m.entry_type='expense' and m.currency='CNY'`);
  if (!originals.rows.length) return;
  const original = originals.rows[0]!;
  if (originals.rows.length !== 1 || !original.valid) return dispute();
  const originalId = String(original.id);
  const evidence = await db.execute(sql`select o.conflict,o.record_id,o.fields,a.text from capture_orders o
 join capture_order_sources s on s.order_id=o.id join activity_captures a on a.id=s.capture_id and a.subject_id=o.subject_id
 where o.subject_id=${subject} and o.platform='alipay' and o.source_account=${account} and o.identity_kind<>'refund'
 and o.fields->>'transaction_id'=${r.original} and a.deleted_at is null`);
  const merchants = new Set(
    [original.merchant_order, ...evidence.rows.map((row) => alipayMerchantOrder(String(row.text)))].filter(
      Boolean,
    ),
  );
  if (
    merchants.size !== 1 ||
    !merchants.has(r.merchantOrder) ||
    evidence.rows.some((row) => row.conflict || (row.record_id && row.record_id !== original.record_id))
  )
    return dispute();
  const payment = evidence.rows[0]?.fields as Record<string, unknown> | undefined;
  const cumulative =
    payment?.refund_scope === "cumulative" &&
    payment.refund_currency === "CNY" &&
    typeof payment.refund_amount === "string"
      ? statementAmount(payment.refund_amount)
      : null;
  // Bare credits require independent CNY corroboration on the original bill.
  if (!r.explicitCurrency && cumulative === null) return;
  const existing = await db.execute<
    ExistingRefund & { money_id: string; money_revision: number; record_revision: number }
  >(sql`select m.record_id,m.amount::text,m.currency,cr.state,c.external_id,
    m.id money_id,m.revision money_revision,cr.revision record_revision,
    m.occurred_at=${date.occurred_at}::timestamptz same_time,
    m.occurred_on=${date.occurred_on}::date same_day
 from refunds f join money_entries m on m.id=f.refund_entry_id and m.subject_id=f.subject_id
 join consumption_records cr on cr.id=m.record_id and cr.subject_id=m.subject_id
 left join money_import_candidates c on c.linked_record_id=m.record_id and c.subject_id=m.subject_id
   and c.status='confirmed' and c.platform='alipay' and c.source_account=${account}
 where f.subject_id=${subject} and f.original_entry_id=${originalId} and f.link_state='linked'`);
  const decision = decideCapturedRefund(
    r,
    existing.rows,
    order.record_id as string | null,
    String(original.amount),
    cumulative,
  );
  if (decision.action === "conflict") return dispute();
  if (decision.action === "link") {
    await db.execute(
      sql`update capture_orders set record_id=${decision.recordId},conflict=false where id=${id}`,
    );
    const linked = existing.rows.find((row) => row.record_id === decision.recordId)!;
    return [
      { type: "consumption_record", id: decision.recordId, revision: linked.record_revision },
      { type: "money_entry", id: linked.money_id, revision: linked.money_revision },
    ];
  }
  const content = JSON.stringify([
    {
      交易类型: "退款",
      交易状态: "退款成功",
      交易时间: r.clock,
      金额: r.amount,
      币种: "CNY",
      交易单号: r.key,
      原交易号: r.original,
      商家订单号: r.merchantOrder,
      备注: "支付宝退款",
    },
  ]);
  const staged = await nested({
    protocol: "shadow.command",
    command_id: commandId,
    capability: "money.stage_import",
    input: {
      format: "json",
      content,
      source_name: "支付宝退款详情",
      platform: "alipay",
      source_account: account,
      time_zone: zone,
    },
  });
  const candidate = (
    await db.execute<StatementCandidate>(sql`select * from money_import_candidates
    where subject_id=${subject} and batch_id=${String(staged.actualValues.batch_id)} for update`)
  ).rows[0];
  if (
    !candidate ||
    candidate.status !== "pending" ||
    candidate.issues.length ||
    candidate.duplicate_of_record_id ||
    candidate.duplicate_of_candidate_id ||
    candidate.identity_kind !== "refund" ||
    candidate.external_id !== r.key ||
    candidate.proposed.entry_type !== "refund" ||
    candidate.proposed.occurred_at !== date.occurred_at
  )
    return dispute();
  const confirmed = await nested({
    protocol: "shadow.command",
    command_id: commandId,
    capability: "money.resolve_import_candidate",
    input: {
      candidate_id: candidate.id,
      expected_revision: candidate.revision,
      decision: "confirm",
      original_entry_id: originalId,
      remember_rule: false,
      reason: "支付宝退款成功，订单号和商家订单号均与原付款一致",
    },
  });
  await db.execute(
    sql`update capture_orders set record_id=${String(confirmed.actualValues.record_id)}, conflict=false where id=${id}`,
  );
  created.add(captureId);
  return [...staged.resources, ...confirmed.resources];
}
