import { useEffect, useState, type FormEvent } from "react";
import { mealTemplatesResultSchema } from "@shadow/contracts";
import { suggestedMealType, type MealType } from "./record-form.js";
import { MealTemplateEditor } from "./MealTemplateEditor.js";
import { foodSummary, reusableFoods } from "./meal-reuse.js";
import type { Execute } from "./command-controller.js";

type Template = ReturnType<typeof mealTemplatesResultSchema.parse>["items"][number];

export function MealTemplateCapture({
  day,
  timeZone,
  headers,
  execute,
  onRecorded,
  canRecord = true,
  canCreate = false,
}: {
  day: string;
  timeZone: string;
  headers: HeadersInit;
  execute: Execute;
  onRecorded: () => void;
  canRecord?: boolean;
  canCreate?: boolean;
}) {
  const [open, setOpen] = useState(location.hash === "#meal-templates"),
    [list, setList] = useState<Template[]>(),
    [retry, setRetry] = useState(0);
  const [selected, setSelected] = useState(""),
    [mealType, setMealType] = useState(suggestedMealType(day, timeZone));
  const [loading, setLoading] = useState(false),
    [pending, setPending] = useState(false),
    [error, setError] = useState<string>(),
    [saved, setSaved] = useState(false);
  const [query, setQuery] = useState(""),
    [archived, setArchived] = useState(false),
    [notice, setNotice] = useState("");
  function select(id: string) {
    setSelected(id);
    setSaved(false);
    setNotice("");
    setError(undefined);
  }
  function reload(id: string, archived: boolean, message: string) {
    select(id);
    setQuery("");
    setArchived(archived);
    setNotice(message);
    setList(undefined);
    setRetry((value) => value + 1);
  }
  useEffect(() => {
    if (!open || (!canRecord && !canCreate)) return;
    const controller = new AbortController();
    setLoading(true);
    setError(undefined);
    void (async () => {
      try {
        const response = await fetch("/api/life/meal-templates" + (canCreate ? "?include_archived=1" : ""), {
          headers,
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(`读取餐食模板失败（HTTP ${response.status}）`);
        const result = mealTemplatesResultSchema.parse(await response.json());
        if (!controller.signal.aborted) setList(result.items);
      } catch (caught) {
        if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : "读取模板失败");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [open, retry, headers, canRecord, canCreate]);
  const normalize = (text: string) => text.normalize("NFKC").trim().toLowerCase();
  const terms = normalize(query).split(/\s+/u);
  const matches =
    list?.filter((item) => {
      if ((item.state === "archived") !== archived) return false;
      const names = normalize([item.name, ...item.items.map((food) => food.name)].join(" "));
      return terms.every((term) => names.includes(term));
    }) ?? [];
  const template = matches.find((item) => item.id === selected);
  async function update(item: Template, name: string, state: "active" | "archived") {
    if (!canCreate || pending || loading || !name.trim()) return;
    setPending(true);
    setError(undefined);
    setNotice("");
    try {
      const items = reusableFoods(item.items);
      if (!items) throw Error("原模板的食物信息不完整，无法安全修改。");
      await execute(
        "life.save_meal_template",
        {
          template_id: item.id,
          expected_revision: item.revision,
          name: name.trim(),
          state,
          items,
        },
        `meal-template-edit:${item.id}`,
      );
      reload(
        item.id,
        state === "archived",
        state === item.state ? "已更新名称" : state === "archived" ? "已归档模板" : "已恢复模板",
      );
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "更新模板失败");
    } finally {
      setPending(false);
    }
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!canRecord || !template || archived || pending || loading || saved) return;
    setPending(true);
    setError(undefined);
    setSaved(false);
    try {
      await execute(
        "life.record_meal_from_template",
        {
          template_id: template.id,
          expected_template_revision: template.revision,
          occurred_on: day,
          time_zone: timeZone,
          meal_type: mealType,
        },
        `meal-template:${template.id}:${day}`,
      );
      setSaved(true);
      onRecorded();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "保存餐次失败");
    } finally {
      setPending(false);
    }
  }
  return (
    <details id="meal-templates" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{canRecord ? "按模板记餐" : "餐食模板"}</summary>
      {open && canCreate && <MealTemplateEditor execute={execute} onSaved={(id) => reload(id, false, "")} />}
      {notice && <p role="status">{notice}</p>}
      {loading && <p role="status">正在读取餐食模板…</p>}
      {error && (
        <p role="alert" className="inline-error">
          {error}{" "}
          <button type="button" className="secondary" onClick={() => setRetry((value) => value + 1)}>
            重新读取模板
          </button>
        </p>
      )}
      {list?.length ? (
        <div className="compact-form">
          <label>
            查找模板
            <input
              type="search"
              placeholder="模板名或食物，空格分隔"
              value={query}
              disabled={pending}
              onChange={(event) => {
                setQuery(event.target.value);
                select("");
              }}
            />
          </label>
          {canCreate && (
            <label>
              模板状态
              <select
                value={archived ? "archived" : "active"}
                disabled={pending}
                onChange={(event) => {
                  setArchived(event.target.value === "archived");
                  select("");
                }}
              >
                <option value="active">
                  使用中（{list.filter((item) => item.state !== "archived").length}）
                </option>
                <option value="archived">
                  已归档（{list.filter((item) => item.state === "archived").length}）
                </option>
              </select>
            </label>
          )}
          {matches.length ? (
            <label>
              餐食模板
              <select value={selected} disabled={pending} onChange={(event) => select(event.target.value)}>
                <option value="">请选择</option>
                {matches.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p>{query ? "未找到匹配的模板。" : archived ? "暂无归档模板。" : "暂无使用中的模板。"}</p>
          )}
          {template && (
            <div className="full">
              <strong>{template.items.length} 项食物</strong>
              <ul>
                {template.items.map((item, i) => (
                  <li key={i}>
                    {item.name} · {foodSummary(item) || "用量未记"}
                  </li>
                ))}
              </ul>
              {canCreate && (
                <details key={template.id + ":" + template.revision}>
                  <summary>管理模板</summary>
                  <form
                    className="compact-form"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void update(
                        template,
                        String(new FormData(event.currentTarget).get("title")),
                        archived ? "archived" : "active",
                      );
                    }}
                  >
                    <label>
                      修改名称
                      <input name="title" defaultValue={template.name} required maxLength={200} />
                    </label>
                    <button className="secondary" disabled={pending || loading}>
                      保存名称
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      disabled={pending || loading}
                      onClick={() => void update(template, template.name, archived ? "active" : "archived")}
                    >
                      {archived ? "恢复模板" : "归档模板"}
                    </button>
                  </form>
                </details>
              )}
            </div>
          )}
          {canRecord && !archived && template && (
            <form className="compact-form full" onSubmit={save}>
              <label>
                餐次
                <select
                  aria-label="餐次"
                  value={mealType}
                  onChange={(event) => {
                    setMealType(event.target.value as MealType);
                    setSaved(false);
                  }}
                >
                  <option value="breakfast">早餐</option>
                  <option value="lunch">午餐</option>
                  <option value="dinner">晚餐</option>
                  <option value="snack">加餐</option>
                  <option value="other">其他</option>
                </select>
              </label>
              <button disabled={!template || pending || loading || saved}>
                {pending ? "正在保存…" : "记录这份餐食"}
              </button>
              {saved && <p role="status">已保存至 {day}。</p>}
            </form>
          )}
        </div>
      ) : (
        list && !loading && <p>暂无餐食模板。</p>
      )}
    </details>
  );
}
