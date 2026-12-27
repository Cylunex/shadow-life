import { useEffect, useState, useRef } from "react";
import type { Execute } from "./command-controller.js";

type Item = Record<string, any> & { id: string; revision: number };
const today = () => new Intl.DateTimeFormat("en-CA").format(new Date());
const labels: Record<string, string> = {
  global: "全部场景",
  daily: "日常",
  planning: "生活规划",
  spending: "消费",
  health: "健康",
  travel: "旅行",
  library: "资料",
  preference: "偏好",
  constraint: "限制",
  goal: "目标",
  observation: "观察",
  workflow_experience: "做事经验",
  open: "未开始",
  running: "进行中",
  waiting: "等待材料",
  completed: "已完成",
  cancelled: "已取消",
  active: "有效",
  archived: "已归档",
};
const select = (item: Item, keys: string[]) =>
  Object.fromEntries(keys.filter((key) => item[key] !== undefined).map((key) => [key, item[key]]));
export function PersonalAgentPanel({
  headers,
  capabilities,
  execute,
  identityKey,
}: {
  headers: HeadersInit;
  capabilities: ReadonlySet<string>;
  execute: Execute;
  identityKey: string;
}) {
  const readSequence = useRef(0);
  const [draftKey, setDraftKey] = useState(() => `personal.${crypto.randomUUID()}`);
  const [tab, setTab] = useState("intentions"),
    [items, setItems] = useState<Item[]>([]),
    [on, setOn] = useState(today),
    [error, setError] = useState<string>(),
    [pending, setPending] = useState(false),
    [next, setNext] = useState<number | null>(null);
  const [editing, setEditing] = useState<Item>(),
    [statement, setStatement] = useState(""),
    [kind, setKind] = useState("preference"),
    [scope, setScope] = useState("global"),
    [category, setCategory] = useState("other"),
    [minutes, setMinutes] = useState("30"),
    [amount, setAmount] = useState(""),
    [currency, setCurrency] = useState("CNY"),
    [from, setFrom] = useState(""),
    [until, setUntil] = useState(""),
    [showEditor, setShowEditor] = useState(false);
  const [taskTitle, setTaskTitle] = useState(""),
    [step, setStep] = useState(""),
    [nextStep, setNextStep] = useState(""),
    [missing, setMissing] = useState(""),
    [taskState, setTaskState] = useState("open");
  const [workspace, setWorkspace] = useState<any>(),
    [evidence, setEvidence] = useState<any>(),
    [imported, setImported] = useState<any>(),
    [copyKey, setCopyKey] = useState(() => `copy.${crypto.randomUUID()}`);
  async function query(name: string, input: unknown) {
    const response = await fetch(`/api/agent/foundation/${name}`, {
      method: "POST",
      headers: { ...(headers as Record<string, string>), "content-type": "application/json" },
      body: JSON.stringify(input),
    });
    if (!response.ok)
      throw new Error((await response.json()).message ?? `读取失败（HTTP ${response.status}）`);
    return response.json();
  }
  async function load(offset = 0) {
    const sequence = ++readSequence.current;
    setError(undefined);
    try {
      const value = await query(tab, {
        ...(tab === "intentions" || tab === "learning"
          ? { on, ...(tab === "intentions" ? { include_inactive: true } : {}) }
          : {}),
        ...(tab === "tasks" ? { include_terminal: true } : {}),
        limit: 30,
        offset,
      });
      if (sequence !== readSequence.current) return;
      setItems((current) => (offset ? [...current, ...value.items] : value.items));
      setNext(value.next_offset);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "读取失败");
    }
  }
  useEffect(() => {
    setItems([]);
    setNext(null);
    setEditing(undefined);
    setShowEditor(false);
    setWorkspace(undefined);
    void load();
  }, [identityKey, tab, on]);
  function edit(item?: Item) {
    if (!item) setDraftKey(`personal.${crypto.randomUUID()}`);
    setEditing(item);
    setShowEditor(true);
    setStatement(item?.statement ?? "");
    setKind(item?.kind ?? "preference");
    setScope(item?.scope ?? "global");
    setCategory(item?.category ?? "other");
    setMinutes(String(item?.minutes ?? 30));
    setAmount(item?.amount ?? "");
    setCurrency(item?.currency ?? "CNY");
    setFrom(item?.valid_from ?? "");
    setUntil(item?.valid_to_exclusive ?? "");
    setTaskTitle(item?.title ?? "");
    setStep(item?.current_step ?? "");
    setNextStep(item?.next_step ?? "");
    setMissing((item?.missing ?? []).join("\n"));
    setTaskState(item?.state ?? "open");
  }
  async function save() {
    setPending(true);
    setError(undefined);
    try {
      const revision = editing
        ? { id: editing.id, expected_revision: editing.revision, reason: "用户在个人 Agent 页面更正" }
        : {};
      if (tab === "intentions")
        await execute(
          "agent.set_intention",
          {
            ...revision,
            key: editing?.key ?? draftKey,
            scope,
            kind,
            category,
            statement,
            assertion: "explicit",
            state: "active",
            ...(category === "time_budget" ? { minutes: Number(minutes) } : {}),
            ...(category === "budget" ? { amount, currency } : {}),
            ...(from ? { valid_from: from } : {}),
            ...(until ? { valid_to_exclusive: until } : {}),
            ...(editing?.project_ref ? { project_ref: editing.project_ref } : {}),
          },
          `intention:${editing?.id ?? "new"}`,
        );
      else
        await execute(
          "agent.save_task",
          {
            ...revision,
            task_key: editing?.task_key ?? draftKey,
            title: taskTitle,
            scope,
            state: taskState,
            current_step: step,
            next_step: nextStep,
            missing: missing
              .split("\n")
              .map((value) => value.trim())
              .filter(Boolean),
            object_refs: editing?.object_refs ?? [],
            operation_ids: editing?.operation_ids ?? [],
            ...(editing?.lease?.token ? { lease_token: editing.lease.token } : {}),
          },
          `task:${editing?.id ?? "new"}`,
        );
      setShowEditor(false);
      setEditing(undefined);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "保存失败");
    } finally {
      setPending(false);
    }
  }
  async function archive(item: Item) {
    setPending(true);
    try {
      const fields =
        tab === "intentions"
          ? [
              "key",
              "scope",
              "kind",
              "category",
              "statement",
              "assertion",
              "minutes",
              "amount",
              "currency",
              "valid_from",
              "valid_to_exclusive",
              "project_ref",
            ]
          : [
              "key",
              "scope",
              "kind",
              "statement",
              "object_refs",
              "operation_ids",
              "environment",
              "workflow_revision",
              "outcome",
              "limitations",
              "valid_to_exclusive",
            ];
      await execute(
        tab === "intentions" ? "agent.set_intention" : "agent.save_learning",
        {
          ...select(item, fields),
          id: item.id,
          expected_revision: item.revision,
          state: "archived",
          reason: "用户归档",
        },
        `archive:${item.id}`,
      );
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "归档失败");
    } finally {
      setPending(false);
    }
  }
  async function preview() {
    setPending(true);
    try {
      const to = new Date(`${on}T00:00:00Z`);
      to.setUTCDate(to.getUTCDate() + 3);
      setWorkspace(
        await query("workspace", {
          scenario: "planning",
          from_on: on,
          to_on_exclusive: to.toISOString().slice(0, 10),
          time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        }),
      );
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "上下文读取失败");
    } finally {
      setPending(false);
    }
  }
  async function download() {
    setPending(true);
    try {
      const all: any[] = [];
      let offset = 0;
      do {
        const value = await query("export", { section: tab, on, limit: 100, offset });
        if (!value.total_is_exact) throw new Error("结果超过完整导出范围，请缩小到具体场景后导出。");
        all.push(...value.items);
        if (value.next_offset === null) {
          if (value.has_more) throw new Error("结果超过单次导出范围，请按场景分段导出。");
          break;
        }
        offset = value.next_offset;
      } while (offset <= 10000);
      if (offset > 10000) throw new Error("数据超过单次导出范围，请通过分页接口继续导出。");
      const url = URL.createObjectURL(
          new Blob(
            [JSON.stringify({ format: "shadow-life.personal-data", section: tab, items: all }, null, 2)],
            { type: "application/json" },
          ),
        ),
        link = document.createElement("a");
      link.href = url;
      link.download = `life-${tab}-${on}.json`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "导出失败");
    } finally {
      setPending(false);
    }
  }
  async function showEvidence(item: Item) {
    setPending(true);
    try {
      if (!item.object_refs?.length) {
        setEvidence({ nodes: [], edges: [], receipts: item.operation_ids ?? [] });
        return;
      }
      setEvidence({
        ...(await query("objects", { object_refs: item.object_refs, depth: 1, limit: 50 })),
        receipts: item.operation_ids ?? [],
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "依据已变更，请重新查询");
    } finally {
      setPending(false);
    }
  }
  async function restore() {
    if (!imported) return;
    setPending(true);
    try {
      await execute(
        "agent.restore",
        { section: imported.section, copy_key: copyKey, entries: imported.items },
        `restore:${copyKey}`,
      );
      setImported(undefined);
      setCopyKey(`copy.${crypto.randomUUID()}`);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "恢复失败");
    } finally {
      setPending(false);
    }
  }
  async function chooseFile(file?: File) {
    if (!file) return;
    try {
      if (file.size > 200000) throw new Error("文件超过导入范围，请分段导出后导入。");
      const value = JSON.parse(await file.text());
      if (
        value.format !== "shadow-life.personal-data" ||
        !["intentions", "tasks", "learning"].includes(value.section) ||
        !Array.isArray(value.items) ||
        !value.items.length ||
        value.items.length > 50
      )
        throw new Error("请选择含 1–50 项目标、任务或经验的 Life 导出文件。");
      setImported(value);
      setCopyKey(`copy.${crypto.randomUUID()}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "文件无法读取");
    }
  }
  return (
    <section className="wide personal-agent-panel">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">PERSONAL AGENT</span>
          <h2>我的目标与助手</h2>
        </div>
        <button className="secondary" disabled={pending} onClick={() => void preview()}>
          查看未来三天的规划依据
        </button>
      </div>
      <p>在这里维护明确的目标和偏好，查看任务进度及助手留下的有依据观察。</p>
      <div className="panel-actions">
        {[
          ["intentions", "目标与偏好"],
          ["tasks", "持续任务"],
          ["learning", "观察与经验"],
        ]
          .filter(([key]) => capabilities.has(`agent.${key}`))
          .map(([key, label]) => (
            <button key={key} className={tab === key ? "" : "secondary"} onClick={() => setTab(key!)}>
              {label}
            </button>
          ))}
        <label>
          查看日期
          <input type="date" value={on} onChange={(event) => setOn(event.target.value)} />
        </label>
        {tab !== "learning" && (
          <button disabled={pending} onClick={() => edit()}>
            ＋ {tab === "intentions" ? "目标或偏好" : "任务"}
          </button>
        )}
        <button className="secondary" disabled={pending} onClick={() => void download()}>
          导出当前类别
        </button>
        <label>
          恢复为新副本
          <input
            type="file"
            accept="application/json"
            onChange={(event) => void chooseFile(event.target.files?.[0])}
          />
        </label>
      </div>
      {imported && (
        <aside className="editor-card">
          <p>
            将导入 {imported.items.length} 项
            {
              ({ intentions: "目标与偏好", tasks: "任务", learning: "经验" } as Record<string, string>)[
                imported.section
              ]
            }
            为新副本。已有内容保留；关联依据需仍可读取。
          </p>
          <button disabled={pending} onClick={() => void restore()}>
            导入这 {imported.items.length} 项
          </button>
          <button className="secondary" onClick={() => setImported(undefined)}>
            取消
          </button>
        </aside>
      )}
      {error && <p className="inline-error">{error}</p>}
      {showEditor && (
        <form
          className="editor-card foundation-editor"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <h3>
            {editing ? "更正" : "新增"}
            {tab === "intentions" ? "目标或偏好" : "任务"}
          </h3>
          <label>
            适用场景
            <select value={scope} onChange={(event) => setScope(event.target.value)}>
              {["global", "daily", "planning", "spending", "health", "travel", "library"].map((value) => (
                <option key={value} value={value}>
                  {labels[value]}
                </option>
              ))}
            </select>
          </label>
          {tab === "intentions" ? (
            <>
              <label>
                类型
                <select value={kind} onChange={(event) => setKind(event.target.value)}>
                  {["preference", "constraint", "goal"].map((value) => (
                    <option key={value} value={value}>
                      {labels[value]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                内容
                <textarea required value={statement} onChange={(event) => setStatement(event.target.value)} />
              </label>
              <label>
                类别
                <select value={category} onChange={(event) => setCategory(event.target.value)}>
                  {[
                    ["other", "一般"],
                    ["dietary", "饮食"],
                    ["time_budget", "时间上限"],
                    ["travel", "旅行"],
                    ["budget", "预算"],
                    ["goal", "目标"],
                  ].map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              {category === "time_budget" && (
                <label>
                  分钟
                  <input
                    type="number"
                    min="1"
                    max="1440"
                    required
                    value={minutes}
                    onChange={(event) => setMinutes(event.target.value)}
                  />
                </label>
              )}
              {category === "budget" && (
                <>
                  <label>
                    金额
                    <input required value={amount} onChange={(event) => setAmount(event.target.value)} />
                  </label>
                  <label>
                    币种
                    <input
                      required
                      value={currency}
                      onChange={(event) => setCurrency(event.target.value.toUpperCase())}
                    />
                  </label>
                </>
              )}
              <label>
                开始生效
                <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
              </label>
              <label>
                结束日期（当天起不再适用）
                <input type="date" value={until} onChange={(event) => setUntil(event.target.value)} />
              </label>
            </>
          ) : (
            <>
              <label>
                任务
                <input required value={taskTitle} onChange={(event) => setTaskTitle(event.target.value)} />
              </label>
              <label>
                状态
                <select
                  value={taskState}
                  onChange={(event) => {
                    setTaskState(event.target.value);
                    if (event.target.value === "completed") {
                      setNextStep("");
                      setMissing("");
                    }
                  }}
                >
                  {["open", "running", "waiting", "completed", "cancelled"].map((value) => (
                    <option key={value} value={value}>
                      {labels[value]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                当前步骤
                <input value={step} onChange={(event) => setStep(event.target.value)} />
              </label>
              <label>
                下一步
                <input value={nextStep} onChange={(event) => setNextStep(event.target.value)} />
              </label>
              <label>
                尚缺材料（每行一项）
                <textarea value={missing} onChange={(event) => setMissing(event.target.value)} />
              </label>
            </>
          )}
          <div className="panel-actions">
            <button disabled={pending}>{pending ? "保存中…" : "保存"}</button>
            <button type="button" className="secondary" onClick={() => setShowEditor(false)}>
              取消
            </button>
          </div>
        </form>
      )}
      <div className="foundation-list">
        {items.length ? (
          items.map((item) => (
            <article className="editor-card" key={`${item.id}:${item.revision}`}>
              <small>
                {labels[item.kind] ?? labels[item.state]} · {labels[item.scope]}
                {item.evidence_current === false ? " · 依据已变更，请重新读取" : ""}
              </small>
              <h3>{item.statement ?? item.title}</h3>
              {item.minutes && <p>时间上限：{item.minutes} 分钟</p>}
              {item.amount && (
                <p>
                  {item.amount} {item.currency}
                </p>
              )}
              {(item.valid_from || item.valid_to_exclusive) && (
                <p>
                  {item.valid_from ?? "开始时间不限"} 至{" "}
                  {item.valid_to_exclusive ? `${item.valid_to_exclusive} 起失效` : "长期适用"}
                </p>
              )}
              {item.current_step && <p>当前：{item.current_step}</p>}
              {item.next_step && <p>下一步：{item.next_step}</p>}
              {item.lease?.active && (
                <p>助手正在处理，预计可接手时间：{new Date(item.lease.expires_at).toLocaleString()}</p>
              )}
              {item.missing?.length > 0 && <p>尚缺：{item.missing.join("、")}</p>}
              {item.limitations && <p>{item.limitations}</p>}
              <details>
                <summary>来源与依据</summary>
                <p>
                  更新于 {item.updated_at} · 修订 {item.revision}
                </p>
                <p>
                  {item.object_refs?.length ?? 0} 条记录 · {item.operation_ids?.length ?? 0} 个操作回执
                </p>
                <p>记录入口：{item.provenance?.client_id ?? "历史记录"}</p>
                <button className="secondary" disabled={pending} onClick={() => void showEvidence(item)}>
                  查看依据与关联
                </button>
              </details>
              <div className="panel-actions">
                {tab !== "learning" && (
                  <button
                    className="secondary"
                    disabled={pending || !!(item.lease?.active && !item.lease?.token)}
                    onClick={() => edit(item)}
                  >
                    更正
                  </button>
                )}
                {tab !== "tasks" && item.state !== "archived" && (
                  <button className="secondary" disabled={pending} onClick={() => void archive(item)}>
                    归档
                  </button>
                )}
              </div>
            </article>
          ))
        ) : (
          <p>这个类别还没有记录。</p>
        )}
      </div>
      {next !== null && (
        <button className="secondary" onClick={() => void load(next)}>
          继续加载
        </button>
      )}
      {evidence && (
        <section className="editor-card">
          <h3>依据与关联</h3>
          {evidence.nodes.map((node: any) => (
            <article key={`${node.ref.kind}:${node.ref.id}`}>
              <h4>{node.title}</h4>
              <p>{node.data.goal ?? node.data.note ?? node.data.original_text ?? node.data.text ?? ""}</p>
              {node.data.amount && (
                <p>
                  {node.data.amount} {node.data.currency}
                </p>
              )}
              {node.data.asset_version_id && (
                <a href={`/api/assets/${encodeURIComponent(node.data.asset_version_id)}`}>下载原件</a>
              )}
            </article>
          ))}
          {evidence.receipts?.map((id: string) => (
            <details key={id}>
              <summary>操作回执</summary>
              <ReceiptEvidence id={id} headers={headers} />
            </details>
          ))}
          {evidence.truncated && <p>这里只显示部分关联。</p>}
          <button className="secondary" onClick={() => setEvidence(undefined)}>
            关闭
          </button>
        </section>
      )}
      {workspace && (
        <section className="editor-card">
          <h3>规划依据</h3>
          <p>
            {workspace.intentions.length} 项目标或偏好 · {workspace.from_on} 至 {workspace.to_on_exclusive}
          </p>
          {workspace.intentions.map((item: Item) => (
            <p key={item.id}>{item.statement}</p>
          ))}
          {workspace.sections.map((section: any) => (
            <details key={section.kind}>
              <summary>
                {
                  (
                    {
                      records: "实际记录",
                      plans_and_resources: "计划与资源",
                      meal_planning: "餐单、购物与库存",
                      health_sources: "设备来源",
                      tasks: "持续任务",
                      learning: "观察与经验",
                      legacy_preferences: "已有明确偏好",
                    } as Record<string, string>
                  )[section.kind]
                }
                {section.truncated ? "（部分内容）" : ""}
              </summary>
              {Array.isArray(section.data) ? (
                section.data.map((node: any) => <p key={node.ref.id}>{node.title}</p>)
              ) : section.kind === "meal_planning" ? (
                <p>
                  {section.data.meal_plans.length} 份餐单 · {section.data.stock_lots.length} 个库存批次
                </p>
              ) : (
                <p>{section.data.items?.length ?? 0} 项</p>
              )}
            </details>
          ))}
          {!workspace.coverage.complete && <p>这里只展示了部分材料，可以进入对应记录继续查看。</p>}
        </section>
      )}
    </section>
  );
}

function ReceiptEvidence({ id, headers }: { id: string; headers: HeadersInit }) {
  const [value, setValue] = useState<any>(),
    [error, setError] = useState<string>();
  useEffect(() => {
    let active = true;
    void fetch(`/api/operations/${encodeURIComponent(id)}`, { headers })
      .then(async (response) => {
        if (!response.ok) throw new Error("回执当前不可读取");
        return response.json();
      })
      .then((value) => {
        if (active) setValue(value);
      })
      .catch((error) => {
        if (active) setError(error.message);
      });
    return () => {
      active = false;
    };
  }, [id]);
  return error ? (
    <p>{error}</p>
  ) : value ? (
    <p>
      {value.capability} · {value.status === "committed" ? "已提交" : "状态未知"} · {value.resources.length}{" "}
      项结果
    </p>
  ) : (
    <p>读取中…</p>
  );
}
