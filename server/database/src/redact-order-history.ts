import type { PoolClient } from "pg";
import { inspectLibraryOrder, orderScreenshotSegment, redactOrderScreenshot, sha256Fingerprinter } from "@shadow/kernel";
import { noOrderText, safeOrderSuggestion } from "./order-screenshots.js";

export async function redactOrderScreenshotHistory(client: PoolClient) {
  let after = "";
  while (true) {
    const page = await client.query<{item_id:string;subject_id:string;title:string}>(
      "select item_id,subject_id,title from order_screenshot_sources where item_id>$1 order by item_id limit 100",[after]);
    if (!page.rows.length) return;
    for (const {item_id,subject_id,title} of page.rows) {
      const part=orderScreenshotSegment(title);
      if(part) await client.query("update capture_screenshot_sources set order_part=$2,order_parts=$3 where item_id=$1",[item_id,part.index,part.count]);
      const jobs = await client.query<{id:string;suggestion:Parameters<typeof safeOrderSuggestion>[0]|null}>(
        "select id,suggestion from library_processing_jobs where item_id=$1 and subject_id=$2",[item_id,subject_id]);
      for (const {id,suggestion} of jobs.rows) {
        const safe = suggestion ? safeOrderSuggestion(suggestion) : null;
        await client.query("update library_processing_jobs set suggestion=$2,last_error=case when last_error is not null then '订单截图识别失败，可重试。' end where id=$1",
          [id,safe?JSON.stringify(safe):null]);
        await client.query("delete from library_snippets where job_id=$1 and subject_id=$2",[id,subject_id]);
        const revisions = await client.query<{revision:number;url:string|null;tags:string[]}>(
          "update library_revisions set text=$2,document_date=null,category=null where item_id=$1 and source_processing_job_id=$3 returning revision,url,tags",
          [item_id,safe?.summary??noOrderText,id]);
        for (const revision of revisions.rows) {
          const hash=sha256Fingerprinter.fingerprint({title,text:safe?.summary??noOrderText,url:revision.url,tags:revision.tags,documentDate:null,category:null});
          await client.query("update library_proofs set content_hash=$3 where item_id=$1 and revision=$2 and subject_id=$4",
            [item_id,revision.revision,hash,subject_id]);
        }
      }
      const captures = await client.query<{id:string;text:string|null}>(
        "select id,text from activity_captures where subject_id=$1 and source_id=$2 and device_id in ('screenshot_capture','screenshot_ocr')",
        [subject_id,item_id]);
      for (const capture of captures.rows) {
        const text=redactOrderScreenshot(capture.text??"")||noOrderText;
        await client.query("update activity_captures set title=$2,text=$3 where id=$1",[capture.id,title,text]);
        // Old, unlinked candidates are superseded by the read-only batch projection.
        const old = await client.query<{order_id:string}>("delete from capture_order_sources s using capture_orders o where s.capture_id=$1 and s.order_id=o.id and o.record_id is null returning s.order_id",[capture.id]);
        await client.query("update capture_order_sources set fields=$2 where capture_id=$1",[capture.id,
          JSON.stringify(inspectLibraryOrder(text))]);
        for(const {order_id} of old.rows) await client.query("delete from capture_orders o where o.id=$1 and o.record_id is null and not exists(select 1 from capture_order_sources where order_id=o.id)",[order_id]);
      }
    }
    after=page.rows.at(-1)!.item_id;
  }
}
