import { useState, type FormEvent } from "react";
import { foodSummary, type Food } from "./meal-reuse.js";
import type { Execute } from "./command-controller.js";

export function MealTemplateEditor({
  execute,
  initialItems,
  onSaved,
}: {
  execute: Execute;
  initialItems?: Food[];
  onSaved?: (id: string) => void;
}) {
  const [name, setName] = useState("");
  const defaults = initialItems?.length ? initialItems : [{ name: "", estimate: false }];
  const [items, setItems] = useState<Food[]>(defaults);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>(),
    [saved, setSaved] = useState<string>();

  async function save(event: FormEvent) {
    event.preventDefault();
    const title = name.trim();
    const food = items.filter((item) => item.name.trim());
    if (!title || !food.length || pending) return;
    setPending(true);
    setError(undefined);
    setSaved(undefined);
    try {
      const receipt = await execute(
        "life.save_meal_template",
        {
          name: title,
          items: food,
        },
        "meal-template-create",
      );
      const id = receipt.resources.find((resource) => resource.type === "meal_template")?.id;
      if (id) onSaved?.(id);
      setSaved(title);
      setName("");
      setItems(defaults);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "保存餐食模板失败");
    } finally {
      setPending(false);
    }
  }

  return (
    <details className="detail-meta">
      <summary>{initialItems ? "按这餐的食物创建模板" : "新建餐食模板"}</summary>
      <form className="compact-form" onSubmit={save}>
        <label>
          模板名称
          <input value={name} maxLength={200} required onChange={(event) => setName(event.target.value)} />
        </label>
        {items.map((item, index) => (
          <div className="full ingredient-row" key={index}>
            <label>
              食物 {index + 1}
              <input
                value={item.name}
                readOnly={Boolean(initialItems?.includes(item))}
                maxLength={200}
                onChange={(event) => {
                  setItems((current) =>
                    current.map((value, i) => (i === index ? { ...value, name: event.target.value } : value)),
                  );
                }}
              />
              <small>{foodSummary(item)}</small>
            </label>
            {items.length > 1 && (
              <button
                type="button"
                className="secondary"
                aria-label={`移除食物 ${index + 1}`}
                onClick={() => setItems((current) => current.filter((_, i) => i !== index))}
              >
                移除
              </button>
            )}
          </div>
        ))}
        <button
          type="button"
          className="secondary"
          disabled={items.length >= 100}
          onClick={() => setItems((current) => [...current, { name: "", estimate: false }])}
        >
          添加模板食物
        </button>
        <button disabled={pending || !name.trim() || !items.some((item) => item.name.trim())}>
          {pending ? "正在保存…" : "保存餐食模板"}
        </button>
        {saved && <p role="status">已保存模板「{saved}」。</p>}
        {error && (
          <p role="alert" className="inline-error">
            {error}
          </p>
        )}
      </form>
    </details>
  );
}
