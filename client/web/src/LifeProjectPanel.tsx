import { localDay, parseInTimeZone } from "./travel-time.js";
import { projectDraftKey, readProjectDraft, writeProjectDraft } from "./project-draft.js";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Execute } from "./command-controller.js";
import { ObjectPicker, type ObjectKind } from "./ObjectPicker.js";
import { dueStatusLabel } from "./household-helpers.js";

type Milestone = {
  id?: string;
  title: string;
  due_on?: string | null;
  state: "planned" | "completed" | "cancelled";
};
type ProjectLink = { ref_kind: string; ref_id: string; ref_revision: number; role: string };
type Action = {
  id: string;
  title: string;
  due_on: string | null;
  scheduled_at: string | null;
  scheduled_time_zone: string | null;
  state: "open" | "completed" | "cancelled";
  revision: number;
  recurring_occurrence_id?: string | null;
  health_habit_id?: string | null;
};
type Project = {
  id: string;
  title: string;
  goal: string;
  starts_on: string | null;
  ends_on: string | null;
  state: "active" | "completed" | "paused" | "cancelled";
  revision: number;
  milestones: Milestone[];
  links: ProjectLink[];
  actions: Action[];
};

export function LifeProjectPanel({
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
  const [projects, setProjects] = useState<Project[]>([]),
    [editing, setEditing] = useState<Project>(),
    [title, setTitle] = useState(""),
    [goal, setGoal] = useState(""),
    [start, setStart] = useState(""),
    [end, setEnd] = useState(""),
    [milestones, setMilestones] = useState<Milestone[]>([]),
    [milestoneTitle, setMilestoneTitle] = useState(""),
    [milestoneDue, setMilestoneDue] = useState(""),
    [links, setLinks] = useState<ProjectLink[]>([]),
    [linkKind, setLinkKind] = useState<ObjectKind | "">(""),
    [linkId, setLinkId] = useState(""),
    [linkRevision, setLinkRevision] = useState(1),
    [linkRole, setLinkRole] = useState("supporting"),
    [actionProject, setActionProject] = useState(""),
    [actionTitle, setActionTitle] = useState(""),
    [actionDue, setActionDue] = useState(""),
    [actionTime, setActionTime] = useState(""),
    [readyDraftKey, setReadyDraftKey] = useState(""),
    [showEditor, setShowEditor] = useState(false),
    [showAction, setShowAction] = useState(false),
    [error, setError] = useState<string>(),
    [pending, setPending] = useState(false);
  const draftKey = projectDraftKey(identityKey);
  useEffect(() => {
    if (!identityKey) return;
    setTitle("");
    setGoal("");
    setStart("");
    setEnd("");
    setMilestones([]);
    setLinks([]);
    setEditing(undefined);
    setActionProject("");
    setActionTitle("");
    setActionDue("");
    setActionTime("");
    setShowEditor(false);
    setShowAction(false);
    try {
      const draft = readProjectDraft(draftKey);
      if (draft) {
        if (typeof draft.title === "string") setTitle(draft.title);
        if (typeof draft.goal === "string") setGoal(draft.goal);
        if (typeof draft.start === "string") setStart(draft.start);
        if (typeof draft.end === "string") setEnd(draft.end);
        if (Array.isArray(draft.milestones)) setMilestones(draft.milestones as Milestone[]);
        if (Array.isArray(draft.links)) setLinks(draft.links as ProjectLink[]);
        if (draft.editing && typeof draft.editing === "object") setEditing(draft.editing as Project);
        if (typeof draft.actionProject === "string") setActionProject(draft.actionProject);
        if (typeof draft.actionTitle === "string") setActionTitle(draft.actionTitle);
        if (typeof draft.actionDue === "string") setActionDue(draft.actionDue);
        if (typeof draft.actionTime === "string") setActionTime(draft.actionTime);
        setShowEditor(Boolean(draft.showEditor));
        setShowAction(Boolean(draft.showAction));
      }
    } catch {
      setError("项目草稿无法恢复，请重新输入。");
    }
    setReadyDraftKey(draftKey);
  }, [draftKey]);
  useEffect(() => {
    if (readyDraftKey !== draftKey || !identityKey) return;
    if (
      !writeProjectDraft(draftKey, {
        editing,
        title,
        goal,
        start,
        end,
        milestones,
        links,
        actionProject,
        actionTitle,
        actionDue,
        actionTime,
        showEditor,
        showAction,
      })
    )
      setError("草稿未能保存在此浏览器，请尽快提交。");
  }, [
    readyDraftKey,
    draftKey,
    editing,
    title,
    goal,
    start,
    end,
    milestones,
    links,
    actionProject,
    actionTitle,
    actionDue,
    actionTime,
    showEditor,
    showAction,
  ]);
  const canRewriteProject =
    capabilities.has("life.save_project") &&
    [
      "travel.workspace",
      "health.records",
      "money.planning",
      "money.records",
      "life.owned_items",
      "library.records",
      "life.list_meals",
      "life.food_catalog",
    ].every((capability) => capabilities.has(capability));
  const sourceProjectId = new URLSearchParams(location.search).get("project");
  const [listState, setListState] = useState<"loading" | "loaded" | "error">("loading");
  const [query, setQuery] = useState(""),
    [state, setState] = useState(""),
    [actionDueFilter, setActionDueFilter] = useState("");
  const [nextOffset, setNextOffset] = useState<number>();
  const request = useRef<AbortController | null>(null);
  const [today, setToday] = useState(localDay);
  useEffect(() => {
    const refresh = () => setToday(localDay());
    const timer = setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  async function load(offset = 0) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const params = new URLSearchParams({ limit: sourceProjectId ? "1" : "20" });
    if (sourceProjectId) params.set("id", sourceProjectId);
    else {
      if (query.trim()) params.set("q", query.trim());
      if (state) params.set("state", state);
      if (actionDueFilter) {
        params.set("action_due", actionDueFilter);
        params.set("on", today);
      }
      if (offset) params.set("offset", String(offset));
    }
    setListState("loading");
    setError(undefined);
    try {
      const response = await fetch(`/api/life/projects?${params}`, { headers, signal: controller.signal });
      if (!response.ok) throw new Error(`读取生活项目失败（HTTP ${response.status}）`);
      const page = (await response.json()) as { items: Project[]; next_offset?: number };
      if (controller.signal.aborted) return;
      setProjects((old) =>
        offset
          ? [...old, ...page.items.filter((item) => !old.some((prev) => prev.id === item.id))]
          : page.items,
      );
      setNextOffset(page.next_offset);
      setListState("loaded");
      setActionProject((current) => current || page.items[0]?.id || "");
    } catch (caught) {
      if (controller.signal.aborted) return;
      setNextOffset(offset);
      setListState("error");
      setError(caught instanceof Error ? caught.message : "读取项目失败");
    }
  }
  useEffect(() => {
    setProjects([]);
    setNextOffset(undefined);
    setListState("loading");
    const timer = setTimeout(() => void load(), query.trim() ? 220 : 0);
    return () => {
      clearTimeout(timer);
      request.current?.abort();
    };
  }, [identityKey, sourceProjectId, query, state, actionDueFilter, today]);
  const actionInput = useRef<HTMLInputElement>(null);
  function startAction(projectId: string) {
    setActionProject(projectId);
    setShowAction(true);
    requestAnimationFrame(() => actionInput.current?.focus());
  }
  const hasTarget = projects.some((project) => project.id === actionProject);
  function reset() {
    setShowEditor(false);
    setEditing(undefined);
    setTitle("");
    setGoal("");
    setStart("");
    setEnd("");
    setMilestones([]);
    setMilestoneTitle("");
    setMilestoneDue("");
    setLinks([]);
    setLinkKind("");
    setLinkId("");
    setLinkRevision(1);
    setLinkRole("supporting");
  }
  function create() {
    reset();
    setShowEditor(true);
  }
  function edit(project: Project) {
    setShowEditor(true);
    setEditing(project);
    setTitle(project.title);
    setGoal(project.goal);
    setStart(project.starts_on ?? "");
    setEnd(project.ends_on ?? "");
    setMilestones(project.milestones);
    setLinks(project.links);
    setMilestoneTitle("");
    setMilestoneDue("");
    setLinkKind("");
    setLinkId("");
  }
  function addMilestone() {
    const value = milestoneTitle.trim();
    if (!value) return;
    setMilestones((current) => [
      ...current,
      { title: value, ...(milestoneDue ? { due_on: milestoneDue } : {}), state: "planned" },
    ]);
    setMilestoneTitle("");
    setMilestoneDue("");
  }
  function addLink() {
    if (!linkKind || !linkId) return;
    if (
      links.some((item) => item.ref_kind === linkKind && item.ref_id === linkId && item.role === linkRole)
    ) {
      setError("这个对象已经以相同角色加入项目。");
      return;
    }
    setLinks((current) => [
      ...current,
      { ref_kind: linkKind, ref_id: linkId, ref_revision: linkRevision, role: linkRole },
    ]);
    setLinkId("");
    setLinkRevision(1);
    setError(undefined);
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(undefined);
    try {
      await execute(
        "life.save_project",
        {
          ...(editing
            ? { project_id: editing.id, expected_revision: editing.revision, reason: "在计划工作台更新项目" }
            : {}),
          title: title.trim(),
          goal: goal.trim(),
          starts_on: start || null,
          ends_on: end || null,
          state: editing?.state ?? "active",
          milestones,
          links: links.map((item) => ({
            kind: item.ref_kind as ObjectKind,
            id: item.ref_id,
            revision: item.ref_revision,
            role: item.role,
          })),
        },
        `project:save:${editing?.id ?? "new"}`,
      );
      reset();
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "保存项目失败");
    } finally {
      setPending(false);
    }
  }
  async function addAction(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(undefined);
    try {
      const result = await execute(
        "life.save_action_item",
        {
          project_id: actionProject,
          title: actionTitle.trim(),
          due_on: actionDue || null,
          ...(actionTime
            ? {
                scheduled_at: parseInTimeZone(
                  `${actionDue}T${actionTime}`,
                  Intl.DateTimeFormat().resolvedOptions().timeZone,
                ),
                scheduled_time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
              }
            : {}),
          state: "open",
        },
        `project:action:${actionProject}`,
      );
      if (result.status !== "committed") throw Error("尚未收到行动保存回执");
      setActionTitle("");
      setActionDue("");
      setActionTime("");
      setShowAction(false);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "保存行动失败");
    } finally {
      setPending(false);
    }
  }
  async function updateAction(project: Project, action: Action, state: "open" | "completed") {
    setPending(true);
    setError(undefined);
    try {
      await execute(
        "life.save_action_item",
        {
          action_item_id: action.id,
          expected_revision: action.revision,
          project_id: project.id,
          title: action.title,
          due_on: action.due_on,
          scheduled_at: action.scheduled_at,
          scheduled_time_zone: action.scheduled_time_zone,
          state,
          preserve_sources: true,
        },
        `project:action-state:${action.id}`,
      );
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "更新行动失败");
    } finally {
      setPending(false);
    }
  }
  async function updateProject(project: Project, state: Project["state"]) {
    setPending(true);
    setError(undefined);
    try {
      await execute(
        "life.save_project",
        {
          project_id: project.id,
          expected_revision: project.revision,
          reason: "在计划工作台更新项目状态",
          title: project.title,
          goal: project.goal,
          starts_on: project.starts_on,
          ends_on: project.ends_on,
          state,
          milestones: project.milestones,
          links: project.links.map((item) => ({
            kind: item.ref_kind as ObjectKind,
            id: item.ref_id,
            revision: item.ref_revision,
            role: item.role,
          })),
        },
        `project:state:${project.id}`,
      );
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "更新项目失败");
    } finally {
      setPending(false);
    }
  }
  if (!capabilities.has("life.projects")) return null;
  return (
    <section
      className={`wide life-projects ${showEditor ? "show-editor" : ""} ${showAction ? "show-action" : ""}`}
    >
      <div className="panel-heading">
        <div>
          <span className="eyebrow">LIFE PROJECT</span>
          <h2>生活项目</h2>
        </div>
        <div className="actions">
          {capabilities.has("life.save_action_item") && projects.length > 0 && (
            <button
              type="button"
              className="secondary"
              onClick={() => {
                if (!actionTitle && !hasTarget) setActionProject(projects[0]?.id ?? "");
                setShowAction((value) => !value);
              }}
            >
              {showAction ? "收起行动" : "＋ 添加行动"}
            </button>
          )}
          {capabilities.has("life.save_project") && (
            <button type="button" onClick={create}>
              ＋ 新建项目
            </button>
          )}
        </div>
      </div>
      {sourceProjectId && <a href="?tab=plan&section=projects">← 返回全部项目</a>}
      <p>先看项目进度与下一步；需要创建或修改时再打开编辑器。健康、账目、旅行和资料仍保留各自唯一事实。</p>
      {error && <p className="inline-error">{error}</p>}
      {capabilities.has("life.save_project") && (
        <form className="compact-form" onSubmit={save}>
          <h3>{editing ? `编辑 ${editing.title}` : "把目标变成项目"}</h3>
          <label>
            名称
            <input required value={title} onChange={(event) => setTitle(event.target.value)} />
          </label>
          <label>
            开始
            <input type="date" value={start} onChange={(event) => setStart(event.target.value)} />
          </label>
          <label>
            结束
            <input type="date" value={end} onChange={(event) => setEnd(event.target.value)} />
          </label>
          <label className="full">
            想达成什么
            <textarea required value={goal} onChange={(event) => setGoal(event.target.value)} />
          </label>
          <section className="full project-builder">
            <h4>里程碑</h4>
            <div className="actions">
              <input
                aria-label="里程碑标题"
                value={milestoneTitle}
                onChange={(event) => setMilestoneTitle(event.target.value)}
                placeholder="例如：确认出发资料"
              />
              <input
                aria-label="里程碑日期"
                type="date"
                value={milestoneDue}
                onChange={(event) => setMilestoneDue(event.target.value)}
              />
              <button
                type="button"
                className="secondary"
                disabled={!milestoneTitle.trim() || milestones.length >= 50}
                onClick={addMilestone}
              >
                加入
              </button>
            </div>
            {milestones.length > 0 && (
              <ol className="meal-entry-list">
                {milestones.map((item, index) => (
                  <li key={item.id ?? index}>
                    <input
                      aria-label={`里程碑 ${index + 1} 标题`}
                      required
                      value={item.title}
                      onChange={(event) =>
                        setMilestones((current) =>
                          current.map((value, position) =>
                            position === index ? { ...value, title: event.target.value } : value,
                          ),
                        )
                      }
                    />
                    <input
                      aria-label={`里程碑 ${index + 1} 日期`}
                      type="date"
                      value={item.due_on ?? ""}
                      onChange={(event) =>
                        setMilestones((current) =>
                          current.map((value, position) =>
                            position === index ? { ...value, due_on: event.target.value || null } : value,
                          ),
                        )
                      }
                    />
                    <select
                      aria-label={`里程碑 ${index + 1} 状态`}
                      value={item.state}
                      onChange={(event) =>
                        setMilestones((current) =>
                          current.map((value, position) =>
                            position === index
                              ? { ...value, state: event.target.value as Milestone["state"] }
                              : value,
                          ),
                        )
                      }
                    >
                      <option value="planned">计划中</option>
                      <option value="completed">已完成</option>
                      <option value="cancelled">已取消</option>
                    </select>
                    <button
                      type="button"
                      className="text-button"
                      onClick={() =>
                        setMilestones((current) => current.filter((_, position) => position !== index))
                      }
                    >
                      移除
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </section>
          <section className="full project-builder">
            <h4>稳定对象关联</h4>
            <label>
              关联类型
              <select
                value={linkKind}
                onChange={(event) => {
                  setLinkKind(event.target.value as ObjectKind | "");
                  setLinkId("");
                }}
              >
                <option value="">选择类型</option>
                {capabilities.has("travel.workspace") && <option value="trip">旅行</option>}
                {capabilities.has("health.records") && <option value="health_plan">健康计划</option>}
                {capabilities.has("money.planning") && <option value="recurring_plan">周期事项</option>}
                {capabilities.has("life.owned_items") && <option value="owned_item">物品</option>}
                {capabilities.has("library.records") && <option value="library_item">资料</option>}
                {capabilities.has("money.records") && <option value="money_entry">账目</option>}
                {capabilities.has("life.list_meals") && <option value="meal">餐次</option>}
                {capabilities.has("life.food_catalog") && <option value="recipe">食谱</option>}
              </select>
            </label>
            {linkKind && (
              <>
                <ObjectPicker
                  kind={linkKind}
                  headers={headers}
                  value={linkId}
                  optional={false}
                  onChange={(option) => {
                    setLinkId(option?.id ?? "");
                    setLinkRevision(option?.revision ?? 1);
                  }}
                />
                <label>
                  关系
                  <input
                    value={linkRole}
                    maxLength={80}
                    onChange={(event) => setLinkRole(event.target.value)}
                    placeholder="supporting"
                  />
                </label>
                <button
                  type="button"
                  className="secondary"
                  disabled={!linkId || !linkRole.trim() || links.length >= 50}
                  onClick={addLink}
                >
                  加入关联
                </button>
              </>
            )}
            {links.length > 0 && (
              <ul className="action-list">
                {links.map((item, index) => (
                  <li key={`${item.ref_kind}:${item.ref_id}:${item.role}:${index}`}>
                    <b>{item.ref_kind}</b>
                    <small>
                      {item.ref_id} · v{item.ref_revision} · {item.role}
                    </small>
                    <button
                      type="button"
                      className="text-button"
                      onClick={() =>
                        setLinks((current) => current.filter((_, position) => position !== index))
                      }
                    >
                      移除
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <div className="actions">
            <button disabled={pending}>{pending ? "保存中…" : "保存项目"}</button>
            {editing && (
              <button type="button" className="secondary" onClick={reset}>
                取消
              </button>
            )}
          </div>
        </form>
      )}
      {!sourceProjectId && (
        <div className="attention-toolbar">
          <label>
            搜索项目
            <input
              type="search"
              maxLength={200}
              disabled={pending}
              placeholder="名称、目标、里程碑或行动"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <label>
            项目状态
            <select disabled={pending} value={state} onChange={(e) => setState(e.target.value)}>
              <option value="">全部状态</option>
              <option value="active">进行中</option>
              <option value="paused">暂停</option>
              <option value="completed">已完成</option>
              <option value="cancelled">已取消</option>
            </select>
          </label>
          <label>
            行动期限
            <select
              disabled={pending}
              value={actionDueFilter}
              onChange={(e) => setActionDueFilter(e.target.value)}
            >
              <option value="">全部项目</option>
              <option value="open">还有待办</option>
              <option value="overdue">有逾期待办</option>
              <option value="today">有今天到期待办</option>
              <option value="undated">有未定日期的待办</option>
            </select>
          </label>
          {(query || state || actionDueFilter) && (
            <button
              type="button"
              className="secondary"
              disabled={pending}
              onClick={() => {
                setQuery("");
                setState("");
                setActionDueFilter("");
              }}
            >
              清除项目筛选
            </button>
          )}
        </div>
      )}
      {projects.length ? (
        <ul className="project-list">
          {projects.map((project) => (
            <li key={project.id}>
              <div className="project-title">
                <div>
                  <b>{project.title}</b>
                  <p>{project.goal}</p>
                </div>
                <span className={`status ${project.state}`}>{projectState(project.state)}</span>
              </div>
              <small>
                {project.starts_on ?? "未设开始"} 至 {project.ends_on ?? "未设结束"} ·{" "}
                {project.milestones.length} 个里程碑 · {project.links.length} 个可见关联 ·{" "}
                {project.actions.filter((action) => action.state === "open").length} 个待办
              </small>
              <ActionProgress project={project} today={today} />
              {project.milestones.length > 0 && (
                <ul className="action-list" aria-label={`${project.title}里程碑`}>
                  {project.milestones.map((milestone, index) => (
                    <li key={milestone.id ?? index}>
                      <span className={`status ${milestone.state}`}>{milestoneState(milestone.state)}</span>
                      <b>{milestone.title}</b>
                      {milestone.due_on && (
                        <small>
                          {milestone.state === "planned"
                            ? `${dueStatusLabel(milestone.due_on, today)}（${milestone.due_on}）`
                            : milestone.due_on}
                        </small>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {project.actions.length > 0 && (
                <ul className="action-list">
                  {project.actions.map((action) => (
                    <li key={action.id}>
                      <button
                        type="button"
                        className={`action-toggle ${action.state}`}
                        disabled={
                          pending ||
                          !capabilities.has("life.save_action_item") ||
                          action.state === "cancelled"
                        }
                        aria-label={
                          action.state === "open"
                            ? "标记完成"
                            : action.state === "cancelled"
                              ? "已取消"
                              : "恢复待办"
                        }
                        onClick={() =>
                          void updateAction(project, action, action.state === "open" ? "completed" : "open")
                        }
                      >
                        {action.state === "open" ? "○" : action.state === "cancelled" ? "−" : "✓"}
                      </button>
                      <b>{action.title}</b>
                      {action.due_on && (
                        <small>
                          {action.state === "open" && action.due_on <= today
                            ? `${dueStatusLabel(action.due_on, today)} · `
                            : ""}
                          {action.due_on}
                          {action.scheduled_at
                            ? ` · ${new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit", timeZone: action.scheduled_time_zone ?? undefined }).format(new Date(action.scheduled_at))}`
                            : ""}
                        </small>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              <div className="actions">
                {capabilities.has("life.save_action_item") && project.state === "active" && (
                  <button
                    type="button"
                    className="secondary"
                    disabled={pending}
                    onClick={() => startAction(project.id)}
                  >
                    ＋ 添加到此项目
                  </button>
                )}
                {canRewriteProject ? (
                  <>
                    <button type="button" className="secondary" onClick={() => edit(project)}>
                      编辑
                    </button>
                    {project.state === "active" ? (
                      <>
                        <button
                          type="button"
                          className="secondary"
                          onClick={() => void updateProject(project, "paused")}
                        >
                          暂停
                        </button>
                        <button type="button" onClick={() => void updateProject(project, "completed")}>
                          完成项目
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => void updateProject(project, "active")}
                      >
                        恢复进行
                      </button>
                    )}
                  </>
                ) : (
                  <small>当前权限不支持整项目编辑。</small>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : listState === "loading" ? (
        <p role="status">正在读取项目…</p>
      ) : listState === "loaded" ? (
        <p>
          {sourceProjectId
            ? "没有找到此项目。"
            : query || state || actionDueFilter
              ? "没有符合条件的项目。"
              : "还没有生活项目。"}
        </p>
      ) : null}
      {(nextOffset !== undefined || listState === "error") && (
        <button
          type="button"
          className="secondary"
          disabled={pending || listState === "loading"}
          onClick={() => void load(nextOffset ?? 0)}
        >
          {listState === "error" ? "重新读取项目" : listState === "loading" ? "加载中…" : "加载更多项目"}
        </button>
      )}
      {capabilities.has("life.save_action_item") && projects.length > 0 && (
        <form className="review-range" onSubmit={addAction}>
          <label>
            项目
            <select
              disabled={pending}
              required
              value={hasTarget ? actionProject : ""}
              onChange={(event) => setActionProject(event.target.value)}
            >
              {!hasTarget && <option value="">请指定当前列表中的项目</option>}
              {projects.map((project) => (
                <option value={project.id} key={project.id}>
                  {project.title}
                </option>
              ))}
            </select>
          </label>
          <label>
            下一步
            <input
              ref={actionInput}
              required
              disabled={pending}
              value={actionTitle}
              onChange={(event) => setActionTitle(event.target.value)}
            />
          </label>
          <label>
            安排日期
            <input
              type="date"
              disabled={pending}
              required={Boolean(actionTime)}
              value={actionDue}
              onChange={(event) => setActionDue(event.target.value)}
            />
          </label>
          <label>
            当天时间（可选）
            <input
              type="time"
              disabled={pending}
              value={actionTime}
              onChange={(event) => setActionTime(event.target.value)}
            />
          </label>
          <button disabled={pending}>添加行动</button>
        </form>
      )}
    </section>
  );
}

function projectState(value: Project["state"]) {
  return { active: "进行中", completed: "已完成", paused: "已暂停", cancelled: "已取消" }[value];
}
function milestoneState(value: Milestone["state"]) {
  return { planned: "计划中", completed: "已完成", cancelled: "已取消" }[value];
}

function ActionProgress({ project, today }: { project: Project; today: string }) {
  const actions = project.actions.filter((row) => row.state !== "cancelled");
  const milestones = project.milestones.filter((row) => row.state !== "cancelled");
  if (!actions.length && !milestones.length) return null;
  const done = actions.filter((row) => row.state === "completed").length;
  const overdue = actions.filter((row) => row.state === "open" && row.due_on && row.due_on < today).length;
  return (
    <div className="check-progress">
      {milestones.length > 0 && (
        <small>
          已达成 {milestones.filter((m) => m.state === "completed").length} / {milestones.length} 个里程碑
        </small>
      )}
      {actions.length > 0 && (
        <>
          <progress max={actions.length} value={done} aria-label={project.title + "行动进度"} />
          <small>
            完成 {done} / {actions.length}
            {overdue > 0 ? ` · ${overdue} 项逾期` : ""}
          </small>
        </>
      )}
    </div>
  );
}
