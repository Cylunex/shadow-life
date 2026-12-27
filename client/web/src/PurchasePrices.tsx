import { offerPrice } from "./decimal.js";
import { useEffect, useMemo, useRef, useState } from "react";
import { pricesResultSchema, type PurchasePrices } from "@shadow/contracts";
import type { Execute } from "./command-controller.js";
import { decimalChange } from "./period-comparison.js";
import { formatMoneyAmount } from "./money-display.js";

type Sample = PurchasePrices["items"][number];
const reasons = {
  free_item: "免费商品",
  zero_net: "扣减后单价为零",
  unallocated_refund: "退款尚未分配",
  missing_line_amount: "缺少行金额",
  deductions_exceed_amount: "扣减超过行金额",
  missing_spec: "规格待补",
};
function rowLink(id: string) {
  return (
    "?" + new URLSearchParams({ tab: "record", section: "timeline", domain: "money", kind: "record", id })
  );
}

type PriceGroup = NonNullable<PurchasePrices["comparisons"]>[number];

function OfferCalculator({ group }: { group: PriceGroup }) {
  const [total, setTotal] = useState(""),
    [size, setSize] = useState(""),
    [packs, setPacks] = useState("1");
  const { base_unit: base, currency, prior_median, latest, lowest } = group;
  const unit = base === "kg" ? "g" : base === "L" ? "ml" : "件";
  const price = offerPrice(total.trim(), size.trim(), packs.trim(), base);
  return (
    <details className="offer-calculator">
      <summary>试算眼前价格</summary>
      <small>填写同款商品的合计价格，试算不会新增账单。</small>
      <div className="offer-inputs">
        <label>
          合计价格（{currency}）
          <input
            inputMode="decimal"
            maxLength={19}
            value={total}
            onChange={(e) => setTotal(e.target.value)}
          />
        </label>
        <label>
          每份净含量（{unit}）
          <input
            inputMode={base === "件" ? "numeric" : "decimal"}
            maxLength={19}
            value={size}
            onChange={(e) => setSize(e.target.value)}
          />
        </label>
        <label>
          份数
          <input inputMode="numeric" maxLength={6} value={packs} onChange={(e) => setPacks(e.target.value)} />
        </label>
      </div>
      <div role="status">
        {price ? (
          <>
            <strong>
              折合 {price} {currency}/{base}
            </strong>
            {(
              [
                ["最近价", latest.unit_price],
                ["历史最低", lowest.unit_price],
                ["更早订单中位价", prior_median],
              ] as const
            ).map(([label, value]) => {
              if (!value) return null;
              const change = decimalChange(price, value);
              return (
                change && (
                  <small key={label}>
                    {change === "0"
                      ? `与${label}相同`
                      : `比${label}${change.startsWith("-") ? "低" : "高"} ${change.slice(1)} ${currency}/${base}`}
                  </small>
                )
              );
            })}
          </>
        ) : total && size ? (
          "请填写有效正数，份数与件数须为整数，单价至少为 0.000001。"
        ) : null}
      </div>
      <button
        type="button"
        className="text-button"
        onClick={() => {
          setTotal("");
          setSize("");
          setPacks("1");
        }}
      >
        清空试算
      </button>
    </details>
  );
}

function Comparison({ group }: { group: PriceGroup }) {
  const { currency, base_unit, price_basis, latest, lowest, prior_median, prior_purchases } = group;
  const unit = currency + "/" + base_unit;
  const difference = prior_median && decimalChange(latest.unit_price, prior_median);
  return (
    <section className="price-comparison" aria-label={group.product + " 单价对照"}>
      <h4>
        {group.product} · {unit} · {price_basis === "paid" ? "实付" : "标价扣减后"}
      </h4>
      <dl>
        {(
          [
            ["最近", latest],
            ["历史最低", lowest],
          ] as const
        ).map(([label, sample]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              {formatMoneyAmount(sample.unit_price)}
              <a href={rowLink(sample.record_id)}>
                {sample.occurred_on} · {sample.merchant || "未记门店"} ↗
              </a>
            </dd>
          </div>
        ))}
        <div>
          <dt>更早 {prior_purchases} 单中位价</dt>
          <dd>
            {prior_median ? formatMoneyAmount(prior_median) : "暂无对照"}
            {difference && (
              <small>{difference === "0" ? "最近价与中位价相同" : `最近价相差 ${difference} ${unit}`}</small>
            )}
          </dd>
        </div>
      </dl>
      <small>
        共 {group.purchases} 笔可比订单。同单按总量折算，最近一天取一单展示，当天订单不计入中位价。
      </small>
      <OfferCalculator group={group} />
    </section>
  );
}

