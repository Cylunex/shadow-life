import { useEffect, useState } from "react";
import {
  captureMomentsResult,
  type CaptureMomentsResult,
  captureRecordResultSchema,
  captureWorkspaceResultSchema,
  localDate,
  type PaymentResult,
} from "@shadow/contracts";
import { localDay } from "./travel-time.js";
import { paymentMethodLabel } from "./PaymentMethodSelect.js";

type Workspace = Pick<
  ReturnType<typeof captureWorkspaceResultSchema.parse>,
  "orders" | "ungrouped_payments" | "truncated"
>;
type Order = Workspace["orders"][number];
type Access = { headers: HeadersInit; capabilities: ReadonlySet<string> };
type Filters = { day: string; reviewOnly: boolean };
type Card = { order?: Order; result?: PaymentResult | undefined };
const channels = new Map(
  Object.entries({
    wechat: "微信支付",
    alipay: "支付宝",
    jd: "京东",
    meituan: "美团",
    taobao: "淘宝",
    generic: "其他",
  }),
);
const labels = { linked: "已关联原账", unrecorded: "尚未入账", conflict: "待核对", saved: "仅保存材料" };

function segmentSummary(raw: unknown) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
  const data = raw as Record<string, unknown>;
  const indices = (key: string) => {
    const values = data[key];
    return Array.isArray(values)
      ? values.filter((n) => Number.isInteger(n) && n > 0 && n <= 32).join("、")
      : "";
  };
  const missing = indices("missing_parts"),
    unreadable = indices("unreadable_parts"),
    conflicts = indices("conflicting_parts");
  return [
    typeof data.expected_parts === "number" && typeof data.readable_parts === "number"
      ? "可核对 " + data.readable_parts + "/" + data.expected_parts + " 段"
      : "段序待核对",
    missing && "缺第 " + missing + " 段",
    unreadable && "第 " + unreadable + " 段未识别",
    conflicts && "第 " + conflicts + " 段内容冲突",
  ]
    .filter(Boolean)
    .join(" · ");
}

function evidence(fields: string | undefined) {
  if (!fields) return {};
  try {
    const row: unknown = JSON.parse(fields);
    if (row && typeof row === "object" && !Array.isArray(row)) {
      const value = (key: string) => {
        const raw = (row as Record<string, unknown>)[key];
        return typeof raw === "string" ? raw : undefined;
      };
      return {
        merchant: value("merchant"),
        time: value("payment_time") ?? value("order_time"),
        coverage: segmentSummary((row as Record<string, unknown>).coverage),
        products: value("product"),
        observed: value("paid_amount"),
        method: value("payment_method_label"),
        currency: value("payment_currency") === "CNY" ? " CNY" : "",
      };
    }
  } catch {
    /* Old material can lack a readable snapshot. Keep its server status. */
  }
  return {};
}

function captureHref({ day, reviewOnly }: Filters, id: string, source = false) {
  return (
    "?" +
    new URLSearchParams({
      tab: "record",
      section: "money",
      money_tab: "captures",
      capture_day: day,
      ...(reviewOnly ? { capture_review: "1" } : {}),
      domain: source ? "library" : "money",
      kind: source ? "activity_capture" : "money_entry",
      id,
    })
  );
}

// Current reads can confirm an association, never which historical command created it.
function status({ order, result }: Card) {
  if (order?.conflict || result?.outcome === "conflict") return "conflict";
  if (result?.outcome === "created" || result?.outcome === "linked")
    return result.record_id ? "linked" : "unknown";
  if (result) return result.outcome;
  if (order?.record_id) return "linked";
  return "unknown";
}
function review(card: Card) {
  const state = status(card);
  return (
    state === "conflict" ||
    state === "unrecorded" ||
    (state === "unknown" &&
      card.order?.status === "paid" &&
      ["wechat", "alipay"].includes(card.order.platform))
  );
}

