import { useState, type FormEvent } from "react";
import type { Execute } from "./command-controller.js";
import { VoidRecordForm } from "./VoidRecordForm.js";

interface MealIntake {
  id: string;
  revision: number;
  name: string;
  quantity?: string | null;
  unit?: string | null;
  consumed_fraction?: string | null;
}

export function MealIntakeEditor({
  items,
  mealId,
  revision,
  capabilities,
  execute,
  onChanged,
}: {
  items: unknown[];
  mealId: string;
  revision: number;
  capabilities: ReadonlySet<string>;
  execute: Execute;
  onChanged: () => Promise<void>;
}) {
  const foods = items.filter((value): value is MealIntake => {
    if (!value || typeof value !== "object") return false;
    const row = value as Partial<MealIntake>;
    return typeof row.id === "string" && typeof row.name === "string" && Number.isInteger(row.revision);
  });
  const [name, setName] = useState(""),
    [pending, setPending] = useState(false),
    [error, setError] = useState<string>();
  async function add(event: FormEvent) {
    event.preventDefault();
    if (pending || !name.trim()) return;
    setPending(true);
    setError(undefined);
    try {
      await execute(
        "life.add_intake",
        {
          meal_id: mealId,
          expected_meal_revision: revision,
          item: { name: name.trim(), estimate: false },
          reason: "在餐次详情补记食物",
        },
        `intake:add:${mealId}:${revision}`,
      );
      setName("");
      await onChanged();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "补记食物失败");
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="meal-intake-editor">
      <h3>本餐食物</h3>
      {!foods.length && <p>暂无可更正的食物。</p>}
      {foods.map((food) => (
        <IntakeRow
          key={`${food.id}:${food.revision}`}
          food={food}
          execute={execute}
          onChanged={onChanged}
          canCorrect={capabilities.has("life.correct_intake")}
          canRemove={capabilities.has("life.remove_intake")}
        />
      ))}
      {capabilities.has("life.add_intake") && (
        <form onSubmit={add}>
          <label>
            补记食物
            <input required maxLength={200} value={name} onChange={(event) => setName(event.target.value)} />
          </label>
          {error && (
            <p role="alert" className="inline-error">
              {error}
            </p>
          )}
          <button disabled={pending || !name.trim()}>{pending ? "正在保存…" : "添加食物"}</button>
        </form>
      )}
    </section>
  );
}

function IntakeRow({
  food,
  execute,
  onChanged,
  canCorrect,
  canRemove,
}: {
  food: MealIntake;
  execute: Execute;
  onChanged: () => Promise<void>;
  canCorrect: boolean;
  canRemove: boolean;
}) {
  const original =
    food.consumed_fraction == null ? null : Number((Number(food.consumed_fraction) * 100).toFixed(4));
  const [percent, setPercent] = useState(() => original?.toString() ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const valid = /^\d{1,3}(?:[.]\d{1,4})?$/u.test(percent.trim()) && Number(percent) <= 100;
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!valid || pending) return;
    setPending(true);
    setError(undefined);
    try {
      const fraction = String(Number((Number(percent) / 100).toFixed(6)));
      await execute(
        "life.correct_intake",
        {
          item_id: food.id,
          expected_revision: food.revision,
          consumed_fraction: fraction,
          reason: "从餐次详情更正实际食用份量",
        },
        `intake:portion:${food.id}:${food.revision}`,
      );
      await onChanged();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "保存份量失败");
    } finally {
      setPending(false);
    }
  }
  return (
    <details className="intake-edit-row">
      <summary>
        {food.name} · {original === null ? "食用比例未填" : `已吃 ${original}%`}
      </summary>
      {canCorrect && (
        <form onSubmit={save}>
          {food.quantity && food.unit && (
            <p>
              原份量 {food.quantity} {food.unit}
            </p>
          )}
          <label>
            实际吃了多少（%）
            <input value={percent} inputMode="decimal" onChange={(event) => setPercent(event.target.value)} />
          </label>
          <div className="panel-actions intake-portion-actions">
            {(
              [
                ["0", "没吃"],
                ["25", "四分之一"],
                ["50", "半份"],
                ["75", "四分之三"],
                ["100", "全份"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className="secondary"
                aria-pressed={percent === value}
                onClick={() => setPercent(value)}
              >
                {label}
              </button>
            ))}
          </div>
          {error && <p role="alert">{error}</p>}
          <button disabled={!valid || pending || Number(percent) === original}>
            {pending ? "正在保存…" : "保存份量"}
          </button>
        </form>
      )}
      {canRemove && (
        <VoidRecordForm
          label="移除这项食物"
          onVoid={async (reason) => {
            await execute(
              "life.remove_intake",
              { item_id: food.id, expected_revision: food.revision, reason },
              `intake:remove:${food.id}:${food.revision}`,
            );
            await onChanged();
          }}
        />
      )}
    </details>
  );
}
