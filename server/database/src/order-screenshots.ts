import { sql, type SQL } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { mergeOrderScreenshots, redactOrderScreenshot } from "@shadow/kernel";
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

export async function readOrderScreenshots(db: DB, subject: string, filter: SQL) {
  const batches = await db.execute<{
    id: string;
    batch_id: string | null;
    platform: string;
    source_account: string;
    parts: Array<{
      item_id: string;
      index: number | null;
      count: number | null;
      recognized: boolean;
      capture_id: string | null;
      content: string | null;
      records: string[];
    }>;
  }>(sql`
    select shot.order_key id, shot.batch_id, coalesce(rule.platform,'generic') platform,
      coalesce(rule.source_account,'default') source_account,
      jsonb_agg(jsonb_build_object('item_id',shot.item_id,'index',shot.order_part,'count',shot.order_parts,'recognized',job.id is not null or capture.id is not null,
        'capture_id',capture.id,'content',coalesce(job.suggestion->>'content',capture.text),
        'records',coalesce(linked.records,'[]'::jsonb)) order by shot.captured_at,shot.item_id) parts
    from order_screenshot_sources shot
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
    left join lateral (
      select jsonb_agg(distinct o.record_id) records from capture_order_sources source
      join capture_orders o on o.id=source.order_id and o.subject_id=shot.subject_id and not o.conflict
      join consumption_records record on record.id=o.record_id and record.subject_id=shot.subject_id and record.state='confirmed'
      where source.capture_id=capture.id
    ) linked on true
    where shot.subject_id=${subject} and shot.deleted_at is null and shot.item_state='active' and ${filter}
    group by shot.order_key,shot.batch_id,rule.platform,rule.source_account
    having bool_or(job.id is not null or capture.id is not null)
    order by min(shot.captured_at) desc,shot.order_key limit 101`);
  return batches.rows.map((row) => {
    const parts = row.parts;
    const counts = new Set(parts.map((part) => part.count).filter((count) => count !== null));
    const indexes = new Set(parts.map((part) => part.index));
    const expected = counts.size === 1 ? [...counts][0]! : null;
    const recognized = parts.filter((part) => part.recognized);
    const safeToAlign =
      expected !== null &&
      indexes.size === parts.length &&
      parts.every((part) => part.index !== null && part.count === expected);
    const complete = safeToAlign && expected === parts.length && recognized.length === expected;
    // Repeated OCR jobs update the same original. Conflicting page numbers can
    // still be inspected without treating their product sequences as adjacent.
    const sorted = recognized.sort(
      (a, b) => (a.index ?? 0) - (b.index ?? 0) || a.item_id.localeCompare(b.item_id),
    );
    const merged = mergeOrderScreenshots(
      sorted.map((part, index) => ({
        index: safeToAlign ? (part.index ?? (index + 1) * 2) : (index + 1) * 2,
        text: part.content ?? "",
      })),
      complete,
    );
    const records = new Set(parts.flatMap((part) => part.records));
    return {
      id: row.id,
      platform: row.platform,
      source_account: row.source_account,
      external_id: merged.fields.order_id ?? merged.fields.transaction_id ?? row.batch_id ?? row.id,
      status: merged.status,
      source_count: recognized.length,
      record_id: records.size === 1 ? [...records][0]! : null,
      related_record_id: null as string | null,
      conflict: merged.conflict || counts.size > 1 || records.size > 1,
      fields: JSON.stringify(merged.fields),
      source_ids: sorted.flatMap((part) => (part.capture_id ? [part.capture_id] : [])),
    };
  });
}
