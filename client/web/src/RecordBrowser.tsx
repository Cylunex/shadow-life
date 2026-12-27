import { timelineDate } from "./dashboard.js";
import { VoidRecordForm } from "./VoidRecordForm.js";
import { PaymentMethodSelect } from "./PaymentMethodSelect.js";
import { RecordBatches } from "./RecordBatches.js";
import { PersonalRecords } from "./PersonalRecords.js";
import { PurchasePricePanel } from "./PurchasePrices.js";
import { AmountEvidencePanel } from "./AmountEvidence.js";
import { IntervalEvents } from "./IntervalEvents.js";
import { DishPreferences } from "./DishPreferences.js";
import { MealConsumptionLink } from "./ConsumptionLinks.js";
import { DayMemoryPanel } from "./DayMemoryPanel.js";
import { PurchaseExperiencePanel } from "./PurchaseExperiencePanel.js";
import { reusableFoods } from "./meal-reuse.js";
import { RepeatMeal } from "./RepeatMeal.js";
import { MealTemplateEditor } from "./MealTemplateEditor.js";
import { MealIntakeEditor } from "./MealIntakeEditor.js";
import { RecordDetailContent } from "./RecordDetailContent.js";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { DashboardDomain, TimelineItem } from "./dashboard.js";
import {
  canCorrectDetail,
  correctionCommand,
  detailEditKind,
  initialEditableFields,
  loadRecordDetail,
  selectionHref,
  type EditableRecordFields,
  type RecordSelection,
} from "./record-detail.js";
import type { Execute } from "./command-controller.js";
import { formatMoneyAmount } from "./money-display.js";

