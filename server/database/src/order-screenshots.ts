import { sql, type SQL } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { projectOrderScreenshotBatch, type OrderScreenshotPart, redactOrderScreenshot } from "@shadow/kernel";
import type { orderScreenshotProgressSchema } from "@shadow/contracts";
import type { VisionCandidate } from "./vision-processor.js";

import { splitLibraryText } from "./library-text.js";

type DB = Pick<NodePgDatabase, "execute">;
type ScreenshotProgress = ReturnType<typeof orderScreenshotProgressSchema.parse>;
export const noOrderText = "该段未识别到可核对的订单字段。";

export function safeOrderSuggestion(candidate: VisionCandidate): VisionCandidate {
  const content = redactOrderScreenshot(candidate.content) || noOrderText;
  return {
    title: "订单截图识别",
    document_date: null,
    category: null,
    summary: content.slice(0, 5000).trimEnd(),
    content,
    locators: [],
  };
}

export function orderSuggestionText(suggestion: VisionCandidate): string {
  return suggestion.title + "\n" + suggestion.content;
}

export function orderSuggestionSnippets(text: string) {
  return splitLibraryText(text).map(({ text, locator }) => ({
    text,
    locator: { source: "vision_candidate", ...locator },
  }));
}

export async function readOrderScreenshotProgress(
  db: DB,
  subject: string,
  itemIds: string[],
): Promise<Map<string, ScreenshotProgress>> {
  if (!itemIds.length) return new Map();
  const rows = (
    await db.execute<{
      item_id: string;
      order_id: string;
      batch_id: string | null;
      part: number | null;
      parts: number | null;
      received_at: Date;
      recognition: ScreenshotProgress["recognition"];
      recognition_started_at: Date | null;
      recognized_at: Date | null;
    }>(sql`
    select shot.item_id,shot.order_key order_id,shot.batch_id,shot.order_part part,shot.order_parts parts,item.created_at received_at,
      coalesce(job.state,case shot.recognition_mode when 'save' then 'saved' when 'llm' then 'unavailable' else 'received' end) recognition,job.started_at recognition_started_at,
      case when job.state='completed' then job.finished_at end recognized_at
    from order_screenshot_sources shot join library_items item on item.id=shot.item_id
    left join lateral (
      select state,started_at,finished_at from library_processing_jobs
      where subject_id=shot.subject_id and item_id=shot.item_id and kind='vision'
      order by updated_at desc,id desc limit 1
    ) job on true
    where shot.subject_id=${subject} and shot.deleted_at is null and shot.item_state='active' and shot.item_id in (${sql.join(
      itemIds.map((id) => sql`${id}`),
      sql`,`,
    )})`)
  ).rows;
  return new Map(
    rows.map(({ item_id, received_at, recognition_started_at, recognized_at, ...row }) => {
      return [
        item_id,
        {
          ...row,
          received_at: new Date(received_at).toISOString(),
          recognition_started_at: recognition_started_at
            ? new Date(recognition_started_at).toISOString()
            : null,
          recognized_at: recognized_at ? new Date(recognized_at).toISOString() : null,
        },
      ];
    }),
  );
}

type Ledger = {
  record_id: string;
  occurred_on: string;
  occurred_at: string | null;
  state: "confirmed";
  payment_method: string | null;
};
type OrderLink = { orderId: string; ledger: Ledger | null; conflict: boolean };

