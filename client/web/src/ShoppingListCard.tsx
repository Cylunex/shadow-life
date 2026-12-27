import { useState, type FormEvent } from "react";
import { kitchenRecordResultSchema, positiveDecimal, type mealPlanningResultSchema } from "@shadow/contracts";
import type { Execute } from "./command-controller.js";
import { CopyList } from "./CopyList.js";
import { searchKey, shoppingNeed } from "./list-tools.js";
import { ObjectPicker } from "./ObjectPicker.js";

type Planning = ReturnType<typeof mealPlanningResultSchema.parse>;
type ShoppingList = Planning["shopping_lists"][number];
type Item = ShoppingList["items"][number];
type Props = {
  list: ShoppingList;
  plan: Planning["meal_plans"][number] | undefined;
  headers: HeadersInit;
  capabilities: ReadonlySet<string>;
  execute: Execute;
  pending: boolean;
  setPending: (value: boolean) => void;
  reload: () => Promise<void>;
};
type Editor = { item: Item; mode: "link" | "stock" };
function stockStatus(item: Item, list: ShoppingList) {
  if (item.state !== "needed") return "";
  if (list.shortfall_on) return item.quantity ? `已按 ${list.shortfall_on} 扣除库存` : "待核对采购量";
  if (!list.required_on) return "原清单未注明是否扣过库存";
  if (!item.stock_check) return "库存未知";
  const { available, missing } = item.stock_check;
  return missing === "0" ? "已有库存足够" : `可用 ${available} ${item.unit} · 缺口 ${missing} ${item.unit}`;
}

