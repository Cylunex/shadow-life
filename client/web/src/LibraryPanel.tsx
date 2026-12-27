import { ReaderText } from "./ReaderText.js";
import { loadAssetUrl } from "./asset-url.js";
import { RecordBatches } from "./RecordBatches.js";
import { estimateReadingSummary, readingTimeLeft } from "./household-helpers.js";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { Execute } from "./command-controller.js";
import type { DomainRecordSummary as LibraryRow } from "@shadow/contracts";

const itemTypes: Record<string, string> = {
  note: "笔记",
  receipt: "凭证",
  document: "文档",
  image: "图片",
  link: "链接",
};
function readingLabel(item: LibraryRow) {
  const state = item.library_preview?.reading_state;
  return !state
    ? "未读"
    : state.state === "completed"
      ? "已读完"
      : `在读 ${Math.round(state.progress * 100)}%`;
}
type VisionCandidate = {
  title: string;
  document_date: string | null;
  category: string | null;
  summary: string;
  content: string;
  locators: Array<{ page: number; quote: string | null }>;
};
type LibraryDetail = {
  item: { id: string; title: string; item_type: string; current_revision: number };
  sources: Array<{
    source: { asset_version_id: string | null };
    asset?: { id: string; media_type?: string; sha256?: string };
  }>;
  revisions: Array<{
    revision: number;
    text?: string | null;
    url?: string | null;
    tags: string[];
    document_date?: string | null;
    category?: string | null;
    source_processing_job_id?: string | null;
  }>;
  snippets: Array<{ id: string; text: string; item_revision: number; locator: unknown }>;
  processing_jobs: Array<{
    id: string;
    kind: string;
    requested_processor: string;
    processor_version?: string | null;
    state: string;
    attempts: number;
    last_error?: string | null;
    suggestion?: VisionCandidate | null;
  }>;
  reading_state?: {
    item_revision: number;
    progress: string | number;
    state: "active" | "completed";
    locator: unknown;
  } | null;
  legacy_links: Array<{
    id: string;
    legacy_uri: string;
    verification_state: string;
    verification_error?: string | null;
  }>;
};
type UploadWorkflow = {
  version: 1;
  intentId?: string;
  url?: string;
  identityKey: string;
  assetVersionId: string;
  title: string;
  itemType: "image" | "document";
  sourceKind: "image" | "import";
  mediaType: string;
  capturedOn: string;
  itemId?: string;
  stage: "uploaded" | "captured";
};
function currentReading({ item, reading_state }: LibraryDetail) {
  if (reading_state?.item_revision === item.current_revision)
    return { state: reading_state.state, progress: Number(reading_state.progress) };
}
async function json<T>(response: Response): Promise<T> {
  const body = (await response.json()) as T & { message?: string };
  if (!response.ok) throw new Error(body.message ?? `HTTP ${response.status}`);
  return body;
}

