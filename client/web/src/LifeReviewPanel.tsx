import { useEffect, useState } from "react";
import type { Execute } from "./command-controller.js";
import { formatMoneyAmount } from "./money-display.js";

type Review = {
  id: string;
  from_on: string;
  to_on: string;
  time_zone: string;
  domains: string[];
  metrics: Record<string, unknown>;
  coverage: Record<string, unknown>;
  evidence: unknown[];
  revision: number;
};

const domainLabels = { money: "收支", meals: "饮食", health: "健康", items: "物品", library: "资料" } as const;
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
  health: { measurements: "健康测量", workouts: "训练", active_days: "有健康记录的天数", day_coverage: "记录覆盖率" },
  items: { idle_owned: "闲置物品" },
  library: { captured: "收藏资料", reading_activity: "有阅读活动的资料" },
};
const ownershipLabels = { owned: "持有", gifted: "送出", returned: "退回", disposed: "处置", lost: "遗失" };
const currencyLabels = { gross_expense: "支出", refund: "退款", income: "收入", net_spending: "净支出", net_cashflow: "净现金流" };
const coverageLabels = { records: "记录数", days_recorded: "有记录的天数", period_days: "区间天数", evidence_included: "纳入证据数", evidence_truncated: "证据是否截断" };
const percent = new Intl.NumberFormat("zh-CN", { style: "percent", maximumFractionDigits: 1 });
const iso = (date: Date) => new Intl.DateTimeFormat("en-CA").format(date);

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function MetricValues({ values, labels }: { values: Record<string, unknown>; labels: Record<string, string> }) {
  return <dl className="review-metrics">{Object.entries(labels).map(([key, label]) => {
    const value = values[key];
    if (typeof value !== "number" && typeof value !== "string" && typeof value !== "boolean") return null;
    const display = typeof value === "boolean" ? (value ? "是" : "否")
      : key === "day_coverage" && typeof value === "number" ? percent.format(value) : value;
    return <div key={key}><dt>{label}</dt><dd>{display}</dd></div>;
  })}</dl>;
}

function ReviewMetrics({ review, coverage = false }: { review: Review; coverage?: boolean }) {
  const values = coverage ? review.coverage : review.metrics;
  return reviewDomains.filter(domain => domain in values).map(domain => {
    const fields = object(values[domain]);
    const money = !coverage && domain === "money";
    const totals = Array.isArray(fields.totals) ? fields.totals.map(object) : [];
    return <section className="review-domain" key={domain}>
      <h3>{domainLabels[domain]}</h3>
      {money ? (totals.length ? totals.map(row => {
        const currency = String(row.currency);
        const amounts = Object.fromEntries(Object.keys(currencyLabels).map(key => [key, formatMoneyAmount(row[key], currency)]));
        return <div key={currency}><h4>{currency}{typeof row.entries === "number" && ` · ${row.entries} 笔`}</h4><MetricValues values={amounts} labels={currencyLabels}/></div>;
      }) : <p>区间内没有收支流水。</p>) : <MetricValues values={fields} labels={coverage ? coverageLabels : countLabels[domain]}/>}
      {!coverage && domain === "items" && <MetricValues values={object(fields.by_state)} labels={ownershipLabels}/>}
    </section>;
  });
}

export function LifeReviewPanel({ headers, capabilities, execute }: { headers: HeadersInit; capabilities: ReadonlySet<string>; execute: Execute }) {
  const end = new Date(), start = new Date(end);
  start.setDate(start.getDate() - 6);
  const [from, setFrom] = useState(() => iso(start)), [to, setTo] = useState(() => iso(end));
  const [reviews, setReviews] = useState<Review[]>();
  const [showGenerator, setShowGenerator] = useState(false);
  const [error, setError] = useState<string>(), [pending, setPending] = useState(false);
  const canRead = capabilities.has("life.reviews"), canGenerate = capabilities.has("life.generate_review");
  const domains = Object.entries(domainCapabilities).filter(([, capability]) => capabilities.has(capability)).map(([domain]) => domain);

  async function load(signal: AbortSignal | null = null) {
    const response = await fetch("/api/life/reviews?limit=20", { headers, signal });
    if (!response.ok) throw new Error(`读取复盘失败（HTTP ${response.status}）`);
    const { items } = await response.json() as { items: Review[] };
    if (!signal?.aborted) setReviews(items);
  }

  useEffect(() => {
    if (!canRead) return;
    const request = new AbortController();
    void load(request.signal).catch(caught => {
      if (!request.signal.aborted) setError(caught instanceof Error ? caught.message : "读取复盘失败");
    });
    return () => request.abort();
  }, [canRead]);

  async function generate(review?: Review) {
    setPending(true);
    setError(undefined);
    try {
      const input = review ? {
        review_id: review.id, expected_revision: review.revision,
        from_on: review.from_on, to_on: review.to_on, time_zone: review.time_zone, domains: review.domains,
      } : { from_on: from, to_on: to, time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone, domains };
      await execute("life.generate_review", input, `life-review:${review?.id ?? "new"}`);
      if (!review) setShowGenerator(false);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "生成复盘失败");
    } finally {
      setPending(false);
    }
  }

  if (!canRead) return null;
  return <section className="wide life-reviews">
    <div className="panel-heading">
      <h2>可重算复盘</h2>
      {canGenerate && <button type="button" className={showGenerator ? "secondary" : ""} onClick={() => setShowGenerator(value => !value)}>{showGenerator ? "收起" : "生成复盘"}</button>}
    </div>
    {error && <p className="inline-error" role="alert">{error}</p>}
    {canGenerate && showGenerator && <form className="review-range editor-card" onSubmit={event => { event.preventDefault(); void generate(); }}>
      <label>开始<input type="date" required value={from} onChange={event => setFrom(event.target.value)}/></label>
      <label>结束<input type="date" required value={to} onChange={event => setTo(event.target.value)}/></label>
      <button disabled={pending || !reviews && !error || !domains.length}>{pending ? "计算中…" : "生成复盘"}</button>
    </form>}
    {!reviews ? (!error && <p role="status">正在读取复盘…</p>) : reviews.length ? <ol className="review-list">{reviews.map(review => <li key={review.id}>
      <div><b>{review.from_on} 至 {review.to_on}</b><small>修订 {review.revision} · {review.evidence.length} 条证据</small></div>
      <ReviewMetrics review={review}/>
      <details><summary>覆盖率与限制</summary><ReviewMetrics review={review} coverage/></details>
      {canGenerate && <button type="button" className="secondary" disabled={pending} onClick={() => void generate(review)}>按当前事实重算</button>}
    </li>)}</ol> : <p>还没有复盘快照。</p>}
  </section>;
}
