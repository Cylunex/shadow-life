import { useEffect, useState, type FormEvent } from "react";
import { kitchenDaySchema, positiveDecimal, type KitchenDay } from "@shadow/contracts";
import { formatMicros, micros } from "./decimal.js";
import { formatMoneyAmount } from "./money-display.js";
import type { Execute } from "./command-controller.js";

type Meal = KitchenDay["meals"][number];
const mealTypes: Record<string, string> = {
  breakfast: "早餐",
  lunch: "午餐",
  dinner: "晚餐",
  snack: "加餐",
  other: "其他",
};
const quantity = (value: string) => formatMicros(micros(value));

function BudgetEstimate({ row }: { row: NonNullable<KitchenDay["estimates"]>[number] }) {
  const { amount, currency, budget, spent } = row;
  const remaining =
    budget !== null && spent !== null ? micros(budget) - micros(spent) - micros(amount) : null;
  return (
    <p className="kitchen-estimate">
      <strong>
        可估部分约 {formatMoneyAmount(amount, currency)} {currency}
      </strong>
      <small>
        {remaining === null
          ? "本月未设总预算"
          : `计入后预计${remaining < 0n ? "超出" : "剩余"} ${formatMoneyAmount(formatMicros(remaining < 0n ? -remaining : remaining), currency)} ${currency}`}
      </small>
    </p>
  );
}

function MealOption({
  meal,
  record,
  busy,
}: {
  meal: Meal;
  record: ((lots: unknown[]) => void) | undefined;
  busy: boolean;
}) {
  const [error, setError] = useState("");
  const unknown = meal.ingredients.filter((line) => line.missing === null).length;
  const short = meal.ingredients.filter((line) => line.missing !== null && micros(line.missing) > 0n).length;
  const lots = meal.ingredients.flatMap((line) =>
    line.lots.map((lot) => ({ ...lot, name: line.name, unit: line.unit })),
  );
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const values = new FormData(e.currentTarget),
      used = [];
    for (const lot of lots) {
      const value = String(values.get(lot.lot_id) ?? "").trim();
      if (!value || /^0(?:\.0+)?$/u.test(value)) continue;
      if (!positiveDecimal.safeParse(value).success || micros(value) > micros(lot.quantity)) {
        setError(`请核对${lot.name}的实际用量，不能超过该批余量。`);
        return;
      }
      used.push({ lot_id: lot.lot_id, expected_revision: lot.revision, quantity: value });
    }
    if (!used.length) {
      setError("请填写至少一个批次的实际用量。");
      return;
    }
    record?.(used);
  }
  return (
    <article className="plan-card">
      <b>
        {mealTypes[meal.meal_type]} · {meal.title} · {quantity(meal.servings)} 份
      </b>
      {!meal.ingredients.length ? (
        <small>没有食谱明细，需手动核对</small>
      ) : (
        <>
          <small>
            {!short && !unknown
              ? "单独做这道菜，库存足够"
              : [short ? `缺 ${short} 项` : "", unknown ? `${unknown} 项待核对` : ""]
                  .filter(Boolean)
                  .join(" · ")}
          </small>
          {meal.ingredients.map((line, i) => (
            <span key={i}>
              {line.name} · {line.required === null ? "用量待核对" : line.required + (line.unit ?? "")}
              {line.available === null
                ? " · 库存未知"
                : line.missing && line.missing !== "0"
                  ? ` · 缺 ${line.missing}${line.unit}`
                  : ""}
            </span>
          ))}
          {record && lots.length > 0 && (
            <details>
              <summary>按实际用量扣库存</summary>
              <form onSubmit={submit}>
                <small>已按临期优先预填。未使用的批次留空或填 0，本餐只扣一次。</small>
                {lots.map((lot, i) => (
                  <label key={lot.lot_id}>
                    {lot.name} · 批次 {i + 1} · {lot.expires_on ? lot.expires_on + " 到期" : "未标日期"} · 余{" "}
                    {quantity(lot.quantity)}
                    {lot.unit}
                    <input
                      name={lot.lot_id}
                      inputMode="decimal"
                      disabled={busy}
                      defaultValue={lot.suggested}
                      aria-label={`${lot.name}批次 ${i + 1} 实际用量（${lot.unit}）`}
                    />
                  </label>
                ))}
                {error && <p role="alert">{error}</p>}
                <button disabled={busy}>扣减所填用量</button>
              </form>
            </details>
          )}
        </>
      )}
    </article>
  );
}

