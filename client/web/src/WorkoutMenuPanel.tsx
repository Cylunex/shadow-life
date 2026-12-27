import { previousExercise, type ExerciseHistory } from "./workout-history.js";
import { useEffect, useRef, useState } from "react";
import {
  homeWorkoutMenu,
  workoutThemeForDate,
  workoutDifficultyLabels,
  workoutFocusLabels,
  type WorkoutFocus,
  type WorkoutMenu,
  type WorkoutExercise,
} from "@shadow/contracts";
import type { Execute } from "./command-controller.js";
import { buildMenuPlan, loadMenuPlans, menuForPlan, type MenuPlan } from "./workout-menu.js";
import {
  blankSet,
  nextWorkoutSet,
  replaceSessionExercise,
  buildSessionWorkout,
  workoutTotals,
  emptyWorkout,
  planWeekdays,
  readWorkoutDraft,
  restSeconds,
  suggestedPlan,
  validWorkoutSet,
  workoutDraftKey,
  type SessionExercise,
  type WorkoutDraft,
} from "./workout-session.js";
import { WorkoutPanel } from "./WorkoutPanel.js";
import "./workout-menu.css";

type TrainingProps = {
  headers: HeadersInit;
  capabilities: ReadonlySet<string>;
  execute: Execute;
  date: string;
  timeZone: string;
  identityKey: string;
};

export function TrainingWorkspace({ showEditor, ...props }: TrainingProps & { showEditor: boolean }) {
  const { headers, capabilities } = props;
  const canRead = capabilities.has("health.records");
  const [plans, setPlans] = useState<MenuPlan[]>();
  const [loadError, setLoadError] = useState("");
  const [planVersion, setPlanVersion] = useState(0);
  function reloadPlans() {
    setPlans(undefined);
    setLoadError("");
    setPlanVersion((value) => value + 1);
  }
  const [version, setVersion] = useState(0);
  const refresh = () => setVersion((value) => value + 1);
  useEffect(() => {
    if (!canRead) return;
    const controller = new AbortController();
    void loadMenuPlans(fetch, headers, controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) setPlans(items);
      })
      .catch((error) => {
        if (!controller.signal.aborted) setLoadError(String(error));
      });
    return () => controller.abort();
  }, [headers, canRead, planVersion]);
  return (
    <>
      {canRead && (
        <WorkoutMenuPanel
          {...props}
          plans={plans ?? []}
          loaded={!!plans}
          loadError={loadError}
          reloadPlans={reloadPlans}
          onChanged={refresh}
        />
      )}
      {showEditor && capabilities.has("health.record_workout") && (
        <WorkoutPanel {...props} plans={plans ?? []} version={version} onChanged={refresh} />
      )}
    </>
  );
}

