import { localDay as today } from "./travel-time.js";
import { useEffect, useRef, useState } from "react";
import {
  lifeDayResultSchema,
  lifeMemoriesResultSchema,
  lifeTimelineItemSchema,
  localDate,
} from "@shadow/contracts";
import { RecordBatches } from "./RecordBatches.js";
import { formatMoneyAmount } from "./money-display.js";
import { selectionHref } from "./record-detail.js";
import { calendarDays, shiftMonth } from "./record-calendar.js";
import { offsetDate } from "./daily-navigation.js";

type Day = ReturnType<typeof lifeDayResultSchema.parse>;
type Memories = ReturnType<typeof lifeMemoriesResultSchema.parse>;
type Entry = Day["items"][number];
type Domain = Entry["domain"];
const labels: Record<Domain, string> = {
  meals: "饮食",
  money: "消费",
  health: "健康",
  travel: "旅行",
  library: "资料",
  items: "物品",
  plans: "计划执行",
};
const calendarDate = localDate.refine((value) => value >= "0001-01-01");
const week = ["一", "二", "三", "四", "五", "六", "日"];

function sourceHref(item: Pick<Entry, "domain" | "kind" | "id" | "record_id">): string {
  const id = encodeURIComponent(item.record_id ?? item.id);
  if (item.domain === "items") return `?tab=record&section=items&item=${id}`;
  if (item.domain === "plans") return `?tab=plan&section=projects&project=${id}`;
  if (item.domain === "library" && item.kind !== "activity_capture")
    return `?tab=library&section=browse&item=${encodeURIComponent(item.id)}`;
  return selectionHref({
    domain: item.domain,
    kind: item.kind,
    id: item.id,
    ...(item.record_id ? { record_id: item.record_id } : {}),
  });
}

function Calendar({
  date,
  rows,
  choose,
}: {
  date: string;
  rows: Day["month_days"];
  choose: (date: string) => void;
}) {
  const { leading, dates } = calendarDays(date);
  const counts = new Map(rows?.map((row) => [row.date, row.total]));
  const peak = Math.max(1, ...counts.values());
  return (
    <section className="recall-calendar" aria-label="记录月历">
      <div className="recall-nav">
        <button
          type="button"
          className="secondary"
          aria-label="记录上个月"
          disabled={date.startsWith("0001-01")}
          onClick={() => choose(shiftMonth(date, -1))}
        >
          ‹
        </button>
        <strong>
          {date.slice(0, 7)}
          {rows && <small> · {rows.length} 天有记录</small>}
        </strong>
        <button
          type="button"
          className="secondary"
          aria-label="记录下个月"
          disabled={date.startsWith("9999-12")}
          onClick={() => choose(shiftMonth(date, 1))}
        >
          ›
        </button>
      </div>
      <div className="recall-grid">
        {week.map((label) => (
          <span key={label} aria-hidden>
            {label}
          </span>
        ))}
        {dates.map((key, i) => {
          const n = counts.get(key) ?? 0;
          return (
            <button
              type="button"
              key={key}
              aria-label={key + (rows ? `，${n} 条记录` : "")}
              aria-pressed={date === key}
              data-level={!n ? 0 : n === peak ? 3 : n * 3 >= peak ? 2 : 1}
              style={i === 0 ? { gridColumnStart: leading + 1 } : undefined}
              onClick={() => choose(key)}
            >
              {i + 1}
              <small>{n > 999 ? "999+" : n || " "}</small>
            </button>
          );
        })}
      </div>
      <small>每天的记录越多，底色越亮。</small>
    </section>
  );
}

async function read(url: string, headers: HeadersInit, signal: AbortSignal) {
  const response = await fetch(url, { headers, signal });
  if (!response.ok) throw Error(`读取失败（HTTP ${response.status}）`);
  return response.json();
}

