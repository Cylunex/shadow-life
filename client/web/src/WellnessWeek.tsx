import { useEffect, useState } from "react";
import {
  morningWindowResultSchema,
  type DietReviewResult,
  type WellnessReviewResult,
} from "@shadow/contracts";

type Morning = ReturnType<typeof morningWindowResultSchema.parse>["days"];
const labels = { complete: "已记全", partial: "有漏记", unknown: "未确认", recheck: "待核对" };

export function WellnessWeek({
  data,
  diary,
  headers,
  canReadMorning,
  activeDate,
  onChoose,
  timeZone,
  refresh,
}: {
  data: WellnessReviewResult;
  diary: DietReviewResult["diary"] | undefined;
  headers: HeadersInit;
  canReadMorning: boolean;
  activeDate: string;
  onChoose: (date: string) => void;
  timeZone: string;
  refresh: number;
}) {
  const [open, setOpen] = useState(false),
    [retry, setRetry] = useState(0);
  const [morning, setMorning] = useState<Morning>(),
    [error, setError] = useState(false);
  const to = data.current.to;
  useEffect(() => {
    if (!canReadMorning || !open) return;
    const ctrl = new AbortController();
    setMorning(undefined);
    setError(false);
    const query = new URLSearchParams({ to, time_zone: timeZone });
    void fetch("/api/health/morning-window?" + query, { headers, signal: ctrl.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const result = morningWindowResultSchema.parse(await response.json());
        if (!ctrl.signal.aborted) setMorning(result.days);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setError(true);
      });
    return () => ctrl.abort();
  }, [open, canReadMorning, timeZone, to, headers, retry, refresh]);
  return (
    <details className="wellness-week" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>七天对照 · 饮食、主睡眠、训练{canReadMorning ? "与晨起精力" : ""}</summary>
      {open && (
        <>
          {error ? (
            <p role="alert">
              晨评暂不可用。<button onClick={() => setRetry((n) => n + 1)}>重试</button>
            </p>
          ) : (
            canReadMorning && !morning && <p role="status">读取晨评中…</p>
          )}
          <div className="week-scroll" tabIndex={0} role="region" aria-label="每日记录对照">
            <table>
              <thead>
                <tr>
                  <th>日期</th>
                  <th>饮食</th>
                  <th>
                    已知热量
                    <br />
                    kcal
                  </th>
                  <th>
                    主睡眠
                    <br />
                    分钟
                  </th>
                  <th>
                    训练
                    <br />
                    次数
                  </th>
                  {canReadMorning && (
                    <th>
                      晨起
                      <br />
                      精力
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {data.days.map((day) => {
                  const state = diary?.find((row) => row.date === day.date)?.state;
                  const energy = day.nutrients.energy_kcal;
                  const level = morning?.find((row) => row.wake_date === day.date)?.checkin?.energy_level;
                  return (
                    <tr key={day.date} data-selected={day.date === activeDate}>
                      <th scope="row">
                        <button
                          type="button"
                          aria-pressed={day.date === activeDate}
                          onClick={() => onChoose(day.date)}
                        >
                          {day.date.slice(5)}
                        </button>
                      </th>
                      <td>
                        {day.meals} 餐{state && <small className="week-diary">{labels[state]}</small>}
                      </td>
                      <td>
                        {energy.known_total == null
                          ? "—"
                          : (energy.estimated_items ? "约 " : "") +
                            Math.round(Number(energy.known_total)) +
                            (day.items > energy.known_items ? " *" : "")}
                      </td>
                      <td>{day.sleep?.minutes ?? "—"}</td>
                      <td>{day.workouts.sessions || "—"}</td>
                      {canReadMorning && <td>{level ?? "—"}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <small>点日期回看详情。— 表示无记录，* 表示部分食物缺少热量。睡眠按醒来日对齐。</small>
        </>
      )}
    </details>
  );
}
