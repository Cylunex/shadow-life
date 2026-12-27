import { useEffect, useRef, useState, type FormEvent } from "react";
import { notificationsResultSchema } from "@shadow/contracts";
import type { Execute } from "./command-controller.js";
import { formatInTimeZone, parseInTimeZone, reminderPresets } from "./travel-time.js";

type Inbox = ReturnType<typeof notificationsResultSchema.parse>;
type Notice = Inbox["items"][number];
type Preferences = { enabled: boolean; quiet: boolean; start: string; end: string; zone: string };
const states = {
  disabled: "提醒已关闭",
  quiet: "静默时段",
  snoozed: "已延后",
  scheduled: "尚未到时间",
  ready: "已到时间",
};

function noticeLink(target: NonNullable<Notice["target"]>) {
  if (target.kind === "library_item")
    return "?" + new URLSearchParams({ tab: "library", section: "browse", item: target.id });
  return (
    "?" +
    new URLSearchParams({
      tab: "plan",
      section: target.kind === "use_cycle" ? "supplies" : "budget",
      focus: target.id,
      ...(target.on ? { period: target.on.slice(0, 7) } : {}),
    })
  );
}

export function NotificationPanel({
  headers,
  execute,
  capabilities,
}: {
  headers: HeadersInit;
  execute: Execute;
  capabilities: ReadonlySet<string>;
}) {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [view, setView] = useState<Inbox>(),
    [draft, setDraft] = useState<Preferences>();
  const [readState, setReadState] = useState(""),
    [timing, setTiming] = useState("");
  const [loading, setLoading] = useState(true),
    [pending, setPending] = useState(false);
  const [failed, setFailed] = useState<{ cursor: string | undefined; resetDraft: boolean }>();
  const [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const [editing, setEditing] = useState(""),
    [when, setWhen] = useState("");
  const request = useRef<AbortController | null>(null);
  const [clock, setClock] = useState(() => new Date());
  const presets = editing ? reminderPresets(clock, zone) : undefined;
  useEffect(() => {
    if (!editing) return;
    function refresh() {
      setClock(new Date());
    }
    const timer = setTimeout(refresh, 60000 - (Date.now() % 60000));
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [editing, clock]);
  const writable = capabilities.has("notifications.update");
  const canConfigure = capabilities.has("notifications.set_preferences");
  async function load(cursor?: string, resetDraft = false) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const params = new URLSearchParams({
      limit: "20",
      ...(readState ? { read_state: readState } : {}),
      ...(timing ? { timing } : {}),
      ...(cursor ? { cursor } : {}),
    });
    setLoading(true);
    setFailed(undefined);
    try {
      const response = await fetch("/api/notifications?" + params, { headers, signal: controller.signal });
      if (!response.ok) throw Error();
      const next = notificationsResultSchema.parse(await response.json());
      if (controller.signal.aborted) return;
      setView((old) =>
        cursor && old
          ? {
              ...next,
              items: [...old.items, ...next.items.filter((row) => !old.items.some((n) => n.id === row.id))],
            }
          : next,
      );
      const prefs = next.preferences;
      setDraft((old) =>
        old && !resetDraft
          ? old
          : {
              enabled: prefs.enabled,
              quiet: prefs.quiet_start !== null,
              start: prefs.quiet_start?.slice(0, 5) ?? "22:00",
              end: prefs.quiet_end?.slice(0, 5) ?? "07:00",
              zone: prefs.revision ? prefs.time_zone : zone,
            },
      );
    } catch {
      if (!controller.signal.aborted) setFailed({ cursor, resetDraft });
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }
  useEffect(() => {
    setView(undefined);
    setEditing("");
    setMessage("");
    setError("");
    void load();
    return () => request.current?.abort();
  }, [readState, timing, headers]);
  async function preferences(event: FormEvent) {
    event.preventDefault();
    if (!draft) return;
    setMessage("");
    setError("");
    setPending(true);
    try {
      if (draft.quiet && draft.start === draft.end) throw Error("静默开始和结束时间需要不同。");
      await execute(
        "notifications.set_preferences",
        {
          enabled: draft.enabled,
          time_zone: draft.zone,
          ...(draft.quiet ? { quiet_start: draft.start, quiet_end: draft.end } : {}),
        },
        "notifications:preferences",
      );
      setMessage("提醒设置已保存。");
      await load(undefined, true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "通知设置失败");
    } finally {
      setPending(false);
    }
  }
  async function update(
    id: string,
    action: "dismiss" | "snooze" | "mark_read" | "mark_unread",
    preset?: "hour" | "tonight" | "tomorrow",
  ) {
    setPending(true);
    setError("");
    setMessage("");
    try {
      const now = new Date();
      const snooze =
        action !== "snooze"
          ? undefined
          : preset === "hour"
            ? new Date(now.valueOf() + 3600000).toISOString()
            : parseInTimeZone(preset ? (reminderPresets(now, zone)[preset] ?? "") : when, zone);
      if (snooze && Date.parse(snooze) <= Date.now()) throw Error("请选一个未来的提醒时间。");
      const result = await execute(
        "notifications.update",
        { notification_id: id, action, ...(snooze ? { snoozed_until: snooze } : {}) },
        `notification:${id}`,
      );
      if (result.status !== "committed") throw Error("尚未收到提醒更新回执");
      setEditing("");
      if (action === "mark_read" || action === "mark_unread") {
        const state = action === "mark_read" ? "read" : "unread";
        setView(
          (current) =>
            current && {
              ...current,
              items: current.items
                .map((n) => (n.id === id ? { ...n, read_state: state as Notice["read_state"] } : n))
                .filter((n) => !readState || n.read_state === readState),
            },
        );
      } else if (action === "dismiss") {
        setView((current) => current && { ...current, items: current.items.filter((n) => n.id !== id) });
      } else {
        setMessage(`提醒已延后至 ${formatInTimeZone(snooze, zone).replace("T", " ")}。`);
        await load();
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "更新提醒失败");
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="wide notification-panel" aria-label="提醒与静默">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">NOTICES</span>
          <h2>提醒与静默</h2>
        </div>
        <button
          className="text-button"
          type="button"
          disabled={loading || pending}
          onClick={() => void load()}
        >
          刷新提醒
        </button>
      </div>
      {draft && (
        <details className="notice-settings">
          <summary>
            提醒设置 · {view?.preferences.enabled ? "已开启" : "已关闭"}
            {view?.preferences.quiet_start
              ? ` · ${view.preferences.quiet_start.slice(0, 5)} 至 ${view.preferences.quiet_end?.slice(0, 5)} 静默`
              : ""}
          </summary>
          <form onSubmit={preferences}>
            <fieldset disabled={!canConfigure || pending}>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={draft.enabled}
                  onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
                />
                启用提醒
              </label>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={draft.quiet}
                  onChange={(e) => setDraft({ ...draft, quiet: e.target.checked })}
                />
                启用静默时段
              </label>
              {draft.quiet && (
                <div className="notice-preferences">
                  <label>
                    静默开始
                    <input
                      type="time"
                      required
                      value={draft.start}
                      onChange={(e) => setDraft({ ...draft, start: e.target.value })}
                    />
                  </label>
                  <label>
                    静默结束
                    <input
                      type="time"
                      required
                      value={draft.end}
                      onChange={(e) => setDraft({ ...draft, end: e.target.value })}
                    />
                  </label>
                  <small>
                    {draft.start > draft.end ? "次日结束 · " : ""}
                    {draft.zone}
                  </small>
                </div>
              )}
              {view?.preferences.revision && view.preferences.time_zone !== zone ? (
                <label>
                  静默时区
                  <select value={draft.zone} onChange={(e) => setDraft({ ...draft, zone: e.target.value })}>
                    <option>{view.preferences.time_zone}</option>
                    <option>{zone}</option>
                  </select>
                </label>
              ) : null}
              {canConfigure && <button disabled={loading}>保存设置</button>}
            </fieldset>
          </form>
        </details>
      )}
      <div className="attention-toolbar">
        <label>
          阅读筛选
          <select disabled={pending} value={readState} onChange={(e) => setReadState(e.target.value)}>
            <option value="">全部提醒</option>
            <option value="unread">仅未读</option>
            <option value="read">仅已读</option>
          </select>
        </label>
        <label>
          提醒时间
          <select disabled={pending} value={timing} onChange={(e) => setTiming(e.target.value)}>
            <option value="">全部时间</option>
            <option value="due">已到时间</option>
            <option value="later">稍后提醒</option>
          </select>
        </label>
      </div>
      {error && (
        <p role="alert" className="inline-error">
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {view && view.items.length > 0 && (
        <ul>
          {view.items.map((n) => (
            <li key={n.id} data-read={n.read_state}>
              <div>
                <b>
                  {n.read_state === "unread" && <span className="notice-unread">未读</span>}
                  {n.title}
                </b>
                <span>{n.body}</span>
                <small>
                  {states[n.delivery_state]} ·{" "}
                  {formatInTimeZone(n.snoozed_until ?? n.scheduled_at, zone).replace("T", " ")}
                </small>
                {n.target && <a href={noticeLink(n.target)}>查看事项</a>}
              </div>
              {writable && (
                <div className="actions">
                  <button
                    type="button"
                    className="text-button"
                    disabled={pending || loading}
                    onClick={() => void update(n.id, n.read_state === "read" ? "mark_unread" : "mark_read")}
                  >
                    {n.read_state === "unread" ? "标为已读" : "标为未读"}
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    disabled={pending || loading}
                    aria-expanded={editing === n.id}
                    onClick={() => {
                      setEditing(editing === n.id ? "" : n.id);
                      setError("");
                      const now = new Date();
                      setClock(now);
                      setWhen(reminderPresets(now, zone).tomorrow);
                    }}
                  >
                    延后
                  </button>
                  <button
                    type="button"
                    className="text-button"
                    disabled={pending || loading}
                    onClick={() => void update(n.id, "dismiss")}
                  >
                    忽略
                  </button>
                  {editing === n.id && (
                    <div className="notice-snooze">
                      <button
                        type="button"
                        className="secondary"
                        disabled={pending}
                        onClick={() => void update(n.id, "snooze", "hour")}
                      >
                        一小时后
                      </button>
                      {presets?.tonight && (
                        <button
                          type="button"
                          className="secondary"
                          disabled={pending}
                          onClick={() => void update(n.id, "snooze", "tonight")}
                        >
                          今晚 20:00
                        </button>
                      )}
                      <button
                        type="button"
                        className="secondary"
                        disabled={pending}
                        onClick={() => void update(n.id, "snooze", "tomorrow")}
                      >
                        明天 09:00
                      </button>
                      <small>按设备时区 {zone}</small>
                      <label>
                        下次提醒时间
                        <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
                      </label>
                      <button
                        type="button"
                        disabled={!when || pending}
                        onClick={() => void update(n.id, "snooze")}
                      >
                        按此时间提醒
                      </button>
                    </div>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {loading ? (
        <p role="status">正在读取提醒…</p>
      ) : failed ? (
        <p role="alert">
          读取提醒失败。
          <button
            type="button"
            disabled={pending}
            onClick={() => void load(failed.cursor, failed.resetDraft)}
          >
            重试
          </button>
        </p>
      ) : view?.next_cursor ? (
        <button
          type="button"
          disabled={pending}
          className="secondary"
          onClick={() => void load(view.next_cursor!)}
        >
          加载更多提醒
        </button>
      ) : (
        !view?.items.length && <p>没有符合条件的提醒。</p>
      )}
      <small>系统通知仅显示脱敏提示，打开应用后可按权限查看详情。</small>
    </section>
  );
}
