import { useEffect, useRef, useState, type FormEvent } from "react";
import type { WriteCapabilityName } from "@shadow/contracts";
import {
  buildRecipeMealCommand,
  buildSaveFoodCommand,
  buildSaveRecipeCommand,
  emptyFoodFields,
  emptyRecipeFields,
  foodFields,
  initialRecipeMealFields,
  loadFoodCatalog,
  previewRecipeJsonLd,
  recipeFields,
  type FoodCatalog,
  type FoodFields,
  type RecipeFields,
  type RecipeMealFields,
} from "./food-catalog.js";
import { CatalogMeal } from "./CatalogMeal.js";
import type { Execute } from "./command-controller.js";

export function FoodCatalogPanel({
  headers,
  date,
  timeZone,
  canSaveFood,
  canSaveRecipe,
  canRecordRecipe,
  canRecordFood,
  execute,
  onChanged,
  onMealRecorded,
}: {
  onMealRecorded: () => void;
  headers: HeadersInit;
  date: string;
  timeZone: string;
  canSaveFood: boolean;
  canSaveRecipe: boolean;
  canRecordRecipe: boolean;
  canRecordFood: boolean;
  execute: Execute;
  onChanged: () => Promise<void>;
}) {
  const [catalog, setCatalog] = useState<FoodCatalog>(),
    [query, setQuery] = useState(""),
    [food, setFood] = useState<FoodFields>(emptyFoodFields),
    [recipe, setRecipe] = useState<RecipeFields>(emptyRecipeFields),
    [editor, setEditor] = useState<"food" | "recipe" | "meal">(),
    [pending, setPending] = useState<string>(),
    [error, setError] = useState<string>(),
    [importText, setImportText] = useState(""),
    [importUrl, setImportUrl] = useState(""),
    [importPreview, setImportPreview] = useState(false);
  const [mealDraft, setMealDraft] = useState<Partial<RecipeMealFields>>({});
  const meal = { ...initialRecipeMealFields(date, timeZone), ...mealDraft };
  const searches = useRef(0);
  const submittedSearch = useRef("");
  const [loading, setLoading] = useState(true);
  const [appliedSearch, setAppliedSearch] = useState("");
  async function load(search = query) {
    const request = ++searches.current;
    submittedSearch.current = search;
    setLoading(true);
    setError(undefined);
    try {
      const result = await loadFoodCatalog(fetch, headers, search);
      if (request === searches.current) {
        setCatalog(result);
        setAppliedSearch(search.trim());
      }
    } catch (caught) {
      if (request === searches.current) {
        setCatalog(undefined);
        setError(caught instanceof Error ? caught.message : "食物目录读取失败");
      }
    } finally {
      if (request === searches.current) setLoading(false);
    }
  }
  useEffect(() => {
    void load("");
    return () => {
      searches.current++;
    };
  }, []);
  async function run(
    kind: "food" | "recipe" | "meal",
    build: () => { capability: WriteCapabilityName; input: unknown },
    reset: () => void,
    event: FormEvent,
  ) {
    event.preventDefault();
    setPending(kind);
    setError(undefined);
    try {
      const built = build();
      await execute(built.capability, built.input, `food-catalog:${kind}`);
      reset();
      if (kind === "meal") onMealRecorded();
      if (kind === "recipe") {
        setImportPreview(false);
        setImportText("");
        setImportUrl("");
      }
      setEditor(undefined);
      await Promise.all([load(submittedSearch.current), onChanged()]);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "保存失败");
    } finally {
      setPending(undefined);
    }
  }
  const foods = catalog?.foods ?? [],
    recipes = catalog?.recipes ?? [];
  return (
    <section className="food-panel">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">FOOD &amp; RECIPES</span>
          <h2>食物与食谱</h2>
        </div>
        <form
          className="catalog-search"
          onSubmit={(event) => {
            event.preventDefault();
            void load(query);
          }}
        >
          <input
            aria-label="搜索食物或食谱"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索名称"
          />
          <button type="submit">搜索</button>
        </form>
      </div>
      <p>营养未填写就保持未知；从食谱记餐会复制当时版本，不随之后的修改变化。</p>
      <div className="editor-launchers">
        {canSaveFood && (
          <button
            type="button"
            className={editor === "food" ? "active" : "secondary"}
            onClick={() => setEditor((value) => (value === "food" ? undefined : "food"))}
          >
            ＋ 食物
          </button>
        )}
        {canSaveRecipe && (
          <button
            type="button"
            className={editor === "recipe" ? "active" : "secondary"}
            onClick={() => setEditor((value) => (value === "recipe" ? undefined : "recipe"))}
          >
            ＋ 食谱
          </button>
        )}
        {canRecordRecipe && (
          <button
            type="button"
            className={editor === "meal" ? "active" : "secondary"}
            onClick={() => setEditor((value) => (value === "meal" ? undefined : "meal"))}
          >
            ＋ 按食谱记餐
          </button>
        )}
      </div>
      {error && <p className="inline-error">{error}</p>}
      {canSaveRecipe && (
        <details className="catalog-import">
          <summary>从网页导入食谱</summary>
          <section className="catalog-form">
            <p>
              粘贴网页的 schema.org Recipe JSON-LD 或含该数据的
              HTML。先预览并逐项校对；只有点击“保存食谱”才会写入。
            </p>
            <label>
              来源链接
              <input
                type="url"
                value={importUrl}
                onChange={(event) => setImportUrl(event.target.value)}
                placeholder="https://example.com/recipe"
              />
            </label>
            <label>
              来源内容
              <textarea
                value={importText}
                onChange={(event) => setImportText(event.target.value)}
                placeholder='{"@type":"Recipe","name":"..."}'
              />
            </label>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                try {
                  const value = previewRecipeJsonLd(importText, importUrl);
                  setRecipe(value);
                  setImportPreview(true);
                  setEditor("recipe");
                  setError(undefined);
                } catch (caught) {
                  setError(caught instanceof Error ? caught.message : "无法预览来源");
                }
              }}
            >
              预览并校对
            </button>
            {importPreview && (
              <small>来源尚未保存。请检查份数、每项数量和单位；不确定的字段保持空白，补正后再保存。</small>
            )}
          </section>
        </details>
      )}
      <div className="catalog-grid">
        {canSaveFood && editor === "food" && (
          <form
            className="catalog-form"
            onSubmit={(event) =>
              void run(
                "food",
                () => buildSaveFoodCommand(food),
                () => setFood(emptyFoodFields()),
                event,
              )
            }
          >
            <h3>{food.foodId ? "修改食物" : "新增食物"}</h3>
            <label>
              选择
              <select
                value={food.foodId}
                onChange={(event) => {
                  const selected = foods.find((item) => item.id === event.target.value);
                  setFood(selected ? foodFields(selected) : emptyFoodFields());
                }}
              >
                <option value="">新建</option>
                {foods.map((item) => (
                  <option value={item.id} key={item.id}>
                    {item.name} · v{item.revision}
                  </option>
                ))}
              </select>
            </label>
            <label>
              名称
              <input
                required
                value={food.name}
                onChange={(event) => setFood({ ...food, name: event.target.value })}
              />
            </label>
            <div className="field-pair">
              <label>
                每份数量
                <input
                  inputMode="decimal"
                  value={food.servingAmount}
                  onChange={(event) => setFood({ ...food, servingAmount: event.target.value })}
                />
              </label>
              <label>
                每份单位
                <input
                  required={Boolean(food.servingAmount)}
                  value={food.servingUnit}
                  onChange={(event) => setFood({ ...food, servingUnit: event.target.value })}
                />
              </label>
            </div>
            <div className="nutrient-grid">
              <Nutrient
                label="千卡"
                value={food.energyKcal}
                set={(value) => setFood({ ...food, energyKcal: value })}
              />
              <Nutrient
                label="蛋白质 g"
                value={food.proteinG}
                set={(value) => setFood({ ...food, proteinG: value })}
              />
              <Nutrient label="脂肪 g" value={food.fatG} set={(value) => setFood({ ...food, fatG: value })} />
              <Nutrient
                label="碳水 g"
                value={food.carbG}
                set={(value) => setFood({ ...food, carbG: value })}
              />
              <Nutrient
                label="纤维 g"
                value={food.fiberG}
                set={(value) => setFood({ ...food, fiberG: value })}
              />
              <Nutrient
                label="钠 mg"
                value={food.sodiumMg}
                set={(value) => setFood({ ...food, sodiumMg: value })}
              />
            </div>
            <label>
              数据来源
              <input
                value={food.provenance}
                onChange={(event) => setFood({ ...food, provenance: event.target.value })}
                placeholder="如：包装标签；不确定请留空"
              />
            </label>
            <label>
              状态
              <select
                value={food.state}
                onChange={(event) => setFood({ ...food, state: event.target.value as FoodFields["state"] })}
              >
                <option value="active">使用中</option>
                <option value="archived">已归档</option>
              </select>
            </label>
            {food.foodId && (
              <label>
                修改原因
                <input
                  required
                  value={food.reason}
                  onChange={(event) => setFood({ ...food, reason: event.target.value })}
                />
              </label>
            )}
            <button disabled={pending !== undefined}>{pending === "food" ? "保存中…" : "保存食物"}</button>
          </form>
        )}
        {canSaveRecipe && editor === "recipe" && (
          <form
            className="catalog-form"
            onSubmit={(event) =>
              void run(
                "recipe",
                () => buildSaveRecipeCommand(recipe, foods),
                () => setRecipe(emptyRecipeFields()),
                event,
              )
            }
          >
            <h3>{recipe.recipeId ? "修改食谱" : "新增食谱"}</h3>
            <label>
              选择
              <select
                value={recipe.recipeId}
                onChange={(event) => {
                  const selected = recipes.find((item) => item.id === event.target.value);
                  setRecipe(selected ? recipeFields(selected) : emptyRecipeFields());
                }}
              >
                <option value="">新建</option>
                {recipes.map((item) => (
                  <option value={item.id} key={item.id}>
                    {item.title} · v{item.revision}
                  </option>
                ))}
              </select>
            </label>
            <label>
              标题
              <input
                required
                value={recipe.title}
                onChange={(event) => setRecipe({ ...recipe, title: event.target.value })}
              />
            </label>
            <label>
              成品份数
              <input
                required
                inputMode="decimal"
                value={recipe.servings}
                onChange={(event) => setRecipe({ ...recipe, servings: event.target.value })}
              />
            </label>
            <fieldset className="ingredient-builder">
              <legend>原料</legend>
              {recipe.ingredients.map((ingredient, index) => (
                <div className="ingredient-row" key={index}>
                  <label>
                    名称
                    <input
                      required
                      value={ingredient.name}
                      list="owned-foods"
                      onChange={(event) =>
                        setRecipe({
                          ...recipe,
                          ingredients: recipe.ingredients.map((item, position) =>
                            position === index ? { ...item, name: event.target.value } : item,
                          ),
                        })
                      }
                    />
                  </label>
                  <label>
                    数量
                    <input
                      required
                      inputMode="decimal"
                      value={ingredient.quantity}
                      onChange={(event) =>
                        setRecipe({
                          ...recipe,
                          ingredients: recipe.ingredients.map((item, position) =>
                            position === index ? { ...item, quantity: event.target.value } : item,
                          ),
                        })
                      }
                    />
                  </label>
                  <label>
                    单位
                    <input
                      required
                      value={ingredient.unit}
                      onChange={(event) =>
                        setRecipe({
                          ...recipe,
                          ingredients: recipe.ingredients.map((item, position) =>
                            position === index ? { ...item, unit: event.target.value } : item,
                          ),
                        })
                      }
                    />
                  </label>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`移除第 ${index + 1} 项原料`}
                    disabled={recipe.ingredients.length === 1}
                    onClick={() =>
                      setRecipe({
                        ...recipe,
                        ingredients: recipe.ingredients.filter((_, position) => position !== index),
                      })
                    }
                  >
                    ×
                  </button>
                </div>
              ))}
              <datalist id="owned-foods">
                {foods
                  .filter((item) => item.state === "active")
                  .map((item) => (
                    <option key={item.id} value={item.name} />
                  ))}
              </datalist>
              <button
                type="button"
                className="secondary"
                onClick={() =>
                  setRecipe({
                    ...recipe,
                    ingredients: [...recipe.ingredients, { name: "", quantity: "", unit: "" }],
                  })
                }
              >
                ＋ 添加原料
              </button>
              <small>选择个人食物时会建立版本引用；自由填写的原料仍保留文字快照。</small>
            </fieldset>
            <label>
              来源链接
              <input
                type="url"
                required={importPreview}
                value={recipe.sourceUrl}
                onChange={(event) => setRecipe({ ...recipe, sourceUrl: event.target.value })}
              />
            </label>
            <label>
              步骤
              <textarea
                value={recipe.instructions}
                onChange={(event) => setRecipe({ ...recipe, instructions: event.target.value })}
              />
            </label>
            <label>
              状态
              <select
                value={recipe.state}
                onChange={(event) =>
                  setRecipe({ ...recipe, state: event.target.value as RecipeFields["state"] })
                }
              >
                <option value="active">使用中</option>
                <option value="archived">已归档</option>
              </select>
            </label>
            {recipe.recipeId && (
              <label>
                修改原因
                <input
                  required
                  value={recipe.reason}
                  onChange={(event) => setRecipe({ ...recipe, reason: event.target.value })}
                />
              </label>
            )}
            <button disabled={pending !== undefined}>{pending === "recipe" ? "保存中…" : "保存食谱"}</button>
          </form>
        )}
        {canRecordRecipe && editor === "meal" && (
          <form
            className="catalog-form recipe-meal"
            onSubmit={(event) =>
              void run(
                "meal",
                () => buildRecipeMealCommand(meal),
                () => setMealDraft({}),
                event,
              )
            }
          >
            <h3>按食谱记餐</h3>
            <label>
              食谱
              <select
                required
                value={meal.recipeId}
                onChange={(event) => {
                  const selected = recipes.find((item) => item.id === event.target.value);
                  setMealDraft({
                    ...mealDraft,
                    recipeId: selected?.id ?? "",
                    recipeRevision: selected?.revision,
                  });
                }}
              >
                <option value="">请选择</option>
                {recipes
                  .filter((item) => item.state === "active")
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title} · v{item.revision}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              实际食用比例
              <input
                required
                inputMode="decimal"
                value={meal.consumedFraction}
                onChange={(event) => setMealDraft({ ...mealDraft, consumedFraction: event.target.value })}
              />
              <small>1 表示全部，0.5 表示一半；不会猜测人数。</small>
            </label>
            <div className="field-pair">
              <label>
                用餐日
                <input
                  type="date"
                  required
                  value={meal.occurredOn}
                  onChange={(event) => setMealDraft({ ...mealDraft, occurredOn: event.target.value })}
                />
              </label>
              <label>
                餐次
                <select
                  value={meal.mealType}
                  onChange={(event) =>
                    setMealDraft({
                      ...mealDraft,
                      mealType: event.target.value as RecipeMealFields["mealType"],
                    })
                  }
                >
                  <option value="breakfast">早餐</option>
                  <option value="lunch">午餐</option>
                  <option value="dinner">晚餐</option>
                  <option value="snack">加餐</option>
                  <option value="other">其他</option>
                </select>
              </label>
            </div>
            <label>
              事实时区
              <input
                required
                value={meal.timeZone}
                onChange={(event) => setMealDraft({ ...mealDraft, timeZone: event.target.value })}
              />
            </label>
            <label>
              备注
              <textarea
                value={meal.note}
                onChange={(event) => setMealDraft({ ...mealDraft, note: event.target.value })}
              />
            </label>
            <button disabled={pending !== undefined}>
              {pending === "meal" ? "保存中…" : "记录实际用餐"}
            </button>
          </form>
        )}
      </div>
      <h3>目录</h3>
      {loading ? (
        <p role="status">正在查询食物和食谱…</p>
      ) : (
        catalog &&
        !foods.length &&
        !recipes.length && <p>{appliedSearch ? "没有匹配的食物或食谱。" : "还没有食物或食谱。"}</p>
      )}
      <CatalogMeal
        foods={loading ? [] : foods}
        canRecord={canRecordFood}
        date={date}
        timeZone={timeZone}
        execute={execute}
        onRecorded={() => {
          onMealRecorded();
          void onChanged();
        }}
      />
      <ul className="catalog-list">
        {!loading &&
          recipes.map((item) => (
            <li key={item.id}>
              <b>{item.title}</b>
              <span>
                {item.servings} 份 · {item.items.length} 项原料 · v{item.revision}
                {item.state === "archived" ? " · 已归档" : ""}
                {item.source_url && (
                  <>
                    {" "}
                    ·{" "}
                    <a href={item.source_url} target="_blank" rel="noreferrer">
                      来源
                    </a>
                  </>
                )}
              </span>
            </li>
          ))}
      </ul>
    </section>
  );
}
function Nutrient({ label, value, set }: { label: string; value: string; set: (value: string) => void }) {
  return (
    <label>
      {label}
      <input
        inputMode="decimal"
        value={value}
        onChange={(event) => set(event.target.value)}
        placeholder="未填写"
      />
    </label>
  );
}