export function PaymentSummary({
  card,
  filters,
  capabilities,
}: {
  card: Card;
  filters: Filters;
  capabilities: ReadonlySet<string>;
}) {
  if (!capabilities.has("money.records")) return null;
  const { order, result } = card;
  const state = status(card),
    platform = result?.platform ?? order?.platform ?? "generic";
  const fields = evidence(order?.fields);
  const record = result ? result.record_id : order?.record_id;
  const related =
    capabilities.has("life.capture_moments") &&
    state !== "conflict" &&
    !record &&
    (result?.related_record_id ?? order?.related_record_id);
  const reason = result && result.outcome === state ? result.reason : undefined;
  const refund = result?.entry_type === "refund";
  const heading =
    refund && state === "linked" ? "已关联退款" : state === "unknown" ? "入账状态未确认" : labels[state];
  return (
    <>
      <h3>
        {heading} · {channels.get(platform) ?? platform}
      </h3>
      {order && (
        <small>
          {[fields.merchant, fields.time, order.external_id, order.source_count + " 份材料"]
            .filter(Boolean)
            .join(" · ")}
        </small>
      )}
      {fields.coverage && (
        <>
          <p>
            {fields.coverage}
            {!fields.merchant && " · 商户待核对"}
            {fields.observed && " · 页面实付 " + fields.observed}
          </p>
          {fields.products && (
            <details>
              <summary>查看订单商品</summary>
              <p>{fields.products}</p>
            </details>
          )}
        </>
      )}
      {reason && reason !== heading && <p>{reason}</p>}
      {state === "conflict" && !reason && <p>付款证据有冲突，请核对来源与原账。</p>}
      {result && (
        <div className="payment-facts">
          {result.amount && (
            <span>
              页面金额{" "}
              <b>
                {result.amount}
                {state !== "conflict" && fields.currency}
              </b>
            </span>
          )}
          {result.record_amount && (
            <span>
              {refund ? "退款流水" : "原账"} <b>{result.record_amount}</b>
            </span>
          )}
          {result.payment_method && <span>付款方式 {paymentMethodLabel(result.payment_method)}</span>}
          {record && <span>{result.category ? "分类 " + result.category : "未分类"}</span>}
        </div>
      )}
      {record && fields.coverage && (
        <small>
          账本编号 <bdi style={{ overflowWrap: "anywhere" }}>{record}</bdi>
        </small>
      )}
      {fields.method && <small>页面扣款方式 · {fields.method}</small>}
      {result?.refund_observed && <p>页面累计已退 {result.refund_observed} · 实际到账请核对退款流水</p>}
      {state === "unrecorded" && !reason && <p>请在付款应用打开完整的单笔交易详情，再用手机补录。</p>}
      {refund && result.related_record_id && (
        <a href={captureHref(filters, result.related_record_id)}>查看原付款</a>
      )}
      {related && <a href={captureHref(filters, related)}>查看相关消费线索 · 尚未关联</a>}
      {record && (
        <a href={captureHref(filters, record)}>
          {refund ? "查看退款与来源" : "查看消费与来源"}
          {capabilities.has("money.correct_entry")
            ? state === "conflict"
              ? "，核对并更正原账"
              : "，更正本笔分类"
            : ""}{" "}
          →
        </a>
      )}
    </>
  );
}

function OrderSources({ id, headers, filters }: { id: string; headers: HeadersInit; filters: Filters }) {
  const [ids, setIds] = useState<string[]>();
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    async function read() {
      const response = await fetch("/api/life/capture-records/capture_order/" + encodeURIComponent(id), {
        headers,
        signal: controller.signal,
        cache: "no-store",
      });
      if (!response.ok) throw Error();
      const detail = captureRecordResultSchema.parse(await response.json());
      if (detail.kind !== "capture_order" || detail.record.id !== id) throw Error();
      if (!controller.signal.aborted) setIds(detail.record.source_ids);
    }
    void read().catch(() => {
      if (!controller.signal.aborted) setError(true);
    });
    return () => controller.abort();
  }, [id, headers]);
  if (error) return <p role="alert">材料已变化或无权查看，请刷新后重试。</p>;
  if (!ids) return <p role="status">正在读取来源…</p>;
  return ids.length ? (
    <div className="panel-actions">
      {ids.map((source, i) => (
        <a key={source} href={captureHref(filters, source, true)}>
          查看原文 {i + 1} →
        </a>
      ))}
    </div>
  ) : (
    <p>暂无可见原文。</p>
  );
}

function PaymentCard({ card, headers, capabilities, filters }: Access & { card: Card; filters: Filters }) {
  const [open, setOpen] = useState(false);
  const { order, result } = card;
  return (
    <article className="detail-section payment-card" data-review={review(card)}>
      <PaymentSummary card={card} filters={filters} capabilities={capabilities} />
      {capabilities.has("life.activity_source") && (
        <>
          {result && <a href={captureHref(filters, result.capture_id, true)}>查看原文 →</a>}
          {order && capabilities.has("life.capture_record") && (
            <details onToggle={(e) => setOpen(e.currentTarget.open)}>
              <summary>查看订单全部来源</summary>
              {open && <OrderSources id={order.id} headers={headers} filters={filters} />}
            </details>
          )}
        </>
      )}
    </article>
  );
}