export function DayMemoryPanel({ headers, canRecall }: { headers: HeadersInit; canRecall: boolean }) {
  const initial = new URLSearchParams(location.search),
    linked = calendarDate.safeParse(initial.get("recall_on"));
  const [date, setDate] = useState(() => (linked.success ? linked.data : today()));
  const [open, setOpen] = useState(linked.success),
    [day, setDay] = useState<Day>(),
    [memories, setMemories] = useState<Memories>();
  const [domain, setDomain] = useState<string>(
    () => lifeTimelineItemSchema.shape.domain.safeParse(initial.get("recall_domain")).data ?? "",
  );
  const [view, setView] = useState(initial.get("recall_view") === "facts" ? "facts" : "events");
  const [error, setError] = useState(false),
    [recallError, setRecallError] = useState(false),
    [retry, setRetry] = useState(0);
  const [paging, setPaging] = useState(false),
    [pageError, setPageError] = useState(false);
  const panel = useRef<HTMLDetailsElement>(null),
    pageRequest = useRef<AbortController | null>(null);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const query = new URLSearchParams({
    date,
    time_zone: zone,
    view,
    ...(domain ? { domain } : {}),
  }).toString();
  useEffect(() => {
    if (linked.success) panel.current?.scrollIntoView({ block: "start" });
  }, []);
  useEffect(() => {
    const url = new URL(location.href);
    if (!open && !url.searchParams.has("recall_on")) return;
    for (const [key, value] of Object.entries({
      recall_on: date,
      recall_domain: domain,
      recall_view: view,
    })) {
      if (open && value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    history.replaceState(history.state, "", url);
    if (!open) return;
    const controller = new AbortController(),
      signal = controller.signal;
    setDay(undefined);
    setMemories(undefined);
    setError(false);
    setRecallError(false);
    setPageError(false);
    setPaging(false);
    void read(`/api/life/day?${query}&include_month=true`, headers, signal)
      .then((body) => {
        if (!signal.aborted) setDay(lifeDayResultSchema.parse(body));
      })
      .catch(() => {
        if (!signal.aborted) setError(true);
      });
    if (canRecall)
      void read(`/api/life/memories?${query}`, headers, signal)
        .then((body) => {
          if (!signal.aborted) setMemories(lifeMemoriesResultSchema.parse(body));
        })
        .catch(() => {
          if (!signal.aborted) setRecallError(true);
        });
    return () => {
      controller.abort();
      pageRequest.current?.abort();
    };
  }, [query, open, headers, canRecall, retry]);
  async function more() {
    if (!day?.next_cursor || paging) return;
    const controller = new AbortController();
    pageRequest.current = controller;
    setPaging(true);
    setPageError(false);
    try {
      const body = await read(
        `/api/life/day?${query}&cursor=${encodeURIComponent(day.next_cursor)}`,
        headers,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      const page = lifeDayResultSchema.parse(body);
      setDay({ ...day, items: [...day.items, ...page.items], next_cursor: page.next_cursor });
    } catch {
      if (!controller.signal.aborted) setPageError(true);
    } finally {
      if (!controller.signal.aborted) setPaging(false);
    }
  }
  const days = memories?.days ?? [];
  const time = new Intl.DateTimeFormat("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: zone,
  });
  return (
    <details
      id="record-calendar"
      ref={panel}
      open={open}
      className="day-memory wide"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>某一天与往日回忆</summary>
      {open && (
        <>
          <div className="attention-toolbar">
            <label>
              本地日期
              <input
                type="date"
                min="0001-01-01"
                max="9999-12-31"
                value={date}
                onChange={(e) => {
                  if (calendarDate.safeParse(e.target.value).success) setDate(e.target.value);
                }}
              />
            </label>
            <label>
              月历领域
              <select value={domain} onChange={(e) => setDomain(e.target.value)}>
                <option value="">全部领域</option>
                {(day?.authorized_domains ?? (domain ? [domain as Domain] : [])).map((key) => (
                  <option value={key} key={key}>
                    {labels[key]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              记录口径
              <select value={view} onChange={(e) => setView(e.target.value)}>
                <option value="events">合并同次测量</option>
                <option value="facts">逐项原始记录</option>
              </select>
            </label>
          </div>
          <div className="recall-columns">
            <Calendar date={date} rows={day?.month_days} choose={setDate} />
            <section className="recall-day" aria-label="当日来源">
              <div className="recall-nav">
                <button
                  type="button"
                  className="secondary"
                  disabled={date === "0001-01-01"}
                  onClick={() => setDate(offsetDate(date, -1))}
                >
                  前一天
                </button>
                <button type="button" className="text-button" onClick={() => setDate(today())}>
                  回到今天
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={date === "9999-12-31"}
                  onClick={() => setDate(offsetDate(date, 1))}
                >
                  后一天
                </button>
              </div>
              <h4>
                {date}
                {day && ` · ${day.total} 条记录`}
              </h4>
              <small>按 {zone} 归日。仅有日期的记录保留原日。</small>
              {error ? (
                <p role="alert">
                  当日记录读取失败。
                  <button type="button" onClick={() => setRetry((n) => n + 1)}>
                    重试
                  </button>
                </p>
              ) : !day ? (
                <p role="status">正在读取当日记录…</p>
              ) : day.items.length ? (
                <ul className="record-list">
                  <RecordBatches
                    rows={day.items}
                    render={(item) => (
                      <li key={item.domain + ":" + item.kind + ":" + item.id}>
                        <a href={sourceHref(item)}>
                          <b>
                            {labels[item.domain]}
                            {item.has_exact_time ||
                            ["activity_capture", "action_completion"].includes(item.kind)
                              ? " · " + time.format(new Date(item.happened_at))
                              : ""}
                          </b>
                          {item.title}
                          <small>
                            {item.amount
                              ? `${formatMoneyAmount(item.amount, item.currency)} ${item.currency} · `
                              : ""}
                            查看来源
                          </small>
                        </a>
                        {item.related.length > 0 && (
                          <small>
                            显式关联{" "}
                            {item.related.map((link) => (
                              <a key={link.domain + ":" + link.id} href={sourceHref(link)}>
                                {link.title}
                              </a>
                            ))}
                          </small>
                        )}
                      </li>
                    )}
                  />
                </ul>
              ) : (
                <p>这一天没有符合条件的记录。</p>
              )}
              {day?.next_cursor && (
                <button type="button" className="secondary" disabled={paging} onClick={() => void more()}>
                  {pageError ? "重试加载更多" : paging ? "加载中…" : "加载更多当日记录"}
                </button>
              )}
            </section>
          </div>
          {canRecall && (
            <section aria-label="往日回忆" className="recall-years">
              <h4>往日回忆</h4>
              {recallError ? (
                <p role="alert">
                  往日回忆读取失败。
                  <button type="button" onClick={() => setRetry((n) => n + 1)}>
                    重试
                  </button>
                </p>
              ) : !memories ? (
                <p role="status">正在读取往日回忆…</p>
              ) : !memories.items.length ? (
                <p>过去五年同日没有可显示的来源。</p>
              ) : (
                Array.from(new Set(memories.items.map((row) => row.years_ago))).map((years) => {
                  const entries = memories.items.filter((row) => row.years_ago === years),
                    on = entries[0]!.happened_on!;
                  const count = days.find((row) => row.date === on)?.total ?? entries.length;
                  return (
                    <section key={years}>
                      <div className="recall-nav">
                        <b>
                          {years} 年前 · {on}
                        </b>
                        <button
                          type="button"
                          className="text-button"
                          onClick={() => {
                            setDate(on);
                            panel.current?.scrollIntoView({ block: "start" });
                          }}
                        >
                          查看当天全部 {count} 条
                        </button>
                      </div>
                      <ul className="record-list">
                        {entries.slice(0, 3).map((item) => (
                          <li key={item.domain + ":" + item.kind + ":" + item.id}>
                            <a href={sourceHref(item)}>
                              {labels[item.domain]} · {item.title}
                            </a>
                          </li>
                        ))}
                      </ul>
                    </section>
                  );
                })
              )}
            </section>
          )}
        </>
      )}
    </details>
  );
}