export function ShoppingListCard({
  list,
  plan,
  headers,
  capabilities,
  execute,
  pending,
  setPending,
  reload,
}: Props) {
  const [editor, setEditor] = useState<Editor>();
  const [purchaseId, setPurchaseId] = useState("");
  const [validation, setValidation] = useState("");
  function edit(value?: Editor) {
    setEditor(value);
    setValidation("");
    setMessage("");
    setError("");
    setPurchaseId("");
  }
  const [message, setMessage] = useState(""),
    [error, setError] = useState("");
  const [detail, setDetail] = useState<{ id: string; text: string }>();
  const sources = new Map(
    plan?.revision === list.meal_plan_revision
      ? plan.entries.map((entry) => [entry.id, entry.plan_date.slice(5) + " " + entry.title])
      : [],
  );
  const [search, setSearch] = useState(""),
    [onlyGaps, setOnlyGaps] = useState(false);
  const needed = list.items.filter((item) => item.state === "needed");
  const gaps = needed.filter((item) => shoppingNeed(item, list) !== null);
  const query = searchKey(search);
  const shown =
    list.state === "cancelled"
      ? needed
      : (onlyGaps ? gaps : needed).filter((item) => searchKey(item.name).includes(query));
  const copy = shown.flatMap((item) => shoppingNeed(item, list) ?? []);
  const bought = list.items.filter((item) => item.state === "bought");
  const skipped = list.items.filter((item) => item.state === "skipped");
  const active = list.state !== "cancelled";
  const canUpdate = active && capabilities.has("life.update_shopping_item");

  async function save(write: () => Promise<string>) {
    setPending(true);
    setError("");
    setMessage("");
    setDetail(undefined);
    try {
      const result = await write();
      setEditor(undefined);
      setMessage(result);
      try {
        await reload();
      } catch {
        setError("已保存，清单刷新失败，请重新读取。");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败");
    } finally {
      setPending(false);
    }
  }
  function update(item: Item, state: Item["state"], purchase?: string) {
    void save(async () => {
      await execute(
        "life.update_shopping_item",
        {
          shopping_item_id: item.id,
          expected_revision: item.revision,
          state,
          ...(purchase ? { purchase_item_id: purchase } : {}),
        },
        `shopping-item:${item.id}`,
      );
      return state === "bought"
        ? `${item.name} 已买到，库存未变。`
        : `${item.name} 已${state === "needed" ? "恢复待买" : "跳过"}，库存未变。`;
    });
  }
  function stockIn(event: FormEvent<HTMLFormElement>, item: Item) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const field = (key: string) => String(form.get(key) ?? "").trim();
    const quantity = field("amount"),
      unit = field("unit"),
      name = field("food");
    if (!positiveDecimal.safeParse(quantity).success || !unit || !name) {
      setValidation("请填写食材、单位和大于零的实际数量，最多六位小数。");
      return;
    }
    void save(async () => {
      const result = await execute(
        "life.set_food_stock",
        {
          shopping_item_id: item.id,
          expected_shopping_item_revision: item.revision,
          ...(item.purchase_item_id ? { purchase_item_id: item.purchase_item_id } : {}),
          name,
          quantity,
          unit,
          expires_on: field("expiry") || null,
          note: field("note") || null,
        },
        `shopping-stock:${item.id}`,
      );
      return result.actual_values.reused
        ? "已有对应批次，未重复入库。"
        : `${name} 已入库 ${quantity} ${unit}。`;
    });
  }
  async function showLot(id: string) {
    if (detail?.id === id) {
      setDetail(undefined);
      return;
    }
    setError("");
    setPending(true);
    try {
      const response = await fetch(`/api/life/kitchen-records/food_stock_lot/${encodeURIComponent(id)}`, {
        headers,
      });
      if (!response.ok) throw new Error();
      const result = kitchenRecordResultSchema.parse(await response.json());
      if (result.kind !== "food_stock_lot" || result.record.id !== id) throw new Error();
      const lot = result.record;
      setDetail({
        id,
        text: [
          lot.name,
          `余量 ${lot.quantity} ${lot.unit}`,
          lot.expires_on ? `${lot.expires_on} 到期` : "未填到期日",
          lot.note,
        ]
          .filter(Boolean)
          .join(" · "),
      });
    } catch {
      setError("无法读取这批库存，请重试。");
    } finally {
      setPending(false);
    }
  }
  function row(item: Item) {
    const meals = item.source_entry_ids.map((id) => sources.get(id)).filter(Boolean);
    const editing = editor?.item.id === item.id;
    const locked = pending || !!editor;
    return (
      <li key={item.id}>
        <div>
          <b>{item.name}</b>
          {item.quantity &&
            ` · ${item.state === "needed" && list.required_on && !list.shortfall_on ? "计划 " : ""}${item.quantity} ${item.unit ?? ""}`}
          {meals.length > 0 && <small>用于 {meals.join("、")}</small>}
          <small>
            {stockStatus(item, list)}
            {item.purchase_item_id && "已关联购买明细"}
          </small>
        </div>
        <div className="actions">
          {item.stock_lot_id ? (
            capabilities.has("life.kitchen_record") ? (
              <button
                type="button"
                className="secondary"
                disabled={pending}
                onClick={() => void showLot(item.stock_lot_id!)}
              >
                {detail?.id === item.stock_lot_id ? "收起批次" : "已入库 · 查看批次"}
              </button>
            ) : (
              <span>已入库</span>
            )
          ) : (
            item.stock_lot_id === null &&
            active &&
            item.state === "bought" &&
            capabilities.has("life.set_food_stock") && (
              <button type="button" disabled={locked} onClick={() => edit({ item, mode: "stock" })}>
                记录实际入库
              </button>
            )
          )}
          {canUpdate && (
            <>
              {item.state !== "bought" && (
                <>
                  <button type="button" disabled={locked} onClick={() => update(item, "bought")}>
                    直接标记买到
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    disabled={locked}
                    onClick={() => edit({ item, mode: "link" })}
                  >
                    关联购买明细
                  </button>
                </>
              )}
              {item.state !== "skipped" && (
                <button
                  type="button"
                  className="secondary"
                  disabled={locked}
                  onClick={() => update(item, "skipped")}
                >
                  跳过
                </button>
              )}
              {item.state !== "needed" && (
                <button
                  type="button"
                  className="secondary"
                  disabled={locked}
                  onClick={() => update(item, "needed")}
                >
                  恢复待买
                </button>
              )}
            </>
          )}
        </div>
        {detail && detail.id === item.stock_lot_id && <p className="shopping-detail">{detail.text}</p>}
        {editing && editor.mode === "stock" && (
          <form
            className="compact-form shopping-detail"
            onInput={() => setValidation("")}
            onSubmit={(e) => stockIn(e, editor.item)}
          >
            <h3>记录实际入库</h3>
            <label>
              食材名称
              <input name="food" defaultValue={item.name} maxLength={200} required />
            </label>
            <label>
              实际入库数量
              <input
                name="amount"
                defaultValue={list.shortfall_on ? (item.quantity ?? "") : ""}
                inputMode="decimal"
                required
              />
            </label>
            <label>
              入库单位
              <input name="unit" defaultValue={item.unit ?? ""} maxLength={32} required />
            </label>
            <label>
              批次到期日（可选）
              <input name="expiry" type="date" />
            </label>
            <label>
              批次备注（可选）
              <input name="note" maxLength={500} placeholder="如冷藏室上层" />
            </label>
            {validation && (
              <p className="full inline-error" role="alert">
                {validation}
              </p>
            )}
            <div className="actions">
              <button disabled={pending}>保存入库</button>
              <button type="button" disabled={pending} className="secondary" onClick={() => edit()}>
                取消
              </button>
            </div>
          </form>
        )}
        {editing && editor.mode === "link" && (
          <div className="shopping-detail">
            <h3>为“{item.name}”选择真实购买明细</h3>
            <ObjectPicker
              kind="purchase_item"
              headers={headers}
              value={purchaseId}
              optional={false}
              onChange={(option) => setPurchaseId(option?.id ?? "")}
            />
            <div className="actions">
              <button
                type="button"
                disabled={pending || !purchaseId}
                onClick={() => update(editor.item, "bought", purchaseId)}
              >
                关联并标记买到
              </button>
              <button type="button" disabled={pending} className="secondary" onClick={() => edit()}>
                取消
              </button>
            </div>
          </div>
        )}
      </li>
    );
  }
  return (
    <article className="shopping-card">
      <div className="project-title">
        <h3>{list.title}</h3>
        <small>{!active ? "已取消" : `${needed.length} 项待买 · ${bought.length} 项已买`}</small>
      </div>
      {list.required_on ? (
        <small>按 {list.required_on} 有效库存核对</small>
      ) : (
        list.shortfall_on && <small>缺货清单 · 按 {list.shortfall_on} 计算</small>
      )}
      {active && needed.length > 0 && (
        <div className="list-tools">
          {needed.length > 1 || search ? (
            <label>
              查找待买食材
              <input
                type="search"
                disabled={!!editor || pending}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
          ) : null}
          {(gaps.length < needed.length || onlyGaps) && (
            <button
              type="button"
              className="secondary"
              disabled={!!editor || pending}
              aria-pressed={onlyGaps}
              onClick={() => setOnlyGaps(!onlyGaps)}
            >
              {onlyGaps ? "显示全部待买" : `隐藏库存充足项（${needed.length - gaps.length}）`}
            </button>
          )}
          <CopyList label="复制采购缺口" lines={copy} disabled={pending} />
        </div>
      )}
      {active && needed.length > 0 && !shown.length && (
        <p>{query ? "没有匹配的待买食材。" : "当前待买项库存充足。"}</p>
      )}
      {shown.length > 0 && <ul aria-label="待买">{shown.map(row)}</ul>}
      {bought.length > 0 && (
        <details key="bought">
          <summary>
            已买到 · {bought.length} 项
            {bought.some((i) => i.stock_lot_id === null) && active && capabilities.has("life.set_food_stock")
              ? " · 可记录入库"
              : ""}
          </summary>
          <ul>{bought.map(row)}</ul>
        </details>
      )}
      {skipped.length > 0 && (
        <details key="skipped">
          <summary>已跳过 · {skipped.length} 项</summary>
          <ul>{skipped.map(row)}</ul>
        </details>
      )}
      {message && <p role="status">{message}</p>}
      {error && (
        <p role="alert" className="inline-error">
          {error}{" "}
          <button
            type="button"
            className="secondary"
            disabled={pending}
            onClick={() =>
              void reload().then(
                () => {
                  setEditor(undefined);
                  setError("");
                },
                () => setError("读取失败，请重试。"),
              )
            }
          >
            重新读取
          </button>
        </p>
      )}
    </article>
  );
}