export function KitchenDayPanel({
  headers,
  today,
  canWrite,
  execute,
  reload,
  version,
}: {
  headers: HeadersInit;
  today: string;
  canWrite: boolean;
  execute: Execute;
  reload: () => Promise<void>;
  version: unknown;
}) {
  const [date, setDate] = useState(today),
    [data, setData] = useState<KitchenDay>(),
    [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    setData(undefined);
    setError("");
    void fetch("/api/life/kitchen-day?on=" + date, { headers, signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw Error("暂时无法读取备餐情况");
        const page = kitchenDaySchema.parse(await response.json());
        if (!controller.signal.aborted) setData(page);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(String(e));
      });
    return () => controller.abort();
  }, [date, headers, refresh, version]);
  async function change(input: Record<string, unknown>, id: string) {
    setBusy(true);
    setNotice("");
    try {
      const receipt = await execute("life.recipe_stock", input, `kitchen:${input.action}:${id}`);
      if (receipt.status === "committed") {
        setNotice(input.action === "take" ? "已按实际用量扣减，可在下方撤销。" : "已加回原批次。");
        await reload();
      }
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "请核对扣减结果");
    } finally {
      setBusy(false);
      setRefresh((n) => n + 1);
    }
  }
  const gaps = data?.needs.filter((n) => n.missing !== "0") ?? [];
  return (
    <section aria-label="今晚做什么" className="kitchen-day">
      <div className="panel-heading">
        <h3>今晚做什么</h3>
        <label>
          备餐日期
          <input
            type="date"
            value={date}
            disabled={busy}
            onChange={(e) => {
              if (e.target.value) {
                setDate(e.target.value);
                setNotice("");
              }
            }}
          />
        </label>
      </div>
      {notice && <p role="status">{notice}</p>}
      {error && (
        <p role="alert">
          {error} <button onClick={() => setRefresh((n) => n + 1)}>重试</button>
        </p>
      )}
      {!data && !error && <small role="status">正在核对当天食材…</small>}
      {data && (
        <>
          {!data.meals.length ? (
            <small>
              {data.takes.length
                ? "当天已没有待备餐次。"
                : "这天还没有启用的餐单。添加食谱后可在这里核对库存。"}
            </small>
          ) : (
            <>
              <p>全天需求合并核对，单道菜按独立备餐估算。过期批次不参与。</p>
              {gaps.length > 0 ? (
                <article className="plan-card">
                  <b>全天缺口与待核对项</b>
                  {gaps.map((n, i) => (
                    <div key={i}>
                      {n.name} ·{" "}
                      {n.missing === null
                        ? n.required === null
                          ? "食谱用量待核对"
                          : `需 ${n.required}${n.unit}，库存未知`
                        : `缺 ${n.missing}${n.unit}`}
                      {n.quote ? (
                        <small>
                          {" "}
                          · 约 {formatMoneyAmount(n.quote.amount, n.quote.currency)} {n.quote.currency} ·{" "}
                          {n.quote.merchant ?? "商户未记"} · {n.quote.occurred_on} ·{" "}
                          {formatMoneyAmount(n.quote.unit_price, n.quote.currency)} / {n.quote.base_unit}（
                          {n.quote.price_basis === "paid" ? "实付" : "标价"}）
                        </small>
                      ) : (
                        n.missing !== null && data.estimates && <small> · 暂无可比价</small>
                      )}
                    </div>
                  ))}
                  {data.meals.some((meal) => !meal.ingredients.length) && (
                    <small>未关联食谱的餐次需另行核对。</small>
                  )}
                  {data.estimates?.map((row) => (
                    <BudgetEstimate key={row.currency} row={row} />
                  ))}
                  {!!data.estimates?.length && (
                    <small>按最近可比订单估算，未知项未计入。预算按当月支出原额计算，不会记账。</small>
                  )}
                </article>
              ) : (
                data.needs.length > 0 && <small>已列食材库存充足。</small>
              )}
              <div className="plan-grid">
                {data.meals.map((meal) => (
                  <MealOption
                    key={meal.entry_id}
                    meal={meal}
                    busy={busy}
                    record={
                      canWrite && date <= today
                        ? (lots) =>
                            void change(
                              {
                                action: "take",
                                entry_id: meal.entry_id,
                                expected_plan_revision: meal.plan_revision,
                                on: date,
                                lots,
                              },
                              meal.entry_id,
                            )
                        : undefined
                    }
                  />
                ))}
              </div>
            </>
          )}
          {data.takes.map((take) => (
            <article className="plan-card" key={take.take_id}>
              <b>{take.title} · 已扣减</b>
              <small>
                {take.lots
                  .map(
                    (l) =>
                      l.name +
                      " " +
                      quantity(l.quantity) +
                      l.unit +
                      (l.expires_on ? "（" + l.expires_on + " 到期）" : ""),
                  )
                  .join(" · ")}
              </small>
              {canWrite && (
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() => void change({ action: "undo", take_id: take.take_id }, take.take_id)}
                >
                  撤销本次扣减
                </button>
              )}
            </article>
          ))}
        </>
      )}
    </section>
  );
}
