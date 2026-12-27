import { useEffect, useState } from "react";
import { recurringSuggestionsResultSchema, type RecurringSuggestion } from "@shadow/contracts";

export function RecurringSuggestions({
  period,
  headers,
  onChoose,
}: {
  period: string;
  headers: HeadersInit;
  onChoose?: (item: RecurringSuggestion) => void;
}) {
  const [open, setOpen] = useState(false),
    [retry, setRetry] = useState(0);
  const [data, setData] = useState<ReturnType<typeof recurringSuggestionsResultSchema.parse>>(),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!open) return;
    const ctrl = new AbortController();
    setData(undefined);
    setFailed(false);
    void fetch("/api/money/recurring-suggestions?" + new URLSearchParams({ period }), {
      headers,
      signal: ctrl.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const result = recurringSuggestionsResultSchema.parse(await response.json());
        if (!ctrl.signal.aborted) setData(result);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setFailed(true);
      });
    return () => ctrl.abort();
  }, [period, headers, open, retry]);
  return (
    <details className="detail-meta recurring-suggestions" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>从账单找周期费用</summary>
      <p>
        近六个月，同一商户、同一导入账户或付款方式，连续至少三个月各有一笔人民币支出。排除已关联退款和已有计划。这里只提供建议。
      </p>
      {open &&
        (failed ? (
          <p role="alert">
            暂时无法分析本期账单。<button onClick={() => setRetry((n) => n + 1)}>重试</button>
          </p>
        ) : !data ? (
          <p role="status">正在查找…</p>
        ) : !data.items.length ? (
          <p>没有符合条件的月付记录。</p>
        ) : (
          <>
            {data.items.map((item) => (
              <article key={item.evidence[0]!.record_id}>
                <div>
                  <h4>
                    {item.title} · ¥{item.amount} / 月
                  </h4>
                  <p>
                    {item.previous_amount && `金额变化 ¥${item.previous_amount} → ¥${item.amount} · `}预计下次{" "}
                    {item.next_due_on}
                  </p>
                </div>
                <div className="fee-evidence">
                  {item.evidence.map((row) => (
                    <a
                      key={row.record_id}
                      href={
                        "?" +
                        new URLSearchParams({
                          tab: "record",
                          section: "timeline",
                          domain: "money",
                          kind: "money_entry",
                          id: row.record_id,
                        })
                      }
                    >
                      {row.occurred_on} ¥{row.amount}
                    </a>
                  ))}
                </div>
                {onChoose && (
                  <button type="button" className="secondary" onClick={() => onChoose(item)}>
                    填入周期事项
                  </button>
                )}
              </article>
            ))}
            {data.truncated && <p>仅显示前 50 项。</p>}
          </>
        ))}
    </details>
  );
}
