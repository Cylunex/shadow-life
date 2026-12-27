import { useState } from "react";
import type { RecordSelection } from "./record-detail.js";
import { formatMoneyAmount } from "./money-display.js";
import { formatHealthReading } from "./health-display.js";
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const rows = (v: unknown) => (Array.isArray(v) ? v : []).map(obj);
const names: Record<string, string> = {
  weight: "体重",
  body_fat: "体脂率",
  muscle_mass: "肌肉量",
  body_water: "体水分",
  body_water_rate: "体水分比例",
  bmi: "BMI",
  fat_mass: "脂肪量",
  lean_mass: "去脂体重",
  bone_mass: "骨量",
  bmr: "基础代谢",
  heart_rate: "心率",
  visceral_fat: "内脏脂肪等级",
  impedance_low: "低频阻抗",
  impedance_high: "高频阻抗",
  muscle_rate: "肌肉比例",
  bone_rate: "骨量比例",
};
export function TypedRecordBody({
  value,
  selection,
}: {
  value: Record<string, unknown>;
  selection: RecordSelection;
}) {
  const fact = obj(value.fact),
    entry = obj(value.money_entry),
    [selected, setSelected] = useState("");
  if (selection.domain === "library" && selection.kind === "activity_capture") {
    return (
      <section className="detail-section">
        <h3>采集原文</h3>
        {typeof value.text === "string" && value.text ? (
          <p className="source-original">{value.text}</p>
        ) : (
          <p>没有可见的文字材料。</p>
        )}
      </section>
    );
  }
  const metric = (label: string, v: unknown, unit = "") =>
    v !== null && v !== undefined && v !== "" ? (
      <div className="event-metric" key={label}>
        <small>{label}</small>
        <strong>
          {String(v)} <em>{unit}</em>
        </strong>
      </div>
    ) : null;
  if (selection.domain === "health") {
    const related = rows(fact.related_observations);
    if (related.length) {
      const active =
        related.find((r) => r.id === selected) ?? related.find((r) => r.id === fact.id) ?? related[0]!;
      return (
        <section className="event-body body-measurement">
          <h3>同次测量 · {related.length} 项指标</h3>
          <div className="event-metrics">
            {related.map((r) => (
              <button
                type="button"
                key={String(r.id)}
                aria-pressed={active.id === r.id}
                onClick={() => setSelected(String(r.id))}
              >
                <small>{names[String(r.metric_key)] ?? String(r.metric_key)}</small>
                <strong>
                  {formatHealthReading(r.value, r.metric_key)} <em>{String(r.unit)}</em>
                </strong>
                <small>{r.autofilled ? "计算值" : "设备值"}</small>
              </button>
            ))}
          </div>
          <p className="event-selected">
            {names[String(active.metric_key)] ?? String(active.metric_key)} ·{" "}
            {formatHealthReading(active.value, active.metric_key)} {String(active.unit)}
          </p>
          <a
            href={`?${new URLSearchParams({ tab: "record", section: "timeline", domain: "health", kind: "observation", id: String(active.id) })}`}
          >
            打开此指标的记录与来源 →
          </a>
        </section>
      );
    }
    if (value.kind === "sleep_session") {
      const stages = [
        ["深睡", fact.deep_minutes],
        ["浅睡", fact.light_minutes],
        ["REM", fact.rem_minutes],
        ["清醒", fact.awake_minutes],
      ] as const;
      const known = stages.flatMap(([n, v]): Array<[string, number]> =>
          typeof v === "number" && v >= 0 ? [[n, v]] : [],
        ),
        total = known.reduce((a, s) => a + s[1], 0);
      return (
        <section className="event-body sleep-body">
          <h3>睡眠阶段构成</h3>
          {total > 0 && (
            <div
              className="stage-bar"
              role="img"
              aria-label={known.map(([n, v]) => `${n}${v}分钟`).join("，")}
            >
              {known.map(([n, v], i) => (
                <span
                  key={n}
                  style={{ flex: v, background: ["#8270cc", "#b7a2f5", "#edb3de", "#ffe586"][i] }}
                />
              ))}
            </div>
          )}
          <div className="event-metrics">{known.map(([n, v]) => metric(n, v, "分钟"))}</div>
          {!Array.isArray(fact.stage_intervals) && (
            <p>{known.length ? "来源提供阶段总量。" : "设备未提供分期数据。"}</p>
          )}
        </section>
      );
    }
    const fields: Record<string, string> =
      value.kind === "workout_session"
        ? {
            session_type: "运动类型",
            duration_minutes: "时长（分钟）",
            distance_km: "距离（km）",
            heart_rate_avg: "平均心率",
            calories_kcal: "活动热量（kcal）",
            rpe: "主观强度",
          }
        : value.kind === "daily_activity"
          ? { steps: "步数", active_minutes: "活跃分钟", effective_calories_kcal: "活动热量（kcal）" }
          : value.kind === "daily_wellbeing"
            ? { mood_score: "心情", energy_level: "精力", sleep_quality: "睡眠质量" }
            : { value: "测量结果", unit: "单位", done_count: "完成次数", explicit_denial: "明确未完成" };
    return (
      <section className={`event-body ${String(value.kind)}`}>
        <h3>{value.kind === "workout_session" ? "实际运动" : "这次记录"}</h3>
        <div className="event-metrics">
          {Object.entries(fields).map(([k, n]) =>
            metric(
              n,
              typeof fact[k] === "boolean"
                ? fact[k]
                  ? "是"
                  : "否"
                : fact[k] == null
                  ? fact[k]
                  : formatHealthReading(
                      fact[k],
                      k === "value" ? (fact.metric_key ?? fact.metric) : undefined,
                    ),
            ),
          )}
        </div>
        {fact.notes || fact.note ? <p>{String(fact.notes ?? fact.note)}</p> : null}
      </section>
    );
  }
  if (selection.domain === "meals") {
    const foods = rows(value.items),
      known = foods.filter((r) => r.energy_kcal !== null && r.energy_kcal !== undefined);
    return (
      <section className="event-body meal-body">
        <h3>这一餐吃了什么</h3>
        <ul className="event-lines">
          {foods.map((f, i) => (
            <li key={String(f.id ?? i)}>
              <div>
                <b>{String(f.name ?? "食物")}</b>
                <small>
                  {f.energy_kcal == null
                    ? "营养未记录"
                    : `${String(f.energy_kcal)} kcal${f.estimate ? " · 估算" : ""}`}
                </small>
              </div>
              <span>{[f.quantity, f.unit].filter((v) => v != null).join(" ") || "份量未记录"}</span>
            </li>
          ))}
        </ul>
        <p>
          热量已知 {known.length}/{foods.length} 项；缺项保留未知。
        </p>
      </section>
    );
  }
  if (selection.domain === "money")
    return (
      <section className="event-body money-body">
        <h3>购买明细</h3>
        {!rows(value.purchase_items).length && <p>尚未记录商品明细；可继续核对付款与来源凭证。</p>}
        <ul className="event-lines">
          {rows(value.purchase_items).map((r, i) => (
            <li key={String(r.id ?? i)}>
              <div>
                <b>{String(r.raw_name ?? "商品")}</b>
                <small>{[r.quantity, r.unit].filter((v) => v != null).join(" ")}</small>
              </div>
              <strong>
                {r.line_amount == null
                  ? "未记录"
                  : `${formatMoneyAmount(r.line_amount, entry.currency)} ${String(entry.currency ?? obj(value.purchase).currency ?? "")}`}
              </strong>
            </li>
          ))}
        </ul>
        <div className="event-metrics">
          {metric(
            "支付方式",
            (
              { wechat: "微信", alipay: "支付宝", cash: "现金", bank_card: "银行卡" } as Record<
                string,
                string
              >
            )[String(entry.payment_method)] ?? entry.payment_method,
          )}
          {metric("分类", entry.category)}
        </div>
      </section>
    );
  if (selection.domain === "library") {
    const revisions = rows(value.revisions),
      current = revisions.find((r) => r.revision === obj(value.item).current_revision) ?? revisions[0];
    return (
      <section className="event-body reading-body">
        <h3>保存的内容</h3>
        {current?.text ? (
          <div className="reading-text">{String(current.text)}</div>
        ) : (
          <p>正文尚未提供，原件与处理状态见下方。</p>
        )}
        {current?.url && /^https?:\/\//.test(String(current.url)) ? (
          <a href={String(current.url)} target="_blank" rel="noreferrer">
            打开原链接 →
          </a>
        ) : null}
      </section>
    );
  }
  return null;
}
