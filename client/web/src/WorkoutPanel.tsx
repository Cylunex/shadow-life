import { useEffect, useState, type FormEvent } from "react";
import { buildWorkoutCommand, initialWorkoutFields } from "./workout.js";
import {
  domainRecordsResultSchema,
  workoutProgressionResultSchema,
  type DomainRecordSummary,
} from "@shadow/contracts";
import type { MenuPlan } from "./workout-menu.js";
import type { Execute } from "./command-controller.js";

type Progression = ReturnType<typeof workoutProgressionResultSchema.parse>["plans"];

export function WorkoutPanel({
  plans,
  date,
  timeZone,
  execute,
  onChanged,
  headers,
  capabilities,
  version,
}: {
  plans: MenuPlan[];
  date: string;
  timeZone: string;
  execute: Execute;
  onChanged: () => void;
  headers: HeadersInit;
  capabilities: ReadonlySet<string>;
  version: number;
}) {
  const canRead = capabilities.has("health.records"),
    canProgression = capabilities.has("health.workout_progression");
  const [progression, setProgression] = useState<Progression>();
  const [sessions, setSessions] = useState<DomainRecordSummary[]>();
  const [historyError, setHistoryError] = useState(false),
    [progressionError, setProgressionError] = useState(false);
  useEffect(() => {
    const controller = new AbortController(),
      { signal } = controller;
    async function read(path: string) {
      const response = await fetch(path, { headers, signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    }
    if (canRead)
      void read("/api/health?item_types=workout_session&limit=8")
        .then((value) => {
          if (!signal.aborted) {
            setSessions(domainRecordsResultSchema.parse(value).items);
            setHistoryError(false);
          }
        })
        .catch(() => {
          if (!signal.aborted) setHistoryError(true);
        });
    if (canProgression)
      void read("/api/health/workout-progression")
        .then((value) => {
          if (!signal.aborted) {
            setProgression(workoutProgressionResultSchema.parse(value).plans);
            setProgressionError(false);
          }
        })
        .catch(() => {
          if (!signal.aborted) setProgressionError(true);
        });
    return () => controller.abort();
  }, [headers, canRead, canProgression, version]);
  const [fields, setFields] = useState(() => initialWorkoutFields(date, timeZone));
  const [showEditor, setShowEditor] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function save(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(undefined);
    try {
      const built = buildWorkoutCommand(fields);
      await execute(built.capability, built.input, "workout:record");
      setFields(initialWorkoutFields(date, timeZone));
      setShowEditor(false);
      onChanged();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "训练保存失败");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="workout-panel">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">TRAINING</span>
          <h2>训练执行</h2>
        </div>
        <button
          type="button"
          className={showEditor ? "secondary" : ""}
          onClick={() => setShowEditor((value) => !value)}
        >
          {showEditor ? "收起录入" : "＋ 记录训练"}
        </button>
      </div>
      <p>训练计划是安排；只有实际执行或设备同步记录才进入历史。</p>
      {error && <p className="inline-error">{error}</p>}
      {showEditor && (
        <form className="workout-form editor-card" onSubmit={save}>
          {plans.length > 0 && (
            <label className="full">
              关联计划
              <select
                value={fields.planId}
                onChange={(event) => setFields({ ...fields, planId: event.target.value })}
              >
                <option value="">不关联计划</option>
                {plans.map((plan) => (
                  <option key={plan.id} value={plan.id}>
                    {plan.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            训练类型
            <input
              required
              value={fields.sessionType}
              onChange={(event) => setFields({ ...fields, sessionType: event.target.value })}
            />
          </label>
          <label>
            日期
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
          <label>
            时长（分钟）
            <input
              type="number"
              min="0"
              value={fields.durationMinutes}
              onChange={(event) => setFields({ ...fields, durationMinutes: event.target.value })}
            />
          </label>
          <label>
            距离（公里）
            <input
              inputMode="decimal"
              value={fields.distanceKm}
              onChange={(event) => setFields({ ...fields, distanceKm: event.target.value })}
            />
          </label>
          <label>
            消耗（千卡）
            <input
              inputMode="decimal"
              value={fields.caloriesKcal}
              onChange={(event) => setFields({ ...fields, caloriesKcal: event.target.value })}
            />
          </label>
          <label>
            主观强度（0–10）
            <input
              type="number"
              min="0"
              max="10"
              value={fields.rpe}
              onChange={(event) => setFields({ ...fields, rpe: event.target.value })}
            />
          </label>
          <label>
            平均心率
            <input
              type="number"
              min="1"
              value={fields.heartRateAvg}
              onChange={(event) => setFields({ ...fields, heartRateAvg: event.target.value })}
            />
          </label>
          <label className="full">
            执行备注
            <textarea
              value={fields.note}
              onChange={(event) => setFields({ ...fields, note: event.target.value })}
            />
          </label>
          <button disabled={pending}>{pending ? "保存中…" : "记录实际训练"}</button>
        </form>
      )}
      {canProgression && (
        <section>
          <h3>下一次训练建议</h3>
          {progressionError ? (
            <p role="alert">训练建议读取失败。</p>
          ) : !progression ? (
            <p>正在读取训练建议…</p>
          ) : progression.length ? (
            progression.map((plan) => (
              <article key={plan.id} className="editor-card">
                <b>{plan.title}</b>
                <p>{plan.reason}</p>
                {plan.status === "increase_duration" && (
                  <strong>可尝试 {plan.next_duration_minutes} 分钟</strong>
                )}
                {plan.status === "hold" && <strong>维持 {plan.next_duration_minutes} 分钟</strong>}
                {plan.evidence.length > 0 && (
                  <small>
                    依据：
                    {plan.evidence
                      .map(
                        (item) =>
                          `${item.occurred_on} ${item.duration_minutes ?? "未记时长"} 分钟 / RPE ${item.rpe ?? "未知"}`,
                      )
                      .join("；")}
                  </small>
                )}
              </article>
            ))
          ) : (
            <p>尚无进行中的训练计划。</p>
          )}
        </section>
      )}
      {canRead && (
        <section>
          <h3>最近训练</h3>
          {historyError ? (
            <p role="alert">训练记录读取失败。</p>
          ) : !sessions ? (
            <p>正在读取训练记录…</p>
          ) : sessions.length ? (
            <ul className="workout-history">
              {sessions.map((session) => (
                <li key={session.id}>
                  <b>{session.title}</b>
                  <span>{session.happened_on}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p>还没有实际训练记录。</p>
          )}
        </section>
      )}
      {(historyError || progressionError) && (
        <button type="button" className="secondary" onClick={onChanged}>
          重新读取
        </button>
      )}
    </section>
  );
}
