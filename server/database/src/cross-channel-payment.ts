import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { bankMailCard, conflict, isBankMail, matchBankPayment, walletCard } from "@shadow/kernel";

type DB = Pick<NodePgDatabase<any>, "execute">;
type Payment = { amount: string; occurred_at: string };

export async function lockCaptureOrders(db: DB, subject: string) {
  await db.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`${subject}:capture-orders`},13))`);
}

function sameExpense(subject: string, payment: Payment) {
  return sql`m.subject_id=${subject} and r.subject_id=m.subject_id and r.state='confirmed'
    and m.entry_type='expense' and m.currency='CNY' and m.amount=${payment.amount}::numeric
    and m.occurred_at=${payment.occurred_at}::timestamptz`;
}

// The mail importer normally finds existing records before sending a command.
// Share the capture lock and recheck here in case a capture won that race.
export async function guardBankMail(db: DB, subject: string, payment: Payment, card: string | undefined) {
  await lockCaptureOrders(db, subject);
  const orders = await db.execute<{ texts: string[] }>(sql`
    select array(select a.text from capture_order_sources s join activity_captures a on a.id=s.capture_id
      where s.order_id=o.id and a.subject_id=o.subject_id and a.deleted_at is null and a.text is not null) texts
    from money_entries m join consumption_records r on r.id=m.record_id
    join capture_orders o on o.record_id=r.id and o.subject_id=r.subject_id
    where ${sameExpense(subject, payment)} and o.platform in ('alipay','wechat')`);
  for (const order of orders.rows) {
    const captured = walletCard(order.texts);
    if (!card || !captured || captured === card) throw conflict("已有同一时刻同额的采集付款，请核对原记录。");
  }
}

export async function findBankPayment(
  db: DB,
  subject: string,
  payment: Payment,
  clock: string,
  texts: string[],
) {
  const matches = await db.execute<{
    record_id: string;
    kind: string;
    external_id: string | null;
    original_text: string | null;
    note: string | null;
    claimed: boolean;
  }>(sql`
    select m.record_id,s.kind,s.external_id,s.original_text,m.note,
      exists(select 1 from capture_orders o where o.subject_id=m.subject_id and o.record_id=m.record_id) claimed
    from money_entries m join consumption_records r on r.id=m.record_id
    join sources s on s.id=m.source_id and s.subject_id=m.subject_id
    where ${sameExpense(subject, payment)} and s.kind='import'
    order by r.id for update of r,m`);
  return matchBankPayment(
    clock,
    walletCard(texts),
    matches.rows.filter(isBankMail).map((row) => ({
      record_id: row.record_id,
      card: bankMailCard(row.original_text, row.note),
      claimed: row.claimed,
    })),
  );
}
