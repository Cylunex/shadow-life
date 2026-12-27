import { randomUUID } from "node:crypto";
import {
  CommandExecutor,
  KernelError,
  sha256Fingerprinter,
  systemClock,
  uuidIds,
  type RequestContext,
} from "@shadow/kernel";
import { PostgresUnitOfWork } from "./postgres.js";
import type { Pool } from "pg";
import { AssetService } from "./asset-service.js";
import {
  configuredVisionProcessor,
  visionProcessorName,
  llmVisionProcessorPrefix,
  screenshotVisionProcessor,
  type VisionProcessor,
} from "./vision-processor.js";

import { orderSuggestionText, safeOrderSuggestion } from "./order-screenshots.js";
import { splitLibraryText } from "./library-text.js";
import { extractHtml, htmlProcessorName } from "./html-extract.js";

export { splitLibraryText } from "./library-text.js";

const textMediaTypes = new Set(["text/plain", "text/markdown", "application/json"]);

export async function processPendingLibrary(
  pool: Pool,
  limit = 20,
  vision?: VisionProcessor,
): Promise<Array<{ job_id: string; state: "completed" | "failed" | "superseded"; error?: string }>> {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100)
    throw new RangeError("library processing limit must be between 1 and 100");
  // Reading candidates grants no ownership. Claim each immediately before doing its work;
  // simultaneous dispatchers resolve their race in the same public Executor transaction.
  const candidates = await pool.query<{
    id: string;
    subject_id: string;
    source_asset_version_id: string;
    attempts: number;
    kind: string;
    requested_processor: string;
    screenshot: boolean;
    order_screenshot: boolean;
  }>(
    "select id,subject_id,source_asset_version_id,attempts,kind,requested_processor,exists(select 1 from capture_screenshot_sources s where s.item_id=library_processing_jobs.item_id and s.subject_id=library_processing_jobs.subject_id) screenshot,exists(select 1 from order_screenshot_sources shot where shot.item_id=library_processing_jobs.item_id and shot.subject_id=library_processing_jobs.subject_id) order_screenshot from library_processing_jobs where ((kind='text_extract' and requested_processor in ('builtin-text-v1','builtin-html-v1')) or (kind='vision' and (requested_processor=$2 or requested_processor like 'llm-vision-v1:%'))) and (not capture_automatic or coalesce((select (policy->>'process_screenshots')::boolean from capture_policies where subject_id=library_processing_jobs.subject_id),true)) and (state='queued' or (state='running' and lease_expires_at<=clock_timestamp())) order by updated_at,id limit $1",
    [limit, visionProcessorName],
  );
  const executor = new CommandExecutor({
    unitOfWork: new PostgresUnitOfWork(pool),
    ids: uuidIds,
    clock: systemClock,
    fingerprinter: sha256Fingerprinter,
  });
  const assets = new AssetService(pool),
    results: Array<{ job_id: string; state: "completed" | "failed" | "superseded"; error?: string }> = [];
  for (const job of candidates.rows) {
    const context: RequestContext = {
      actorId: job.subject_id,
      subjectId: job.subject_id,
      clientId: "worker_library_builtin",
      traceId: `trace_${randomUUID()}`,
      effects: new Set(["library.processor.write"]),
    };
    const execute = (capability: string, input: unknown) =>
      executor.execute(context, {
        protocol: "shadow.command",
        capability,
        command_id: `cmd_${randomUUID()}`,
        input,
      });
    let attempt: number;
    try {
      const claimed = await execute("library.claim_processing", {
        job_id: job.id,
        expected_attempt: job.attempts,
      });
      attempt = Number(claimed.actual_values.attempt);
    } catch (error) {
      if (error instanceof KernelError && error.status === 409) continue;
      throw error;
    }
    try {
      const source = (
        await pool.query<{ bytes: Buffer; media_type: string }>(
          "select blob.bytes,asset.media_type from asset_blobs blob join asset_versions version on version.id=blob.asset_version_id join assets asset on asset.id=version.asset_id where version.id=$1 and asset.subject_id=$2 and exists(select 1 from library_processing_jobs j where j.id=$3 and j.subject_id=asset.subject_id and j.state='running' and j.attempts=$4)",
          [job.source_asset_version_id, job.subject_id, job.id, attempt],
        )
      ).rows[0];
      if (!source) throw new Error("fixed original asset is unavailable");
      let extractedText: string | undefined;
      let text: string,
        snippets: Array<{ text: string; locator: Record<string, unknown> }>,
        suggestion: Awaited<ReturnType<VisionProcessor["process"]>>["candidate"] | undefined,
        processorVersion = "builtin-text-v1";
      if (job.kind === "vision") {
        // Older clients could request the general library processor for a screenshot.
        // Such jobs must use the same remote-only route as the Losna feed.
        const processor = job.requested_processor.startsWith(llmVisionProcessorPrefix)
          ? screenshotVisionProcessor(job.requested_processor.slice(llmVisionProcessorPrefix.length))
          : (vision ?? (job.screenshot ? screenshotVisionProcessor("default") : configuredVisionProcessor()));
        if (job.screenshot && processor.localOcr) throw new Error("截图仅支持远端识图，已保留原件");
        const result = await processor.process(source.bytes, source.media_type, job.order_screenshot);
        suggestion = job.order_screenshot ? safeOrderSuggestion(result.candidate) : result.candidate;
        processorVersion = result.processorVersion;
        text = job.order_screenshot
          ? orderSuggestionText(suggestion)
          : [
              suggestion.title,
              suggestion.document_date,
              suggestion.category,
              suggestion.summary,
              suggestion.content,
            ]
              .filter(Boolean)
              .join("\n");
        snippets = [
          ...splitLibraryText(text).map((part) => ({
            text: part.text,
            locator: { source: "vision_candidate", ...part.locator },
          })),
          ...suggestion.locators
            .filter((item) => item.quote)
            .map((item) => ({ text: item.quote!, locator: { page: item.page, source: "vision_quote" } })),
        ];
      } else if (job.requested_processor === htmlProcessorName) {
        if (source.media_type !== "text/html") throw new Error("HTML 处理器仅支持 text/html 原件。");
        const result = await extractHtml(source.bytes);
        text = result.text;
        extractedText = text;
        processorVersion = htmlProcessorName;
        snippets = splitLibraryText(text).map((part, index) => ({
          text: part.text,
          locator: {
            ...part.locator,
            source: "html_text",
            ...(index === 0
              ? {
                  extracted_title: result.title,
                  ...(result.sourceUrl ? { source_url: result.sourceUrl } : {}),
                  ...(result.warnings.length ? { warning: result.warnings.join(" ") } : {}),
                }
              : {}),
          },
        }));
      } else {
        if (!textMediaTypes.has(source.media_type))
          throw new Error(`builtin-text-v1 does not support ${source.media_type}`);
        if (source.bytes.length > 1_000_000)
          throw new Error("text original exceeds the 1000000 byte processing limit");
        text = new TextDecoder("utf-8", { fatal: true }).decode(source.bytes);
        snippets = splitLibraryText(text);
      }
      if (!snippets.length) throw new Error("original contains no readable content");
      if (snippets.length > 500) throw new Error("extracted text exceeds the 500 snippet limit");
      const derived = await assets.store(job.subject_id, "text/plain", Buffer.from(text, "utf8"), {
        sourceVersionId: job.source_asset_version_id,
        processor: processorVersion,
        kind: job.kind,
      });
      await execute("library.complete_processing", {
        job_id: job.id,
        attempt,
        derived_asset_version_id: derived.asset_version_id,
        processor_version: processorVersion,
        snippets,
        ...(extractedText ? { extracted_text: extractedText } : {}),
        ...(suggestion ? { suggestion } : {}),
      });
      results.push({ job_id: job.id, state: "completed" });
    } catch (error) {
      const message = (
        job.order_screenshot
          ? "订单截图识别失败，可重试。"
          : error instanceof Error
            ? error.message
            : "library processing failed"
      ).slice(0, 2_000);
      try {
        // The Executor fences this failure too: a delayed worker cannot damage a new
        // attempt or turn an already committed success into failure after a lost reply.
        await execute("library.fail_processing", { job_id: job.id, attempt, error: message });
        results.push({ job_id: job.id, state: "failed", error: message });
      } catch (failure) {
        if (!(failure instanceof KernelError && failure.status === 409)) throw failure;
        results.push({ job_id: job.id, state: "superseded" });
      }
    }
  }
  return results;
}