export function LibraryPanel({
  identityKey,
  headers,
  capabilities,
  execute,
  onChanged,
}: {
  identityKey: string;
  headers: HeadersInit;
  capabilities: ReadonlySet<string>;
  execute: Execute;
  onChanged: () => Promise<void>;
}) {
  const [items, setItems] = useState<LibraryRow[]>([]),
    [detail, setDetail] = useState<LibraryDetail>(),
    [query, setQuery] = useState(""),
    [file, setFile] = useState<File>(),
    [title, setTitle] = useState(""),
    [sourceUrl, setSourceUrl] = useState(""),
    [workflow, setWorkflow] = useState<UploadWorkflow>(),
    [progress, setProgress] = useState(0),
    [showUpload, setShowUpload] = useState(false),
    [pending, setPending] = useState(false),
    [error, setError] = useState<string>();
  const [visionStatus, setVisionStatus] = useState<{
      available: boolean;
      reason: string | null;
      processor: string;
    }>(),
    [edit, setEdit] = useState<{
      revision: number;
      title: string;
      text: string;
      documentDate: string;
      category: string;
      tags: string;
    }>();
  const workflowKey = `shadow-life:library-upload:${identityKey}`;
  const [nextCursor, setNextCursor] = useState<string | null>(null),
    [listLoading, setListLoading] = useState(false),
    [detailLoading, setDetailLoading] = useState(false),
    [listedQuery, setListedQuery] = useState("");
  const readerElement = useRef<HTMLElement | null>(null),
    listElement = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (detail) readerElement.current?.scrollIntoView({ block: "start" });
  }, [detail?.item.id]);
  const listRequest = useRef<AbortController | null>(null),
    detailRequest = useRef<AbortController | null>(null),
    activeQuery = useRef(""),
    readerTarget = useRef<string | null>(null);
  const emptyFilters = {
    reading_status: "",
    item_types: "",
    document_kind: "",
    document_from: "",
    document_to: "",
    tag: "",
  };
  const [filters, setFilters] = useState(emptyFilters);
  const [tag, setTag] = useState("");
  function filterList(next: typeof filters) {
    setFilters(next);
    void load(activeQuery.current, false, next);
  }
  async function load(q = activeQuery.current, append = false, selection = filters) {
    if (append && !nextCursor) return;
    listRequest.current?.abort();
    const controller = new AbortController();
    listRequest.current = controller;
    const term = q.trim(),
      cursor = append ? nextCursor : null;
    if (!append) {
      activeQuery.current = term;
      setListedQuery(term);
      setItems([]);
      setNextCursor(null);
    }
    setListLoading(true);
    setError(undefined);
    try {
      const params = new URLSearchParams({
        limit: "50",
        ...(selection.tag ? { tag: selection.tag } : {}),
        ...(selection.document_kind ? { document_kind: selection.document_kind } : {}),
        ...(selection.document_from ? { document_from: selection.document_from } : {}),
        ...(selection.document_to ? { document_to: selection.document_to } : {}),
        ...(selection.reading_status ? { reading_status: selection.reading_status } : {}),
        ...(selection.item_types ? { item_types: selection.item_types } : {}),
        ...(term ? { q: term } : {}),
        ...(cursor ? { cursor } : {}),
      });
      const body = await json<{ items: LibraryRow[]; next_cursor: string | null }>(
        await fetch(`/api/library?${params}`, { headers, signal: controller.signal }),
      );
      if (controller.signal.aborted) return;
      setItems((current) =>
        append
          ? [...current, ...body.items.filter((item) => !current.some((existing) => existing.id === item.id))]
          : body.items,
      );
      setNextCursor(body.next_cursor ?? null);
    } catch (caught) {
      if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : "资料读取失败");
    } finally {
      if (!controller.signal.aborted) setListLoading(false);
    }
  }
  async function open(id: string) {
    detailRequest.current?.abort();
    const controller = new AbortController();
    detailRequest.current = controller;
    readerTarget.current = id;
    setDetailLoading(true);
    setError(undefined);
    setProgressError("");
    setDetail(undefined);
    setEdit(undefined);
    try {
      const value = await json<LibraryDetail>(
        await fetch(`/api/library/items/${encodeURIComponent(id)}`, { headers, signal: controller.signal }),
      );
      if (controller.signal.aborted) return;
      setDetail(value);
      setProgress(currentReading(value)?.progress ?? 0);
    } catch (caught) {
      if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : "资料详情读取失败");
    } finally {
      if (!controller.signal.aborted) setDetailLoading(false);
    }
  }
  function closeReader() {
    detailRequest.current?.abort();
    readerTarget.current = null;
    setDetailLoading(false);
    setDetail(undefined);
    setEdit(undefined);
    listElement.current?.scrollIntoView({ block: "start" });
  }
  useEffect(
    () => () => {
      listRequest.current?.abort();
      detailRequest.current?.abort();
      readerTarget.current = null;
    },
    [],
  );
  useEffect(() => {
    void load("");
    const linkedItem = new URLSearchParams(location.search).get("item");
    if (linkedItem) void open(linkedItem);
    void fetch("/api/library/vision-status", { headers })
      .then((response) => json<{ available: boolean; reason: string | null; processor: string }>(response))
      .then(setVisionStatus)
      .catch(() =>
        setVisionStatus({
          available: false,
          reason: "视觉理解 可用性尚未确认",
          processor: "configured-vision-v1",
        }),
      );
    if (!identityKey) return;
    try {
      const raw = sessionStorage.getItem(workflowKey),
        saved = raw ? (JSON.parse(raw) as UploadWorkflow) : undefined;
      if (saved?.version === 1 && saved.identityKey === identityKey) setWorkflow(saved);
    } catch {}
  }, [identityKey]);
  const [progressError, setProgressError] = useState("");
  const body = detail?.revisions[0]?.text;
  const tags = detail?.revisions.find((row) => row.revision === detail.item.current_revision)?.tags ?? [];
  const isScreenshot = tags.includes("截图收录");
  const losnaScreenshot = isScreenshot && tags.includes("losna:process") && !tags.includes("losna:save-only");
  const estimate = useMemo(() => estimateReadingSummary(body), [body]);
  const canMark = capabilities.has("library.set_reading_state");
  const savedProgress = detail ? (currentReading(detail)?.progress ?? 0) : 0;
  const processing = detail?.processing_jobs.some((job) => job.state === "queued" || job.state === "running");
  useEffect(() => {
    // Keep the draft bound to the revision the user opened. Only poll again after this read settles.
    if (!detail || !processing || edit || pending) return;
    const controller = new AbortController(),
      { id, current_revision } = detail.item;
    let timer = setTimeout(refresh, 3000);
    async function refresh() {
      try {
        const response = await fetch(`/api/library/items/${encodeURIComponent(id)}`, {
          headers,
          signal: controller.signal,
        });
        const value = await json<LibraryDetail>(response);
        if (controller.signal.aborted || readerTarget.current !== id) return;
        setDetail(value);
        if (value.item.current_revision !== current_revision) {
          const reading_state = currentReading(value);
          setProgress(reading_state?.progress ?? 0);
          setItems((rows) =>
            rows.map((row) =>
              row.id === id
                ? {
                    ...row,
                    title: value.item.title,
                    revision: value.item.current_revision,
                    ...(row.library_preview
                      ? { library_preview: { ...row.library_preview, reading_state } }
                      : {}),
                  }
                : row,
            ),
          );
        }
      } catch {
        if (!controller.signal.aborted) timer = setTimeout(refresh, 3000);
      }
    }
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [detail, processing, edit, pending, headers]);
  function persistWorkflow(value: UploadWorkflow | undefined) {
    setWorkflow(value);
    try {
      if (value) sessionStorage.setItem(workflowKey, JSON.stringify(value));
      else sessionStorage.removeItem(workflowKey);
    } catch {
      if (value) throw new Error("浏览器无法保存上传阶段；为避免重复捕获，已停止后续步骤。");
    }
  }
  async function continueWorkflow(value: UploadWorkflow) {
    let current = value;
    try {
      if (current.stage === "uploaded") {
        const captured = await execute(
            "library.capture",
            {
              title: current.title,
              item_type: current.itemType,
              ...(current.url ? { url: current.url } : {}),
              tags: [],
              source: {
                kind: current.sourceKind,
                captured_on: current.capturedOn,
                asset_version_id: current.assetVersionId,
              },
            },
            `library:capture:${current.intentId ?? current.assetVersionId}`,
            current.intentId ? `cmd_html_capture_${current.intentId}` : undefined,
          ),
          itemId = String(captured.actual_values.library_item_id);
        current = { ...current, itemId, stage: "captured" };
        persistWorkflow(current);
      }
      const html = current.mediaType === "text/html",
        text = ["text/html", "text/plain", "text/markdown", "application/json"].includes(current.mediaType),
        vision = ["application/pdf", "image/png", "image/jpeg", "image/tiff", "image/webp"].includes(
          current.mediaType,
        );
      if (text || vision) {
        if (!current.itemId) throw new Error("捕获回执缺少资料 ID。");
        if (vision && !visionStatus?.available)
          throw new Error(visionStatus?.reason ?? "视觉模型 状态未知，原件已保存，可稍后排队。");
        await execute(
          "library.queue_processing",
          {
            item_id: current.itemId,
            source_asset_version_id: current.assetVersionId,
            kind: text ? "text_extract" : "vision",
            requested_processor: html ? "builtin-html-v1" : text ? "builtin-text-v1" : "configured-vision-v1",
          },
          `library:process:${current.intentId ?? current.assetVersionId}`,
          current.intentId ? `cmd_html_process_${current.intentId}` : undefined,
        );
      }
      persistWorkflow(undefined);
      setFile(undefined);
      setTitle("");
      setSourceUrl("");
      setShowUpload(false);
      setQuery("");
      await Promise.all([load(""), onChanged()]);
      if (current.itemId) await open(current.itemId);
    } catch (caught) {
      persistWorkflow(current);
      throw caught;
    }
  }
  async function upload(event: FormEvent) {
    event.preventDefault();
    if (!file || !identityKey) return;
    setPending(true);
    setError(undefined);
    try {
      const url = sourceUrl.trim();
      if (url && !safeHttpUrl(url)) throw new Error("原网址只支持 HTTP 或 HTTPS。");
      const mediaType =
          file.type || (/\.html?$/iu.test(file.name) ? "text/html" : "application/octet-stream"),
        asset = await json<{ asset_version_id: string }>(
          await fetch("/api/assets", {
            method: "POST",
            headers: { ...(headers as Record<string, string>), "content-type": mediaType },
            body: file,
          }),
        ),
        value: UploadWorkflow = {
          version: 1,
          intentId: crypto.randomUUID(),
          ...(url ? { url } : {}),
          identityKey,
          assetVersionId: asset.asset_version_id,
          title: title.trim() || file.name,
          itemType: mediaType.startsWith("image/") ? "image" : "document",
          sourceKind: mediaType.startsWith("image/") ? "image" : "import",
          mediaType,
          capturedOn: new Intl.DateTimeFormat("en-CA").format(new Date()),
          stage: "uploaded",
        };
      persistWorkflow(value);
      await continueWorkflow(value);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "原件保存失败");
    } finally {
      setPending(false);
    }
  }
  async function resume() {
    if (!workflow) return;
    setPending(true);
    setError(undefined);
    try {
      await continueWorkflow(workflow);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "继续资料处理失败");
    } finally {
      setPending(false);
    }
  }
  async function saveProgress(nextProgress = progress) {
    if (!detail || pending || !canMark) return;
    const { id, current_revision } = detail.item;
    setPending(true);
    setProgressError("");
    try {
      const result = await execute(
        "library.set_reading_state",
        {
          item_id: id,
          item_revision: current_revision,
          locator: { kind: "progress", fraction: nextProgress },
          progress: nextProgress,
          state: nextProgress === 1 ? "completed" : "active",
        },
        `library:reading:${id}`,
      );
      if (result.status !== "committed") throw Error("尚未收到阅读进度保存回执");
      if (readerTarget.current === id) await open(id);
      await load();
    } catch (caught) {
      setProgressError(caught instanceof Error ? caught.message : "阅读进度保存失败");
    } finally {
      setPending(false);
    }
  }
  async function retry(jobId: string) {
    setPending(true);
    try {
      await execute("library.retry_processing", { job_id: jobId }, `library:retry:${jobId}`);
      if (detail) await open(detail.item.id);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "任务重试失败");
    } finally {
      setPending(false);
    }
  }
  async function saveRevision() {
    if (!detail || !edit || !edit.title.trim() || !edit.text.trim()) return;
    setPending(true);
    setError(undefined);
    try {
      await execute(
        "library.revise",
        {
          item_id: detail.item.id,
          expected_revision: edit.revision,
          title: edit.title.trim(),
          text: edit.text.trim(),
          tags:
            edit.tags === (detail.revisions[0]?.tags ?? []).join("，")
              ? (detail.revisions[0]?.tags ?? [])
              : [
                  ...new Set(
                    edit.tags
                      .split(/[，,]/u)
                      .map((t) => t.trim())
                      .filter(Boolean),
                  ),
                ],
          ...(detail.revisions[0]?.url ? { url: detail.revisions[0].url } : {}),
          document_date: edit.documentDate || null,
          category: edit.category.trim() || null,
          reason: "用户更正资料识别",
        },
        `library:edit:${detail.item.id}:${edit.revision}`,
      );
      await open(detail.item.id);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "保存资料更正失败");
    } finally {
      setPending(false);
    }
  }
  async function queueVision() {
    const source = detail?.sources.find(
      (item) =>
        item.source.asset_version_id &&
        item.asset?.media_type &&
        ["application/pdf", "image/png", "image/jpeg", "image/tiff", "image/webp"].includes(
          item.asset.media_type,
        ),
    );
    if (!detail || losnaScreenshot || !source?.source.asset_version_id) return;
    setPending(true);
    setError(undefined);
    try {
      await execute(
        "library.queue_processing",
        {
          item_id: detail.item.id,
          source_asset_version_id: source.source.asset_version_id,
          kind: "vision",
          requested_processor: isScreenshot ? "llm-vision-v1:default" : "configured-vision-v1",
        },
        `library:vision:${detail.item.id}`,
      );
      await open(detail.item.id);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "视觉理解 排队失败");
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="library-panel">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">LIBRARY</span>
          <h2>阅读与找回</h2>
        </div>
        <div className="panel-actions">
          <form
            className="library-search"
            onSubmit={(event) => {
              event.preventDefault();
              void load(query);
            }}
          >
            <input
              aria-label="全文搜索"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="标题、正文、资料内容"
            />
            <button>搜索</button>
          </form>
          <button type="button" onClick={() => setShowUpload((value) => !value)}>
            {showUpload ? "收起录入" : "＋ 录入资料"}
          </button>
        </div>
      </div>
      {error && <p className="inline-error">{error}</p>}
      {showUpload && (
        <form className="library-upload editor-card" onSubmit={upload}>
          <div className="panel-heading">
            <h3>固定原件</h3>
            <button
              type="button"
              className="icon-button"
              aria-label="关闭录入"
              onClick={() => setShowUpload(false)}
            >
              ×
            </button>
          </div>
          {workflow && (
            <aside className="import-summary">
              <b>{workflow.title}</b>
              <span>
                {workflow.stage === "uploaded"
                  ? "原件已上传，尚未生成资料记录"
                  : "原件和资料记录已保存，处理任务尚未排队"}
              </span>
              <button type="button" disabled={pending} onClick={() => void resume()}>
                从当前阶段继续
              </button>
              <button
                type="button"
                className="secondary"
                disabled={pending}
                onClick={() => persistWorkflow(undefined)}
              >
                放弃本地流程记录
              </button>
            </aside>
          )}
          <label>
            标题（可选）
            <input value={title} onChange={(event) => setTitle(event.target.value)} />
          </label>
          <label>
            原网址（可选）
            <input
              type="url"
              value={sourceUrl}
              onChange={(event) => setSourceUrl(event.target.value)}
              placeholder="https://example.com/article"
            />
          </label>
          <label>
            文件（支持 SingleFile / HTML）
            <input type="file" required onChange={(event) => setFile(event.target.files?.[0])} />
          </label>
          <button
            disabled={
              pending || Boolean(workflow) || !file || !identityKey || !capabilities.has("library.capture")
            }
          >
            上传并保存原件
          </button>
          <small>网页快照仅在本地提取纯文本；再次收藏同一网址会保留为新副本。</small>
          <small>上传、捕获、排队分别记录阶段；网络中断后只继续未完成步骤，不会重新上传或重复捕获。</small>
          <small>
            视觉模型：{visionStatus?.available ? "已配置" : (visionStatus?.reason ?? "检查中")}
            。识别的资料标题、日期、分类和摘要会保存为可更正的修订。
          </small>
        </form>
      )}
      <section ref={listElement} className="library-list" aria-busy={listLoading}>
        <h3>资料</h3>
        <div className="attention-toolbar">
          {["发票", "合同", "体检报告", "说明书"].map((kind) => (
            <button
              type="button"
              key={kind}
              disabled={pending}
              aria-pressed={kind === filters.document_kind}
              className={kind === filters.document_kind ? "" : "secondary"}
              onClick={() =>
                filterList({ ...filters, document_kind: filters.document_kind === kind ? "" : kind })
              }
            >
              {kind}
            </button>
          ))}
          <button
            type="button"
            className="secondary"
            disabled={pending}
            onClick={() => {
              setTag("");
              filterList(emptyFilters);
            }}
          >
            清除筛选
          </button>
        </div>
        <div className="attention-toolbar">
          <form
            className="actions"
            onSubmit={(e) => {
              e.preventDefault();
              filterList({ ...filters, tag: tag.trim() });
            }}
          >
            <label>
              精确标签
              <input
                maxLength={64}
                value={tag}
                placeholder="例如 报销"
                onChange={(e) => setTag(e.target.value)}
              />
            </label>
            <button disabled={pending} className="secondary">
              按标签筛选
            </button>
          </form>
          {filters.tag && (
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setTag("");
                filterList({ ...filters, tag: "" });
              }}
            >
              #{filters.tag} ×
            </button>
          )}
          <label>
            资料日期从
            <input
              type="date"
              max={filters.document_to}
              value={filters.document_from}
              onChange={(e) => filterList({ ...filters, document_from: e.target.value })}
            />
          </label>
          <label>
            资料日期至
            <input
              type="date"
              min={filters.document_from}
              value={filters.document_to}
              onChange={(e) => filterList({ ...filters, document_to: e.target.value })}
            />
          </label>
          <label>
            阅读状态
            <select
              disabled={pending}
              value={filters.reading_status}
              onChange={(e) => filterList({ ...filters, reading_status: e.target.value })}
            >
              <option value="">全部状态</option>
              <option value="unread">未读</option>
              <option value="active">在读</option>
              <option value="completed">已读完</option>
            </select>
          </label>
          <label>
            资料类型
            <select
              disabled={pending}
              value={filters.item_types}
              onChange={(e) => filterList({ ...filters, item_types: e.target.value })}
            >
              <option value="">全部类型</option>
              {Object.entries(itemTypes).map(([key, title]) => (
                <option value={key} key={key}>
                  {title}
                </option>
              ))}
            </select>
          </label>
        </div>
        <small>
          {listedQuery ? `搜索“${listedQuery}” · ` : ""}已显示 {items.length} 条
          {nextCursor ? " · 还有更多" : ""}
        </small>
        {listLoading && <p role="status">正在读取资料…</p>}
        {!items.length ? (
          !listLoading && !error && <p>没有匹配资料。</p>
        ) : (
          <ul>
            <RecordBatches
              rows={items}
              render={(item) => (
                <li key={item.id}>
                  <button type="button" disabled={pending} onClick={() => void open(item.id)}>
                    <b>{item.title}</b>
                    <span>
                      {itemTypes[item.library_preview?.item_type ?? ""] ?? "资料"} · 修订 {item.revision} ·{" "}
                      {readingLabel(item)}
                    </span>
                  </button>
                </li>
              )}
            />
          </ul>
        )}
        {nextCursor && (
          <button
            type="button"
            className="secondary"
            disabled={listLoading}
            onClick={() => void load(activeQuery.current, true)}
          >
            {listLoading ? "加载中…" : "加载更多资料"}
          </button>
        )}
      </section>
      {detailLoading && (
        <p role="status">
          正在读取资料详情…
          <button type="button" className="secondary" onClick={closeReader}>
            取消读取
          </button>
        </p>
      )}
      {detail && (
        <section ref={readerElement} className="library-reader">
          <header>
            <div>
              <small>
                {detail.item.item_type} · 修订 {detail.item.current_revision}
              </small>
              <h3>{detail.item.title}</h3>
            </div>
            <button type="button" className="secondary" disabled={pending} onClick={closeReader}>
              关闭
            </button>
          </header>
          {detail.sources[0]?.asset && (
            <AssetPreview
              key={detail.sources[0].asset.id}
              asset={detail.sources[0].asset}
              title={detail.item.title}
              headers={headers}
            />
          )}{" "}
          {detail.revisions[0]?.tags?.map((value) => (
            <button
              type="button"
              key={value}
              className="secondary"
              onClick={() => {
                closeReader();
                setTag(value);
                filterList({ ...filters, tag: value });
              }}
            >
              #{value}
            </button>
          ))}
          {detail.revisions[0]?.document_date && <small>资料日期：{detail.revisions[0].document_date}</small>}
          {detail.revisions[0]?.category && <small>分类：{detail.revisions[0].category}</small>}
          {estimate && (
            <small>
              {estimate.label}
              {readingTimeLeft(estimate.duration, savedProgress)}
            </small>
          )}
          {processing && <p role="status">原件已保存，正文处理中…</p>}
          {safeHttpUrl(detail.revisions[0]?.url) && (
            <a href={safeHttpUrl(detail.revisions[0]?.url)} target="_blank" rel="noreferrer">
              原网页
            </a>
          )}
          {detail.revisions[0]?.text && (
            <ReaderText
              key={detail.item.id + ":" + detail.item.current_revision}
              text={detail.revisions[0].text}
            />
          )}
          {detail.snippets
            .filter((snippet) => snippetWarning(snippet.locator))
            .slice(0, 1)
            .map((snippet) => (
              <p key={snippet.id} className="inline-error">
                {snippetWarning(snippet.locator)}
              </p>
            ))}
          {detail.snippets.length > 0 && (
            <details>
              <summary>原件提取片段与来源（{detail.snippets.length}）</summary>
              {detail.snippets.map((snippet) => (
                <blockquote key={snippet.id}>
                  {snippet.text}
                  <small>
                    原件提取片段 · 修订 {snippet.item_revision}
                    {snippet.item_revision !== detail.item.current_revision
                      ? "（历史原件，非当前更正正文）"
                      : ""}{" "}
                    · {locatorSummary(snippet.locator)}
                  </small>
                </blockquote>
              ))}
            </details>
          )}
          {detail.revisions[0]?.source_processing_job_id && (
            <small>
              原件处理 ·{" "}
              {detail.processing_jobs.find((job) => job.id === detail.revisions[0]?.source_processing_job_id)
                ?.processor_version ?? "处理版本未知"}{" "}
              · 修订 {detail.revisions[0].revision}；原件和片段位置保留。
            </small>
          )}
          {detail.revisions[0]?.source_processing_job_id &&
            detail.processing_jobs
              .filter((job) => job.id === detail.revisions[0]?.source_processing_job_id)
              .flatMap((job) => job.suggestion?.locators ?? [])
              .map((locator, index) => (
                <small key={index}>
                  第 {locator.page} 页{locator.quote ? ` · ${locator.quote}` : ""}
                </small>
              ))}
          {!edit && (
            <button
              type="button"
              className="secondary"
              disabled={pending}
              onClick={() => {
                const current = detail.revisions[0];
                setEdit({
                  revision: detail.item.current_revision,
                  title: detail.item.title,
                  text: current?.text ?? "",
                  tags: (current?.tags ?? []).join("，"),
                  documentDate: current?.document_date ?? "",
                  category: current?.category ?? "",
                });
              }}
            >
              更正资料
            </button>
          )}
          {edit && (
            <section className="editor-card">
              <h4>更正资料</h4>
              <label>
                标题
                <input
                  value={edit.title}
                  onChange={(event) => setEdit({ ...edit, title: event.target.value })}
                />
              </label>
              <label>
                标签（逗号分隔）
                <input value={edit.tags} onChange={(e) => setEdit({ ...edit, tags: e.target.value })} />
              </label>
              <label>
                资料日期
                <input
                  type="date"
                  value={edit.documentDate}
                  onChange={(event) => setEdit({ ...edit, documentDate: event.target.value })}
                />
              </label>
              <label>
                分类
                <input
                  value={edit.category}
                  onChange={(event) => setEdit({ ...edit, category: event.target.value })}
                />
              </label>
              <label>
                摘要或正文
                <textarea
                  value={edit.text}
                  onChange={(event) => setEdit({ ...edit, text: event.target.value })}
                />
              </label>
              <button
                type="button"
                disabled={
                  pending || !edit.title.trim() || !edit.text.trim() || !capabilities.has("library.revise")
                }
                onClick={() => void saveRevision()}
              >
                保存更正
              </button>
              <button
                type="button"
                className="secondary"
                disabled={pending}
                onClick={() => setEdit(undefined)}
              >
                取消更正
              </button>
            </section>
          )}
          {detail.reading_state && detail.reading_state.item_revision !== detail.item.current_revision && (
            <small>
              修订 {detail.reading_state.item_revision} 已读{" "}
              {Math.round(Number(detail.reading_state.progress) * 100)}%，当前修订单独记录进度。
            </small>
          )}
          {canMark ? (
            <>
              <label>
                阅读进度 {Math.round(progress * 100)}%{progress !== savedProgress ? "（未保存）" : ""}
                <input
                  disabled={pending}
                  type="range"
                  min="0"
                  max="1"
                  step="0.01"
                  value={progress}
                  onChange={(event) => setProgress(Number(event.target.value))}
                />
              </label>
              <div className="actions">
                <button type="button" disabled={pending} onClick={() => void saveProgress()}>
                  保存阅读位置
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={pending}
                  onClick={() => void saveProgress(savedProgress === 1 ? 0 : 1)}
                >
                  {savedProgress === 1 ? "重设为在读 0%" : "标记已读完"}
                </button>
              </div>
              {progressError && (
                <p role="alert">
                  {progressError}{" "}
                  <button type="button" className="secondary" onClick={() => void open(detail.item.id)}>
                    重新读取资料
                  </button>
                </p>
              )}
            </>
          ) : (
            <small>阅读进度 {Math.round(savedProgress * 100)}%</small>
          )}
          <h4>处理任务</h4>
          {detail.processing_jobs.length ? (
            <ul>
              {detail.processing_jobs.map((job) => (
                <li key={job.id}>
                  <span className={`status ${job.state}`}>
                    {(
                      {
                        queued: "待处理",
                        running: "处理中",
                        completed: "正文已提取",
                        failed: "正文提取失败",
                      } as Record<string, string>
                    )[job.state] ?? job.state}
                  </span>{" "}
                  {job.kind} · {job.requested_processor} · 尝试 {job.attempts}
                  {job.last_error && <small>{job.last_error}</small>}
                  {job.state === "failed" && (!isScreenshot || job.kind === "vision") && (
                    <button type="button" onClick={() => void retry(job.id)}>
                      重试
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p>{losnaScreenshot ? "原图已标记交给 Losna，等待识别。" : "没有处理任务。"}</p>
          )}
          {!losnaScreenshot &&
            detail.sources.some(
              (item) =>
                item.source.asset_version_id &&
                item.asset?.media_type &&
                ["application/pdf", "image/png", "image/jpeg", "image/tiff", "image/webp"].includes(
                  item.asset.media_type,
                ),
            ) &&
            !detail.processing_jobs.some((job) => job.kind === "vision") && (
              <button
                type="button"
                disabled={
                  pending || !visionStatus?.available || !capabilities.has("library.queue_processing")
                }
                onClick={() => void queueVision()}
              >
                {isScreenshot ? "请求远端识图" : "开始视觉模型"}
              </button>
            )}
          <button type="button" className="secondary" onClick={() => void open(detail.item.id)}>
            刷新处理状态
          </button>
        </section>
      )}
    </section>
  );
}

export function AssetPreview({
  asset,
  title,
  headers,
}: {
  asset: { id: string; media_type?: string };
  title: string;
  headers: HeadersInit;
}) {
  const [url, setUrl] = useState<string>(),
    [mediaType, setMediaType] = useState(asset.media_type ?? ""),
    [error, setError] = useState<string>();
  const downloadOnly = asset.media_type === "text/html" || asset.media_type === "application/pdf";
  useEffect(() => {
    setUrl(undefined);
    setError(undefined);
    if (downloadOnly) return;
    return loadAssetUrl(
      `/api/assets/${encodeURIComponent(asset.id)}/preview`,
      headers,
      (url, type) => {
        setMediaType(type);
        setUrl(url);
      },
      (status) =>
        setError(
          status === 415
            ? "此类型不能在页面内预览，请下载原件。"
            : status
              ? `预览读取失败（HTTP ${status}）`
              : "预览读取失败",
        ),
    );
  }, [asset.id, downloadOnly, headers]);
  async function download() {
    const response = await fetch(`/api/assets/${encodeURIComponent(asset.id)}`, { headers });
    if (!response.ok) {
      setError(`原件下载失败（HTTP ${response.status}）`);
      return;
    }
    const blob = await response.blob(),
      downloadUrl = URL.createObjectURL(blob),
      anchor = document.createElement("a");
    anchor.href = downloadUrl;
    anchor.download =
      asset.media_type === "application/pdf" && !/\.pdf$/iu.test(title)
        ? `${title}.pdf`
        : asset.media_type === "text/html" && !/\.html?$/iu.test(title)
          ? `${title}.html`
          : title;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(downloadUrl), 0);
  }
  return (
    <section className="asset-preview">
      <div className="asset-toolbar">
        <b>固定原件</b>
        <button type="button" className="secondary" onClick={() => void download()}>
          下载原件
        </button>
      </div>
      {url && mediaType.startsWith("image/") && <img src={url} alt={title} />}{" "}
      {downloadOnly && (
        <p>
          {asset.media_type === "application/pdf"
            ? "PDF 原件可下载查看。"
            : "HTML 原件已保存，可下载；下方阅读提取正文。"}
        </p>
      )}
      {!downloadOnly && !url && !error && <p>正在载入原件预览…</p>}
      {error && <p className="inline-error">{error}</p>}
    </section>
  );
}
function locatorSummary(value: unknown): string {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "位置未标注";
  const entries = Object.entries(value as Record<string, unknown>).filter(
    ([, item]) => typeof item === "string" || typeof item === "number",
  );
  return entries.length ? entries.map(([key, item]) => `${key} ${String(item)}`).join(" · ") : "位置未标注";
}

function safeHttpUrl(value: string | null | undefined): string | undefined {
  try {
    if (!value) return;
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password
      ? url.href
      : undefined;
  } catch {
    return undefined;
  }
}
function snippetWarning(locator: unknown): string | undefined {
  if (locator && typeof locator === "object" && "warning" in locator && typeof locator.warning === "string")
    return locator.warning;
}
