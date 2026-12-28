import type { CaptureMomentsInput } from "@shadow/contracts";
import {
  captureMoments,
  momentLabel,
  conflict,
  permissionDenied,
  type MomentFact,
  type RequestContext,
} from "@shadow/kernel";
import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { readOrderLedgerLinks } from "./order-screenshots.js";
import { readRelatedPaymentRecords } from "./payment-capture-group.js";
import { readPaymentResults } from "./payment-results.js";
type DB = Pick<NodePgDatabase<any>, "execute">;

// Only transfer short search excerpts from Postgres. Group before applying filters
// and pagination so a hit on an interior page keeps both its neighbours.
export async function readCaptureMoments(db: DB, ctx: RequestContext, input: CaptureMomentsInput) {
  const subject = ctx.subjectId,
    money = ctx.effects.has("money.entry.read");
  if (!money && (input.record_id || input.focus === "payment")) throw permissionDenied("money.entry.read");
  const zone = input.time_zone;
  const q = input.q.replaceAll("\0", "").trim();
  const { rows } = await db.execute(sql`
 with bounds as (select ${input.from_on}::date::timestamp at time zone ${zone} lo,
 ${input.to_on_exclusive}::date::timestamp at time zone ${zone} hi)
 select a.id,a.device_id,a.screen_session,a.app_package,a.kind,a.started_at,
 to_char(greatest(a.started_at,b.lo) at time zone ${zone},'YYYY-MM-DD HH24:MI') local_stamp,
 case when a.ended_at>a.started_at then to_char((least(a.ended_at,b.hi)-interval '1 microsecond') at time zone ${zone},'YYYY-MM-DD') end end_day,
 a.library_item_id, o.order_id, o.ambiguous,
 ${money} and a.payment_context is not null automatic,
 ${money} and (a.expense_requested is true or a.expense_identity_conflict) intent,
 coalesce(a.text ~ '(订单号|交易单号|订单编号|交易号)',false) numbered,
 (regexp_match(a.text,'(退款成功|退款处理中|退款到账|退款完成|售后申请已提交|退款申请已提交|退货审核中|商家已同意退货)'))[1] after_sale,
 ${q}='' or hit.pos>0 or strpos(lower(coalesce(a.app_package,'')),lower(${q}))>0 matched,
 hit.pos match_position
 from activity_captures a cross join bounds b
 cross join lateral (select ${q ? sql`strpos(lower(a.title||' '||coalesce(a.text,'')),lower(${q}))` : sql`1`} pos) hit
 left join lateral (select min(s.order_id) order_id,count(*)>1 ambiguous from capture_order_sources s
 join capture_orders ord on ord.id=s.order_id and ord.subject_id=a.subject_id where s.capture_id=a.id) o
 on a.kind='screen_text'
 where a.subject_id=${subject} and a.deleted_at is null and not a.assistant_excluded
 and a.started_at>=b.lo-interval '24 hours' and a.started_at<b.hi
 and (a.started_at>=b.lo or a.ended_at>b.lo)
 order by a.started_at,a.id limit 50001`);
  if (rows.length > 50000) throw conflict("片段超过五万份材料，请缩小日期范围。");
  const links = await readOrderLedgerLinks(
    db,
    subject,
    rows.flatMap((r) => (r.library_item_id ? [String(r.library_item_id)] : [])),
    "item",
  );
  const linked = money
    ? await readPaymentResults(
        db,
        subject,
        rows.filter((r) => r.order_id && !r.ambiguous).map((r) => String(r.id)),
      )
    : undefined;
  const related = new Map<string, string>();
  const loose = money ? rows.filter((r) => r.automatic && !r.order_id).map((r) => String(r.id)) : [];
  for (let i = 0; i < loose.length; i += 100) {
    for (const [id, record] of await readRelatedPaymentRecords(db, subject, loose.slice(i, i + 100)))
      related.set(id, record);
  }
  const facts = rows.map((r): MomentFact => {
    const id = String(r.id),
      stamp = String(r.local_stamp),
      shot = links.get(String(r.library_item_id));
    const payment = linked?.get(id);
    const invalid = money && Boolean(shot?.conflict || r.ambiguous || payment?.outcome === "conflict");
    const record_id =
      !money || invalid
        ? null
        : shot
          ? (shot.ledger?.record_id ?? null)
          : payment?.outcome === "linked"
            ? payment.record_id
            : null;
    const at = new Date(
      String(r.started_at instanceof Date ? r.started_at.toISOString() : r.started_at),
    ).toISOString();
    return {
      id,
      device: String(r.device_id),
      session: r.screen_session as string | null,
      kind: r.kind as MomentFact["kind"],
      at,
      app_package: r.app_package as string | null,
      localDay: stamp.slice(0, 10),
      ...(r.end_day ? { endDay: String(r.end_day) } : {}),
      bucket: stamp.slice(0, -1),
      matched: Boolean(r.matched),
      label: "",
      automatic: Boolean(r.automatic),
      numbered: Boolean(r.numbered),
      after_sale: Boolean(r.after_sale),
      after_sale_stage: !r.after_sale
        ? null
        : String(r.after_sale).includes("提交")
          ? "submitted"
          : r.after_sale === "商家已同意退货"
            ? "return_approved"
            : /处理中|审核中/u.test(String(r.after_sale))
              ? "processing"
              : "refund_reported",
      conflict: invalid,
      payment: Boolean(record_id || r.automatic || r.intent || invalid),
      order_id: shot?.orderId ?? (r.ambiguous ? null : (r.order_id as string | null)),
      record_id,
      related_record_id: invalid || record_id ? null : (related.get(id) ?? null),
    };
  });
  // First page and expansion both return at most 150 excerpts. Keep the other
  // documents in Postgres, even when searching an entire month.
  const result = captureMoments(facts, input);
  const visible = new Map(result.items.flatMap((g) => g.sources.map((s) => [s.id, s] as const)));
  if (visible.size) {
    const wanted = rows
      .filter((r) => visible.has(String(r.id)))
      .map((r) => ({ id: r.id, pos: r.match_position }));
    const excerpts = await db.execute(sql`
      select a.id,substring(a.title||' '||coalesce(a.text,'') from greatest(1,w.pos-32) for 165) label
      from jsonb_to_recordset(${JSON.stringify(wanted)}::jsonb) as w(id text,pos integer)
      join activity_captures a on a.id=w.id and a.subject_id=${subject}
      where a.deleted_at is null and not a.assistant_excluded`);
    if (excerpts.rows.length !== visible.size) throw conflict("来源已变化，请重新查询");
    for (const r of excerpts.rows) visible.get(String(r.id))!.label = momentLabel(String(r.label));
  }
  return result;
}