const labels: Record<DashboardDomain, string> = {
  meals: "饮食",
  money: "账目",
  health: "健康",
  travel: "旅行",
  library: "资料",
};
export function RecordBrowser({
  timeline,
  nextCursor,
  selection,
  capabilities,
  headers,
  execute,
  onChanged,
  returnTo,
  initialLoading = false,
  initialError,
  refreshVersion = 0,
  routeRevision = 0,
}: {
  routeRevision?: number;
  returnTo?: { href: string; label: string };
  initialLoading?: boolean;
  initialError?: string | undefined;
  refreshVersion?: number;
  timeline: TimelineItem[];
  nextCursor: string | null;
  selection: RecordSelection | undefined;
  capabilities: ReadonlySet<string>;
  headers: HeadersInit;
  execute: Execute;
  onChanged: () => Promise<void>;
}) {
  const [filter, setFilter] = useState<DashboardDomain | "all">("all"),
    [items, setItems] = useState(timeline),
    [cursor, setCursor] = useState(nextCursor);
  const sourceAccess = selection?.kind === "activity_capture" ? capabilities : undefined;
  const detailScope = useMemo(
    () => ({}),
    [selection?.domain, selection?.kind, selection?.id, selection?.recordId, headers, sourceAccess],
  );
  const activeDetail = useRef<object | null>(detailScope);
  const detailRequest = useRef<AbortController | null>(null);
  const [opened, setOpened] = useState<{ scope: object; value: Record<string, unknown> }>();
  const detail = opened?.scope === detailScope ? opened.value : undefined;
  const [error, setError] = useState<string>(),
    [detailError, setDetailError] = useState<string>(),
    [pending, setPending] = useState(false),
    [fields, setFields] = useState<EditableRecordFields>();
  const [view, setView] = useState<"events" | "facts">("events");
  const pagesLoaded = useRef(1);
  const pageRequest = useRef<AbortController | null>(null);
  const initialVersion = useRef(refreshVersion);
  const [paging, setPaging] = useState(false),
    [listed, setListed] = useState(false);
  const [refreshing, setRefreshing] = useState(false),
    [refreshError, setRefreshError] = useState<string>(),
    [refreshRetry, setRefreshRetry] = useState(0);
  const [owned, setOwned] = useState<Record<string, string>>({});
  const [tracked, setTracked] = useState<Set<string>>(() => new Set());
  const listError = refreshError ?? (!listed ? initialError : undefined);
  const executeFromList: Execute = async (...args) => {
    const receipt = await execute(...args);
    await onChanged();
    return receipt;
  };
  const rows = useMemo(
    () =>
      items.map((item) =>
        item.amount ? { ...item, amount: formatMoneyAmount(item.amount, item.currency) } : item,
      ),
    [items],
  );
  function recordRow(item: TimelineItem) {
    return (
      <li key={`${item.domain}:${item.kind}:${item.id}`}>
        <a href={selectionHref(item)}>
          <span>
            <b>{labels[item.domain]}</b> · {item.title}
          </span>
          <small>
            {timelineDate(item)}
            {item.amount ? ` · ${item.amount} ${item.currency ?? ""}` : ""}
          </small>
        </a>
      </li>
    );
  }
  useEffect(() => {
    if (!listed && view === "events" && filter === "all" && pagesLoaded.current === 1) {
      setItems(timeline);
      setCursor(nextCursor);
    }
  }, [timeline, nextCursor]);
  useEffect(() => {
    if (refreshVersion === initialVersion.current && refreshRetry === 0) return;
    pageRequest.current?.abort();
    const request = new AbortController();
    setRefreshing(true);
    setRefreshError(undefined);
    async function refreshPages() {
      let page = await readPage(view, filter, undefined, request.signal);
      const count = pagesLoaded.current;
      const combined = [...page.items];
      let loaded = 1;
      for (; loaded < count && page.next_cursor; loaded++) {
        page = await readPage(view, filter, page.next_cursor, request.signal);
        combined.push(...page.items);
      }
      if (!request.signal.aborted) {
        pagesLoaded.current = loaded;
        setItems(combined);
        setCursor(page.next_cursor);
        setListed(true);
      }
    }
    void refreshPages()
      .catch((caught) => {
        if (!request.signal.aborted)
          setRefreshError(caught instanceof Error ? caught.message : "刷新记录失败");
      })
      .finally(() => {
        if (!request.signal.aborted) setRefreshing(false);
      });
    return () => request.abort();
  }, [refreshVersion, refreshRetry]);
  useEffect(() => () => pageRequest.current?.abort(), []);
  useLayoutEffect(() => {
    activeDetail.current = detailScope;
    setDetailError(undefined);
    setPending(false);
    return () => {
      activeDetail.current = null;
      detailRequest.current?.abort();
    };
  }, [detailScope]);
  function publishDetail(value: Record<string, unknown>) {
    if (activeDetail.current !== detailScope) return;
    setOpened({ scope: detailScope, value });
    setFields(initialEditableFields(value));
  }
  async function readDetail(saved = false) {
    if (!selection || activeDetail.current !== detailScope) return;
    detailRequest.current?.abort();
    const request = new AbortController();
    detailRequest.current = request;
    setDetailError(undefined);
    try {
      const value = await loadRecordDetail(fetch, headers, selection, request.signal);
      if (!request.signal.aborted) publishDetail(value);
    } catch (caught) {
      if (request.signal.aborted || activeDetail.current !== detailScope) return;
      // After a committed edit the old revision is no longer safe to submit.
      setOpened(undefined);
      const message = caught instanceof Error ? caught.message : "读取详情失败";
      setDetailError(saved ? `已保存。${message}` : message);
    } finally {
      if (detailRequest.current === request) detailRequest.current = null;
    }
  }
  useEffect(() => {
    if (selection?.kind !== "activity_capture") {
      void readDetail();
      return;
    }
    function refreshSource() {
      if (document.hidden) {
        detailRequest.current?.abort();
        setOpened(undefined);
      } else void readDetail();
    }
    refreshSource();
    document.addEventListener("visibilitychange", refreshSource);
    return () => document.removeEventListener("visibilitychange", refreshSource);
  }, [detailScope]);
  async function refreshDetail() {
    await Promise.all([readDetail(true), onChanged()]);
  }
  const isMeal = detail?.kind === "meal" && detail.state === "active";
  const templateFoods = isMeal && Array.isArray(detail.items) ? reusableFoods(detail.items) : [];
  const voidTarget =
    detail && typeof detail.revision === "number"
      ? isMeal && typeof detail.meal_id === "string"
        ? {
            capability: "life.void_meal" as const,
            label: "作废餐次",
            input: { meal_id: detail.meal_id, expected_revision: detail.revision },
          }
        : detail.kind === "record" &&
            detail.state === "confirmed" &&
            typeof detail.record_id === "string" &&
            (detail.purchase || detail.money_entry)
          ? {
              capability: detail.purchase ? ("life.void_purchase" as const) : ("money.void_entry" as const),
              label: detail.purchase ? "作废购买" : "作废账目",
              input: { record_id: detail.record_id, expected_revision: detail.revision },
            }
          : undefined
      : undefined;
  async function correct(event: FormEvent) {
    event.preventDefault();
    if (!detail || !fields || !selection || pending) return;
    setPending(true);
    setDetailError(undefined);
    try {
      const built = correctionCommand(detail, fields);
      await execute(built.capability, built.input, `record:correct:${selection.domain}:${selection.id}`);
      await refreshDetail();
    } catch (caught) {
      if (activeDetail.current === detailScope)
        setDetailError(caught instanceof Error ? caught.message : "修正失败");
    } finally {
      if (activeDetail.current === detailScope) setPending(false);
    }
  }
  async function readPage(
    view: "events" | "facts",
    filter: DashboardDomain | "all",
    cursor?: string,
    signal: AbortSignal | null = null,
  ) {
    const query = new URLSearchParams({
      view,
      limit: "30",
      time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
    if (filter !== "all") query.set("domains", filter);
    if (cursor) query.set("cursor", cursor);
    const response = await fetch(`/api/timeline?${query}`, { headers, signal });
    if (!response.ok) throw new Error(`读取记录失败（HTTP ${response.status}）`);
    return response.json() as Promise<{ items: TimelineItem[]; next_cursor: string | null }>;
  }
  async function loadMore() {
    if (pending || pageRequest.current || refreshing || !cursor) return;
    const request = new AbortController();
    pageRequest.current = request;
    setPaging(true);
    setError(undefined);
    try {
      const page = await readPage(view, filter, cursor, request.signal);
      if (request.signal.aborted) return;
      pagesLoaded.current++;
      setItems((current) => [...current, ...page.items]);
      setCursor(page.next_cursor);
    } catch (e) {
      if (!request.signal.aborted) setError(e instanceof Error ? e.message : "读取失败");
    } finally {
      if (pageRequest.current === request) {
        pageRequest.current = null;
        setPaging(false);
      }
    }
  }
  async function changeView(nextView: "events" | "facts", nextFilter = filter) {
    if (pending || pageRequest.current || refreshing || (nextView === view && nextFilter === filter)) return;
    const request = new AbortController();
    pageRequest.current = request;
    setPaging(true);
    setError(undefined);
    try {
      const page = await readPage(nextView, nextFilter, undefined, request.signal);
      if (request.signal.aborted) return;
      pagesLoaded.current = 1;
      setView(nextView);
      setFilter(nextFilter);
      setItems(page.items);
      setCursor(page.next_cursor);
      setListed(true);
      setRefreshError(undefined);
    } catch (e) {
      if (!request.signal.aborted) setError(e instanceof Error ? e.message : "读取失败");
    } finally {
      if (pageRequest.current === request) {
        pageRequest.current = null;
        setPaging(false);
      }
    }
  }
  async function addOwnedItem(purchaseItem: Record<string, unknown>) {
    setPending(true);
    setDetailError(undefined);
    try {
      const receipt = await execute(
        "life.save_owned_item",
        {
          purchase_item_id: String(purchaseItem.id),
          reuse_purchase_link: true,
          name: String(purchaseItem.raw_name ?? "物品"),
          ownership_state: "owned",
          documents: [],
        },
        `owned-item:purchase:${String(purchaseItem.id)}`,
      );
      const ref = receipt.resources.find((item) => item.type === "owned_item");
      if (ref) setOwned((current) => ({ ...current, [String(purchaseItem.id)]: ref.id }));
      await onChanged();
    } catch (caught) {
      if (activeDetail.current === detailScope)
        setDetailError(caught instanceof Error ? caught.message : "加入物品失败");
    } finally {
      if (activeDetail.current === detailScope) setPending(false);
    }
  }
  async function trackConsumable(item: Record<string, unknown>) {
    if (!detail) return;
    setPending(true);
    setDetailError(undefined);
    try {
      await execute(
        "money.set_use_cycle",
        {
          purchase_record_id: String(detail.record_id),
          purchase_item_id: String(item.id),
          reuse_purchase_link: true,
          item_name: String(item.raw_name),
          started_on: String(detail.occurred_on),
          time_zone: String(detail.time_zone),
          state: "active",
          usage_state: "pending",
          quantity_unit: "count",
          note: "从已有购买建立，开封日期和当前余量待确认",
        },
        `consumable-purchase:${String(item.id)}`,
      );
      await onChanged();
      setTracked((current) => new Set([...current, String(item.id)]));
    } catch (e) {
      if (activeDetail.current === detailScope) setDetailError(e instanceof Error ? e.message : "追踪失败");
    } finally {
      if (activeDetail.current === detailScope) setPending(false);
    }
  }
  return (
    <section className="record-browser wide">
      {!selection && capabilities.has("life.day") && (
        <DayMemoryPanel key={routeRevision} headers={headers} canRecall={capabilities.has("life.memories")} />
      )}
      {!selection && (
        <>
          <div className="panel-heading">
            <div>
              <span className="eyebrow">HISTORY</span>
              <h2>统一记录</h2>
            </div>
            <label>
              筛选
              <select
                aria-label="筛选记录领域"
                value={filter}
                disabled={initialLoading || pending || paging || refreshing}
                onChange={(event) => void changeView(view, event.target.value as typeof filter)}
              >
                <option value="all">全部</option>
                {Object.entries(labels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="event-view-switch">
            {(["events", "facts"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                disabled={initialLoading || pending || paging || refreshing}
                aria-pressed={view === mode}
                onClick={() => void changeView(mode)}
              >
                {mode === "events" ? "生活事件" : "全部数据"}
              </button>
            ))}
          </div>
        </>
      )}
      {error && !selection && <p className="inline-error">{error}</p>}
      {listError && !selection && !refreshing && (
        <p role="alert">
          {listError}{" "}
          <button
            type="button"
            disabled={paging || pending || initialLoading}
            onClick={() => setRefreshRetry((count) => count + 1)}
          >
            重试刷新
          </button>
        </p>
      )}
      {!selection && (
        <>
          <ol className="record-list">
            <RecordBatches rows={rows} render={recordRow} />
          </ol>
          {!rows.length &&
            (initialLoading || pending || paging || refreshing ? (
              <p role="status">正在读取记录…</p>
            ) : (
              !listError && <p>当前筛选没有记录。</p>
            ))}
          {cursor && (
            <button
              type="button"
              className="secondary load-more"
              disabled={initialLoading || pending || paging || refreshing}
              onClick={() => void loadMore()}
            >
              {paging ? "读取中…" : "加载更早记录"}
            </button>
          )}
        </>
      )}
      {!selection && (
        <PersonalRecords headers={headers} execute={executeFromList} capabilities={capabilities} />
      )}
      {!selection && capabilities.has("life.purchase_prices") && (
        <PurchasePricePanel
          key={"prices:" + routeRevision}
          headers={headers}
          execute={execute}
          canWrite={capabilities.has("life.set_price_spec")}
        />
      )}{" "}
      {!selection && capabilities.has("life.interval_events") && (
        <IntervalEvents headers={headers} execute={execute} capabilities={capabilities} />
      )}{" "}
      {!selection && capabilities.has("life.dish_preferences") && (
        <DishPreferences
          headers={headers}
          execute={execute}
          canWrite={capabilities.has("life.save_dish_preference")}
        />
      )}{" "}
      {selection && (
        <section className="record-detail">
          {history.state?.fromSearch && (
            <button type="button" className="secondary" onClick={() => history.back()}>
              ← 返回搜索结果
            </button>
          )}{" "}
          <a
            className="detail-close"
            href={
              returnTo?.href ?? (selection.domain === "money" ? "?tab=record&section=money" : "?tab=record")
            }
          >
            ← {returnTo?.label ?? (selection.domain === "money" ? "返回消费与账单" : "返回记录")}
          </a>
          {detailError && (
            <p role="alert" className="inline-error">
              {detailError}
              {!detail && (
                <button type="button" onClick={() => void readDetail()}>
                  重试读取详情
                </button>
              )}
            </p>
          )}
          {!detail && !detailError && <p role="status">正在读取详情…</p>}
          {detail && (
            <RecordDetailContent
              key={`detail:${selection.id}`}
              value={detail}
              selection={selection}
              headers={headers}
              capabilities={capabilities}
            />
          )}
          {!templateFoods && <p role="status">原餐有不完整的食物数据，请先更正后再复用。</p>}
          {templateFoods && templateFoods.length > 0 && capabilities.has("life.record_meal") && (
            <RepeatMeal
              key={"repeat-" + selection.id + String(detail?.revision)}
              foods={templateFoods}
              mealType={String(detail?.meal_type ?? "other")}
              execute={execute}
              onRecorded={onChanged}
            />
          )}
          {templateFoods && templateFoods.length > 0 && capabilities.has("life.save_meal_template") && (
            <MealTemplateEditor
              key={"template-" + selection.id + String(detail?.revision)}
              execute={execute}
              initialItems={templateFoods}
            />
          )}{" "}
          {detail &&
            capabilities.has("life.save_owned_item") &&
            Array.isArray(detail.purchase_items) &&
            detail.purchase_items.length > 0 && (
              <section className="purchase-to-items">
                <h3>加入我的物品</h3>
                <p>仅选择确实由你持有的购买明细，不会自动导入整张订单。</p>
                {detail.purchase_items.map((value, index) => {
                  const item =
                    value && typeof value === "object" && !Array.isArray(value)
                      ? (value as Record<string, unknown>)
                      : {};
                  return owned[String(item.id)] ? (
                    <a
                      key={String(item.id)}
                      href={`?${new URLSearchParams({ tab: "record", section: "items", item: owned[String(item.id)]! })}`}
                    >
                      查看{String(item.raw_name ?? "物品")}并设置售后期限
                    </a>
                  ) : (
                    <button
                      key={String(item.id ?? index)}
                      type="button"
                      className="secondary"
                      disabled={pending || typeof item.id !== "string"}
                      onClick={() => void addOwnedItem(item)}
                    >
                      {String(item.raw_name ?? "购买明细")}
                    </button>
                  );
                })}
              </section>
            )}{" "}
          {detail &&
            capabilities.has("money.set_use_cycle") &&
            Array.isArray(detail.purchase_items) &&
            detail.purchase_items.length > 0 && (
              <section>
                <h3>追踪消耗品</h3>
                <p>咖啡、燕麦、刷头、纸品等可关联待使用记录，购买金额不会再记一次。</p>
                {detail.purchase_items.map((value, index) => {
                  const item = value as Record<string, unknown>;
                  return (
                    <button
                      key={String(item.id ?? index)}
                      className="secondary"
                      disabled={pending || tracked.has(String(item.id))}
                      onClick={() => void trackConsumable(item)}
                    >
                      {tracked.has(String(item.id)) ? "已加入：" : "追踪："}
                      {String(item.raw_name)}
                    </button>
                  );
                })}
              </section>
            )}{" "}
          {detail &&
            Array.isArray(detail.purchase_items) &&
            detail.purchase_items.length > 0 &&
            detail.state === "confirmed" &&
            capabilities.has("life.purchase_prices") && (
              <PurchasePricePanel
                key={"PurchasePricePanel:" + String(detail.record_id)}
                lines={detail.purchase_items}
                headers={headers}
                execute={execute}
                canWrite={capabilities.has("life.set_price_spec")}
              />
            )}{" "}
          {detail &&
            detail.kind === "record" &&
            detail.state === "confirmed" &&
            capabilities.has("life.amount_evidence") && (
              <AmountEvidencePanel
                key={"AmountEvidencePanel:" + String(detail.record_id)}
                headers={headers}
                record={String(detail.record_id)}
                paid={String(
                  (detail.money_entry as { amount?: string } | null)?.amount ??
                    (detail.purchase as { amount?: string } | null)?.amount ??
                    "",
                )}
                execute={execute}
                canWrite={capabilities.has("life.save_amount_evidence")}
              />
            )}{" "}
          {detail &&
            Boolean(detail.purchase) &&
            detail.state === "confirmed" &&
            capabilities.has("life.dish_preferences") && (
              <DishPreferences
                key={"DishPreferences:" + String(detail.record_id)}
                headers={headers}
                detail={detail}
                execute={execute}
                canWrite={capabilities.has("life.save_dish_preference")}
              />
            )}{" "}
          {detail &&
            Boolean(detail.purchase) &&
            detail.state === "confirmed" &&
            capabilities.has("life.correct_purchase") && (
              <PurchaseExperiencePanel
                key={`${String(detail.record_id)}:${String(detail.revision)}`}
                detail={detail}
                execute={execute}
                onChanged={refreshDetail}
              />
            )}{" "}
          {detail &&
            detail.kind === "record" &&
            detail.state === "confirmed" &&
            capabilities.has("life.link_meal_consumption") && (
              <MealConsumptionLink
                key={`meal-link:${String(detail.record_id)}`}
                detail={detail}
                headers={headers}
                execute={execute}
                onChanged={refreshDetail}
              />
            )}{" "}
          {voidTarget && capabilities.has(voidTarget.capability) && (
            <VoidRecordForm
              label={voidTarget.label}
              onVoid={async (reason) => {
                await execute(
                  voidTarget.capability,
                  { ...voidTarget.input, reason },
                  `record:void:${selection.id}:${voidTarget.input.expected_revision}`,
                );
                setItems((current) =>
                  current.filter((item) => item.id !== selection.id && item.record_id !== selection.id),
                );
                if (detail) publishDetail({ ...detail, state: "voided" });
                await onChanged();
              }}
            />
          )}
          {detail &&
            fields &&
            detail.state !== "voided" &&
            (canCorrectDetail(detail, capabilities) ||
              (isMeal &&
                ["life.correct_intake", "life.add_intake", "life.remove_intake"].some((action) =>
                  capabilities.has(action),
                ))) && (
              <details className="detail-meta">
                <summary>{detail.kind === "meal" ? "编辑餐次" : "更正这条记录"}</summary>
                {canCorrectDetail(detail, capabilities) && (
                  <EditForm
                    kind={detailEditKind(detail)!}
                    fields={fields}
                    setFields={setFields}
                    pending={pending}
                    submit={correct}
                  />
                )}
                {isMeal &&
                  Array.isArray(detail.items) &&
                  typeof detail.meal_id === "string" &&
                  typeof detail.revision === "number" &&
                  ["life.correct_intake", "life.add_intake", "life.remove_intake"].some((action) =>
                    capabilities.has(action),
                  ) && (
                    <MealIntakeEditor
                      items={detail.items}
                      mealId={detail.meal_id}
                      revision={detail.revision}
                      capabilities={capabilities}
                      execute={execute}
                      onChanged={refreshDetail}
                    />
                  )}
              </details>
            )}
        </section>
      )}
    </section>
  );
}
function EditForm({
  kind,
  fields,
  setFields,
  pending,
  submit,
}: {
  kind: "health" | "money" | "meal";
  fields: EditableRecordFields;
  setFields: (value: EditableRecordFields) => void;
  pending: boolean;
  submit: (event: FormEvent) => Promise<void>;
}) {
  return (
    <form className="detail-edit" onSubmit={submit}>
      <h3>修正事实</h3>
      <label>
        发生日
        <input
          type="date"
          required
          value={fields.occurredOn}
          onChange={(event) => setFields({ ...fields, occurredOn: event.target.value })}
        />
      </label>
      <label>
        时区
        <input
          required
          value={fields.timeZone}
          onChange={(event) => setFields({ ...fields, timeZone: event.target.value })}
        />
      </label>
      {kind === "health" ? (
        <>
          <label>
            指标
            <select
              value={fields.healthMetric}
              onChange={(event) =>
                setFields({
                  ...fields,
                  healthMetric: event.target.value as EditableRecordFields["healthMetric"],
                })
              }
            >
              <option value="weight">体重</option>
              <option value="body_fat">体脂率</option>
              <option value="heart_rate">心率</option>
              <option value="blood_pressure_systolic">收缩压</option>
              <option value="blood_pressure_diastolic">舒张压</option>
              <option value="temperature">体温</option>
              <option value="sleep_duration">睡眠时长</option>
              <option value="steps">步数</option>
              <option value="custom">其他</option>
            </select>
          </label>
          <label>
            值
            <input
              required
              inputMode="decimal"
              value={fields.healthValue}
              onChange={(event) => setFields({ ...fields, healthValue: event.target.value })}
            />
          </label>
          <label>
            单位
            <input
              required
              value={fields.healthUnit}
              onChange={(event) => setFields({ ...fields, healthUnit: event.target.value })}
            />
          </label>
          <label>
            标签
            <input
              value={fields.healthLabel}
              onChange={(event) => setFields({ ...fields, healthLabel: event.target.value })}
            />
          </label>
        </>
      ) : kind === "money" ? (
        <>
          <label>
            金额
            <input
              required
              inputMode="decimal"
              value={fields.amount}
              onChange={(event) => setFields({ ...fields, amount: event.target.value })}
            />
          </label>
          <label>
            币种
            <input
              required
              value={fields.currency}
              onChange={(event) => setFields({ ...fields, currency: event.target.value })}
            />
          </label>
          <label>
            交易对方
            <input
              value={fields.counterparty}
              onChange={(event) => setFields({ ...fields, counterparty: event.target.value })}
            />
          </label>
          <label>
            分类
            <input
              value={fields.category}
              onChange={(event) => setFields({ ...fields, category: event.target.value })}
            />
          </label>
          <PaymentMethodSelect
            value={fields.paymentMethod}
            onChange={(paymentMethod) => setFields({ ...fields, paymentMethod })}
          />
        </>
      ) : (
        <label>
          餐次
          <select
            value={fields.mealType}
            onChange={(event) =>
              setFields({ ...fields, mealType: event.target.value as EditableRecordFields["mealType"] })
            }
          >
            <option value="breakfast">早餐</option>
            <option value="lunch">午餐</option>
            <option value="dinner">晚餐</option>
            <option value="snack">加餐</option>
            <option value="other">其他</option>
          </select>
        </label>
      )}
      <label className="full">
        备注
        <textarea
          value={fields.note}
          onChange={(event) => setFields({ ...fields, note: event.target.value })}
        />
      </label>
      <label className="full">
        修正原因
        <input
          required
          value={fields.reason}
          onChange={(event) => setFields({ ...fields, reason: event.target.value })}
        />
      </label>
      <button disabled={pending}>{pending ? "保存修正中…" : "保存修正"}</button>
    </form>
  );
}
