import { lifeReviewsResultSchema } from "@shadow/contracts";
import { decimalChange, periodLength, precedingPeriod, quickPeriods } from "./period-comparison.js";
import { selectionHref } from "./record-detail.js";
import { useEffect, useRef, useState } from "react";
import type { Execute } from "./command-controller.js";
import { formatMoneyAmount } from "./money-display.js";

type Review = ReturnType<typeof lifeReviewsResultSchema.parse>["items"][number];
type Domain = Review["domains"][number];

async function read(headers: HeadersInit, filters: Record<string, string>, signal?: AbortSignal) {
  const response = await fetch("/api/life/reviews?" + new URLSearchParams(filters), {
    headers,
    ...(signal ? { signal } : {}),
  });
  if (!response.ok) throw Error(`读取复盘失败（HTTP ${response.status}）`);
  return lifeReviewsResultSchema.parse(await response.json());
}
const domainLabels = {
  money: "收支",
  meals: "饮食",
  health: "健康",
  items: "物品",
  library: "资料",
} as const;
const reviewDomains = Object.keys(domainLabels) as (keyof typeof domainLabels)[];
const domainCapabilities = {
  money: "money.records",
  meals: "life.list_meals",
  health: "health.records",
  items: "life.owned_items",
  library: "library.records",
} as const;
const countLabels = {
  money: {},
  meals: { records: "餐食记录", recorded_days: "有餐食记录的天数", day_coverage: "记录覆盖率" },
  health: {
    measurements: "健康测量",
    workouts: "训练",
    active_days: "有健康记录的天数",
    day_coverage: "记录覆盖率",
  },
  items: { idle_owned: "持有且未填启用日" },
  library: { captured: "收藏资料", reading_activity: "阅读进度有更新的资料" },
};
const ownershipLabels = { owned: "持有", gifted: "送出", returned: "退回", disposed: "处置", lost: "遗失" };
const currencyLabels = {
  gross_expense: "支出",
  refund: "退款",
  income: "收入",
  net_spending: "净支出",
  net_cashflow: "净现金流",
};
const coverageLabels = {
  records: "记录数",
  days_recorded: "有记录的天数",
  period_days: "区间天数",
  evidence_included: "纳入证据数",
  evidence_truncated: "证据是否截断",
};
const percent = new Intl.NumberFormat("zh-CN", { style: "percent", maximumFractionDigits: 1 });
const iso = (date: Date) => new Intl.DateTimeFormat("en-CA").format(date);

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function MetricValues({
  values,
  labels,
  baseline,
  currency,
}: {
  values: Record<string, unknown>;
  labels: Record<string, string>;
  baseline?: Record<string, unknown> | undefined;
  currency?: string;
}) {
  function show(key: string, value: unknown) {
    if (typeof value === "boolean") return value ? "是" : "否";
    if (typeof value !== "number" && typeof value !== "string") return "无记录";
    if (currency) return formatMoneyAmount(value, currency);
    return key === "day_coverage" && typeof value === "number" ? percent.format(value) : String(value);
  }
  return (
    <dl className="review-metrics">
      {Object.entries(labels).map(([key, label]) => {
        const value = values[key],
          prior = baseline?.[key];
        if (value == null && prior == null) return null;
        const delta =
          currency && prior != null && value != null
            ? decimalChange(String(value), String(prior))
            : undefined;
        return (
          <div key={key}>
            <dt>{label}</dt>
            <dd>
              {show(key, value)}
              {baseline && (
                <small>
                  对照 {show(key, prior)}
                  {delta && ` · 差额 ${delta}`}
                </small>
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

function ReviewMetrics({
  review,
  other,
  coverage = false,
}: {
  review: Review;
  other?: Review | undefined;
  coverage?: boolean;
}) {
  const values = coverage ? review.coverage : review.metrics;
  const baseline = coverage ? other?.coverage : other?.metrics;
  return review.domains.map((domain) => {
    const fields = object(values[domain]),
      prior = baseline ? object(baseline[domain]) : undefined;
    const totals = Array.isArray(fields.totals) ? fields.totals.map(object) : [];
    const previous = Array.isArray(prior?.totals) ? prior.totals.map(object) : [];
    const currencies = [...new Set([...totals, ...previous].map((row) => String(row.currency)))];
    const { days_recorded, period_days, ...inventoryCoverage } = coverageLabels;
    return (
      <section className="review-domain" key={domain}>
        <h3>
          {domainLabels[domain]}
          {domain === "items" && " · 生成时状态"}
        </h3>
        {domain === "money" && !coverage ? (
          currencies.length ? (
            currencies.map((currency) => {
              const row = totals.find((v) => v.currency === currency),
                old = previous.find((v) => v.currency === currency);
              return (
                <div key={currency}>
                  <h4>
                    {currency} · {String(row?.entries ?? 0)} 笔{other && ` · 对照 ${old?.entries ?? 0} 笔`}
                  </h4>
                  <MetricValues
                    currency={currency}
                    values={row ?? {}}
                    baseline={other ? (old ?? {}) : undefined}
                    labels={currencyLabels}
                  />
                </div>
              );
            })
          ) : (
            <p>区间内没有收支流水。</p>
          )
        ) : (
          <MetricValues
            values={fields}
            baseline={prior}
            labels={
              coverage ? (domain === "items" ? inventoryCoverage : coverageLabels) : countLabels[domain]
            }
          />
        )}
        {!coverage && domain === "items" && (
          <MetricValues
            values={object(fields.by_state)}
            baseline={prior ? object(prior.by_state) : undefined}
            labels={ownershipLabels}
          />
        )}
      </section>
    );
  });
}

function evidenceLink({ type, id }: Review["evidence"][number]) {
  if (type === "library_item")
    return "?" + new URLSearchParams({ tab: "library", section: "browse", item: id });
  if (type === "owned_item") return "?" + new URLSearchParams({ tab: "record", section: "items", item: id });
  if (type === "money_entry") return selectionHref({ domain: "money", kind: type, id });
  if (type === "meal") return selectionHref({ domain: "meals", kind: type, id });
  if (type === "health_measurement" || type === "health_workout_session")
    return selectionHref({ domain: "health", kind: type.slice(7), id });
}
const evidenceLabels: Record<string, string> = {
  money_entry: "收支",
  meal: "餐食",
  health_measurement: "测量",
  health_workout_session: "训练",
  owned_item: "物品",
  library_item: "资料",
};

function Snapshot({ review }: { review: Review }) {
  const [limit, setLimit] = useState(12);
  return (
    <details className="review-evidence">
      <summary>来源与限制 · {review.evidence.length} 条证据</summary>
      {review.limitations.map((note) => (
        <p key={note}>{note}</p>
      ))}
      <p>下方为生成时的来源修订号。链接打开当前记录，内容或权限可能已改变。</p>
      <ul>
        {review.evidence.slice(0, limit).map((ref, index) => {
          const link = evidenceLink(ref),
            label = `${index + 1}. ${evidenceLabels[ref.type] ?? "记录"} · 修订 ${ref.revision}`;
          return <li key={ref.type + ref.id}>{link ? <a href={link}>{label}</a> : label}</li>;
        })}
      </ul>
      {limit < review.evidence.length && (
        <button className="secondary" type="button" onClick={() => setLimit((n) => n + 24)}>
          更多来源
        </button>
      )}
    </details>
  );
}

function ReviewCard({
  review,
  headers,
  disabled,
  regenerate,
  prepare,
}: {
  review: Review;
  headers: HeadersInit;
  disabled: boolean;
  regenerate?: (review: Review) => void;
  prepare?: (review: Review) => void;
}) {
  const [other, setOther] = useState<Review>(),
    [status, setStatus] = useState(""),
    [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState(false);
  const [revision, setRevision] = useState(review.revision - 1);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const prior = precedingPeriod(review);
  async function compare(filters: Record<string, string>) {
    request.current?.abort();
    const ctrl = new AbortController();
    request.current = ctrl;
    setOther(undefined);
    setBusy(true);
    setMissing(false);
    setStatus("");
    try {
      const [result] = (await read(headers, { ...filters, limit: "1" }, ctrl.signal)).items;
      if (ctrl.signal.aborted) return;
      if (!result || result.algorithm_version !== review.algorithm_version) {
        setMissing(!filters.revision && !result);
        setStatus(
          filters.revision
            ? "找不到这次修订。"
            : `尚无 ${filters.from_on} 至 ${filters.to_on} 同时区、同领域的复盘。`,
        );
      } else setOther(result);
    } catch {
      if (!ctrl.signal.aborted) setStatus("对照读取失败，请重试。");
    } finally {
      if (!ctrl.signal.aborted) setBusy(false);
    }
  }
  return (
    <>
      <div className="review-controls">
        {prior && (
          <button
            className="secondary"
            disabled={busy}
            onClick={() =>
              void compare({ ...prior, time_zone: review.time_zone, domains: review.domains.join(",") })
            }
          >
            对照上一期
          </button>
        )}
        {review.revision > 1 && (
          <>
            <label>
              历史修订
              <input
                type="number"
                min={1}
                max={review.revision - 1}
                value={revision || ""}
                onChange={(e) => setRevision(Number(e.target.value))}
              />
            </label>
            <button
              className="secondary"
              disabled={busy || revision < 1 || revision >= review.revision || !Number.isInteger(revision)}
              onClick={() => void compare({ id: review.id, revision: String(revision) })}
            >
              对照修订
            </button>
          </>
        )}
        {other && (
          <button className="secondary" onClick={() => setOther(undefined)}>
            取消对照
          </button>
        )}
      </div>
      {busy ? <p role="status">正在读取对照…</p> : status && <p role="status">{status}</p>}
      {missing && prepare && (
        <button className="secondary" disabled={disabled} onClick={() => prepare(review)}>
          填入上一期日期和领域
        </button>
      )}
      {other && (
        <div className="review-baseline">
          <strong>
            对照 {other.from_on} 至 {other.to_on} · 修订 {other.revision}
          </strong>
          <Snapshot review={other} />
        </div>
      )}
      <ReviewMetrics review={review} other={other} />
      <details>
        <summary>记录覆盖率</summary>
        <ReviewMetrics review={review} other={other} coverage />
      </details>
      <Snapshot review={review} />
      {regenerate && (
        <button
          type="button"
          className="secondary"
          disabled={disabled || busy}
          onClick={() => regenerate(review)}
        >
          按当前事实重算
        </button>
      )}
    </>
  );
}

export function LifeReviewPanel({
  headers,
  capabilities,
  execute,
}: {
  headers: HeadersInit;
  capabilities: ReadonlySet<string>;
  execute: Execute;
}) {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const ranges = quickPeriods(iso(new Date()));
  const available = reviewDomains.filter((k) => capabilities.has(domainCapabilities[k]));
  const editor = useRef<HTMLFormElement>(null);
  const [period, setPeriod] = useState(ranges.近七天),
    [domains, setDomains] = useState<Domain[]>(available);
  const [reviews, setReviews] = useState<Review[]>([]),
    [next, setNext] = useState<number>();
  const [expanded, setExpanded] = useState(""),
    [showGenerator, setShowGenerator] = useState(false);
  const [domain, setDomain] = useState(""),
    [on, setOn] = useState(""),
    [specific, setSpecific] = useState("");
  const [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [pending, setPending] = useState(false);
  const [loading, setLoading] = useState(false),
    [failed, setFailed] = useState(false),
    [refresh, setRefresh] = useState(0);
  const canGenerate = capabilities.has("life.generate_review");
  const request = useRef<AbortController | null>(null);
  const days = periodLength(period);
  const valid = days >= 1 && days <= 366 && period.from_on >= "0001-01-01" && period.to_on <= "9999-12-31";
  async function load(offset = 0) {
    request.current?.abort();
    const ctrl = new AbortController();
    request.current = ctrl;
    setLoading(true);
    setFailed(false);
    try {
      const result = await read(
        headers,
        {
          limit: "10",
          offset: String(offset),
          ...(specific ? { id: specific } : {}),
          ...(domain ? { domain } : {}),
          ...(on ? { on } : {}),
        },
        ctrl.signal,
      );
      if (ctrl.signal.aborted) return;
      setReviews((old) =>
        offset
          ? [...old, ...result.items.filter((row) => !old.some((prev) => prev.id === row.id))]
          : result.items,
      );
      setNext(result.next_offset);
      if (!offset) setExpanded(result.items[0]?.id ?? "");
    } catch {
      if (!ctrl.signal.aborted) setFailed(true);
    } finally {
      if (!ctrl.signal.aborted) setLoading(false);
    }
  }
  useEffect(() => {
    setReviews([]);
    setNext(undefined);
    void load();
    return () => request.current?.abort();
  }, [headers, domain, on, specific, refresh]);
  function clear() {
    setOn("");
    setDomain("");
    setSpecific("");
    setMessage("");
    setError("");
  }
  function prepare(review: Review) {
    const previous = precedingPeriod(review);
    if (!previous) return;
    setPeriod(previous);
    setDomains(review.domains);
    setShowGenerator(true);
    setError("");
    setMessage("");
    requestAnimationFrame(() => editor.current?.scrollIntoView({ block: "start" }));
  }
  async function generate(review?: Review) {
    setPending(true);
    setError("");
    setMessage("");
    try {
      const input = review
        ? {
            review_id: review.id,
            expected_revision: review.revision,
            from_on: review.from_on,
            to_on: review.to_on,
            time_zone: review.time_zone,
            domains: review.domains,
          }
        : { ...period, time_zone: zone, domains };
      const existing = review
        ? undefined
        : (await read(headers, { ...period, time_zone: zone, domains: domains.join(","), limit: "1" }))
            .items[0];
      const id =
        existing?.id ??
        String(
          (await execute("life.generate_review", input, `life-review:${review?.id ?? "new"}`)).actual_values
            .review_id,
        );
      clear();
      setSpecific(id);
      setRefresh((n) => n + 1);
      setShowGenerator(false);
      setMessage(
        existing
          ? "已有相同区间、时区和领域的复盘，已打开原快照。"
          : review
            ? "已重算，可对照重算前的修订。"
            : "复盘已生成。",
      );
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "生成复盘失败");
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="wide life-reviews" aria-label="生活复盘">
      <div className="panel-heading">
        <h2>生活复盘</h2>
        {canGenerate && (
          <button type="button" disabled={pending} onClick={() => setShowGenerator((value) => !value)}>
            {showGenerator ? "收起" : "生成复盘"}
          </button>
        )}
      </div>
      {canGenerate && showGenerator && (
        <form
          ref={editor}
          className="editor-card"
          onSubmit={(e) => {
            e.preventDefault();
            void generate();
          }}
        >
          <fieldset disabled={pending}>
            <legend>复盘区间 · {zone}</legend>
            <div className="review-controls">
              {Object.entries(ranges).map(([label, range]) => (
                <button
                  type="button"
                  key={label}
                  className="secondary"
                  aria-pressed={range.from_on === period.from_on && range.to_on === period.to_on}
                  onClick={() => setPeriod(range)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="review-controls">
              <label>
                开始日期
                <input
                  type="date"
                  min="0001-01-01"
                  required
                  value={period.from_on}
                  onChange={(e) => setPeriod({ ...period, from_on: e.target.value })}
                />
              </label>
              <label>
                结束日期
                <input
                  type="date"
                  required
                  min={period.from_on}
                  max="9999-12-31"
                  value={period.to_on}
                  onChange={(e) => setPeriod({ ...period, to_on: e.target.value })}
                />
              </label>
            </div>
            <div className="review-controls">
              {available.map((key) => (
                <label className="checkbox-row" key={key}>
                  <input
                    type="checkbox"
                    checked={domains.includes(key)}
                    onChange={(e) =>
                      setDomains(e.target.checked ? [...domains, key] : domains.filter((d) => d !== key))
                    }
                  />
                  {domainLabels[key]}
                </label>
              ))}
            </div>
            <p>
              {!valid
                ? "请选择 1 至 366 天的区间。"
                : !domains.length
                  ? "至少选择一个领域。"
                  : `共 ${days} 天，已选 ${domains.length} 个领域。`}
            </p>
            <button disabled={loading || !valid || !domains.length}>
              {pending ? "计算中…" : "生成或打开复盘"}
            </button>
          </fieldset>
        </form>
      )}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      <div className="review-controls">
        {!specific && (
          <>
            <label>
              包含日期
              <input
                type="date"
                min="0001-01-01"
                max="9999-12-31"
                disabled={pending}
                value={on}
                onChange={(e) => setOn(e.target.value)}
              />
            </label>
            <label>
              复盘领域
              <select value={domain} disabled={pending} onChange={(e) => setDomain(e.target.value)}>
                <option value="">全部领域</option>
                {available.map((d) => (
                  <option key={d} value={d}>
                    {domainLabels[d]}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        {(specific || domain || on) && (
          <button type="button" className="secondary" disabled={pending} onClick={clear}>
            查看全部复盘
          </button>
        )}
      </div>
      <ol className="review-list">
        {reviews.map((review) => (
          <li key={review.id + ":" + review.revision}>
            <button
              className="review-open secondary"
              aria-expanded={expanded === review.id}
              onClick={() => setExpanded(expanded === review.id ? "" : review.id)}
            >
              <b>
                {review.from_on} 至 {review.to_on}
              </b>
              <small>
                {review.domains.map((key) => domainLabels[key]).join(" · ")} · 修订 {review.revision} ·{" "}
                {review.time_zone}
              </small>
            </button>
            {expanded === review.id && (
              <ReviewCard
                review={review}
                headers={headers}
                disabled={pending || loading}
                {...(canGenerate && review.domains.every((d) => available.includes(d))
                  ? {
                      regenerate: (value: Review) => void generate(value),
                      ...(review.time_zone === zone ? { prepare } : {}),
                    }
                  : {})}
              />
            )}
          </li>
        ))}
      </ol>
      {loading ? (
        <p role="status">正在读取复盘…</p>
      ) : failed ? (
        <p role="alert">
          读取复盘失败。<button onClick={() => void load(next)}>重试</button>
        </p>
      ) : next !== undefined ? (
        <button className="secondary" disabled={pending} onClick={() => void load(next)}>
          加载更多复盘
        </button>
      ) : (
        !reviews.length && <p>没有符合条件的复盘。</p>
      )}
    </section>
  );
}
