import { budgetPace, occurrenceDue } from "./planning-tools.js";
import { localDay } from "./travel-time.js";
import { useEffect, useState, type FormEvent } from "react";
import { moneyPlanningResultSchema, moneyPlanningRecordResultSchema } from "@shadow/contracts";
import type { Execute } from "./command-controller.js";
import { RecurringSuggestions } from "./RecurringSuggestions.js";
import { budgetUsage } from "./decimal.js";
import { formatMoneyAmount } from "./money-display.js";
import { cadenceText, summarizeRecurringPlans } from "./household-helpers.js";

type Planning = ReturnType<typeof moneyPlanningResultSchema.parse>;
type Budget = Planning["budgets"][number];
type RecurringPlan = Planning["recurring_plans"][number];
const currentMonth = () => localDay().slice(0, 7);
const occurrenceLabels = {
  pending: "待处理",
  reminded: "已提醒",
  handled: "已处理",
  dismissed: "已跳过",
  snoozed: "已延后",
};
function RecurringCosts({ data }: { data: Planning }) {
  const summaries =
    data.recurring_summary?.map((row) => ({
      currency: row.currency,
      activeCount: row.active_count,
      monthlyCount: row.monthly_count,
      yearlyCount: row.yearly_count,
      otherCadenceCount: row.other_cadence_count,
      unknownAmountCount: row.unknown_amount_count,
      monthlyEquivalent: row.monthly_equivalent,
      yearlyEquivalent: row.yearly_equivalent,
    })) ?? summarizeRecurringPlans(data.recurring_plans);
  if (!summaries.length) return null;
  return (
    <>
      <h3>{data.recurring_summary ? "当前全部启用计划" : "所选月份已加载的启用计划"} · 固定支出估算</h3>
      <p>仅折算金额已知的月付和年付计划。实际付款以账本为准。</p>
      <div className="plan-grid" aria-label="进行中周期固定支出汇总">
        {summaries.map((row) => (
          <article className="plan-card" key={row.currency}>
            <b>
              {row.currency} · 启用 {row.activeCount} 项
            </b>
            <p>
              {row.monthlyEquivalent !== null && row.yearlyEquivalent !== null
                ? `月均约 ${formatMoneyAmount(row.monthlyEquivalent, row.currency)} · 年计约 ${formatMoneyAmount(row.yearlyEquivalent, row.currency)}`
                : "暂无可折算的固定金额"}
            </p>
            <small>
              月付 {row.monthlyCount} · 年付 {row.yearlyCount} · 其他频率 {row.otherCadenceCount} · 金额未知{" "}
              {row.unknownAmountCount}
            </small>
          </article>
        ))}
      </div>
    </>
  );
}

function BudgetBalance({ budget, period, canRead }: { budget: Budget; period: string; canRead: boolean }) {
  const usage = budgetUsage(budget.amount, budget.spent);
  const pace = budgetPace(period, localDay(), budget.amount, budget.spent);
  const query = new URLSearchParams({
    tab: "record",
    section: "money",
    period,
    entry_type: "expense",
    money_currency: budget.currency,
  });
  if (budget.category !== null) query.set("category", budget.category);
  return (
    <div className={usage.over ? "budget-balance over" : "budget-balance"}>
      {usage.bar !== null && (
        <progress max={100} value={usage.bar} aria-label={`${budget.category ?? "总预算"}已用比例`} />
      )}
      <span>
        {usage.over ? "超出" : "剩余"} {formatMoneyAmount(usage.difference, budget.currency)}{" "}
        {budget.currency}
        {usage.percent !== null ? ` · 已用 ${usage.percent}%` : ""}
      </span>
      {pace && (
        <small>
          含今天还剩 {pace.left} 天 · 日均可用 {pace.daily} {budget.currency}
          {pace.ahead && (
            <span>
              按全月均摊，截至今天多用 {pace.ahead} {budget.currency}
            </span>
          )}
        </small>
      )}
      {canRead && <a href={`?${query}`}>查看支出明细</a>}
    </div>
  );
}

