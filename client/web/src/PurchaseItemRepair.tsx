import { useEffect, useState, type FormEvent } from "react";
import type { lifeConsumptionRecordResultSchema } from "@shadow/contracts";
import type { Execute } from "./command-controller.js";
import { ObjectPicker, type ObjectOption } from "./ObjectPicker.js";

type PurchaseRecord = ReturnType<typeof lifeConsumptionRecordResultSchema.parse>;

export function PurchaseItemRepair({ headers, execute }: { headers: HeadersInit; execute: Execute }) {
  const [open, setOpen] = useState(false);
  const [order, setOrder] = useState<ObjectOption>();
  const [record, setRecord] = useState<PurchaseRecord>();
  const [item, setItem] = useState(""),
    [name, setName] = useState("");
  const [quantity, setQuantity] = useState(""),
    [unit, setUnit] = useState("g");
  const [pending, setPending] = useState(false),
    [error, setError] = useState<string>(),
    [message, setMessage] = useState<string>();

  useEffect(() => {
    if (!order) return;
    const request = new AbortController();
    async function load(id: string) {
      const response = await fetch(`/api/life/records/${encodeURIComponent(id)}?sections=purchase`, {
        headers,
        signal: request.signal,
      });
      if (!response.ok) throw new Error(`读取购买明细失败（HTTP ${response.status}）`);
      const detail = (await response.json()) as PurchaseRecord;
      if (!request.signal.aborted) setRecord(detail);
    }
    void load(order.id).catch((caught) => {
      if (!request.signal.aborted) setError(caught instanceof Error ? caught.message : "读取购买明细失败");
    });
    return () => request.abort();
  }, [order]);

  const source =
    record?.record_id === order?.id && record?.state === "confirmed" && record.purchase ? record : undefined;
  async function repair(event: FormEvent) {
    event.preventDefault();
    if (!source || !item || pending) return;
    setPending(true);
    setError(undefined);
    setMessage(undefined);
    try {
      await execute(
        "life.update_purchase_items",
        {
          record_id: source.record_id,
          expected_revision: source.revision,
          detail_state: "supplemented",
          folded_item_ids: [item],
          changes: [{ action: "append", item: { raw_name: name, quantity, unit } }],
          reason: "补录原导入折叠的具体商品明细",
        },
        `purchase-items:${source.record_id}`,
      );
      setName("");
      setQuantity("");
      setItem("");
      setRecord(undefined);
      setOrder((current) => current && { ...current });
      setMessage("商品明细已补录。");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "补录失败");
    } finally {
      setPending(false);
    }
  }

  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>补录折叠订单中的商品</summary>
      {open && (
        <form className="compact-form" onSubmit={repair}>
          <p className="full">按商品名查找购买记录，选择类似“首件…等多件”的摘要行，再填写要补录的商品。</p>
          {error && (
            <p role="alert" className="inline-error">
              {error}
            </p>
          )}
          {message && <p role="status">{message}</p>}
          <fieldset className="full" disabled={pending}>
            <ObjectPicker
              kind="purchase_record"
              label="查找购买记录"
              headers={headers}
              value={order?.id ?? ""}
              onChange={(value) => {
                if (value?.id === order?.id) return;
                setRecord(undefined);
                setItem("");
                setError(undefined);
                setMessage(undefined);
                setOrder(value);
              }}
            />
          </fieldset>
          {order && !record && !error && <p role="status">正在读取购买明细…</p>}
          {record && !source?.purchase_items?.length && <p>这笔记录没有可补录的购买明细。</p>}
          {Boolean(source?.purchase_items?.length) && (
            <label>
              折叠摘要商品
              <select value={item} onChange={(event) => setItem(event.target.value)} required>
                <option value="">选择原摘要行</option>
                {source?.purchase_items?.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.raw_name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            具体商品名
            <input required value={name} onChange={(event) => setName(event.target.value)} />
          </label>
          <label>
            总数量
            <input
              required
              inputMode="decimal"
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
            />
          </label>
          <label>
            单位
            <input required value={unit} onChange={(event) => setUnit(event.target.value)} />
          </label>
          <button disabled={pending || !item}>{pending ? "补录中…" : "补录商品"}</button>
        </form>
      )}
    </details>
  );
}
