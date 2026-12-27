import { useEffect, useState } from "react";
import { intervalResultSchema, type IntervalEvent } from "@shadow/contracts";
import type { Execute } from "./command-controller.js";
import { dueStatusLabel } from "./household-helpers.js";

const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const localDay = () =>
  new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
type Occurrence = IntervalEvent["history"][number];
export function IntervalEvents({
  headers,
  execute,
  capabilities,
}: {
  headers: HeadersInit;
  execute: Execute;
  capabilities: ReadonlySet<string>;
}) {
  const parameters = new URLSearchParams(location.search),
    source = parameters.get("occurrence_source"),
    sourceId = parameters.get("occurrence_source_id");
  const linked = Boolean(sourceId && (source === "owned_item_event" || source === "service_card_use"));
  const target = parameters.get("interval_event") ?? "";
  const [current, setCurrent] = useState<IntervalEvent>();
  const [open, setOpen] = useState(linked || !!target),
    [events, setEvents] = useState<IntervalEvent[]>([]),
    [selected, setSelected] = useState(target);
  const [name, setName] = useState(""),
    [date, setDate] = useState(localDay),
    [note, setNote] = useState("");
  const [edit, setEdit] = useState<Occurrence>(),
    [history, setHistory] = useState<Occurrence[]>([]),
    [more, setMore] = useState(false);
  const [revision, setRevision] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [after, setAfter] = useState<string>(),
    [next, setNext] = useState<string | null>(null),
    [offset, setOffset] = useState(0);
  const active = current?.id === selected ? current : events.find((e) => e.id === selected),
    today = localDay();
  const choices = active && !events.some((e) => e.id === active.id) ? [active, ...events] : events;
  const [newInterval, setNewInterval] = useState("");
  function reset() {
    setEdit(undefined);
    setNote("");
    setDate(localDay());
    setOffset(0);
  }
  useEffect(() => {
    if (!open) return;
    const ctrl = new AbortController();
    const params = new URLSearchParams({ as_of: today, ...(after ? { after_id: after } : {}) });
    void fetch(`/api/life/interval-events?${params}`, { headers, signal: ctrl.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("事项读取失败");
        const data = intervalResultSchema.parse(await response.json());
        if (ctrl.signal.aborted) return;
        setEvents((prev) =>
          after ? [...prev, ...data.events.filter((e) => !prev.some((x) => x.id === e.id))] : data.events,
        );
        setNext(data.next);
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) setError(String(e));
      });
    return () => ctrl.abort();
  }, [open, headers, after, revision, today]);
  useEffect(() => {
    if (!open || !selected) return;
    const ctrl = new AbortController(),
      params = new URLSearchParams({
        as_of: today,
        event_id: selected,
        offset: String(offset),
        history_limit: "20",
      });
    void fetch(`/api/life/interval-events?${params}`, { headers, signal: ctrl.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("发生记录读取失败");
        const item = intervalResultSchema.parse(await response.json()).events[0];
        if (!ctrl.signal.aborted) {
          setCurrent((previous) =>
            offset && item && previous?.id === item.id ? { ...item, history: previous.history } : item,
          );
          setHistory(item?.history ?? []);
          setMore(item?.more_history ?? false);
        }
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) setError(String(e));
      });
    return () => ctrl.abort();
  }, [open, selected, headers, revision, offset, today]);
  async function write(
    capability: "life.save_interval_event" | "life.record_occurrence",
    input: Record<string, unknown>,
  ) {
    setBusy(true);
    setError("");
    try {
      const result = await execute(capability, input, `interval:${selected}:${edit?.id ?? ""}`);
      if (result.status === "committed") {
        if (capability === "life.save_interval_event") {
          setName("");
          setNewInterval("");
          setSelected(String(result.actual_values.event_id));
        }
        reset();
        setAfter(undefined);
        setRevision((n) => n + 1);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败");
    } finally {
      setBusy(false);
    }
  }
  function record(occurredOn: string, voided = false, link = false) {
    const ref = edit?.source_kind
      ? { source_kind: edit.source_kind, source_id: edit.source_id }
      : link
        ? { source_kind: source, source_id: sourceId }
        : undefined;
    return write("life.record_occurrence", {
      event_id: selected,
      time_zone: edit?.time_zone ?? zone,
      ...(ref ?? { occurred_on: occurredOn }),
      ...(edit?.occurred_at && edit.occurred_on === occurredOn ? { occurred_at: edit.occurred_at } : {}),
      note,
      ...(edit ? { occurrence_id: edit.id, expected_revision: edit.revision, voided } : {}),
    });
  }
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)} className="detail-meta">
      <summary>上次是什么时候</summary>
      {capabilities.has("life.save_interval_event") && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void write("life.save_interval_event", {
              name: name.trim(),
              remind_after_days: newInterval ? Number(newInterval) : null,
            });
          }}
        >
          <label>
            新事项
            <input
              required
              maxLength={160}
              placeholder="换滤芯"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            多少天后提醒（可选）
            <input
              type="number"
              min="1"
              max="3650"
              value={newInterval}
              onChange={(e) => setNewInterval(e.target.value)}
            />
          </label>
          <button disabled={busy}>创建事项</button>
        </form>
      )}
      <label>
        选择事项
        <select
          value={selected}
          onChange={(e) => {
            setSelected(e.target.value);
            reset();
            setHistory([]);
          }}
        >
          <option value="">请选择</option>
          {choices.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
              {e.archived ? "（归档）" : ""}
            </option>
          ))}
        </select>
      </label>
      {next && <button onClick={() => setAfter(next)}>更多事项</button>}
      {selected && (
        <section>
          <h3>{active?.name ?? "事项记录"}</h3>
          {active?.cadence_summary && (
            <p>
              累计 {active.cadence_summary.count} 次 · 分布在 {active.cadence_summary.days} 天
              {active.cadence_summary.median &&
                ` · 典型间隔 ${active.cadence_summary.median} 天（中位数，最短 ${active.cadence_summary.shortest} 天，最长 ${active.cadence_summary.longest} 天）`}
            </p>
          )}
          {active?.history[0] && (
            <p>
              上次 {active.history[0].occurred_on} · 距今 {active.history[0].days_ago} 天
            </p>
          )}
          {active && !active.archived && (
            <>
              {active.remind_after_days && (
                <p>
                  {active.next_due_on
                    ? `下次提醒 ${active.next_due_on} · ${dueStatusLabel(active.next_due_on, today)}`
                    : active.reminder_paused
                      ? "关联物品已不再持有，提醒已暂停"
                      : active.history.length
                        ? "暂无下次提醒"
                        : "记录第一次后开始提醒"}
                </p>
              )}
              {capabilities.has("life.save_interval_event") && (
                <form
                  key={active.id + active.revision}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const days = new FormData(e.currentTarget).get("days");
                    void write("life.save_interval_event", {
                      event_id: selected,
                      name: active.name,
                      expected_revision: active.revision,
                      remind_after_days: days ? Number(days) : null,
                    });
                  }}
                >
                  <label>
                    上次完成后隔几天提醒（留空关闭）
                    <input
                      type="number"
                      name="days"
                      min="1"
                      max="3650"
                      defaultValue={active.remind_after_days ?? ""}
                    />
                  </label>
                  {active.cadence_summary?.median &&
                    active.cadence_summary.days >= 3 &&
                    active.cadence_summary.median <= 3650 && (
                      <button
                        type="button"
                        className="secondary"
                        onClick={(e) => {
                          const field = e.currentTarget.form?.elements.namedItem("days") as HTMLInputElement;
                          field.value = String(active.cadence_summary!.median);
                          field.focus();
                        }}
                      >
                        填入典型间隔 {active.cadence_summary.median} 天
                      </button>
                    )}
                  <button disabled={busy}>保存提醒</button>
                </form>
              )}
            </>
          )}
          {active && capabilities.has("life.record_occurrence") && (!active.archived || edit) && (
            <>
              {!edit && (
                <button disabled={busy} onClick={() => void record(today)}>
                  今天做了
                </button>
              )}
              {!edit && linked && (
                <button disabled={busy} onClick={() => void record(today, false, true)}>
                  关联这次{source === "service_card_use" ? "核销" : "物品事件"}
                </button>
              )}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void record(date);
                }}
              >
                <label>
                  发生日期
                  <input
                    type="date"
                    required
                    max={today}
                    value={date}
                    disabled={!!edit?.source_kind}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </label>
                <label>
                  发生备注
                  <input maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
                </label>
                <button disabled={busy}>{edit ? "保存更正" : "补记一次"}</button>
                {edit && (
                  <>
                    <button type="button" disabled={busy} onClick={() => void record(date, true)}>
                      撤销这次记录
                    </button>
                    <button type="button" onClick={reset}>
                      取消编辑
                    </button>
                  </>
                )}
              </form>
            </>
          )}
          <ol>
            {history.map((row) => (
              <li key={row.id}>
                {row.occurred_on}
                {row.interval_days !== null ? ` · 与上次间隔 ${row.interval_days} 天` : ""} {row.note}{" "}
                {row.source_kind === "service_card_use"
                  ? "次卡核销"
                  : row.source_kind === "owned_item_event"
                    ? "物品事件"
                    : ""}
                {capabilities.has("life.record_occurrence") && (
                  <button
                    onClick={() => {
                      setEdit(row);
                      setDate(row.occurred_on);
                      setNote(row.note ?? "");
                    }}
                  >
                    更正记录
                  </button>
                )}
              </li>
            ))}
          </ol>
          {offset > 0 && <button onClick={() => setOffset((n) => Math.max(0, n - 20))}>上一页</button>}
          {more && <button onClick={() => setOffset((n) => n + 20)}>更早记录</button>}
          {active && capabilities.has("life.save_interval_event") && (
            <button
              disabled={busy}
              onClick={() =>
                void write("life.save_interval_event", {
                  event_id: selected,
                  name: active.name,
                  expected_revision: active.revision,
                  archived: !active.archived,
                })
              }
            >
              {active.archived ? "恢复事项" : "归档事项"}
            </button>
          )}
        </section>
      )}
      {error && (
        <p role="alert">
          {error} <button onClick={() => setRevision((n) => n + 1)}>重新读取</button>
        </p>
      )}
    </details>
  );
}