// Resolve a whole page in one pass. A link on any active part belongs to that
// order, even when the search hit is a different part or a different day.
// Never infer a posting from merchant, amount, OCR text or capture time.
export async function readOrderLedgerLinks(db: DB, subject: string, ids: string[], by: "order" | "item") {
  const links = new Map<string, OrderLink>();
  if (!ids.length) return links;
  const keys = sql.join(
    [...new Set(ids)].map((id) => sql`${id}`),
    sql`,`,
  );
  const selected =
    by === "order"
      ? keys
      : sql`
    select order_key from order_screenshot_sources
    where subject_id=${subject} and item_id in (${keys}) and deleted_at is null and item_state='active'`;
  const { rows } = await db.execute<{
    order_key: string;
    item_ids: string[];
    ledgers: Ledger[];
  }>(sql`
    with parts as (
      select shot.order_key,shot.item_id,item.source_id
      from order_screenshot_sources shot
      join library_items item on item.subject_id=shot.subject_id and item.id=shot.item_id
      where shot.subject_id=${subject} and shot.deleted_at is null and shot.item_state='active'
        and shot.order_key in (${selected})
    ), candidates as (
      select part.order_key,p.record_id from parts part
      join purchase_source_links l on l.source_id=part.source_id
      join purchases p on p.id=l.purchase_id and p.subject_id=${subject}
      union
      select part.order_key,p.record_id from parts part
      join purchases p on p.source_id=part.source_id and p.subject_id=${subject}
      union
      select part.order_key,m.record_id from parts part
      join money_entries m on m.source_id=part.source_id and m.subject_id=${subject} and m.entry_type='expense'
      union
      select part.order_key,o.record_id from parts part
      join activity_captures a on a.subject_id=${subject} and a.source_id=part.item_id
        and a.device_id in ('screenshot_capture','screenshot_ocr') and a.deleted_at is null
      join capture_order_sources s on s.capture_id=a.id
      join capture_orders o on o.id=s.order_id and o.subject_id=a.subject_id and not o.conflict
    ), confirmed as (
      select c.order_key, jsonb_agg(jsonb_build_object('record_id',r.id,'occurred_on',r.occurred_on,
        'occurred_at',r.occurred_at,'state',r.state,'payment_method',m.payment_method)) ledgers
      from candidates c
      join consumption_records r on r.id=c.record_id and r.subject_id=${subject} and r.state='confirmed'
      join money_entries m on m.record_id=r.id and m.subject_id=r.subject_id and m.entry_type='expense'
      group by c.order_key
    )
    select part.order_key,part.item_ids,coalesce(c.ledgers,'[]'::jsonb) ledgers
    from (select order_key,array_agg(item_id) item_ids from parts group by order_key) part
    left join confirmed c using(order_key)`);
  for (const { order_key, item_ids, ledgers } of rows) {
    const link = {
      orderId: order_key,
      ledger: ledgers.length === 1 ? ledgers[0]! : null,
      conflict: ledgers.length > 1,
    };
    if (by === "order") links.set(order_key, link);
    else for (const item of item_ids) links.set(item, link);
  }
  return links;
}

export async function readOrderLinkForItem(db: DB, subject: string, itemId: unknown) {
  if (typeof itemId !== "string") return;
  return (await readOrderLedgerLinks(db, subject, [itemId], "item")).get(itemId);
}

export async function readOrderScreenshots(db: DB, subject: string, filter: SQL) {
  const batches = await db.execute<{
    id: string;
    batch_id: string | null;
    platform: string;
    source_account: string;
    parts: Array<OrderScreenshotPart & { capture_id: string | null }>;
  }>(sql`
    select shot.order_key id, shot.batch_id, coalesce(rule.platform,'generic') platform,
      coalesce(rule.source_account,'default') source_account,
      jsonb_agg(jsonb_build_object('item_id',shot.item_id,'index',shot.order_part,'count',shot.order_parts,'recognized',job.id is not null or capture.id is not null,
        'capture_id',capture.id,'content',coalesce(nullif(job.suggestion->>'content',${noOrderText}),capture.text),
        'tags',revision.tags) order by shot.captured_at,shot.item_id) parts
    from order_screenshot_sources shot
    join library_items item on item.id=shot.item_id and item.subject_id=shot.subject_id
    join library_revisions revision on revision.item_id=item.id and revision.revision=item.current_revision
    left join capture_order_rules rule on rule.subject_id=shot.subject_id and rule.app_package=shot.app_package
    left join lateral (
      select id,suggestion from library_processing_jobs
      where subject_id=shot.subject_id and item_id=shot.item_id and kind='vision' and state='completed'
      order by finished_at desc nulls last,id desc limit 1
    ) job on true
    left join lateral (
      select id,text from activity_captures
      where subject_id=shot.subject_id and source_id=shot.item_id and device_id in ('screenshot_capture','screenshot_ocr') and deleted_at is null
      order by device_id,id limit 1
    ) capture on true
    where shot.subject_id=${subject} and shot.deleted_at is null and shot.item_state='active' and ${filter}
    group by shot.order_key,shot.batch_id,rule.platform,rule.source_account
    having bool_or(job.id is not null or capture.id is not null)
    order by min(shot.captured_at) desc,shot.order_key limit 101`);
  const links = await readOrderLedgerLinks(
    db,
    subject,
    batches.rows.map((row) => row.id),
    "order",
  );
  return batches.rows.map((row) => {
    const parts = row.parts;
    parts.sort((a, b) => (a.index ?? 0) - (b.index ?? 0) || a.item_id.localeCompare(b.item_id));
    const merged = projectOrderScreenshotBatch(parts);
    const sorted = parts.filter((p) => p.recognized);
    const link = links.get(row.id);
    return {
      id: row.id,
      platform: row.platform,
      source_account: row.source_account,
      external_id: merged.fields.order_id ?? merged.fields.transaction_id ?? row.batch_id ?? row.id,
      status: merged.status,
      source_count: sorted.length,
      record_id: link?.ledger?.record_id ?? null,
      related_record_id: null as string | null,
      conflict: merged.conflict || Boolean(link?.conflict),
      fields: JSON.stringify(merged.fields),
      source_ids: sorted.flatMap((part) => (part.capture_id ? [part.capture_id] : [])),
    };
  });
}
