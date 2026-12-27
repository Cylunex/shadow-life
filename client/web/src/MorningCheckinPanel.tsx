import { useEffect, useRef, useState, type FormEvent } from "react";
import { morningWindowResultSchema } from "@shadow/contracts";
import type { Execute } from "./command-controller.js";
import { formatSleepDuration, morningWeeks, summarizeMorningWindow } from "./household-helpers.js";

type Morning = ReturnType<typeof morningWindowResultSchema.parse>["days"][number];

type Draft = { energy: string; quality: string; notes: string };
type MorningView = "all" | "missing" | "sleep";

export function MorningCheckinPanel({
  headers,
  execute,
  date,
  canWrite,
  onChanged,
}: {
  onChanged?: () => void;
  headers: HeadersInit;
  execute: Execute;
  date: string;
  canWrite: boolean;
}) {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [end, setEnd] = useState(date),
    [selected, setSelected] = useState(date);
  const [days, setDays] = useState<Morning[]>([]),
    [retry, setRetry] = useState(0),
    [error, setError] = useState("");
  const [view, setView] = useState<MorningView>("all"),
    [saving, setSaving] = useState(false);
  // Only keep unsaved text while this account's morning panel is mounted.
  const [drafts, setDrafts] = useState<Map<string, Draft>>(() => new Map());
  function changeDraft(date: string, draft?: Draft) {
    setDrafts((old) => {
      const next = new Map(old);
      if (draft) next.set(date, draft);
      else next.delete(date);
      return next;
    });
  }
  const missing = days.filter((row) => !row.checkin);
  const sleepOnly = missing.filter((row) => row.sleep);
  const shown = view === "missing" ? missing : view === "sleep" ? sleepOnly : days;
  const current = days.find((row) => row.wake_date === selected);
  const summary = days.length ? summarizeMorningWindow(days) : null;
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    async function read() {
      const params = new URLSearchParams({ to: end, time_zone: timeZone });
      const response = await fetch(`/api/health/morning-window?${params}`, {
        headers,
        signal: controller.signal,
      });
      if (!response.ok) throw new Error("晨起记录暂时无法读取");
      const data = morningWindowResultSchema.parse(await response.json());
      if (!controller.signal.aborted) setDays(data.days);
    }
    void read().catch((cause) => {
      if (!controller.signal.aborted) setError(String(cause.message ?? cause));
    });
    return () => controller.abort();
  }, [headers, end, timeZone, retry]);
  return (
    <section className="editor-card" aria-label="睡眠与晨起感受">
      <h2>睡眠与晨起感受</h2>
      <label>
        查看截至
        <input
          type="date"
          disabled={saving}
          value={end}
          onChange={(e) => {
            if (e.target.value) {
              if (e.target.value !== end) setDays([]);
              setEnd(e.target.value);
              setSelected(e.target.value);
            }
          }}
        />
      </label>
      {error && (
        <p role="alert">
          {error} <button onClick={() => setRetry((v) => v + 1)}>重试</button>
        </p>
      )}
      {current && (
        <p>{current.sleep ? `主睡眠 ${formatSleepDuration(current.sleep.minutes)}` : "当天暂无睡眠记录"}</p>
      )}
      {summary && (summary.sleepDays > 0 || summary.energyDays > 0 || summary.qualityDays > 0) && (
        <table className="morning-averages">
          <caption>近 14 天日均值 · 括号内为记录天数</caption>
          <thead>
            <tr>
              <th>时段</th>
              <th>主睡眠</th>
              <th>精力</th>
              <th>质量</th>
            </tr>
          </thead>
          <tbody>
            {[summary, ...morningWeeks(days, end)].map((row, i) => (
              <tr key={i}>
                <th scope="row">{["14 天", "近 7 天", "前 7 天"][i]}</th>
                <td>
                  {row.avgSleepMinutes === null
                    ? "—"
                    : `${formatSleepDuration(row.avgSleepMinutes, false)} (${row.sleepDays})`}
                </td>
                <td>{row.avgEnergy === null ? "—" : `${row.avgEnergy} (${row.energyDays})`}</td>
                <td>{row.avgQuality === null ? "—" : `${row.avgQuality} (${row.qualityDays})`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {days.length > 0 && (
        <div className="morning-days">
          <div className="list-tools" role="group" aria-label="晨评筛选">
            {(
              [
                ["all", `全部 ${days.length} 天`],
                ["missing", `未填晨评 ${missing.length} 天`],
                ["sleep", `已记睡眠未晨评 ${sleepOnly.length} 天`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className="secondary"
                aria-pressed={key === view}
                onClick={() => setView(key)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="morning-dates">
            {shown.map((row) => {
              const state = drafts.has(row.wake_date)
                ? "草稿"
                : row.checkin
                  ? "已填"
                  : row.sleep
                    ? "有睡眠"
                    : "未填";
              return (
                <button
                  type="button"
                  className="secondary"
                  key={row.wake_date}
                  disabled={saving}
                  aria-label={`${row.wake_date} ${state}`}
                  aria-pressed={selected === row.wake_date}
                  onClick={() => setSelected(row.wake_date)}
                >
                  {row.wake_date.slice(5).replace("-", "/")}
                  <small>{state}</small>
                </button>
              );
            })}
          </div>
          {!shown.length && <small>没有符合筛选的日期。</small>}
          {!!drafts.size && <small>切换日期会保留草稿，离开此页前请保存。</small>}
        </div>
      )}
      <details>
        <summary>近 14 天对照</summary>
        <ul>
          {days.map((row) => (
            <li key={row.wake_date}>
              <button
                type="button"
                disabled={saving}
                aria-pressed={selected === row.wake_date}
                onClick={() => setSelected(row.wake_date)}
              >
                {row.wake_date} ·{" "}
                {row.sleep ? `主睡眠 ${formatSleepDuration(row.sleep.minutes)}` : "无睡眠记录"} ·{" "}
                {row.checkin
                  ? `精力 ${row.checkin.energy_level ?? "—"}/10 · 睡眠质量 ${row.checkin.sleep_quality ?? "—"}/10`
                  : "未填晨评"}
              </button>
            </li>
          ))}
        </ul>
      </details>
      {current &&
        (canWrite ? (
          <MorningEditor
            key={current.wake_date}
            row={current}
            draft={drafts.get(selected)}
            change={(draft) => changeDraft(selected, draft)}
            busy={saving}
            setBusy={setSaving}
            timeZone={timeZone}
            execute={execute}
            reload={() => {
              setRetry((v) => v + 1);
              onChanged?.();
            }}
          />
        ) : (
          <p>{current.checkin?.notes}</p>
        ))}
    </section>
  );
}

function MorningEditor({
  row,
  timeZone,
  execute,
  reload,
  draft,
  change,
  busy,
  setBusy,
}: {
  row: Morning;
  timeZone: string;
  execute: Execute;
  reload: () => void;
  draft: Draft | undefined;
  change: (value?: Draft) => void;
  busy: boolean;
  setBusy: (value: boolean) => void;
}) {
  const previous = row.checkin;
  const values = draft ?? {
    energy: String(previous?.energy_level ?? ""),
    quality: String(previous?.sleep_quality ?? ""),
    notes: previous?.notes ?? "",
  };
  const { energy, quality, notes } = values;
  const [message, setMessage] = useState("");
  const edits = useRef(0);
  function field(key: keyof Draft, value: string) {
    edits.current++;
    change({ ...values, [key]: value });
  }
  const firstFill = useRef<string | undefined>(undefined);
  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const submitted = edits.current;
    setBusy(true);
    setMessage("");
    firstFill.current ??= new Date().toISOString();
    try {
      const receipt = await execute(
        "health.save_morning_checkin",
        {
          wake_date: row.wake_date,
          time_zone: timeZone,
          filled_at: previous?.filled_at ?? firstFill.current,
          energy_level: energy === "" ? null : Number(energy),
          sleep_quality: quality === "" ? null : Number(quality),
          notes: notes.trim() || null,
          ...(previous ? { expected_revision: previous.revision } : {}),
        },
        `morning:${timeZone}:${row.wake_date}`,
      );
      if (receipt.status === "committed") {
        if (edits.current === submitted) change();
        reload();
      } else setMessage("尚未收到保存回执");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "晨评保存失败");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="compact-form" onSubmit={save}>
      <h3>{row.wake_date} 醒来感受</h3>
      <label>
        精力（0–10）
        <input
          type="number"
          min="0"
          max="10"
          value={energy}
          onChange={(e) => field("energy", e.target.value)}
        />
      </label>
      <label>
        睡眠质量（0–10）
        <input
          type="number"
          min="0"
          max="10"
          value={quality}
          onChange={(e) => field("quality", e.target.value)}
        />
      </label>
      <label>
        备注
        <textarea maxLength={2000} value={notes} onChange={(e) => field("notes", e.target.value)} />
      </label>
      {previous && <small>首次填写于 {new Date(previous.filled_at).toLocaleString()}</small>}
      <button disabled={busy || (!energy && !quality && !notes.trim())}>保存晨评</button>
      {message && (
        <p role="alert">
          {message}{" "}
          <button type="button" onClick={reload}>
            重新读取
          </button>
        </p>
      )}
    </form>
  );
}
