import { useEffect, useState } from "react";
import { planningAgendaResultSchema, type PlanningAgendaItem } from "@shadow/contracts";
import { offsetDate } from "./daily-navigation.js";

function destination(item: PlanningAgendaItem, capabilities: ReadonlySet<string>) {
  const target = item.target;
  if (target.kind === "money_occurrence" && capabilities.has("money.planning") && target.original_due_on) {
    return (
      "?" +
      new URLSearchParams({
        tab: "plan",
        section: "budget",
        period: target.original_due_on.slice(0, 7),
        focus: target.id,
      })
    );
  }
  if (target.kind !== "money_occurrence" && target.project_id && capabilities.has("life.projects")) {
    return "?" + new URLSearchParams({ tab: "plan", section: "projects", project: target.project_id });
  }
}
function agendaTime(item: PlanningAgendaItem, zone: string) {
  if (!item.due_at) return "未定时间";
  const date = new Date(item.due_at);
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    month: "2-digit",
    day: "2-digit",
    year: "numeric",
  }).format(date);
  const time = new Intl.DateTimeFormat("zh-CN", {
    timeZone: zone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
  return day === item.due_on ? time : `本地 ${day} ${time}`;
}
const kinds = { project_action: "项目", recurring_occurrence: "周期事项", health_habit: "习惯" };

export function UpcomingAgenda({
  day,
  zone,
  headers,
  capabilities,
}: {
  day: string;
  zone: string;
  headers: HeadersInit;
  capabilities: ReadonlySet<string>;
}) {
  const [previous, setPrevious] = useState(false),
    [refresh, setRefresh] = useState(0);
  const [items, setItems] = useState<PlanningAgendaItem[]>([]),
    [more, setMore] = useState(false);
  const [busy, setBusy] = useState(true),
    [error, setError] = useState(false),
    [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const weekStart = previous ? offsetDate(day, -7) : day;
  const start = offsetDate(weekStart, selected ?? 0),
    days = selected === null ? 7 : 1;
  function selectDay(value: number | null) {
    if (value === selected) return;
    setItems([]);
    setOffset(0);
    setMore(false);
    setBusy(true);
    setError(false);
    setSelected(value);
  }
  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({
      from_on: start,
      to_on_exclusive: offsetDate(start, days),
      time_zone: zone,
      view: "open",
      limit: "20",
      offset: String(offset),
    });
    setBusy(true);
    setError(false);
    async function read() {
      const res = await fetch("/api/planning/agenda?" + query, { headers, signal: controller.signal });
      if (!res.ok) throw Error();
      const page = planningAgendaResultSchema.parse(await res.json());
      if (controller.signal.aborted) return;
      setItems((old) =>
        offset === 0
          ? page.items
          : [...old, ...page.items.filter((row) => !old.some((i) => i.source_key === row.source_key))],
      );
      setMore(page.truncated);
    }
    void read()
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [start, days, offset, zone, headers, refresh]);
  const title = selected !== null ? `${start} 待办` : previous ? "过去 7 天未完成" : "未来 7 天安排";
  return (
    <details className="upcoming-agenda">
      <summary>
        {title} · {error ? "读取失败" : busy ? "读取中…" : `${items.length}${more ? "+" : ""} 项`}
      </summary>
      <div className="agenda-window">
        <small>
          {weekStart} 至 {offsetDate(weekStart, 6)}
        </small>
        <button
          type="button"
          className="text-button"
          onClick={() => {
            setItems([]);
            setOffset(0);
            setMore(false);
            setSelected(null);
            setBusy(true);
            setError(false);
            setPrevious((value) => !value);
          }}
        >
          {previous ? "看未来 7 天" : "看过去 7 天"}
        </button>
      </div>
      <div className="agenda-days" role="group" aria-label="按日查看安排">
        <button
          type="button"
          className="secondary"
          aria-pressed={selected === null}
          onClick={() => selectDay(null)}
        >
          整周
        </button>
        {Array.from({ length: 7 }, (_, i) => {
          const date = offsetDate(weekStart, i);
          const label =
            date === day
              ? "今天"
              : date === offsetDate(day, 1)
                ? "明天"
                : date === offsetDate(day, -1)
                  ? "昨天"
                  : "周" + "日一二三四五六"[new Date(date + "T12:00Z").getUTCDay()];
          return (
            <button
              key={date}
              type="button"
              className="secondary"
              aria-label={`${label} ${date}`}
              aria-pressed={selected === i}
              onClick={() => selectDay(i)}
            >
              {label}
              <small>{date.slice(5).replace("-", "/")}</small>
            </button>
          );
        })}
      </div>
      {items.map((item, index) => {
        const href = destination(item, capabilities);
        return (
          <div key={item.source_key} className="agenda-entry">
            {items[index - 1]?.due_on !== item.due_on && (
              <strong>
                {item.due_on === day ? "今天" : item.due_on === offsetDate(day, 1) ? "明天" : item.due_on}
              </strong>
            )}
            <div>
              <time dateTime={item.due_at ?? item.due_on}>{agendaTime(item, zone)}</time>
              <span>
                {href ? <a href={href}>{item.title}</a> : item.title}
                <small>
                  {kinds[item.source_kind]}
                  {item.state === "snoozed" ? " · 已延后" : ""}
                </small>
              </span>
            </div>
          </div>
        );
      })}
      {error ? (
        <button type="button" className="secondary" onClick={() => setRefresh((value) => value + 1)}>
          重新读取安排
        </button>
      ) : busy ? (
        <p role="status">正在读取安排…</p>
      ) : more ? (
        <button type="button" className="secondary" onClick={() => setOffset((value) => value + 20)}>
          加载更多安排
        </button>
      ) : (
        !items.length && <p>{selected === null ? "这七天" : "这一天"}没有待处理的安排。</p>
      )}
    </details>
  );
}
