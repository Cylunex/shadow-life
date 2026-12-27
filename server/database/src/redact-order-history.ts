import type { PoolClient } from "pg";
import {
  inspectLibraryOrder,
  orderScreenshotSegment,
  readQualifiedOrderPayment,
  redactOrderScreenshot,
  sha256Fingerprinter,
} from "@shadow/kernel";
import { noOrderText, safeOrderSuggestion } from "./order-screenshots.js";

export async function redactOrderScreenshotHistory(client: PoolClient) {
  let after = "";
  while (true) {
    const page = await client.query<{ item_id: string; subject_id: string; title: string }>(
      "select item_id,subject_id,title from order_screenshot_sources where item_id>$1 order by item_id limit 100",
      [after],
    );
    if (!page.rows.length) return;
    for (const { item_id, subject_id, title } of page.rows) {
      const part = orderScreenshotSegment(title);
      if (part)
        await client.query(
          "update capture_screenshot_sources set order_part=$2,order_parts=$3 where item_id=$1",
          [item_id, part.index, part.count],
        );
      const jobs = await client.query<{
        id: string;
        suggestion: Parameters<typeof safeOrderSuggestion>[0] | null;
      }>("select id,suggestion from library_processing_jobs where item_id=$1 and subject_id=$2", [
        item_id,
        subject_id,
      ]);
      for (const { id, suggestion } of jobs.rows) {
        const safe = suggestion ? safeOrderSuggestion(suggestion) : null;
        await client.query(
          "update library_processing_jobs set suggestion=$2,last_error=case when last_error is not null then '订单截图识别失败，可重试。' end where id=$1",
          [id, safe ? JSON.stringify(safe) : null],
        );
        await client.query("delete from library_snippets where job_id=$1 and subject_id=$2", [
          id,
          subject_id,
        ]);
        const revisions = await client.query<{ revision: number; url: string | null; tags: string[] }>(
          "update library_revisions set text=$2,document_date=null,category=null where item_id=$1 and source_processing_job_id=$3 returning revision,url,tags",
          [item_id, safe?.summary ?? noOrderText, id],
        );
        for (const revision of revisions.rows) {
          const hash = sha256Fingerprinter.fingerprint({
            title,
            text: safe?.summary ?? noOrderText,
            url: revision.url,
            tags: revision.tags,
            documentDate: null,
            category: null,
          });
          await client.query(
            "update library_proofs set content_hash=$3 where item_id=$1 and revision=$2 and subject_id=$4",
            [item_id, revision.revision, hash, subject_id],
          );
        }
      }
      const captures = await client.query<{ id: string; text: string | null }>(
        "select id,text from activity_captures where subject_id=$1 and source_id=$2 and device_id in ('screenshot_capture','screenshot_ocr')",
        [subject_id, item_id],
      );
      for (const capture of captures.rows) {
        const text = redactOrderScreenshot(capture.text ?? "") || noOrderText;
        await client.query("update activity_captures set title=$2,text=$3 where id=$1", [
          capture.id,
          title,
          text,
        ]);
        // Old, unlinked candidates are superseded by the read-only batch projection.
        const old = await client.query<{ order_id: string }>(
          "delete from capture_order_sources s using capture_orders o where s.capture_id=$1 and s.order_id=o.id and o.record_id is null returning s.order_id",
          [capture.id],
        );
        await client.query("update capture_order_sources set fields=$2 where capture_id=$1", [
          capture.id,
          JSON.stringify(inspectLibraryOrder(text)),
        ]);
        for (const { order_id } of old.rows)
          await client.query(
            "delete from capture_orders o where o.id=$1 and o.record_id is null and not exists(select 1 from capture_order_sources where order_id=o.id)",
            [order_id],
          );
      }
    }
    after = page.rows.at(-1)!.item_id;
  }
}

export async function recoverQualifiedOrderPayments(client: PoolClient) {
  let after = "";
  while (true) {
    const page = await client.query<{
      id: string;
      item_id: string;
      subject_id: string;
      title: string;
      bytes: Buffer;
      suggestion: Parameters<typeof safeOrderSuggestion>[0];
    }>(
      `
      select job.id,job.item_id,job.subject_id,shot.title,blob.bytes,job.suggestion
      from library_processing_jobs job
      join order_screenshot_sources shot on shot.subject_id=job.subject_id and shot.item_id=job.item_id
      join asset_versions version on version.id=job.derived_asset_version_id
      join assets asset on asset.id=version.asset_id and asset.subject_id=job.subject_id and asset.media_type='text/plain'
      join asset_blobs blob on blob.asset_version_id=version.id
      where job.id>$1 and job.kind='vision' and job.state='completed' and not job.order_text_redacted
        and job.suggestion is not null and position(convert_to('整单实付','UTF8') in blob.bytes)>0
      order by job.id limit 100`,
      [after],
    );
    if (!page.rows.length) return;
    for (const { id, item_id, subject_id, title, bytes, suggestion } of page.rows) {
      const before = inspectLibraryOrder(suggestion.content);
      if (
        before.paid_amount !== null ||
        before.issues.some((issue) => issue.includes("多个不同值") && issue.startsWith("实付"))
      )
        continue;
      const amount = readQualifiedOrderPayment(bytes.toString("utf8"));
      if (!amount) continue;
      const safe = safeOrderSuggestion({
        ...suggestion,
        content: suggestion.content + "\n### 价格明细与合计\n整单实付：" + amount,
      });
      if (inspectLibraryOrder(safe.content).paid_amount !== amount) continue;
      await client.query("update library_processing_jobs set suggestion=$2 where id=$1", [
        id,
        JSON.stringify(safe),
      ]);
      const revisions = await client.query<{ revision: number; url: string | null; tags: string[] }>(
        "update library_revisions set text=$2 where item_id=$1 and source_processing_job_id=$3 returning revision,url,tags",
        [item_id, safe.summary, id],
      );
      for (const revision of revisions.rows) {
        const hash = sha256Fingerprinter.fingerprint({
          title,
          text: safe.summary,
          url: revision.url,
          tags: revision.tags,
          documentDate: null,
          category: null,
        });
        await client.query(
          "update library_proofs set content_hash=$3 where item_id=$1 and revision=$2 and subject_id=$4",
          [item_id, revision.revision, hash, subject_id],
        );
      }
    }
    after = page.rows.at(-1)!.id;
  }
}
