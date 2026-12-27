import { useState, type FormEvent } from "react";
import type { Execute } from "./command-controller.js";
import { foodSummary, repeatFood, type Food } from "./meal-reuse.js";
import { formatInTimeZone } from "./travel-time.js";
import { dailyHref } from "./daily-navigation.js";

export function RepeatMeal({
  foods,
  mealType,
  execute,
  onRecorded,
}: {
  foods: Food[];
  mealType: string;
  execute: Execute;
  onRecorded: () => Promise<void>;
}) {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [day, setDay] = useState(formatInTimeZone(new Date(), zone).slice(0, 10));
  const [type, setType] = useState(mealType);
  const [items, setItems] = useState(() =>
    foods.map((food) => ({
      food,
      percent: String(Number((100 * Number(food.consumed_fraction ?? 1)).toFixed(4))),
    })),
  );
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [saved, setSaved] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || saved || !items.length) return;
    setBusy(true);
    setError("");
    try {
      await execute(
        "life.record_meal",
        {
          occurred_on: day,
          time_zone: zone,
          meal_type: type,
          items: items.map(({ food, percent }) => repeatFood(food, percent)),
        },
        "repeat-meal",
      );
      setSaved(day);
      void onRecorded().catch(() => setError("记录已保存，请刷新查看。"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "记餐失败");
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="detail-meta">
      <summary>再吃一次</summary>
      {saved ? (
        <a role="status" href={dailyHref("food", saved)}>
          已记录，查看 {saved} 的餐次
        </a>
      ) : (
        <form className="compact-form" onSubmit={submit}>
          <p className="full">沿用原份量估算，按本次实吃比例计算。不复制付款、照片或原餐时间。</p>
          <label>
            记到哪天
            <input required type="date" value={day} onChange={(e) => setDay(e.target.value)} />
          </label>
          <label>
            本次餐次
            <select value={type} onChange={(e) => setType(e.target.value)}>
              <option value="breakfast">早餐</option>
              <option value="lunch">午餐</option>
              <option value="dinner">晚餐</option>
              <option value="snack">加餐</option>
              <option value="other">其他</option>
            </select>
          </label>
          {items.map(({ food, percent }, index) => (
            <div className="full ingredient-row" key={index}>
              <label>
                {food.name} 实吃比例 (%)
                <input
                  type="number"
                  required
                  min="0.0001"
                  max="100"
                  step="0.0001"
                  value={percent}
                  onChange={(e) =>
                    setItems(
                      items.map((entry, i) => (i === index ? { food, percent: e.target.value } : entry)),
                    )
                  }
                />
                {Number(percent) > 0 && Number(percent) <= 100 && (
                  <small>{foodSummary({ ...food, consumed_fraction: String(Number(percent) / 100) })}</small>
                )}
              </label>
              {items.length > 1 && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setItems(items.filter((_, i) => i !== index))}
                >
                  移除
                </button>
              )}
            </div>
          ))}
          <button disabled={busy}>{busy ? "正在记录…" : "记录本次餐食"}</button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </details>
  );
}
