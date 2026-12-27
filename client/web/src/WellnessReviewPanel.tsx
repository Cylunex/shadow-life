import { WellnessWeek } from "./WellnessWeek.js";
import { dailyHref } from "./daily-navigation.js";
import { useEffect, useState } from "react";
import {
  buildCapabilityHttpRequest,
  dietReviewResultSchema,
  wellnessNutrients,
  wellnessReviewResultSchema,
  type DietReviewResult,
  type WellnessReviewResult,
} from "@shadow/contracts";
import "./wellness-review.css";
import { DietReviewOverview } from "./DietReviewOverview.js";
import { WeeklyWellnessAction } from "./WeeklyWellnessAction.js";
import type { Execute } from "./command-controller.js";

const labels = {
  energy_kcal: "热量",
  protein_g: "蛋白质",
  fat_g: "脂肪",
  carb_g: "碳水",
  fiber_g: "膳食纤维",
  sodium_mg: "钠",
};
const unit = (key: string) => (key === "energy_kcal" ? "kcal" : key === "sodium_mg" ? "mg" : "g");
const show = (value: string | number | null | undefined) =>
  value == null ? "未知" : String(value).replace(/(\.\d*?[1-9])0+$|\.0+$/u, "$1");
function sourceLink(kind: string, id: string, day: string) {
  return dailyHref("health", day, { domain: "health", kind, id });
}