function WorkoutMenuPanel({
  headers,
  capabilities,
  execute,
  date,
  timeZone,
  onChanged,
  identityKey,
  plans,
  reloadPlans,
  loaded,
  loadError,
}: TrainingProps & {
  plans: MenuPlan[];
  reloadPlans: () => void;
  loaded: boolean;
  loadError: string;
  onChanged: () => void;
}) {
  const storageKey = workoutDraftKey(identityKey);
  const [draft, setDraft] = useState<WorkoutDraft>(() => {
    try {
      return (
        readWorkoutDraft(sessionStorage, storageKey) ??
        emptyWorkout(date, timeZone, workoutThemeForDate(homeWorkoutMenu, date))
      );
    } catch {
      return emptyWorkout(date, timeZone, workoutThemeForDate(homeWorkoutMenu, date));
    }
  });
  const [menu, setMenu] = useState<WorkoutMenu>(() => structuredClone(homeWorkoutMenu));
  const [tab, setTab] = useState("today"),
    [focus, setFocus] = useState<WorkoutFocus>(draft.focus),
    [difficulty, setDifficulty] = useState("all"),
    [equipment, setEquipment] = useState("all"),
    [query, setQuery] = useState("");
  const [name, setName] = useState("居家力量 · 自选动作"),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [pending, setPending] = useState(false);
  const [now, setNow] = useState(Date.now()),
    [restLength, setRestLength] = useState(60),
    [draftWarning, setDraftWarning] = useState("");
  const [activeExercise, setActiveExercise] = useState(0),
    [history, setHistory] = useState<{ exercise: WorkoutExercise; date: string; result: ExerciseHistory }>();
  const [preferred, setPreferred] = useState<string[]>([]);
  function plannedDraft(base: WorkoutDraft, m: typeof menu): WorkoutDraft {
    return {
      ...base,
      exercises: (m.preferred_exercises ?? []).flatMap((id) => {
        const exercise = m.exercises.find((e) => e.id === id);
        return exercise ? [{ exercise, sets: [blankSet()] }] : [];
      }),
    };
  }
  const currentExercise = draft.exercises[activeExercise]?.exercise;
  const previous =
    history && history.exercise === currentExercise && history.date === draft.date
      ? history.result
      : undefined;
  useEffect(() => {
    const controller = new AbortController();
    setHistory(undefined);
    if (draft.started && currentExercise) {
      const apply = (result: ExerciseHistory) => {
        if (!controller.signal.aborted) setHistory({ exercise: currentExercise, date: draft.date, result });
      };
      void previousExercise(headers, currentExercise, draft.date, controller.signal)
        .then((result) => {
          if (result) apply(result);
        })
        .catch(() => apply({ summary: "暂时无法读取上次表现", sets: [] }));
    }
    return () => controller.abort();
  }, [headers, identityKey, draft.started, draft.date, currentExercise]);
  const initialized = useRef(false),
    canWrite = capabilities.has("health.record_workout"),
    selected = plans.find((plan) => plan.id === draft.planId);
  useEffect(() => {
    if (!loaded || initialized.current) return;
    initialized.current = true;
    const plan =
      plans.find((item) => item.id === draft.planId) ??
      (draft.exercises.length ? undefined : suggestedPlan(plans, date));
    const nextMenu = menuForPlan(plan);
    setMenu(nextMenu);
    setName(plan?.title ?? "居家力量 · 自选动作");
    if (!draft.exercises.length) {
      const theme = workoutThemeForDate(nextMenu, date);
      setDraft(plannedDraft(emptyWorkout(date, timeZone, theme, plan?.id), nextMenu));
      setFocus(theme);
    }
  }, [loaded, plans, date, timeZone, draft.planId, draft.exercises.length]);
  useEffect(() => {
    try {
      if (draft.exercises.length) sessionStorage.setItem(storageKey, JSON.stringify(draft));
      else sessionStorage.removeItem(storageKey);
    } catch {
      setDraftWarning("当前浏览器无法保存草稿，请在离开前保存已完成训练。");
    }
  }, [draft, storageKey]);
  useEffect(() => {
    if (!draft.restUntil) return;
    setNow(Date.now());
    if (draft.restUntil <= Date.now()) return;
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= draft.restUntil) window.clearInterval(timer);
    }, 250);
    return () => window.clearInterval(timer);
  }, [draft.restUntil]);
  function selectPlan(id: string) {
    if (draft.exercises.length) {
      setError("当前组合已保留，请先完成或清空，再切换计划");
      setTab("today");
      return;
    }
    const plan = plans.find((item) => item.id === id),
      nextMenu = menuForPlan(plan),
      theme = workoutThemeForDate(nextMenu, date);
    setMenu(nextMenu);
    setPreferred([]);
    setDraft(plannedDraft(emptyWorkout(date, timeZone, theme, id), nextMenu));
    setFocus(theme);
    setName(plan?.title ?? "居家力量 · 自选动作");
    setError("");
    setMessage("");
  }
  function updateExercise(id: string, change: (row: SessionExercise) => SessionExercise) {
    setDraft((current) => ({
      ...current,
      exercises: current.exercises.map((row) => (row.exercise.id === id ? change(row) : row)),
    }));
  }
  function moveExercise(index: number, offset: number) {
    const exercises = [...draft.exercises];
    exercises.splice(index + offset, 0, ...exercises.splice(index, 1));
    setDraft({ ...draft, exercises });
    if (draft.started) setActiveExercise(index + offset);
  }
  function removeExercise(index: number) {
    const exercises = draft.exercises.filter((_, i) => i !== index);
    setDraft({ ...draft, exercises, started: draft.started && exercises.length > 0 });
    setActiveExercise(Math.max(0, Math.min(index, exercises.length - 1)));
  }
  const canSavePlan = loaded && !pending && (!draft.planId || !!selected) && !!name.trim();
  async function savePlan(nextMenu = menu) {
    setPending(true);
    setError("");
    setMessage("");
    try {
      const result = await execute(
        "health.set_plan",
        buildMenuPlan(nextMenu, name, selected),
        "workout:menu",
      );
      if (result.status !== "committed") throw new Error("保存结果尚未确认，请检查执行回执后重试");
      setDraft((current) => ({ ...current, planId: String(result.actual_values.health_plan_id) }));
      setMenu(nextMenu);
      setPreferred([]);
      setMessage("动作菜单已保存");
      reloadPlans();
      onChanged();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setPending(false);
    }
  }
  async function record() {
    setPending(true);
    setError("");
    setMessage("");
    try {
      const result = await execute("health.record_workout", buildSessionWorkout(draft), "workout:strength");
      if (result.status !== "committed") throw new Error("记录结果尚未确认，请检查执行回执后重试");
      setDraft(emptyWorkout(date, timeZone, draft.focus, draft.planId));
      setMessage("训练已保存，只记录了确认完成的组");
      onChanged();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setPending(false);
    }
  }
  function completeSet(row: SessionExercise, index: number) {
    const set = row.sets[index]!;
    if (!set.completed && !validWorkoutSet(set, row.exercise)) {
      setError(
        `请填写${row.exercise.name}的有效${row.exercise.unit === "reps" ? "次数" : "秒数"}；重量可留空`,
      );
      return;
    }
    setError("");
    setDraft((current) => ({
      ...current,
      restUntil: set.completed ? current.restUntil : Date.now() + restLength * 1000,
      exercises: current.exercises.map((item) =>
        item.exercise.id === row.exercise.id
          ? {
              ...item,
              sets: item.sets.map((value, i) =>
                i === index ? { ...value, completed: !value.completed } : value,
              ),
            }
          : item,
      ),
    }));
  }
  const visible = menu.exercises.filter(
    (item) =>
      (query.trim() ? item.name.includes(query.trim()) : item.focus === focus) &&
      (difficulty === "all" || item.difficulty === difficulty) &&
      (equipment === "all" || item.equipment === equipment),
  );
  const totals = workoutTotals(draft),
    completed = totals.sets,
    remaining = restSeconds(draft.restUntil, now);
  return (
    <section className="workout-menu editor-card" aria-label="自选训练动作菜单">
      <header className="training-hero">
        <div>
          <span className="eyebrow">{draft.started ? "训练进行中" : "今天练什么"}</span>
          <h2>
            {workoutFocusLabels[draft.focus]}
            <small>自选训练</small>
          </h2>
          <p>{selected?.title ?? (draft.planId ? "已保留原计划的训练草稿" : "自由训练 · 徒手 / 哑铃")}</p>
        </div>
        <div className="training-count">
          <strong>{completed}</strong>
          <span>已完成组数</span>
        </div>
      </header>
      <nav className="training-tabs" aria-label="训练导航">
        {[
          ["today", "今日训练"],
          ["library", "动作库"],
          ["plans", "我的计划"],
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-current={tab === key ? "page" : undefined}
            onClick={() => setTab(key!)}
          >
            {label}
          </button>
        ))}
      </nav>
      {loadError && (
        <p role="alert">
          {loadError}{" "}
          <button type="button" onClick={reloadPlans}>
            重新读取计划
          </button>
        </p>
      )}
      {error && (
        <p role="alert" className="inline-error">
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {draftWarning && <p role="status">{draftWarning}</p>}
      {draft.restUntil > 0 && (
        <aside className="training-rest" aria-label="组间休息">
          <div>
            <strong>{remaining ? `${remaining}s` : "休息结束"}</strong>
            <span>组间休息</span>
          </div>
          <div>
            {[30, 60, 90].map((seconds) => (
              <button
                type="button"
                className="secondary"
                disabled={pending}
                key={seconds}
                onClick={() => {
                  setRestLength(seconds);
                  setDraft((current) => ({ ...current, restUntil: Date.now() + seconds * 1000 }));
                }}
              >
                {seconds}s
              </button>
            ))}
            <button
              type="button"
              className="secondary"
              disabled={pending}
              onClick={() => setDraft((current) => ({ ...current, restUntil: 0 }))}
            >
              跳过
            </button>
          </div>
        </aside>
      )}
      {tab !== "today" && draft.exercises.length > 0 && (
        <div className="training-basket">
          <span>
            <b>{draft.exercises.length}</b> 个动作 · {completed} 组完成
          </span>
          <button type="button" onClick={() => setTab("today")}>
            查看今日训练 →
          </button>
        </div>
      )}
      {tab === "today" && (
        <section aria-label="今天的组合" className="training-today">
          <div className="panel-heading">
            <div>
              <h3>
                {draft.started ? "逐组记录" : "今日组合"} · {draft.exercises.length} 个动作
              </h3>
              <p>
                {draft.date} · {draft.timeZone}
              </p>
            </div>
            <button type="button" className="secondary" disabled={pending} onClick={() => setTab("library")}>
              ＋ 添加动作
            </button>
          </div>
          {!draft.exercises.length ? (
            <div className="training-empty">
              <span aria-hidden="true">＋</span>
              <h3>先挑几个今天想练的动作</h3>
              <p>动作库是备选菜单，不是待完成清单。选好后再开始，按组记录。</p>
              <button type="button" onClick={() => setTab("library")}>
                去选动作
              </button>
              <button type="button" className="secondary" onClick={() => setTab("plans")}>
                选择训练计划
              </button>
            </div>
          ) : (
            <>
              {!draft.started && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    setActiveExercise(0);
                    setDraft((current) => ({ ...current, started: true }));
                  }}
                >
                  开始训练 · {draft.exercises.length} 个动作
                </button>
              )}
              {draft.started && (
                <nav className="training-exercise-nav" aria-label="当前训练动作">
                  {draft.exercises.map((row, index) => (
                    <button
                      type="button"
                      key={row.exercise.id}
                      aria-pressed={activeExercise === index}
                      onClick={() => setActiveExercise(index)}
                    >
                      {index + 1}. {row.exercise.name}
                    </button>
                  ))}
                </nav>
              )}
              {draft.exercises.map((row, index) =>
                draft.started && index !== activeExercise ? null : (
                  <article
                    className="training-exercise"
                    key={row.exercise.id}
                    aria-label={`${row.exercise.name}训练`}
                  >
                    <div className="panel-heading">
                      <div>
                        <small>
                          动作 {String(index + 1).padStart(2, "0")} ·{" "}
                          {row.exercise.equipment === "dumbbell" ? "哑铃" : "徒手"}
                        </small>
                        <h3>{row.exercise.name}</h3>
                      </div>
                      <span className="training-badge">
                        {row.sets.filter((set) => set.completed).length} 组完成
                      </span>
                    </div>
                    <details>
                      <summary>动作说明 / 教学</summary>
                      <p>{row.exercise.guidance}</p>
                      <p className="menu-caution">{row.exercise.caution}</p>
                      <a href={row.exercise.source_url} target="_blank" rel="noreferrer">
                        打开教学参考
                      </a>
                    </details>
                    {draft.started && (
                      <>
                        {previous && (
                          <div>
                            <p>最近同动作 · {previous.summary}</p>
                            {previous.sets.length > 0 &&
                              row.sets.length === 1 &&
                              !row.sets[0]?.completed &&
                              row.sets[0]?.value === "" &&
                              row.sets[0]?.load === "" && (
                                <button
                                  type="button"
                                  className="secondary"
                                  disabled={pending}
                                  onClick={() =>
                                    updateExercise(row.exercise.id, (item) => ({
                                      ...item,
                                      sets: previous.sets,
                                    }))
                                  }
                                >
                                  沿用上次 {previous.sets.length} 组
                                </button>
                              )}
                          </div>
                        )}
                        <div className="training-set-labels">
                          <span>组</span>
                          <span>{row.exercise.unit === "reps" ? "次数" : "秒数"}</span>
                          {row.exercise.equipment === "dumbbell" && <span>kg / 只</span>}
                          <span>完成</span>
                        </div>
                        {row.sets.map((set, setIndex) => (
                          <div
                            className={`training-set ${set.completed ? "is-complete" : ""}`}
                            key={setIndex}
                          >
                            <b>{setIndex + 1}</b>
                            <label className="sr-only" htmlFor={`${row.exercise.id}-set-${setIndex}`}>
                              {row.exercise.name}第{setIndex + 1}组
                              {row.exercise.unit === "reps" ? "次数" : "秒数"}
                            </label>
                            <input
                              id={`${row.exercise.id}-set-${setIndex}`}
                              disabled={pending || set.completed}
                              inputMode="numeric"
                              placeholder={row.exercise.unit === "reps" ? "次数" : "秒数"}
                              value={set.value}
                              onChange={(event) =>
                                updateExercise(row.exercise.id, (item) => ({
                                  ...item,
                                  sets: item.sets.map((value, i) =>
                                    i === setIndex
                                      ? { ...value, value: event.target.value, completed: false }
                                      : value,
                                  ),
                                }))
                              }
                            />
                            {row.exercise.equipment === "dumbbell" && (
                              <input
                                aria-label={`${row.exercise.name}第${setIndex + 1}组每只哑铃公斤`}
                                disabled={pending || set.completed}
                                inputMode="decimal"
                                placeholder="选填"
                                value={set.load}
                                onChange={(event) =>
                                  updateExercise(row.exercise.id, (item) => ({
                                    ...item,
                                    sets: item.sets.map((value, i) =>
                                      i === setIndex
                                        ? { ...value, load: event.target.value, completed: false }
                                        : value,
                                    ),
                                  }))
                                }
                              />
                            )}
                            <button
                              type="button"
                              aria-label={`${row.exercise.name}第${setIndex + 1}组${set.completed ? "撤销完成" : "完成"}`}
                              aria-pressed={set.completed}
                              disabled={pending}
                              onClick={() => completeSet(row, setIndex)}
                            >
                              {set.completed ? "✓" : "完成"}
                            </button>
                          </div>
                        ))}
                        <button
                          type="button"
                          className="secondary training-add-set"
                          disabled={pending || row.sets.length >= 30}
                          onClick={() =>
                            updateExercise(row.exercise.id, (item) => ({
                              ...item,
                              sets: [...item.sets, nextWorkoutSet(item)],
                            }))
                          }
                        >
                          ＋ 加一组
                        </button>
                      </>
                    )}
                    {draft.started && (
                      <label>
                        换动作
                        <select
                          value=""
                          disabled={pending}
                          onChange={(event) => {
                            const replacement = menu.exercises.find((item) => item.id === event.target.value);
                            if (!replacement) return;
                            try {
                              const next = replaceSessionExercise(draft, row.exercise.id, replacement);
                              setPreferred([
                                ...new Set(
                                  (preferred.length
                                    ? preferred
                                    : draft.exercises.map((x) => x.exercise.id)
                                  ).map((id) => (id === row.exercise.id ? replacement.id : id)),
                                ),
                              ]);
                              setDraft(next);
                              setActiveExercise(
                                next.exercises.findIndex((item) => item.exercise.id === replacement.id),
                              );
                              setError("");
                            } catch (error) {
                              setError(error instanceof Error ? error.message : "换动作失败");
                            }
                          }}
                        >
                          <option value="">选择替代动作</option>
                          {menu.exercises
                            .filter((item) => item.id !== row.exercise.id)
                            .map((item) => (
                              <option key={item.id} value={item.id}>
                                {item.name}
                              </option>
                            ))}
                        </select>
                      </label>
                    )}
                    <div className="training-row-actions">
                      <button
                        type="button"
                        className="secondary"
                        disabled={pending || index === 0}
                        onClick={() => moveExercise(index, -1)}
                      >
                        上移
                      </button>
                      <button
                        type="button"
                        className="secondary"
                        disabled={pending || index === draft.exercises.length - 1}
                        onClick={() => moveExercise(index, 1)}
                      >
                        下移
                      </button>
                      <button
                        type="button"
                        className="secondary"
                        disabled={pending || row.sets.some((set) => set.completed)}
                        onClick={() => removeExercise(index)}
                      >
                        移除
                      </button>
                    </div>
                  </article>
                ),
              )}
              {draft.started && (
                <>
                  <p className="menu-tip">
                    重量按每只哑铃填写，单侧动作按每侧次数记录。点过“完成”的组才会保存。
                  </p>
                  <div className="training-summary" role="status" aria-label="本次训练汇总">
                    <strong>
                      已确认 {totals.exercises} 个动作 · {completed} 组
                      {totals.reps > 0 ? ` · ${totals.reps} 次` : ""}
                      {totals.seconds > 0 ? ` · ${totals.seconds} 秒` : ""}
                    </strong>
                    {totals.unconfirmed > 0 && (
                      <small>另有 {totals.unconfirmed} 组已填写但未确认，保存时将跳过。</small>
                    )}
                  </div>
                  {canWrite && (
                    <button type="button" disabled={pending || !completed} onClick={() => void record()}>
                      结束并保存 · {completed} 组
                    </button>
                  )}
                </>
              )}
              <button
                type="button"
                className="secondary"
                disabled={pending || completed > 0}
                onClick={() => {
                  setDraft(emptyWorkout(date, timeZone, draft.focus, draft.planId));
                  setError("");
                }}
              >
                清空未完成的组合
              </button>
            </>
          )}
        </section>
      )}
      {preferred.length > 0 && capabilities.has("health.set_plan") && (
        <button
          type="button"
          disabled={!canSavePlan}
          onClick={() => void savePlan({ ...menu, preferred_exercises: preferred })}
        >
          以后也这样练
        </button>
      )}
      {tab === "library" && (
        <section aria-label="动作库">
          <div className="panel-heading">
            <h3>动作库</h3>
            <span>{menu.exercises.length} 个备选</span>
          </div>
          <label>
            搜索动作
            <input
              type="search"
              placeholder="卧推、飞鸟、平板…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <div className="menu-focus" role="group" aria-label="身体部位">
            {menu.priorities.map((key) => (
              <button
                type="button"
                key={key}
                className={focus === key ? "" : "secondary"}
                aria-pressed={focus === key}
                onClick={() => setFocus(key)}
              >
                {workoutFocusLabels[key]}
              </button>
            ))}
          </div>
          <div className="menu-filters">
            <label>
              器械
              <select
                aria-label="器械"
                value={equipment}
                onChange={(event) => setEquipment(event.target.value)}
              >
                <option value="all">徒手和哑铃</option>
                <option value="bodyweight">徒手</option>
                <option value="dumbbell">哑铃</option>
              </select>
            </label>
            <label>
              难度
              <select
                aria-label="难度"
                value={difficulty}
                onChange={(event) => setDifficulty(event.target.value)}
              >
                <option value="all">全部难度</option>
                {Object.entries(workoutDifficultyLabels).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="menu-exercises">
            {visible.map((exercise) => {
              const chosen = draft.exercises.some((row) => row.exercise.id === exercise.id);
              return (
                <article key={exercise.id}>
                  <div className="panel-heading">
                    <div>
                      <small>
                        {workoutFocusLabels[exercise.focus]} ·{" "}
                        {exercise.equipment === "bodyweight" ? "徒手" : "哑铃"}
                      </small>
                      <h3>{exercise.name}</h3>
                    </div>
                    <span className="training-badge">{workoutDifficultyLabels[exercise.difficulty]}</span>
                  </div>
                  <details>
                    <summary>动作说明 / 教学</summary>
                    <p>{exercise.guidance}</p>
                    <p className="menu-caution">{exercise.caution}</p>
                    <a href={exercise.source_url} target="_blank" rel="noreferrer">
                      打开教学参考
                    </a>
                  </details>
                  <button
                    type="button"
                    className="secondary"
                    disabled={pending || chosen || draft.exercises.length >= 30}
                    onClick={() =>
                      setDraft((current) => ({
                        ...current,
                        exercises: [...current.exercises, { exercise, sets: [blankSet()] }],
                      }))
                    }
                  >
                    {chosen ? "✓ 已加入" : "＋ 加入训练"}
                  </button>
                </article>
              );
            })}
          </div>
          {!visible.length && <p>暂无匹配动作，试试其他筛选。</p>}
        </section>
      )}
      {tab === "plans" && (
        <section aria-label="我的计划">
          <h3>我的计划</h3>
          {!loaded && !loadError && <p role="status">正在读取你的计划…</p>}
          {loaded && !plans.length && <p>还没有已保存的计划，可以先自由训练。</p>}
          <div className="training-plans">
            {plans.map((plan) => (
              <article key={plan.id}>
                <span className="eyebrow">{plan.id === draft.planId ? "当前计划" : "训练计划"}</span>
                <h3>{plan.title}</h3>
                <p>
                  {planWeekdays(plan)
                    .map((day) => `周${"一二三四五六日"[day - 1]}`)
                    .join(" · ") || "自选安排"}
                </p>
                <button
                  type="button"
                  className="secondary"
                  disabled={pending}
                  onClick={() => {
                    selectPlan(plan.id);
                    if (!draft.exercises.length) setTab("library");
                  }}
                >
                  使用这个计划
                </button>
              </article>
            ))}
          </div>
          <button type="button" className="secondary" disabled={pending} onClick={() => selectPlan("")}>
            自由训练 / 新建菜单
          </button>
          <label>
            训练主题
            <select
              aria-label="训练主题"
              disabled={pending || draft.started}
              value={draft.focus}
              onChange={(event) => {
                const value = event.target.value as WorkoutFocus;
                setDraft((current) => ({ ...current, focus: value }));
                setFocus(value);
              }}
            >
              {menu.priorities.map((key) => (
                <option key={key} value={key}>
                  {workoutFocusLabels[key]}
                </option>
              ))}
            </select>
          </label>
          <details>
            <summary>编辑当前菜单与每周主题</summary>
            <p>{menu.priorities.map((key) => workoutFocusLabels[key]).join(" ＞ ")}</p>
            <label>
              菜单名称
              <input
                disabled={pending}
                value={name}
                maxLength={200}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            {menu.days.map((day, index) => (
              <label key={day.weekday}>
                周{"一二三四五六日"[day.weekday - 1]}主题
                <select
                  disabled={pending}
                  value={day.focus}
                  onChange={(event) => {
                    const value = event.target.value as WorkoutFocus;
                    setMenu({
                      ...menu,
                      days: menu.days.map((item, i) =>
                        i === index
                          ? {
                              ...item,
                              focus: value,
                              secondary: item.secondary.filter((key) => key !== value),
                            }
                          : item,
                      ),
                    });
                  }}
                >
                  {menu.priorities.map((key) => (
                    <option key={key} value={key}>
                      {workoutFocusLabels[key]}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            {capabilities.has("health.set_plan") && (
              <button type="button" disabled={!canSavePlan} onClick={() => void savePlan()}>
                {draft.planId ? "保存菜单设置" : "保存为新计划"}
              </button>
            )}
          </details>
        </section>
      )}
      <p className="menu-tip">
        不必做完动作库。动作引起或加重疼痛时停止，后腰不适优先有支撑的版本。教学链接需联网。
      </p>
      {draft.started &&
        tab === "today" &&
        (() => {
          const row = draft.exercises[activeExercise],
            index = row?.sets.findIndex((set) => !set.completed) ?? -1;
          return row && index >= 0 ? (
            <div className="training-next-set">
              <button type="button" disabled={pending} onClick={() => completeSet(row, index)}>
                完成第 {index + 1} 组
              </button>
            </div>
          ) : null;
        })()}
    </section>
  );
}