export function PurchasePricePanel({
  headers,
  execute,
  canWrite,
  lines,
}: {
  headers: HeadersInit;
  execute: Execute;
  canWrite: boolean;
  lines?: Array<{ id: string; raw_name: string }>;
}) {
  const linked = !lines && new URLSearchParams(location.search).get("prices") === "1";
  const [open, setOpen] = useState(linked),
    [product, setProduct] = useState(""),
    [filter, setFilter] = useState("");
  const [exact, setExact] = useState(false),
    [loading, setLoading] = useState(false);
  const root = useRef<HTMLDetailsElement>(null);
  const [item, setItem] = useState(lines?.[0]?.id ?? ""),
    [data, setData] = useState<PurchasePrices>();
  const [after, setAfter] = useState<PurchasePrices["next"]>(null),
    [revision, setRevision] = useState(0),
    [error, setError] = useState("");
  const [edit, setEdit] = useState<Sample>(),
    [name, setName] = useState(""),
    [count, setCount] = useState("1"),
    [size, setSize] = useState("");
  const [unit, setUnit] = useState("ml"),
    [basis, setBasis] = useState("listed"),
    [discount, setDiscount] = useState("0"),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    if (linked) {
      setOpen(true);
      root.current?.scrollIntoView({ block: "start" });
    }
  }, [linked]);
  useEffect(() => {
    if (!open) return;
    const params = new URLSearchParams({
      ...after,
      ...(item ? { item_id: item } : {}),
      ...(filter ? { [exact ? "product" : "query"]: filter } : {}),
    });
    const ctrl = new AbortController();
    setData(undefined);
    setError("");
    setLoading(true);
    void fetch(`/api/life/purchase-prices?${params}`, { headers, signal: ctrl.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("购买行价读取失败");
        const result = pricesResultSchema.parse(await response.json());
        if (!ctrl.signal.aborted) setData(result);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setError("购买行价读取失败。");
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
  }, [open, headers, after, item, filter, exact, revision]);
  function choose(row: Sample) {
    setEdit(row);
    setName(row.product);
    setCount(row.pack_count);
    setSize(row.pack_size ?? "");
    setUnit(row.unit ?? "ml");
    setBasis(row.price_basis);
    setDiscount(row.discount);
  }
  function search(term: string, compare = false, id = "") {
    setProduct(term);
    setFilter(term);
    setExact(compare);
    setItem(id);
    setAfter(null);
    setEdit(undefined);
  }
  const groups = useMemo(() => {
    const byPrice = new Map<string, Sample[]>();
    for (const row of data?.items ?? []) {
      const key = [
        row.product,
        row.currency,
        row.base_unit ?? "规格待补",
        row.price_basis === "paid" ? "实付行价" : "行标价（扣已分配优惠和退款）",
      ].join(" · ");
      const group = byPrice.get(key);
      if (group) group.push(row);
      else byPrice.set(key, [row]);
    }
    return [...byPrice];
  }, [data]);
  return (
    <details
      ref={root}
      id={lines ? undefined : "purchase-prices"}
      className="detail-meta purchase-prices"
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>我的常购价</summary>
      <form
        className="review-controls"
        onSubmit={(e) => {
          e.preventDefault();
          search(product.trim());
        }}
      >
        <label>
          商品或原单名称
          <input
            type="search"
            maxLength={200}
            value={product}
            placeholder="输入部分名称查找商品"
            onChange={(e) => setProduct(e.target.value)}
          />
        </label>
        <button disabled={busy}>查询历史行价</button>
        {filter && (
          <button type="button" className="secondary" disabled={busy} onClick={() => search("")}>
            全部行价
          </button>
        )}
      </form>
      {lines && (
        <label>
          本单购买行
          <select value={item} disabled={busy} onChange={(e) => search("", false, e.target.value)}>
            <option value="">全部行价</option>
            {lines.map((r) => (
              <option key={r.id} value={r.id}>
                {r.raw_name}
              </option>
            ))}
          </select>
        </label>
      )}
      {loading && <p role="status">正在读取行价…</p>}
      {data && !data.items.length && <p role="status">没有匹配的购买行。</p>}
      {data?.comparisons?.map((group) => (
        <Comparison
          key={JSON.stringify([group.product, group.currency, group.base_unit, group.price_basis])}
          group={group}
        />
      ))}
      {data?.comparisons?.length === 0 && !!data.items.length && (
        <p>暂无可比单价，请核对下面的金额和规格。</p>
      )}
      {data && (
        <p>
          全部记录中，已确认商品行 {data.coverage.total} · 有同款名称 {data.coverage.identified} · 规格可换算{" "}
          {data.coverage.convertible} · 行价可比 {data.coverage.comparable} · 至少购入三次的可比商品{" "}
          {data.coverage.qualified}
        </p>
      )}
      {groups.map(([key, rows]) => (
        <section key={key}>
          <h4>{key}</h4>
          <ul>
            {rows.map((r) => (
              <li key={r.id}>
                {r.occurred_on} · {r.merchant ?? "未记门店"} ·{" "}
                {r.unit_price !== null
                  ? `${formatMoneyAmount(r.unit_price)} ${r.currency}/${r.base_unit}`
                  : reasons[r.unavailable_reason ?? "missing_spec"]}
                {r.line_amount !== null && ` · 原行金额 ${formatMoneyAmount(r.line_amount, r.currency)}`}
                <div className="review-controls">
                  <a href={rowLink(r.record_id)}>原单</a>
                  {canWrite && (
                    <button disabled={busy} onClick={() => choose(r)}>
                      补规格与口径
                    </button>
                  )}
                  {!exact && (
                    <button disabled={busy} onClick={() => search(r.product, true)}>
                      比较同款
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {data?.next && (
        <button
          disabled={busy}
          onClick={() => {
            setEdit(undefined);
            setAfter(data.next);
          }}
        >
          更早行价
        </button>
      )}
      {after && (
        <button
          disabled={busy}
          onClick={() => {
            setEdit(undefined);
            setAfter(null);
          }}
        >
          返回最近
        </button>
      )}
      {edit && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              await execute(
                "life.set_price_spec",
                {
                  purchase_item_id: edit.id,
                  product: name,
                  pack_count: count,
                  pack_size: size,
                  unit,
                  price_basis: basis,
                  discount: basis === "paid" ? "0" : discount,
                  ...(edit.revision ? { expected_revision: edit.revision } : {}),
                },
                `prices:${edit.id}`,
              );
              setEdit(undefined);
              if (!item) search(name.trim(), true);
              setRevision((n) => n + 1);
            } catch (e) {
              setError(e instanceof Error ? e.message : "保存失败");
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            同款名称
            <input required value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            整行购买份数
            <input
              required
              type="number"
              step="any"
              min="0.000001"
              value={count}
              onChange={(e) => setCount(e.target.value)}
            />
          </label>
          <label>
            每份净含量
            <input
              required
              type="number"
              step="any"
              min="0.000001"
              value={size}
              onChange={(e) => setSize(e.target.value)}
            />
          </label>
          <label>
            含量单位
            <select value={unit} onChange={(e) => setUnit(e.target.value)}>
              {["g", "kg", "ml", "L", "件"].map((u) => (
                <option key={u}>{u}</option>
              ))}
            </select>
          </label>
          <label>
            行价口径
            <select value={basis} onChange={(e) => setBasis(e.target.value)}>
              <option value="listed">行标价</option>
              <option value="paid">已扣优惠的实付行价</option>
            </select>
          </label>
          {basis === "listed" && (
            <label>
              可明确归属本行的优惠
              <input
                type="number"
                min="0"
                step="any"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
              />
            </label>
          )}
          <button disabled={busy}>保存规格</button>
          <button type="button" onClick={() => setEdit(undefined)}>
            取消
          </button>
        </form>
      )}
      {error && (
        <p role="alert">
          {error} <button onClick={() => setRevision((n) => n + 1)}>重新读取</button>
        </p>
      )}
    </details>
  );
}