export function WellnessReviewPanel({
  headers,
  date,
  capabilities,
  execute,
  refresh = 0,
}: {
  refresh?: number;
  headers: HeadersInit;
  date: string;
  capabilities: ReadonlySet<string>;
  execute: Execute;
}) {
  const [selectedDate, setSelectedDate] = useState(date);
  const [to, setTo] = useState(date),
    [days, setDays] = useState<7 | 30 | 90>(() => {
      const value = new URLSearchParams(location.search).get("days");
      return value === "30" ? 30 : value === "90" && capabilities.has("life.wellness_review") ? 90 : 7;
    }),
    [retry, setRetry] = useState(0);
  const hasDiet = capabilities.has("life.diet_review");
  const useDiet = hasDiet && (days !== 90 || !capabilities.has("life.wellness_review"));
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [result, setResult] = useState<{
      key: string;
      data: WellnessReviewResult;
      diet?: DietReviewResult;
    }>(),
    [error, setError] = useState<{ key: string; message: string }>();
  useEffect(() => {
    if (location.hash === "#wellness")
      document.getElementById("wellness")?.scrollIntoView({ block: "start" });
  }, []);
  const key = `${to}:${days}:${useDiet}:${retry}:${refresh}`;
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const request = useDiet
          ? buildCapabilityHttpRequest("", "life.diet_review", { to, days, time_zone: timeZone })
          : buildCapabilityHttpRequest("", "life.wellness_review", { to, days });
        const response = await fetch(request.url, { headers, signal: controller.signal });
        if (!response.ok) throw new Error(`复盘读取失败（${response.status}）`);
        const raw: unknown = await response.json();
        const diet = useDiet ? dietReviewResultSchema.parse(raw) : undefined;
        const data = diet?.wellness ?? wellnessReviewResultSchema.parse(raw);
        if (!controller.signal.aborted) {
          setError(undefined);
          setResult({ key, data, ...(diet ? { diet } : {}) });
        }
      } catch (caught) {
        if (!controller.signal.aborted)
          setError({ key, message: caught instanceof Error ? caught.message : "复盘读取失败" });
      }
    }
    void load();
    return () => controller.abort();
  }, [to, days, headers, key, useDiet, timeZone]);
  const data = result?.key === key ? result.data : undefined,
    message = error?.key === key ? error.message : undefined;
  const diet = result?.key === key ? result.diet : undefined;
  const activeDate = data?.days.some((day) => day.date === selectedDate) ? selectedDate : to;
  return (
    <section className="wellness-review" aria-label="健康与饮食复盘">
      <div className="panel-heading">
        <div>
          <h2>健康与饮食复盘</h2>
        </div>
      </div>
      <div className="wellness-filters">
        <label>
          截至日期
          <input
            type="date"
            min="0002-01-01"
            value={to}
            onChange={(event) => {
              if (event.target.value) setTo(event.target.value);
            }}
          />
        </label>
        <fieldset>
          <legend>复盘范围</legend>
          {([7, 30, 90] as const)
            .filter((value) => value !== 90 || capabilities.has("life.wellness_review"))
            .map((value) => (
              <button type="button" key={value} aria-pressed={days === value} onClick={() => setDays(value)}>
                {value} 天
              </button>
            ))}
        </fieldset>
      </div>
      {message ? (
        <p role="alert">
          {message}{" "}
          <button type="button" onClick={() => setRetry((value) => value + 1)}>
            重试
          </button>
        </p>
      ) : !data ? (
        <p role="status">正在汇总这段时间的记录…</p>
      ) : (
        <>
          <p>
            {data.current.from} — {data.current.to} · 前期 {data.previous.from} — {data.previous.to}
          </p>
          {days === 7 && (
            <WellnessWeek
              data={data}
              diary={diet?.diary}
              headers={headers}
              refresh={refresh}
              timeZone={timeZone}
              activeDate={activeDate}
              onChoose={setSelectedDate}
              canReadMorning={capabilities.has("health.morning_window")}
            />
          )}
          {diet && (
            <DietReviewOverview
              key={activeDate}
              data={diet}
              date={activeDate}
              execute={execute}
              canWrite={capabilities.has("agent.set_intention")}
              reload={() => setRetry((value) => value + 1)}
            />
          )}
          <div className="wellness-metrics">
            <article>
              <span>有饮食记录</span>
              <strong>
                {data.current.meal_days} / {days} 天
              </strong>
              <small>
                {data.current.meals} 餐 · {data.current.items} 个条目
              </small>
            </article>
            {!diet && (
              <article>
                <span>每日最后体重均值</span>
                <strong>{show(data.current.average_weight_kg)} kg</strong>
                <small>
                  {data.current.weight_days} 天 · 前期 {show(data.previous.average_weight_kg)} kg（
                  {data.previous.weight_days} 天）
                </small>
              </article>
            )}
            <article>
              <span>主睡眠均值</span>
              <strong>{show(data.current.average_sleep_minutes)} 分钟</strong>
              <small>
                {data.current.sleep_days} 天 · 前期 {show(data.previous.average_sleep_minutes)} 分钟（
                {data.previous.sleep_days} 天）
              </small>
            </article>
            <article>
              <span>实际训练</span>
              <strong>{data.current.workout_sessions} 次</strong>
              <small>
                {data.current.workout_minutes === null
                  ? "时长未知"
                  : `已知 ${data.current.workout_minutes} 分钟`}{" "}
                · {data.current.known_workout_duration_sessions} / {data.current.workout_sessions}{" "}
                次有时长；前期 {data.previous.workout_sessions} 次
              </small>
            </article>
          </div>
          {days === 7 && capabilities.has("agent.intentions") && (
            <WeeklyWellnessAction
              key={to}
              on={to}
              headers={headers}
              execute={execute}
              canWrite={capabilities.has("agent.set_intention")}
            />
          )}
          <div className="wellness-days">
            <nav aria-label="按天回看">
              {data.days.map((day) => (
                <button
                  type="button"
                  key={day.date}
                  aria-pressed={activeDate === day.date}
                  onClick={() => setSelectedDate(day.date)}
                >
                  {day.date.slice(5)}
                  <small>
                    {day.meals} 餐 · {day.workouts.sessions} 次运动
                  </small>
                </button>
              ))}
            </nav>
            <section aria-live="polite">
              {(() => {
                const day = data.days.find((item) => item.date === activeDate) ?? data.days.at(-1);
                if (!day) return null;
                const energy = day.nutrients.energy_kcal;
                return (
                  <>
                    <h3>{day.date}</h3>
                    <div className="panel-actions">
                      {capabilities.has("health.daily") && (
                        <a href={dailyHref("health", day.date)}>看当天健康</a>
                      )}
                      {capabilities.has("life.list_meals") && (
                        <a href={dailyHref("food", day.date)}>看当天餐次</a>
                      )}
                    </div>
                    <p>
                      {day.weight ? (
                        <a href={sourceLink(day.weight.kind, day.weight.id, day.date)}>
                          当日最后一次体重 {show(day.weight.value)} kg
                        </a>
                      ) : (
                        "当天没有已记录体重"
                      )}
                    </p>
                    <p>
                      {day.sleep ? (
                        <a href={sourceLink("sleep_session", day.sleep.id, day.date)}>
                          主睡眠 {day.sleep.minutes} 分钟 · 按醒来日
                        </a>
                      ) : (
                        "当天没有已记录睡眠"
                      )}
                    </p>
                    <p>
                      {day.meals} 餐 · 已知热量 {show(energy.known_total)} kcal · {energy.known_items}/
                      {day.items} 项有热量
                    </p>
                    <p>
                      实际训练 {day.workouts.sessions} 次 · 已知时长 {show(day.workouts.minutes)} 分钟
                    </p>
                  </>
                );
              })()}
            </section>
          </div>
          <h3>营养记录与前期对照</h3>
          <p>
            均值仅计算已记录条目中该字段齐全的日期，仍可能有漏记；估算也包含在内。不同覆盖的均值不能直接当作摄入增减。
          </p>
          <div className="wellness-table" tabIndex={0} aria-label="营养覆盖和前期对照">
            <table>
              <thead>
                <tr>
                  <th>营养</th>
                  <th>已知合计</th>
                  <th>字段覆盖</th>
                  <th>其中估算</th>
                  <th>齐全日期均值</th>
                  <th>前期均值</th>
                </tr>
              </thead>
              <tbody>
                {wellnessNutrients.map((key) => {
                  const current = data.current.nutrients[key],
                    previous = data.previous.nutrients[key];
                  return (
                    <tr key={key}>
                      <th>
                        {labels[key]} ({unit(key)})
                      </th>
                      <td>{show(current.known_total)}</td>
                      <td>
                        {current.known_items} / {data.current.items} 项
                      </td>
                      <td>{current.estimated_items} 项</td>
                      <td>
                        {show(current.average_on_complete_days)} · {current.complete_days} 天
                      </td>
                      <td>
                        {show(previous.average_on_complete_days)} · {previous.complete_days} 天
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {!diet && (
            <p>
              热量字段齐全且同日有体重：{data.current.paired_energy_weight_days} 天；同日有睡眠：
              {data.current.paired_energy_sleep_days} 天。同日出现不代表因果关系。
            </p>
          )}
          <details>
            <summary>逐日记录与来源（{data.days.length} 天）</summary>
            <div className="wellness-table" tabIndex={0} aria-label="逐日记录">
              <table>
                <thead>
                  <tr>
                    <th>日期</th>
                    <th>餐次</th>
                    <th>已知热量 / 覆盖</th>
                    <th>体重</th>
                    <th>主睡眠</th>
                    <th>训练</th>
                  </tr>
                </thead>
                <tbody>
                  {data.days.map((day) => (
                    <tr key={day.date}>
                      <th>{day.date}</th>
                      <td>
                        {day.meals}
                        {day.empty_meals > 0 ? `（${day.empty_meals} 餐无条目）` : ""}
                      </td>
                      <td>
                        {show(day.nutrients.energy_kcal.known_total)} kcal ·{" "}
                        {day.nutrients.energy_kcal.known_items}/{day.items}
                      </td>
                      <td>
                        {day.weight ? (
                          <a href={sourceLink(day.weight.kind, day.weight.id, day.date)}>
                            {show(day.weight.value)} kg
                          </a>
                        ) : (
                          "未知"
                        )}
                      </td>
                      <td>
                        {day.sleep ? (
                          <a href={sourceLink("sleep_session", day.sleep.id, day.date)}>
                            {day.sleep.minutes} 分钟
                          </a>
                        ) : (
                          "未知"
                        )}
                      </td>
                      <td>
                        {day.workouts.sessions} 次 · {show(day.workouts.minutes)} 分钟
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
          <details>
            <summary>统计口径</summary>
            <ul>
              {data.limitations.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
            <small>数据时点：{new Date(data.as_of).toLocaleString()}</small>
          </details>
        </>
      )}
    </section>
  );
}