export function PaymentCaptureList({
  workspace,
  headers,
  capabilities,
  day,
  reviewOnly,
}: Access & Filters & { workspace: Workspace }) {
  if (!capabilities.has("money.records")) return null;
  const cards: Card[] = [
    ...workspace.orders.map((order) => ({ order, result: order.payment_result })),
    ...(workspace.ungrouped_payments ?? []).map((result) => ({ result })),
  ];
  const visible = reviewOnly ? cards.filter(review) : cards;
  return (
    <div className="payment-cards">
      {workspace.truncated && <p role="status">当天采集较多，仅显示服务端本次返回的材料。</p>}
      {visible.length === 0 && (
        <p>{reviewOnly ? "当前列表没有待核对的付款。" : "当前日期没有可见的采集订单或付款材料。"}</p>
      )}
      {visible.map((card) => (
        <PaymentCard
          key={card.order?.id ?? card.result?.capture_id}
          card={card}
          headers={headers}
          capabilities={capabilities}
          filters={{ day, reviewOnly }}
        />
      ))}
    </div>
  );
}

export function PaymentCaptures({
  headers,
  capabilities,
  timeZone,
  initialDay,
}: Access & { timeZone: string; initialDay: string }) {
  const params = new URLSearchParams(location.search);
  const parsed = localDate.safeParse(params.get("capture_day"));
  const [day, setDay] = useState(parsed.success ? parsed.data : initialDay || localDay(timeZone));
  const [moments, setMoments] = useState(false);
  const [reviewOnly, setReviewOnly] = useState(params.get("capture_review") === "1");
  const [version, setVersion] = useState(0);
  const [read, setRead] = useState<{ query: string; data?: Workspace }>();
  function update(filters: Filters) {
    const search = new URLSearchParams(location.search);
    search.set("capture_day", filters.day);
    if (filters.reviewOnly) search.set("capture_review", "1");
    else search.delete("capture_review");
    history.replaceState(history.state, "", "?" + search);
    setMoments(false);
    setDay(filters.day);
    setReviewOnly(filters.reviewOnly);
  }
  const query = new URLSearchParams({ date: day, time_zone: timeZone }).toString();
  const current = read?.query === query ? read : undefined;
  useEffect(() => {
    const controller = new AbortController();
    function refreshVisibility() {
      setRead(undefined);
      if (document.hidden) controller.abort();
      else setVersion((v) => v + 1);
    }
    document.addEventListener("visibilitychange", refreshVisibility);
    setRead(undefined);
    async function load() {
      const response = await fetch("/api/life/capture-workspace?" + query, {
        headers,
        signal: controller.signal,
        cache: "no-store",
      });
      if (!response.ok) throw Error();
      const { orders, ungrouped_payments, truncated } = captureWorkspaceResultSchema.parse(
        await response.json(),
      );
      if (!controller.signal.aborted) setRead({ query, data: { orders, ungrouped_payments, truncated } });
    }
    if (!document.hidden)
      void load().catch(() => {
        if (!controller.signal.aborted) setRead({ query });
      });
    return () => {
      controller.abort();
      document.removeEventListener("visibilitychange", refreshVisibility);
    };
  }, [headers, query, version]);
  return (
    <section aria-label="付款采集">
      <div className="panel-actions">
        <label className="workspace-date">
          采集日期
          <input
            type="date"
            value={day}
            onChange={(e) => {
              if (e.target.value) update({ day: e.target.value, reviewOnly });
            }}
          />
        </label>
        <button
          type="button"
          aria-pressed={!moments && !reviewOnly}
          onClick={() => update({ day, reviewOnly: false })}
        >
          全部材料
        </button>
        <button
          type="button"
          aria-pressed={!moments && reviewOnly}
          onClick={() => update({ day, reviewOnly: true })}
        >
          待核对
        </button>
        {capabilities.has("life.capture_moments") && capabilities.has("money.records") && (
          <button type="button" aria-pressed={moments} onClick={() => setMoments(true)}>
            凭证回顾
          </button>
        )}
        <button type="button" className="secondary" onClick={() => setVersion((v) => v + 1)}>
          刷新
        </button>
      </div>
      {!current ? (
        <p role="status">正在读取付款采集…</p>
      ) : !current.data ? (
        <p role="alert">无法读取付款采集，请确认权限后刷新。</p>
      ) : moments && capabilities.has("life.capture_moments") && capabilities.has("money.records") ? (
        <MomentReview
          key={query + version}
          headers={headers}
          capabilities={capabilities}
          day={day}
          timeZone={timeZone}
          reviewOnly={reviewOnly}
        />
      ) : (
        <PaymentCaptureList
          workspace={current.data}
          headers={headers}
          capabilities={capabilities}
          day={day}
          reviewOnly={reviewOnly}
        />
      )}
    </section>
  );
}
function MomentReview({
  day,
  timeZone,
  headers,
  capabilities,
  reviewOnly,
}: Access & Filters & { timeZone: string }) {
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  const [focus, setFocus] = useState("payment");
  const [page, setPage] = useState<{ before_id?: string; expand_id?: string; after_source_id?: string }>({});
  const [history, setHistory] = useState<(typeof page)[]>([]);
  const [response, setResponse] = useState<CaptureMomentsResult>();
  const [error, setError] = useState(false);
  const [version, setVersion] = useState(0);
  function go(next: typeof page) {
    setHistory([...history, page]);
    setPage(next);
  }
  function reset() {
    setPage({});
    setHistory([]);
  }
  useEffect(() => {
    const controller = new AbortController();
    setResponse(undefined);
    setError(false);
    async function load() {
      const end = new Date(day + "T00:00:00Z");
      end.setUTCDate(end.getUTCDate() + 1);
      const params = new URLSearchParams({
        from_on: day,
        to_on_exclusive: end.toISOString().slice(0, 10),
        time_zone: timeZone,
        q: query,
        focus,
        view: focus === "all" ? "moments" : "review",
        ...page,
      });
      const res = await fetch("/api/life/capture/moments?" + params, {
        headers,
        signal: controller.signal,
        cache: "no-store",
      });
      if (!res.ok) throw Error();
      const data = captureMomentsResult.parse(await res.json());
      if (!controller.signal.aborted) setResponse(data);
    }
    void load().catch(() => {
      if (!controller.signal.aborted) setError(true);
    });
    return () => controller.abort();
  }, [day, timeZone, headers, page, focus, query, version]);
  const clock = new Intl.DateTimeFormat("zh-CN", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const filters = { day, reviewOnly };
  return (
    <section aria-label="手机凭证回顾">
      <form
        className="panel-actions"
        onSubmit={(event) => {
          event.preventDefault();
          setQuery(draft.trim());
          reset();
        }}
      >
        <input
          type="search"
          aria-label="搜索采集原文"
          placeholder="标题、关键词或应用"
          maxLength={200}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        <select
          aria-label="材料类型"
          value={focus}
          onChange={(event) => {
            setFocus(event.target.value);
            reset();
          }}
        >
          <option value="payment">付款凭证</option>
          <option value="order">订单</option>
          <option value="after_sale">售后进展</option>
          <option value="all">浏览片段</option>
        </select>
        <button type="submit">查找</button>
        {!!history.length && (
          <button
            type="button"
            onClick={() => {
              setPage(history.at(-1)!);
              setHistory(history.slice(0, -1));
            }}
          >
            返回上页
          </button>
        )}
      </form>
      {error ? (
        <button
          type="button"
          onClick={() => {
            reset();
            setVersion((v) => v + 1);
          }}
        >
          重新读取片段
        </button>
      ) : !response ? (
        <p role="status">正在查找材料…</p>
      ) : (
        <>
          <p>
            {response.total} 个片段 · {response.usage_days.length ? "有应用使用时段" : "未收到应用使用时段"} ·
            首末观察时间仅供定位
          </p>
          <div className="payment-cards">
            {response.items.map((group) => (
              <article className="detail-section payment-card" key={group.id}>
                <h3>
                  {clock.format(new Date(group.first_at))} 至 {clock.format(new Date(group.last_at))}
                </h3>
                <small>
                  {group.source_count} 条来源 · {group.match_count} 条匹配
                  {!page.expand_id && group.hidden_payments > 0
                    ? " · 另有 " + group.hidden_payments + " 条付款材料"
                    : ""}
                </small>
                {group.sources.map((source) => (
                  <div key={source.id}>
                    <p>
                      {source.matched ? "" : "上下文 · "}
                      {source.label}
                    </p>
                    {source.conflict && <strong>来源冲突，请核对原文</strong>}
                    {source.after_sale && <small>售后页面线索，到账以退款流水为准</small>}
                    <div className="panel-actions">
                      {capabilities.has("life.activity_source") && (
                        <a href={captureHref(filters, source.id, true)}>查看原文</a>
                      )}
                      {source.record_id && <a href={captureHref(filters, source.record_id)}>查看原账</a>}
                      {source.related_record_id && (
                        <a href={captureHref(filters, source.related_record_id)}>相关消费线索</a>
                      )}
                    </div>
                  </div>
                ))}
                {!page.expand_id && group.source_count > group.sources.length && (
                  <button type="button" onClick={() => go({ expand_id: group.id })}>
                    展开全部来源
                  </button>
                )}
                {group.next_source_id && (
                  <button
                    type="button"
                    onClick={() => go({ expand_id: group.id, after_source_id: group.next_source_id! })}
                  >
                    更多来源
                  </button>
                )}
              </article>
            ))}
          </div>
          {response.next_before_id && (
            <button type="button" onClick={() => go({ before_id: response.next_before_id! })}>
              更早的片段
            </button>
          )}
        </>
      )}
    </section>
  );
}