export function MoneyPlanningPanel({
  headers,
  capabilities,
  execute,
}: {
  headers: HeadersInit;
  capabilities: ReadonlySet<string>;
  execute: Execute;
}) {
  const [focus, setFocus] = useState(() => new URLSearchParams(location.search).get("focus"));
  const [period, setPeriod] = useState(
      () => new URLSearchParams(location.search).get("period") ?? currentMonth(),
    ),
    [data, setData] = useState<Planning>(),
    [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true),
    [pending, setPending] = useState(false),
    [error, setError] = useState<string>();
  const [budgetEditor, setBudgetEditor] = useState(false),
    [editing, setEditing] = useState<Budget>(),
    [category, setCategory] = useState(""),
    [amount, setAmount] = useState("");
  const [resetRule, setResetRule] = useState(false);
  const [endedOn, setEndedOn] = useState("");
  const [anchor, setAnchor] = useState("");
  const [recurringEditor, setRecurringEditor] = useState(false),
    [editingPlan, setEditingPlan] = useState<RecurringPlan>(),
    [title, setTitle] = useState(""),
    [planAmount, setPlanAmount] = useState(""),
    [cadence, setCadence] = useState<RecurringPlan["cadence"]>("monthly"),
    [intervalDays, setIntervalDays] = useState(""),
    [due, setDue] = useState(""),
    [missingDate, setMissingDate] = useState<"skip" | "last_day">("skip"),
    [planState, setPlanState] = useState<RecurringPlan["state"]>("active");
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setData(undefined);
    setError(undefined);
    void fetch(`/api/money/planning?period=${encodeURIComponent(period)}`, {
      headers,
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(`读取预算失败（HTTP ${response.status}）`);
        const body = moneyPlanningResultSchema.parse(await response.json());
        if (focus && !body.occurrences.some((item) => item.id === focus)) {
          const exact = await fetch(
            "/api/money/planning-records/recurring_occurrence/" + encodeURIComponent(focus),
            { headers, signal: controller.signal },
          );
          if (!exact.ok) throw Error("无法读取所选期次，可返回查看本月全部。");
          const detail = moneyPlanningRecordResultSchema.parse(await exact.json());
          if (
            detail.kind !== "recurring_occurrence" ||
            detail.period !== period ||
            detail.record.id !== focus
          )
            throw Error("所选期次不在本月。");
          body.occurrences = [detail.record];
        }
        if (!controller.signal.aborted) setData(body);
      })
      .catch((caught) => {
        if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : "读取预算失败");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [period, refresh, focus, headers]);
  function clearFocus() {
    setFocus(null);
    setScope("all");
    const url = new URL(location.href);
    url.searchParams.delete("focus");
    history.replaceState(history.state, "", url);
  }
  function editBudget(budget?: Budget) {
    setEditing(budget);
    setCategory(budget?.category ?? "");
    setAmount(budget?.amount ?? "");
    setBudgetEditor(true);
  }
  async function saveBudget(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(undefined);
    try {
      await execute(
        "money.set_budget",
        {
          period,
          category: category.trim() || null,
          amount: amount.trim(),
          currency: "CNY",
          ...(editing ? { expected_revision: editing.revision } : {}),
        },
        `budget:${period}:${category.trim() || "all"}`,
      );
      setBudgetEditor(false);
      setRefresh((value) => value + 1);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "保存预算失败");
    } finally {
      setPending(false);
    }
  }
  function openRecurringEditor(plan?: RecurringPlan) {
    setEditingPlan(plan);
    setResetRule(false);
    setEndedOn(plan?.ended_on ?? "");
    if (!plan) {
      setTitle("");
      setAnchor("");
      setPlanAmount("");
      setCadence("monthly");
      setIntervalDays("");
      setDue("");
      setMissingDate("skip");
      setPlanState("active");
    } else {
      setTitle(plan.title);
      setAnchor("");
      setPlanAmount(formatMoneyAmount(plan.amount, plan.currency));
      setCadence(plan.cadence);
      setIntervalDays(plan.interval_days ? String(plan.interval_days) : "");
      setDue(plan.next_due_on);
      setMissingDate(plan.missing_date_policy);
      setPlanState(plan.state);
    }
    setRecurringEditor(true);
  }
  const keepRule =
    editingPlan &&
    cadence === editingPlan.cadence &&
    (cadence !== "interval" || Number(intervalDays) === editingPlan.interval_days);
  async function saveRecurring(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(undefined);
    try {
      await execute(
        "money.set_recurring_plan",
        {
          ...(editingPlan ? { plan_id: editingPlan.id, expected_revision: editingPlan.revision } : {}),
          title: title.trim(),
          cadence,
          ...(cadence === "interval" && intervalDays.trim() ? { interval_days: Number(intervalDays) } : {}),
          next_due_on: due,
          ...(keepRule && !resetRule && editingPlan
            ? {
                recurrence_rule: editingPlan.recurrence_rule,
                anchor_on: due < editingPlan.anchor_on ? due : editingPlan.anchor_on,
              }
            : !editingPlan && anchor && due >= anchor
              ? { anchor_on: anchor }
              : {}),
          time_zone: editingPlan?.time_zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
          missing_date_policy: missingDate,
          state: editingPlan ? planState : "active",
          ...(editingPlan?.category ? { category: editingPlan.category } : {}),
          ...(editingPlan?.local_time ? { local_time: editingPlan.local_time } : {}),
          ...(editingPlan && planState === "ended" ? { ended_on: endedOn } : {}),
          ...(planAmount.trim()
            ? { amount: formatMoneyAmount(planAmount.trim(), "CNY"), currency: "CNY" }
            : { amount: null, currency: null }),
        },
        `money-planning:recurring:${editingPlan?.id ?? "new"}`,
      );
      setEditingPlan(undefined);
      setTitle("");
      setAnchor("");
      setPlanAmount("");
      setIntervalDays("");
      setRecurringEditor(false);
      clearFocus();
      setPeriod(due.slice(0, 7));
      setRefresh((value) => value + 1);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "保存周期事项失败");
    } finally {
      setPending(false);
    }
  }
  async function togglePlanState(plan: RecurringPlan, nextState: "active" | "paused") {
    setPending(true);
    setError(undefined);
    try {
      await execute(
        "money.set_recurring_plan",
        {
          plan_id: plan.id,
          expected_revision: plan.revision,
          title: plan.title,
          cadence: plan.cadence,
          ...(plan.cadence === "interval" && plan.interval_days ? { interval_days: plan.interval_days } : {}),
          next_due_on: plan.next_due_on,
          anchor_on: plan.anchor_on,
          recurrence_rule: plan.recurrence_rule,
          time_zone: plan.time_zone,
          missing_date_policy: plan.missing_date_policy,
          state: nextState,
          ...(plan.category ? { category: plan.category } : {}),
          ...(plan.local_time ? { local_time: plan.local_time } : {}),
          ...(plan.amount !== null && plan.currency === "CNY"
            ? { amount: formatMoneyAmount(plan.amount, plan.currency), currency: "CNY" }
            : { amount: null, currency: null }),
        },
        `money-planning:state:${plan.id}:${plan.revision}`,
      );
      setRefresh((value) => value + 1);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "更新周期事项状态失败");
    } finally {
      setPending(false);
    }
  }
  async function mark(
    occurrence: Planning["occurrences"][number],
    state: "handled" | "dismissed" | "pending",
  ) {
    setPending(true);
    setError(undefined);
    try {
      await execute(
        "money.set_occurrence_state",
        {
          occurrence_id: occurrence.id,
          expected_revision: occurrence.revision,
          state,
          effective_due_on: occurrence.effective_due_on,
          feedback: occurrence.feedback,
          ...(occurrence.linked_record_id ? { linked_record_id: occurrence.linked_record_id } : {}),
        },
        `occurrence:${occurrence.id}`,
      );
      setRefresh((value) => value + 1);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "更新周期事项失败");
    } finally {
      setPending(false);
    }
  }
  const [scope, setScope] = useState("all");
  const plans = new Map(data?.recurring_plans.map((plan) => [plan.id, plan]));
  const occurrences =
    data?.occurrences
      .map((row) => {
        const plan = plans.get(row.plan_id);
        return { row, plan, ...occurrenceDue(row, plan, data.as_of) };
      })
      .sort((a, b) => a.row.effective_due_on.localeCompare(b.row.effective_due_on)) ?? [];
  const visible = occurrences.filter(({ row, group }) =>
    focus
      ? row.id === focus
      : scope === "all" || scope === group || (scope === "open" && group === "overdue"),
  );
  return (
    <section className="wide money-planning">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">BUDGET & RECURRING</span>
          <h2>预算与周期事项</h2>
        </div>
        <label>
          查看月份
          <input
            type="month"
            required
            value={period}
            disabled={pending}
            onChange={(event) => {
              if (event.target.value) {
                clearFocus();
                setPeriod(event.target.value);
                setBudgetEditor(false);
              }
            }}
          />
        </label>
      </div>
      <p>预算按确认的支出原额对照，退款不冲减这里的已用金额。周期事项标记只更新安排状态。</p>
      <div className="actions">
        {capabilities.has("money.set_budget") && (
          <button type="button" disabled={pending || loading} onClick={() => editBudget()}>
            ＋ 设置预算
          </button>
        )}
        {capabilities.has("money.set_recurring_plan") && (
          <button
            type="button"
            className="secondary"
            disabled={pending}
            onClick={() =>
              recurringEditor ? (setRecurringEditor(false), setEditingPlan(undefined)) : openRecurringEditor()
            }
          >
            {recurringEditor ? "收起周期事项" : "＋ 周期事项"}
          </button>
        )}
        <button
          type="button"
          className="secondary"
          disabled={loading || pending}
          onClick={() => setRefresh((value) => value + 1)}
        >
          刷新
        </button>
      </div>
      {focus && (
        <button type="button" className="secondary" onClick={clearFocus}>
          查看本月全部期次
        </button>
      )}
      {error && (
        <p role="alert" className="inline-error">
          {error}
        </p>
      )}
      {loading && <p role="status">正在读取所选月份…</p>}
      {budgetEditor && (
        <form className="compact-form" onSubmit={saveBudget}>
          <h3>
            {editing ? "修改预算" : "设置预算"} · {period}
          </h3>
          <label>
            分类（空白表示总预算）
            <input
              value={category}
              disabled={Boolean(editing)}
              maxLength={80}
              onChange={(event) => setCategory(event.target.value)}
            />
          </label>
          <label>
            预算金额（CNY）
            <input
              required
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </label>
          <div className="actions">
            <button disabled={pending || loading}>保存预算</button>
            <button
              type="button"
              className="secondary"
              disabled={pending}
              onClick={() => setBudgetEditor(false)}
            >
              取消
            </button>
          </div>
        </form>
      )}
      {!recurringEditor && (
        <RecurringSuggestions
          key={period + refresh}
          period={period}
          headers={headers}
          {...(capabilities.has("money.set_recurring_plan") && !pending
            ? {
                onChoose: (item) => {
                  setEditingPlan(undefined);
                  setPlanState("active");
                  setAnchor(item.anchor_on);
                  setTitle(item.title);
                  setPlanAmount(item.amount);
                  setDue(item.next_due_on);
                  setCadence("monthly");
                  setMissingDate("last_day");
                  setRecurringEditor(true);
                },
              }
            : {})}
        />
      )}
      {recurringEditor && (
        <form className="compact-form" onSubmit={saveRecurring}>
          <h3>{editingPlan ? `编辑周期事项 · ${editingPlan.title}` : "新建周期事项"}</h3>
          <label>
            事项名称
            <input
              required
              maxLength={200}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </label>
          <label>
            金额（CNY，可留空）
            <input
              inputMode="decimal"
              value={planAmount}
              onChange={(event) => setPlanAmount(event.target.value)}
            />
          </label>
          <label>
            周期
            <select
              value={cadence}
              onChange={(event) => {
                setAnchor("");
                setResetRule(false);
                setCadence(event.target.value as RecurringPlan["cadence"]);
              }}
            >
              <option value="daily">每天</option>
              <option value="weekly">每周</option>
              <option value="monthly">每月</option>
              <option value="yearly">每年</option>
              <option value="interval">按间隔天数</option>
            </select>
          </label>
          {cadence === "interval" && (
            <label>
              间隔天数
              <input
                type="number"
                required
                min="1"
                max="366"
                value={intervalDays}
                onChange={(event) => setIntervalDays(event.target.value)}
              />
            </label>
          )}
          <label>
            下次日期
            <input
              type="date"
              required
              value={due}
              onChange={(event) => {
                setAnchor("");
                setDue(event.target.value);
              }}
            />
          </label>
          <label>
            遇到不存在的日期
            <select
              value={missingDate}
              onChange={(event) => setMissingDate(event.target.value as "skip" | "last_day")}
            >
              <option value="skip">跳过该期</option>
              <option value="last_day">使用当月最后一天</option>
            </select>
          </label>
          {editingPlan && (
            <label>
              状态
              <select
                value={planState}
                onChange={(event) => setPlanState(event.target.value as RecurringPlan["state"])}
              >
                <option value="active">进行中</option>
                <option value="paused">已暂停</option>
                <option value="ended">已结束</option>
              </select>
            </label>
          )}
          {editingPlan && planState === "ended" && (
            <label>
              结束日期
              <input
                required
                type="date"
                value={endedOn}
                onChange={(event) => setEndedOn(event.target.value)}
              />
            </label>
          )}
          {keepRule && editingPlan && (
            <label>
              后续排期
              <select
                value={resetRule ? "reset" : "keep"}
                onChange={(event) => setResetRule(event.target.value === "reset")}
              >
                <option value="keep">
                  沿用原规则 · {cadenceText(cadence, editingPlan.recurrence_rule, editingPlan.interval_days)}
                </option>
                <option value="reset">
                  按下次日期重新排期 · {cadenceText(cadence, "", Number(intervalDays))}
                </option>
              </select>
            </label>
          )}
          <small>
            {!editingPlan && anchor && `按每月 ${Number(anchor.slice(-2))} 日续期。`}使用{" "}
            {editingPlan?.time_zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone}{" "}
            时区；金额留空会保留为未知。
          </small>
          <div className="actions">
            <button disabled={pending}>保存周期事项</button>
            <button
              type="button"
              className="secondary"
              disabled={pending}
              onClick={() => {
                setRecurringEditor(false);
                setEditingPlan(undefined);
              }}
            >
              取消
            </button>
          </div>
        </form>
      )}
      {data && (
        <>
          <h3>{period} 预算</h3>
          <div className="plan-grid" aria-label="所选月份预算">
            {data.budgets.map((budget) => (
              <article className="plan-card" key={budget.id}>
                <b>{budget.category ?? "总预算"}</b>
                <p>
                  {formatMoneyAmount(budget.spent, budget.currency)} /{" "}
                  {formatMoneyAmount(budget.amount, budget.currency)} {budget.currency}
                </p>
                <small>已用（支出原额） / 预算 · 修订 {budget.revision}</small>
                <BudgetBalance
                  budget={budget}
                  period={data.period}
                  canRead={capabilities.has("money.records")}
                />
                {capabilities.has("money.set_budget") && budget.currency === "CNY" && (
                  <button
                    type="button"
                    className="secondary"
                    disabled={pending}
                    onClick={() => editBudget(budget)}
                  >
                    修改预算
                  </button>
                )}
              </article>
            ))}
          </div>
          {!data.budgets.length && <p>本月尚未设置预算。</p>}
          {data.truncated.budgets && <p>预算仅显示前 {data.limits.budgets} 条。</p>}
          <RecurringCosts data={data} />
          <h3>本月周期事项</h3>
          <p>列出下次日期或原定期次在本月的事项，延后日期单独显示。</p>
          <ul className="action-list">
            {data.recurring_plans.map((plan) => (
              <li key={plan.id}>
                <b>{plan.title}</b>
                <small>
                  {cadenceText(plan.cadence, plan.recurrence_rule, plan.interval_days)} · 下次{" "}
                  {plan.next_due_on} · {plan.time_zone} ·{" "}
                  {{ active: "进行中", paused: "已暂停", ended: "已结束" }[plan.state]}
                </small>
                <span>
                  {plan.amount === null
                    ? "金额未记录"
                    : `${formatMoneyAmount(plan.amount, plan.currency)} ${plan.currency}`}
                </span>
                {capabilities.has("money.set_recurring_plan") && plan.currency === "CNY" && (
                  <div className="actions">
                    <button
                      type="button"
                      className="secondary"
                      disabled={pending || recurringEditor}
                      onClick={() => openRecurringEditor(plan)}
                    >
                      编辑
                    </button>
                    {plan.state === "active" && (
                      <button
                        type="button"
                        className="secondary"
                        disabled={pending || recurringEditor}
                        onClick={() => void togglePlanState(plan, "paused")}
                      >
                        暂停
                      </button>
                    )}
                    {plan.state === "paused" && (
                      <button
                        type="button"
                        className="secondary"
                        disabled={pending || recurringEditor}
                        onClick={() => void togglePlanState(plan, "active")}
                      >
                        恢复
                      </button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
          {!data.recurring_plans.length && <p>当前月份没有已加载的周期事项。</p>}
          {data.truncated.recurring_plans && <p>周期事项仅显示前 {data.limits.recurring_plans} 条。</p>}
          <h3>本月原定期次</h3>
          {!focus && occurrences.length > 0 && (
            <div className="list-tools">
              <label>
                筛选期次
                <select value={scope} onChange={(e) => setScope(e.target.value)}>
                  <option value="all">全部期次</option>
                  <option value="open">仍需跟进（含逾期）</option>
                  <option value="overdue">已逾期</option>
                  <option value="closed">已处理或跳过</option>
                </select>
              </label>
              <small>
                已加载 {occurrences.length} 期 · 匹配 {visible.length} 期
              </small>
            </div>
          )}
          {!visible.length && occurrences.length > 0 && <p>已加载的期次中没有符合条件的记录。</p>}
          <ul className="action-list occurrence-list">
            {visible.map(({ row: occurrence, plan, label }) => (
              <li key={occurrence.id}>
                <b>{plan?.title ?? "周期事项（详情未载入）"}</b>
                {label && <strong>{label}</strong>}
                <small>
                  原定 {occurrence.original_due_on}
                  {occurrence.effective_due_on !== occurrence.original_due_on
                    ? ` · 调整至 ${occurrence.effective_due_on}`
                    : ""}
                  {occurrence.snoozed_until
                    ? ` · 提醒延后至 ${new Date(occurrence.snoozed_until).toLocaleString()}`
                    : ""}
                </small>
                <span>
                  {occurrenceLabels[occurrence.state]}
                  {occurrence.linked_record_id ? " · 已关联记录" : ""}
                </span>
                {capabilities.has("money.set_occurrence_state") && (
                  <div className="actions">
                    {occurrence.state !== "handled" && (
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => void mark(occurrence, "handled")}
                      >
                        标记已处理
                      </button>
                    )}
                    {occurrence.state !== "dismissed" && (
                      <button
                        type="button"
                        className="secondary"
                        disabled={pending}
                        onClick={() => void mark(occurrence, "dismissed")}
                      >
                        跳过本期
                      </button>
                    )}
                    {occurrence.state !== "pending" && (
                      <button
                        type="button"
                        className="secondary"
                        disabled={pending}
                        onClick={() => void mark(occurrence, "pending")}
                      >
                        恢复待处理
                      </button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
          {!data.occurrences.length && <p>本月没有已生成的期次。</p>}
          {data.truncated.occurrences && <p>期次仅显示前 {data.limits.occurrences} 条。</p>}
        </>
      )}
    </section>
  );
}
