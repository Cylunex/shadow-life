import { KitchenDayPanel } from "./KitchenDayPanel.js";
import { offsetDate } from "./daily-navigation.js";
import { StockRecipes } from "./StockRecipes.js";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  positiveDecimal,
  type mealPlanEntryInputSchema,
  type mealPlanningResultSchema,
} from "@shadow/contracts";
import type { Execute } from "./command-controller.js";
import { deadlineLabel, type StockAttention } from "./planning-attention.js";
import { ShoppingListCard } from "./ShoppingListCard.js";

type Recipe = { id: string; title: string; revision: number };
type PlanEntry = ReturnType<typeof mealPlanEntryInputSchema.parse>;
type MealPlan = ReturnType<typeof mealPlanningResultSchema.parse>["meal_plans"][number];
type ShoppingList = ReturnType<typeof mealPlanningResultSchema.parse>["shopping_lists"][number];
type ExtraDraft = { name: string; quantity: string; unit: string };
type StockLot = {
  id: string;
  name: string;
  quantity: string;
  unit: string;
  expires_on: string | null;
  note: string | null;
  revision: number;
};
const localDate = () => new Intl.DateTimeFormat("en-CA").format(new Date());

export function MealPlanningPanel({
  headers,
  capabilities,
  execute,
}: {
  headers: HeadersInit;
  capabilities: ReadonlySet<string>;
  execute: Execute;
}) {
  const [recipes, setRecipes] = useState<Recipe[]>([]),
    [plans, setPlans] = useState<MealPlan[]>([]),
    [lists, setLists] = useState<ShoppingList[]>([]),
    [stockLots, setStockLots] = useState<StockLot[]>([]),
    [stockTruncated, setStockTruncated] = useState(false),
    [stockEditing, setStockEditing] = useState<StockLot>(),
    [stockName, setStockName] = useState(""),
    [stockQuantityValue, setStockQuantityValue] = useState(""),
    [stockUnit, setStockUnit] = useState(""),
    [stockExpiry, setStockExpiry] = useState(""),
    [editing, setEditing] = useState<MealPlan>(),
    [title, setTitle] = useState("一周餐单"),
    [start, setStart] = useState(localDate),
    [end, setEnd] = useState(localDate),
    [entryDate, setEntryDate] = useState(localDate),
    [mealType, setMealType] = useState<PlanEntry["meal_type"]>("dinner"),
    [recipeId, setRecipeId] = useState(""),
    [entryTitle, setEntryTitle] = useState(""),
    [servings, setServings] = useState("1"),
    [entries, setEntries] = useState<PlanEntry[]>([]),
    [extras, setExtras] = useState<ExtraDraft[]>([{ name: "", quantity: "", unit: "" }]),
    [showEditor, setShowEditor] = useState(false),
    [error, setError] = useState<string>(),
    [pending, setPending] = useState(false);
  const [showStockEditor, setShowStockEditor] = useState(false);
  const [stockAttention, setStockAttention] = useState<StockAttention>(),
    [stockFilter, setStockFilter] = useState("all");
  const [stockSearch, setStockSearch] = useState(""),
    [paging, setPaging] = useState(false);
  const stockPage = useRef<AbortController | null>(null);
  const stockStates = new Map(stockAttention?.items.map((item) => [item.lot_id, item]));
  type StockPage = { stock_lots: StockLot[]; stock_truncated: boolean; stock_attention?: StockAttention };
  const [firstPage, setFirstPage] = useState<StockPage>();
  const [stockError, setStockError] = useState("");
  const filterKey = useRef("");
  const retryFromStart = useRef(false);
  const visibleStock = stockLots;
  const [listState, setListState] = useState<"loading" | "loaded" | "error">("loading");
  async function loadMoreStock(reset = false) {
    stockPage.current?.abort();
    const request = new AbortController();
    stockPage.current = request;
    const attention = reset ? firstPage?.stock_attention : stockAttention;
    const query = new URLSearchParams({
      limit: "1",
      stock_offset: String(reset ? 0 : stockLots.length),
      time_zone: attention?.time_zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
    if (attention) query.set("on", attention.on);
    if (stockSearch.trim()) query.set("stock_q", stockSearch.trim());
    if (stockFilter !== "all") query.set("stock_state", stockFilter);
    retryFromStart.current = reset;
    setPaging(true);
    setStockError("");
    try {
      const response = await fetch(`/api/life/meal-planning?${query}`, { headers, signal: request.signal });
      if (!response.ok) throw new Error(`读取库存失败（HTTP ${response.status}）`);
      const page = (await response.json()) as {
        stock_lots: StockLot[];
        stock_truncated: boolean;
        stock_attention: StockAttention;
      };
      if (request.signal.aborted) return;
      const known = new Set(reset ? [] : stockLots.map((lot) => lot.id));
      if (page.stock_lots.some((lot) => known.has(lot.id))) {
        await load();
        setError("库存有变动，已从第一页重新读取。");
        return;
      }
      setStockLots(reset ? page.stock_lots : [...stockLots, ...page.stock_lots]);
      setStockAttention(
        reset
          ? page.stock_attention
          : {
              ...page.stock_attention,
              items: [...(stockAttention?.items ?? []), ...page.stock_attention.items],
            },
      );
      setStockTruncated(page.stock_truncated);
    } catch (caught) {
      if (!request.signal.aborted) setStockError(caught instanceof Error ? caught.message : "读取库存失败");
    } finally {
      if (!request.signal.aborted) setPaging(false);
    }
  }
  useEffect(() => {
    if (!firstPage) return;
    stockPage.current?.abort();
    setStockError("");
    const key = JSON.stringify([stockFilter, stockSearch.trim()]);
    const changed = filterKey.current !== key;
    filterKey.current = key;
    if (!stockSearch.trim() && stockFilter === "all") {
      setStockLots(firstPage.stock_lots);
      setStockAttention(firstPage.stock_attention);
      setStockTruncated(firstPage.stock_truncated);
      setPaging(false);
      return;
    }
    // Keep expanded recipe actions mounted when an edit refreshes the same filtered page.
    if (changed) {
      setStockLots([]);
      setStockTruncated(false);
    }
    setPaging(true);
    const timer = setTimeout(() => void loadMoreStock(true), stockSearch.trim() ? 220 : 0);
    return () => {
      clearTimeout(timer);
      stockPage.current?.abort();
    };
  }, [firstPage, stockSearch, stockFilter]);
  async function load(signal: AbortSignal | null = null) {
    stockPage.current?.abort();
    setPaging(false);
    const [workspace, catalog] = await Promise.all([
      fetch(
        `/api/life/meal-planning?limit=20&time_zone=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}`,
        { headers, signal },
      ),
      fetch("/api/life/foods?limit=100", { headers, signal }),
    ]);
    if (!workspace.ok) throw new Error(`读取餐单失败（HTTP ${workspace.status}）`);
    const value = (await workspace.json()) as {
      meal_plans: MealPlan[];
      shopping_lists: ShoppingList[];
      stock_lots: StockLot[];
      stock_truncated: boolean;
      stock_attention?: StockAttention;
    };
    if (signal?.aborted) return;
    setListState("loaded");
    setFirstPage(value);
    setPlans(value.meal_plans);
    setLists(value.shopping_lists);
    if (catalog.ok) {
      const values = (await catalog.json()) as { recipes: Recipe[] };
      if (signal?.aborted) return;
      setRecipes(values.recipes);
    }
  }
  useEffect(() => {
    const request = new AbortController();
    void load(request.signal).catch((caught) => {
      if (request.signal.aborted) return;
      setListState("error");
      setError(caught instanceof Error ? caught.message : "读取餐单失败");
    });
    return () => {
      request.abort();
      stockPage.current?.abort();
    };
  }, []);
  function addEntry() {
    const recipe = recipes.find((value) => value.id === recipeId),
      freeTitle = entryTitle.trim();
    if (!recipe && !freeTitle) {
      setError("请选择食谱，或直接写下想吃的内容。");
      return;
    }
    if (!positiveDecimal.safeParse(servings).success) {
      setError("请填写大于零的有效份数。");
      return;
    }
    if (!entryDate || entryDate < start || entryDate > end) {
      setError("计划日期需要在餐单期间内。");
      return;
    }
    setEntries((current) => [
      ...current,
      {
        plan_date: entryDate,
        meal_type: mealType,
        title: recipe?.title ?? freeTitle,
        servings,
        ...(recipe ? { recipe_id: recipe.id, recipe_revision: recipe.revision } : {}),
      },
    ]);
    setEntryTitle("");
    setError(undefined);
  }
  function resetEntry() {
    setEntryTitle("");
    setRecipeId("");
    setServings("1");
    setMealType("dinner");
  }
  function reset() {
    resetEntry();
    setEditing(undefined);
    setShowEditor(false);
    setTitle("一周餐单");
    setStart(localDate());
    setEnd(localDate());
    setEntryDate(localDate());
    setEntries([]);
  }
  function edit(plan: MealPlan, copy = false) {
    const days = copy ? 7 : 0,
      nextStart = offsetDate(plan.starts_on, days);
    resetEntry();
    setShowEditor(true);
    setEditing(copy ? undefined : plan);
    setTitle(copy ? `${plan.title}（下周）` : plan.title);
    setStart(nextStart);
    setEnd(offsetDate(plan.ends_on, days));
    setEntryDate(nextStart);
    setEntries(
      plan.entries.map(({ plan_date, meal_type, title, servings, recipe_id, recipe_revision }) => ({
        plan_date: offsetDate(plan_date, days),
        meal_type,
        title,
        servings,
        ...(recipe_id && recipe_revision ? { recipe_id, recipe_revision } : {}),
      })),
    );
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!entries.length) {
      setError("请先加入至少一餐。");
      return;
    }
    setPending(true);
    setError(undefined);
    try {
      await execute(
        "life.save_meal_plan",
        {
          ...(editing
            ? {
                meal_plan_id: editing.id,
                expected_revision: editing.revision,
                reason: "在餐单工作台更新安排",
              }
            : {}),
          title: title.trim(),
          starts_on: start,
          ends_on: end,
          time_zone: editing?.time_zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
          state: editing?.state ?? "active",
          entries,
        },
        `meal-plan:save:${editing?.id ?? "new"}`,
      );
      reset();
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "保存餐单失败");
    } finally {
      setPending(false);
    }
  }
  async function build(plan: MealPlan, shortfall = false) {
    setPending(true);
    setError(undefined);
    try {
      const extraItems = extras
        .filter((item) => item.name.trim() || item.quantity.trim() || item.unit.trim())
        .map((item, index) => {
          const name = item.name.trim(),
            quantity = item.quantity.trim(),
            unit = item.unit.trim();
          if (!name) throw new Error(`第 ${index + 1} 个额外项目缺少名称。`);
          if (Boolean(quantity) !== Boolean(unit)) throw new Error(`“${name}”需要同时填写数量和单位。`);
          return { name, ...(quantity && unit ? { quantity, unit } : {}) };
        });
      await execute(
        "life.build_shopping_list",
        {
          meal_plan_id: plan.id,
          expected_meal_plan_revision: plan.revision,
          title: `${plan.title}${shortfall ? "缺项" : "购物清单"}`,
          ...(shortfall ? { shortfall_on: plan.ends_on } : {}),
          extras: extraItems,
        },
        `meal-plan:shopping:${plan.id}`,
      );
      setExtras([{ name: "", quantity: "", unit: "" }]);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "生成购物清单失败");
    } finally {
      setPending(false);
    }
  }
  async function saveStock(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(undefined);
    try {
      await execute(
        "life.set_food_stock",
        {
          ...(stockEditing
            ? { lot_id: stockEditing.id, expected_revision: stockEditing.revision, note: stockEditing.note }
            : {}),
          name: stockName.trim(),
          quantity: stockQuantityValue.trim(),
          unit: stockUnit.trim(),
          expires_on: stockExpiry || null,
        },
        `food-stock:${stockEditing?.id ?? "new"}`,
      );
      setShowStockEditor(false);
      setStockEditing(undefined);
      setStockName("");
      setStockQuantityValue("");
      setStockUnit("");
      setStockExpiry("");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "保存库存失败");
    } finally {
      setPending(false);
    }
  }
  if (!capabilities.has("life.meal_planning")) return null;
  return (
    <section className={`wide meal-planning ${showEditor ? "show-editor" : ""}`}>
      <div className="panel-heading">
        <div>
          <span className="eyebrow">MEAL PLAN</span>
          <h2>餐单与购物清单</h2>
        </div>
        <button
          type="button"
          className={showEditor ? "secondary" : ""}
          onClick={() => (showEditor ? reset() : setShowEditor(true))}
        >
          {showEditor ? "收起编辑" : "＋ 新建餐单"}
        </button>
      </div>
      <p>按餐单列出全部食材或只买缺项。买到后可单独记录实际入库量。</p>
      {error && <p className="inline-error">{error}</p>}
      {capabilities.has("life.kitchen_day") && listState === "loaded" && (
        <KitchenDayPanel
          headers={headers}
          today={localDate()}
          canWrite={capabilities.has("life.recipe_stock")}
          execute={execute}
          reload={load}
          version={plans}
        />
      )}
      {capabilities.has("life.save_meal_plan") && (
        <form className="compact-form" onSubmit={save}>
          <h3>{editing ? `编辑 ${editing.title}` : "编排餐单"}</h3>
          <label>
            餐单名称
            <input required value={title} onChange={(event) => setTitle(event.target.value)} />
          </label>
          <label>
            开始
            <input
              type="date"
              required
              value={start}
              onChange={(event) => {
                setStart(event.target.value);
                if (entryDate < event.target.value) setEntryDate(event.target.value);
                if (end < event.target.value) setEnd(event.target.value);
              }}
            />
          </label>
          <label>
            结束
            <input type="date" required value={end} onChange={(event) => setEnd(event.target.value)} />
          </label>
          <div className="meal-entry-builder full">
            <label>
              计划日期
              <input type="date" value={entryDate} onChange={(event) => setEntryDate(event.target.value)} />
            </label>
            <label>
              餐次
              <select
                value={mealType}
                onChange={(event) => setMealType(event.target.value as PlanEntry["meal_type"])}
              >
                <option value="breakfast">早餐</option>
                <option value="lunch">午餐</option>
                <option value="dinner">晚餐</option>
                <option value="snack">加餐</option>
                <option value="other">其他</option>
              </select>
            </label>
            <label>
              食谱（可选）
              <select value={recipeId} onChange={(event) => setRecipeId(event.target.value)}>
                <option value="">不关联食谱</option>
                {recipes
                  .filter((recipe) => recipe.revision > 0)
                  .map((recipe) => (
                    <option key={recipe.id} value={recipe.id}>
                      {recipe.title} · v{recipe.revision}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              想吃什么
              <input
                disabled={!!recipeId}
                value={recipeId ? "" : entryTitle}
                onChange={(event) => setEntryTitle(event.target.value)}
                placeholder={recipeId ? "已使用所选食谱名称" : "例如：番茄鸡蛋面"}
              />
            </label>
            <label>
              份数
              <input
                inputMode="decimal"
                value={servings}
                onChange={(event) => setServings(event.target.value)}
              />
            </label>
            <button type="button" disabled={!recipeId && !entryTitle.trim()} onClick={addEntry}>
              加入餐单
            </button>
          </div>
          {entries.length > 0 && (
            <ol className="meal-entry-list full">
              {entries.map((entry, index) => (
                <li key={`${entry.plan_date}:${entry.meal_type}:${index}`}>
                  <span>
                    <b>
                      {entry.plan_date} · {mealLabel(entry.meal_type)}
                    </b>
                    <small>
                      {entry.title} · {entry.servings} 份
                      {entry.recipe_revision ? ` · 食谱 v${entry.recipe_revision}` : " · 自由计划"}
                    </small>
                  </span>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() =>
                      setEntries((current) => current.filter((_, position) => position !== index))
                    }
                  >
                    移除
                  </button>
                </li>
              ))}
            </ol>
          )}
          <button disabled={pending || !entries.length}>
            {pending ? "保存中…" : editing ? "保存餐单修改" : "保存完整餐单"}
          </button>
        </form>
      )}
      {listState === "loading" && <p role="status">正在读取餐单…</p>}
      {listState === "loaded" && !plans.length && <p>还没有餐单。</p>}
      <div className="plan-grid">
        {plans.map((plan) => (
          <article className="plan-card" key={plan.id}>
            <div className="project-title">
              <b>{plan.title}</b>
              <span className={`status ${plan.state}`}>
                {{ active: "进行中", draft: "草稿", completed: "已完成", cancelled: "已取消" }[plan.state]}
              </span>
            </div>
            <small>
              {plan.starts_on} 至 {plan.ends_on} · {plan.entries.length} 餐 · v{plan.revision}
            </small>
            <div className="meal-preview">
              {plan.entries.slice(0, 4).map((entry, index) => (
                <span key={entry.id ?? index}>
                  {entry.plan_date.slice(5)} {mealLabel(entry.meal_type)} · {entry.title}
                </span>
              ))}
            </div>
            <div className="actions">
              <button type="button" className="secondary" onClick={() => edit(plan)}>
                编辑
              </button>
              <button type="button" className="secondary" onClick={() => edit(plan, true)}>
                复制到下周
              </button>
              {capabilities.has("life.build_shopping_list") &&
                (plan.state === "draft" || plan.state === "active") && (
                  <>
                    <button type="button" disabled={pending} onClick={() => void build(plan)}>
                      生成购物清单
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      disabled={pending}
                      onClick={() => void build(plan, true)}
                    >
                      只买缺项（按 {plan.ends_on}）
                    </button>
                  </>
                )}
            </div>
          </article>
        ))}
      </div>
      {plans.length > 0 && (
        <fieldset className="extra-items">
          <legend>购物清单额外项目</legend>
          {extras.map((item, index) => (
            <div className="ingredient-row" key={index}>
              <label>
                名称
                <input
                  value={item.name}
                  onChange={(event) =>
                    setExtras((current) =>
                      current.map((value, position) =>
                        position === index ? { ...value, name: event.target.value } : value,
                      ),
                    )
                  }
                />
              </label>
              <label>
                数量
                <input
                  inputMode="decimal"
                  value={item.quantity}
                  onChange={(event) =>
                    setExtras((current) =>
                      current.map((value, position) =>
                        position === index ? { ...value, quantity: event.target.value } : value,
                      ),
                    )
                  }
                />
              </label>
              <label>
                单位
                <input
                  value={item.unit}
                  onChange={(event) =>
                    setExtras((current) =>
                      current.map((value, position) =>
                        position === index ? { ...value, unit: event.target.value } : value,
                      ),
                    )
                  }
                />
              </label>
              <button
                type="button"
                className="icon-button"
                aria-label={`移除第 ${index + 1} 项`}
                disabled={extras.length === 1}
                onClick={() => setExtras((current) => current.filter((_, position) => position !== index))}
              >
                ×
              </button>
            </div>
          ))}
          <button
            type="button"
            className="secondary"
            onClick={() => setExtras((current) => [...current, { name: "", quantity: "", unit: "" }])}
          >
            ＋ 添加项目
          </button>
        </fieldset>
      )}
      {lists.map((list) => (
        <ShoppingListCard
          key={list.id}
          list={list}
          plan={plans.find((p) => p.id === list.meal_plan_id)}
          headers={headers}
          capabilities={capabilities}
          execute={execute}
          pending={pending}
          setPending={setPending}
          reload={load}
        />
      ))}
      {capabilities.has("life.set_food_stock") && showStockEditor && (
        <form className="compact-form stock-form" onSubmit={saveStock}>
          <h3>{stockEditing ? "更新食品库存" : "显式记录食品库存"}</h3>
          <p>填写实际持有量；买到、下单和购物清单状态不会自动改变库存。数量为 0 表示已核实没有。</p>
          <label>
            食品
            <input required value={stockName} onChange={(event) => setStockName(event.target.value)} />
          </label>
          <label>
            实际数量
            <input
              required
              inputMode="decimal"
              value={stockQuantityValue}
              onChange={(event) => setStockQuantityValue(event.target.value)}
            />
          </label>
          <label>
            单位
            <input required value={stockUnit} onChange={(event) => setStockUnit(event.target.value)} />
          </label>
          <label>
            到期日
            <input type="date" value={stockExpiry} onChange={(event) => setStockExpiry(event.target.value)} />
          </label>
          <button disabled={pending}>保存库存批次</button>
        </form>
      )}
      <div className="attention-toolbar">
        <h3>食品期限</h3>
        {capabilities.has("life.set_food_stock") && (
          <button
            type="button"
            className="secondary"
            onClick={() => {
              setStockEditing(undefined);
              setStockName("");
              setStockQuantityValue("");
              setStockUnit("");
              setStockExpiry("");
              setShowStockEditor((value) => !value);
            }}
          >
            {showStockEditor ? "收起库存编辑" : "＋ 记录库存"}
          </button>
        )}
        <label>
          搜索全部食品库存
          <input
            type="search"
            maxLength={200}
            value={stockSearch}
            onChange={(event) => setStockSearch(event.target.value)}
            placeholder="食品名称"
          />
        </label>
        <label>
          筛选库存批次
          <select value={stockFilter} onChange={(event) => setStockFilter(event.target.value)}>
            <option value="all">全部批次</option>
            <option value="urgent">已过期和临期</option>
            <option value="soon">未来 7 天内到期（含今天）</option>
            <option value="past">已过到期日</option>
            <option value="unknown">未记录日期</option>
            <option value="empty">已用完</option>
          </select>
        </label>
        <small>
          {stockAttention ? `按 ${stockAttention.on} · ${stockAttention.time_zone} 判断` : "期限状态未载入"} ·
          已加载 {stockLots.length} 个批次
        </small>
      </div>
      {stockError ? (
        <p role="alert">
          {stockError}{" "}
          <button type="button" onClick={() => void loadMoreStock(retryFromStart.current)}>
            重试库存查询
          </button>
        </p>
      ) : paging ? (
        <p role="status">正在查询库存…</p>
      ) : (
        listState === "loaded" && !visibleStock.length && <p>当前筛选下没有库存批次。</p>
      )}
      {visibleStock.length > 0 && (
        <ul className="action-list stock-attention-list">
          {visibleStock.map((lot) => (
            <li key={lot.id}>
              <b>
                {lot.name} · {lot.quantity} {lot.unit}
              </b>
              <small>
                {lot.expires_on ? `到期 ${lot.expires_on} · ` : ""}
                {deadlineLabel(stockStates.get(lot.id))}
              </small>
              {capabilities.has("life.stock_recipes") && (
                <StockRecipes
                  lot={lot.id}
                  on={localDate()}
                  headers={headers}
                  execute={execute}
                  capabilities={capabilities}
                  onChanged={load}
                />
              )}
              {capabilities.has("life.set_food_stock") && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    setShowStockEditor(true);
                    setStockEditing(lot);
                    setStockName(lot.name);
                    setStockQuantityValue(lot.quantity);
                    setStockUnit(lot.unit);
                    setStockExpiry(lot.expires_on ?? "");
                  }}
                >
                  校正
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {stockTruncated && !stockError && (
        <div className="attention-toolbar">
          <small>还有更多库存批次，清单已按全部批次核对。</small>
          <button
            type="button"
            className="secondary"
            disabled={paging || pending}
            onClick={() => void loadMoreStock()}
          >
            {paging ? "加载中…" : "继续加载库存"}
          </button>
        </div>
      )}
    </section>
  );
}
function mealLabel(value: string) {
  return (
    (
      { breakfast: "早餐", lunch: "午餐", dinner: "晚餐", snack: "加餐", other: "其他" } as Record<
        string,
        string
      >
    )[value] ?? value
  );
}
