import { useEffect, useState } from "react";
import { dailyAttentionResultSchema, type DailyAttention } from "@shadow/contracts";
import { deviceZone } from "./travel-time.js";
import "./workout-menu.css";

type Section = "training" | "household";
function useAttention(section: Section, date: string, headers: HeadersInit) {
  const [data, setData] = useState<DailyAttention>(),
    [failed, setFailed] = useState(false),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController(),
      signal = controller.signal;
    setData(undefined);
    setFailed(false);
    void fetch("/api/life/daily-attention?" + new URLSearchParams({ section, time_zone: deviceZone() }), {
      headers,
      signal,
    })
      .then(async (response) => {
        if (!response.ok) throw Error();
        const result = dailyAttentionResultSchema.parse(await response.json());
        if (!signal.aborted) setData(result);
      })
      .catch(() => {
        if (!signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [section, date, headers, retry]);
  return { data, failed, refresh: () => setRetry((v) => v + 1) };
}
const targets = {
  depleted: "plan&section=supplies&focus",
  replenish_now: "plan&section=supplies&focus",
  card: "plan&section=cards&focus",
  return: "record&section=items&item",
  warranty: "record&section=items&item",
};
const labels = {
  depleted: "已耗尽",
  replenish_now: "建议补货",
  card: "次卡到期",
  return: "退货截止",
  warranty: "保修到期",
};
export function HouseholdAttention({ headers, date }: { headers: HeadersInit; date: string }) {
  const { data, failed, refresh } = useAttention("household", date, headers);
  if (failed)
    return (
      <button className="secondary" onClick={refresh}>
        重新读取补货与到期事项
      </button>
    );
  if (!data || !data.urgent.length) return null;
  return (
    <section className="wide household-attention" aria-label="补货与到期">
      <h3>补货与到期</h3>
      <p className="attention-counts">
        {[
          data.supplies !== undefined ? `待补货 ${data.supplies} 批` : null,
          data.cards !== undefined ? `临期次卡 ${data.cards} 张` : null,
          data.owned !== undefined ? `退货或保修 ${data.owned} 件` : null,
        ]
          .filter(Boolean)
          .map((label) => (
            <span key={label}>{label}</span>
          ))}
      </p>
      {data.urgent.map((row) => (
        <a key={row.id} href={`?tab=${targets[row.kind]}=${encodeURIComponent(row.id)}`}>
          {row.name} · {labels[row.kind]}
          {row.due_on && row.kind !== "depleted"
            ? ` · ${row.kind === "replenish_now" ? "预计耗尽 " : ""}${row.due_on}`
            : ""}{" "}
          →
        </a>
      ))}
    </section>
  );
}

export function TrainingHomeCard({
  headers,
  date,
  onOpen,
}: {
  headers: HeadersInit;
  date: string;
  onOpen: () => void;
}) {
  const { data, failed } = useAttention("training", date, headers);
  const t = data?.training,
    days = t?.days_ahead,
    due = days === 0;
  const done = t?.plans.filter((p) => p.recorded).length ?? 0;
  const title = !t
    ? "今天练什么？"
    : due
      ? `今天安排 ${t.plans.length} 份计划`
      : t.sessions
        ? "今天已记录训练"
        : t.active
          ? "今天自由练 / 恢复"
          : "今天练什么？";
  return (
    <section className="training-home-card" aria-label="训练计划">
      <div>
        <span className="eyebrow">YOUR TRAINING</span>
        <h2>训练计划</h2>
        <h3>{title}</h3>
        {failed ? (
          <p>计划暂未读取，仍可进入训练</p>
        ) : !t ? (
          <p>正在读取训练安排…</p>
        ) : (
          <>
            {t.sessions > 0 && (
              <p>
                今天已记录 {t.sessions} 次训练{due ? ` · 对应 ${done} / ${t.plans.length} 份今日计划` : ""}
              </p>
            )}
            {!!days && (
              <p>
                下次计划 · {days === 1 ? "明天" : `${days} 天后`} · 周
                {"日一二三四五六"[(new Date((data?.on ?? date) + "T12:00Z").getUTCDay() + days) % 7]}
              </p>
            )}
            {t.plans.map((p) => (
              <p key={p.id}>
                {p.title}
                {p.theme ? ` · ${p.theme}` : ""}
                {due ? (p.recorded ? " · 已记录" : " · 待开始") : ""}
              </p>
            ))}
            {!t.plans.length && <p>{t.active ? "计划未设每周训练日" : "徒手与哑铃 · 自选动作 · 逐组记录"}</p>}
          </>
        )}
      </div>
      <button type="button" onClick={onOpen}>
        进入训练 <span aria-hidden="true">→</span>
      </button>
    </section>
  );
}
