import { useEffect, useState, type FormEvent } from "react";
import {
  currencyCode,
  storedAmount,
  spendingIntentsResultSchema,
  type SpendingIntentsResult,
} from "@shadow/contracts";
import type { Execute } from "./command-controller.js";
import { ObjectPicker } from "./ObjectPicker.js";
import { formatMoneyAmount } from "./money-display.js";
import { localDay } from "./travel-time.js";
import { calendarDayDiff } from "./household-helpers.js";
import { micros, formatMicros } from "./decimal.js";

type Wish = SpendingIntentsResult["items"][number];
const labels = { planned: "想买", purchased: "已购", cancelled: "已放弃" };
const money = (amount: string, currency: string) => formatMoneyAmount(amount, currency) + " " + currency;
const failure = (error: unknown) => (error instanceof Error ? error.message : "操作失败");

function WishEditor({
  item,
  buy,
  headers,
  execute,
  close,
  saved,
}: {
  item: Wish | undefined;
  buy: boolean;
  headers: HeadersInit;
  execute: Execute;
  close: () => void;
  saved: (message: string) => void;
}) {
  const [state, setState] = useState<Wish["state"]>(buy ? "purchased" : (item?.state ?? "planned"));
  const [amount, setAmount] = useState(
    item?.expected_amount ? formatMicros(micros(item.expected_amount)) : "",
  );
  const [entry, setEntry] = useState(item?.expense?.entry_id ?? "");
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const title = String(form.get("title")).trim(),
      date = String(form.get("date"));
    const code = String(form.get("currency") ?? "")
      .trim()
      .toUpperCase();
    setBusy(true);
    setError("");
    try {
      if (!title) throw new Error("请填写心愿名称。");
      if (amount && (!storedAmount.safeParse(amount).success || !currencyCode.safeParse(code).success))
        throw new Error("请填写非负金额（最多六位小数）和三位币种代码。");
      let record: string | undefined;
      if (state === "purchased") {
        if (!entry) throw new Error("请选择已确认的支出。");
        const response = await fetch(`/api/life/records/${encodeURIComponent(entry)}?sections=money`, {
          headers,
        });
        if (!response.ok) throw new Error("支出读取失败，请重新选择。");
        const data = await response.json();
        if (
          !data.record_id ||
          data.state !== "confirmed" ||
          data.money_entry?.id !== entry ||
          data.money_entry.entry_type !== "expense"
        )
          throw new Error("关联支出已失效，请重新选择。");
        record = data.record_id;
      }
      const result = await execute(
        "money.set_spending_intent",
        {
          ...(item ? { intent_id: item.id, expected_revision: item.revision } : {}),
          title,
          state,
          ...(date ? { intended_on: date } : {}),
          ...(amount ? { expected_amount: amount, currency: code } : {}),
          ...(record ? { linked_record_id: record } : {}),
        },
        `wish:${item?.id ?? "create"}`,
      );
      if (result.status !== "committed") throw new Error("保存结果尚未确认，请核对回执。");
      saved(`已保存「${title}」· ${labels[state]}`);
    } catch (e) {
      setError(failure(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="compact-form" onSubmit={submit}>
      <h3>{item ? "编辑心愿" : "新增心愿"}</h3>
      <label>
        想买什么
        <input required name="title" maxLength={200} defaultValue={item?.title} disabled={busy} autoFocus />
      </label>
      <label>
        期望日期（可选）
        <input type="date" name="date" defaultValue={item?.intended_on ?? ""} disabled={busy} />
      </label>
      <label>
        预计金额（可选）
        <input
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value.trim())}
          disabled={busy}
        />
      </label>
      <label>
        心愿币种
        <input
          name="currency"
          maxLength={3}
          defaultValue={item?.currency ?? "CNY"}
          disabled={busy || !amount}
        />
      </label>
      <label>
        心愿状态
        <select value={state} onChange={(e) => setState(e.target.value as Wish["state"])} disabled={busy}>
          {Object.entries(labels).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      {state === "purchased" && (
        <fieldset className="full" disabled={busy}>
          <ObjectPicker
            headers={headers}
            kind="money_entry"
            expenseOnly="anyCurrency"
            optional={false}
            value={entry}
            label="关联实际支出"
            onChange={(option) => setEntry(option?.id ?? "")}
          />
          {entry === item?.expense?.entry_id && (
            <small>
              当前关联 {item.expense.occurred_on} · {money(item.expense.amount, item.expense.currency)}
            </small>
          )}
        </fieldset>
      )}
      {item?.linked_record_id && state !== "purchased" && <small>保存后解除关联，原账单保留。</small>}
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        <button disabled={busy}>保存心愿</button>
        <button type="button" className="secondary" disabled={busy} onClick={close}>
          取消
        </button>
      </div>
    </form>
  );
}

export function SpendingIntents({
  headers,
  capabilities,
  execute,
}: {
  headers: HeadersInit;
  capabilities: ReadonlySet<string>;
  execute: Execute;
}) {
  const [q, setQ] = useState(""),
    [scope, setScope] = useState("all"),
    [state, setState] = useState("");
  const [offset, setOffset] = useState(0),
    [version, refresh] = useState(0),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const [page, setPage] = useState<SpendingIntentsResult>();
  const [edit, setEdit] = useState<{ item?: Wish; buy: boolean }>();
  const today = localDay(),
    canWrite = capabilities.has("money.set_spending_intent");
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    setPage(undefined);
    const timer = setTimeout(
      async () => {
        const params = new URLSearchParams({
          scope,
          on: today,
          offset: String(offset),
          ...(q.trim() ? { q: q.trim() } : {}),
          ...(state ? { state } : {}),
        });
        try {
          const response = await fetch("/api/money/spending-intents?" + params, {
            headers,
            signal: controller.signal,
          });
          if (!response.ok) throw new Error(`读取心愿失败（HTTP ${response.status}）`);
          const result = spendingIntentsResultSchema.parse(await response.json());
          if (controller.signal.aborted) return;
          if (!result.items.length && offset > 0) setOffset(0);
          else setPage(result);
        } catch (e) {
          if (!controller.signal.aborted) setError(failure(e));
        }
      },
      q.trim() ? 200 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [headers, q, scope, state, offset, version, today]);
  const first = () => {
    setOffset(0);
    setMessage("");
  };
  const reset = () => {
    first();
    setQ("");
    setScope("all");
    setState("");
  };
  return (
    <section className="wide wishlist" aria-label="消费心愿">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">WISHLIST</span>
          <h2>心愿清单</h2>
        </div>
        {canWrite && !edit && (
          <button
            type="button"
            onClick={() => {
              setMessage("");
              setEdit({ buy: false });
            }}
          >
            ＋ 新增心愿
          </button>
        )}
      </div>
      <p>期望日期和金额都可以稍后补。标记已购时关联已有支出，不会重复记账。</p>
      {edit && (
        <WishEditor
          item={edit.item}
          buy={edit.buy}
          headers={headers}
          execute={execute}
          close={() => setEdit(undefined)}
          saved={(note) => {
            setEdit(undefined);
            setOffset(0);
            setMessage(note);
            refresh((n) => n + 1);
          }}
        />
      )}
      {message && <p role="status">{message}</p>}
      <div className="list-tools">
        <label>
          搜索心愿
          <input
            type="search"
            value={q}
            maxLength={200}
            onChange={(e) => {
              first();
              setQ(e.target.value);
            }}
          />
        </label>
        <label>
          按状态
          <select
            value={state}
            onChange={(e) => {
              first();
              setState(e.target.value);
            }}
          >
            <option value="">全部状态</option>
            {Object.entries(labels).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          按期望日期
          <select
            value={scope}
            onChange={(e) => {
              first();
              setScope(e.target.value);
            }}
          >
            <option value="all">全部日期</option>
            <option value="undated">未定日期</option>
            <option value="due">截至今天</option>
            <option value="month">本月</option>
          </select>
        </label>
        {(q || state || scope !== "all") && (
          <button type="button" className="secondary" onClick={reset}>
            清空筛选
          </button>
        )}
      </div>
      {error ? (
        <p role="alert">
          {error}{" "}
          <button type="button" onClick={() => refresh((n) => n + 1)}>
            重试
          </button>
        </p>
      ) : !page ? (
        <p role="status">正在读取心愿…</p>
      ) : (
        <>
          <p>
            匹配 {page.total} 项
            {page.planned_totals.length > 0 &&
              " · 想买合计 " + page.planned_totals.map((t) => money(t.amount, t.currency)).join(" / ")}
            {page.unpriced > 0 && ` · 另有 ${page.unpriced} 项未定价`}
          </p>
          {!page.total && <p>{q || state || scope !== "all" ? "没有匹配的心愿。" : "还没有心愿。"}</p>}
          <div className="plan-grid">
            {page.items.map((row) => {
              const days =
                row.state === "planned" && row.intended_on ? calendarDayDiff(today, row.intended_on) : null;
              return (
                <article className="plan-card" key={row.id}>
                  <b>{row.title}</b>
                  <small>
                    {labels[row.state]} · {row.intended_on ?? "未定日期"}
                    {days !== null &&
                      (days === 0 ? " · 就在今天" : days > 0 ? ` · 还有 ${days} 天` : ` · 已过 ${-days} 天`)}
                  </small>
                  <p>
                    {row.expected_amount && row.currency
                      ? "预计 " + money(row.expected_amount, row.currency)
                      : "金额未定"}
                  </p>
                  {row.expense ? (
                    <a
                      href={
                        "?" +
                        new URLSearchParams({
                          tab: "record",
                          section: "timeline",
                          domain: "money",
                          kind: "money_entry",
                          id: row.expense.entry_id,
                        })
                      }
                    >
                      关联支出 {money(row.expense.amount, row.expense.currency)} · {row.expense.occurred_on}
                    </a>
                  ) : (
                    row.linked_record_id && <small>原支出已不可用，请重新关联。</small>
                  )}
                  {canWrite && !edit && (
                    <div className="actions">
                      {row.state === "planned" && (
                        <button
                          type="button"
                          onClick={() => {
                            setMessage("");
                            setEdit({ item: row, buy: true });
                          }}
                        >
                          标记已购
                        </button>
                      )}
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => {
                          setMessage("");
                          setEdit({ item: row, buy: false });
                        }}
                      >
                        编辑心愿
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
          <div className="actions">
            {offset > 0 && (
              <button type="button" onClick={() => setOffset(Math.max(0, offset - 30))}>
                上一页
              </button>
            )}
            {page.next_offset !== null && (
              <button type="button" onClick={() => setOffset(page.next_offset!)}>
                下一页
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