export function intervalLink(kind: "owned_item_event" | "service_card_use", id: string) {
  return `?${new URLSearchParams({ tab: "record", section: "timeline", occurrence_source: kind, occurrence_source_id: id })}`;
}

export function IntervalReminders({
  headers,
  day,
  execute,
  capabilities,
  itemId,
}: {
  itemId?: string;
  headers: HeadersInit;
  day: string;
  execute?: Execute;
  capabilities?: ReadonlySet<string>;
}) {
  const [notice, setNotice] = useState("");
  const [due, setDue] = useState<IntervalEvent[]>([]),
    [error, setError] = useState(false),
    [actionError, setActionError] = useState(""),
    [busyId, setBusyId] = useState(""),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError(false);
    setDue([]);
    async function read() {
      const params = new URLSearchParams({
        as_of: day,
        reminders_only: "1",
        limit: "50",
        history_limit: "1",
        ...(itemId ? { owned_item_id: itemId } : {}),
      });
      const found: IntervalEvent[] = [];
      const seen = new Set<string>();
      for (;;) {
        const response = await fetch("/api/life/interval-events?" + params, {
          headers,
          signal: controller.signal,
        });
        if (!response.ok) throw new Error();
        const page = intervalResultSchema.parse(await response.json());
        found.push(
          ...page.events.filter(
            (item) => !item.archived && (itemId || (item.next_due_on && item.next_due_on <= day)),
          ),
        );
        if (!page.next) break;
        if (seen.has(page.next)) throw new Error();
        seen.add(page.next);
        params.set("after_id", page.next);
      }
      if (!controller.signal.aborted)
        setDue(
          found.sort((a, b) => (a.next_due_on ?? "9999-12-31").localeCompare(b.next_due_on ?? "9999-12-31")),
        );
    }
    void read().catch(() => {
      if (!controller.signal.aborted) setError(true);
    });
    return () => controller.abort();
  }, [day, headers, retry, itemId]);
  async function markDoneToday(event: IntervalEvent) {
    if (!execute || busyId || !event.next_due_on) return;
    const completedOn = localDay();
    setNotice("");
    setBusyId(event.id);
    setActionError("");
    try {
      const result = await execute(
        "life.record_occurrence",
        { event_id: event.id, occurred_on: completedOn, expected_due_on: event.next_due_on, time_zone: zone },
        `interval:quick:${event.id}:${event.next_due_on}`,
      );
      if (result.status === "committed") {
        setDue((current) => current.filter((item) => item.id !== event.id));
        setNotice(`已记录「${event.name}」 · ${completedOn}`);
        setRetry((n) => n + 1);
      }
    } catch (caught) {
      setActionError(caught instanceof Error ? caught.message : "打卡失败");
      setRetry((n) => n + 1);
    } finally {
      setBusyId("");
    }
  }
  if (!due.length && !error && !notice && !actionError) return null;
  const canRecord = Boolean(execute && capabilities?.has("life.record_occurrence"));
  const title = itemId ? "关联维护提醒" : "间隔提醒";
  return (
    <section aria-label={title}>
      <h3>
        {title}
        {due.length > 0 ? ` · ${due.length}` : ""}
      </h3>
      {notice && <p role="status">{notice}</p>}
      {error && (
        <p role="alert">
          间隔提醒暂时不可用。<button onClick={() => setRetry((n) => n + 1)}>重试</button>
        </p>
      )}
      {actionError && (
        <p role="alert" className="inline-error">
          {actionError}
        </p>
      )}
      {due.map((event) => (
        <div className="feature-result" key={event.id}>
          <a
            href={"?" + new URLSearchParams({ tab: "record", section: "timeline", interval_event: event.id })}
          >
            <b>{event.name}</b>
            <small>
              {event.next_due_on
                ? `${dueStatusLabel(event.next_due_on, day)}（${event.next_due_on}）`
                : event.reminder_paused
                  ? "已暂停 · 不再持有"
                  : "暂无下次提醒"}{" "}
              · 上次 {event.history[0]?.occurred_on}
            </small>
          </a>
          {canRecord && event.next_due_on && event.next_due_on <= day && (
            <button
              type="button"
              className="secondary"
              disabled={!!busyId}
              onClick={() => void markDoneToday(event)}
            >
              {busyId === event.id ? "记录中…" : "今天做了"}
            </button>
          )}
        </div>
      ))}
    </section>
  );
}
