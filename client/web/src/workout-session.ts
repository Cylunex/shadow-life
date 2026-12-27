import {
  ianaTimeZone,
  localDate,
  recordWorkoutInputSchema,
  workoutExerciseSchema,
  workoutFocusSchema,
  type WorkoutExercise,
  type WorkoutFocus,
} from "@shadow/contracts";
import type { MenuPlan } from "./workout-menu.js";

export type WorkoutSetDraft = { value: string; load: string; completed: boolean };
export type SessionExercise = { exercise: WorkoutExercise; sets: WorkoutSetDraft[] };
export type WorkoutDraft = {
  version: 1;
  date: string;
  timeZone: string;
  focus: WorkoutFocus;
  planId: string;
  started: boolean;
  exercises: SessionExercise[];
  restUntil: number;
};
export const blankSet = (load = ""): WorkoutSetDraft => ({ value: "", load, completed: false });
export function nextWorkoutSet(row: SessionExercise): WorkoutSetDraft {
  const last = row.sets.at(-1);
  return last?.completed && validWorkoutSet(last, row.exercise)
    ? { ...last, completed: false }
    : blankSet(last?.load);
}
export const emptyWorkout = (
  date: string,
  timeZone: string,
  focus: WorkoutFocus = "chest",
  planId = "",
): WorkoutDraft => ({
  version: 1,
  date,
  timeZone,
  focus,
  planId,
  started: false,
  exercises: [],
  restUntil: 0,
});
export function validWorkoutSet(set: WorkoutSetDraft, exercise: WorkoutExercise): boolean {
  return (
    /^\d+$/u.test(set.value) &&
    Number(set.value) > 0 &&
    Number(set.value) <= (exercise.unit === "reps" ? 1000 : 7200) &&
    (exercise.equipment !== "dumbbell" ||
      !set.load.trim() ||
      /^(?:0|[1-9]\d{0,2})(?:\.\d{1,3})?$/u.test(set.load.trim()))
  );
}
export function workoutTotals(draft: WorkoutDraft) {
  let exercises = 0,
    sets = 0,
    reps = 0,
    seconds = 0,
    unconfirmed = 0;
  for (const row of draft.exercises) {
    let used = false;
    for (const set of row.sets) {
      if (!set.completed || !validWorkoutSet(set, row.exercise)) {
        if (set.value.trim()) unconfirmed++;
        continue;
      }
      used = true;
      sets++;
      if (row.exercise.unit === "reps") reps += Number(set.value);
      else seconds += Number(set.value);
    }
    if (used) exercises++;
  }
  return { exercises, sets, reps, seconds, unconfirmed };
}
export function completedSetCount(draft: WorkoutDraft): number {
  return draft.exercises.reduce((sum, row) => sum + row.sets.filter((set) => set.completed).length, 0);
}
export function replaceSessionExercise(
  draft: WorkoutDraft,
  sourceId: string,
  replacement: WorkoutExercise,
): WorkoutDraft {
  const source = draft.exercises.find((row) => row.exercise.id === sourceId);
  if (!source || !draft.started || replacement.id === sourceId) throw new Error("请选择其他动作");
  const completed = source.sets.filter((set) => set.completed);
  const blanks = Array.from({ length: Math.max(1, source.sets.length - completed.length) }, () => blankSet());
  const target = draft.exercises.find((row) => row.exercise.id === replacement.id);
  if ((target?.sets.length ?? 0) + blanks.length > 30) throw new Error("替代动作已达到组数上限");
  if (completed.length && !target && draft.exercises.length === 30) throw new Error("本次训练已达到动作上限");
  const exercises = draft.exercises.flatMap((row) => {
    if (row === target) return [{ ...row, sets: [...row.sets, ...blanks] }];
    if (row !== source) return [row];
    const retained = completed.length ? [{ ...row, sets: completed }] : [];
    return target ? retained : [...retained, { exercise: replacement, sets: blanks }];
  });
  return { ...draft, exercises };
}
export function buildSessionWorkout(draft: WorkoutDraft) {
  const exercises = draft.exercises.flatMap((row) => {
    const sets = row.sets
      .filter((set) => set.completed)
      .map((set) => {
        if (!validWorkoutSet(set, row.exercise))
          throw new Error(`请检查${row.exercise.name}的实际次数或重量`);
        return {
          [row.exercise.unit]: Number(set.value),
          ...(row.exercise.equipment === "dumbbell" && set.load.trim() ? { load_kg: set.load.trim() } : {}),
        };
      });
    return sets.length ? [{ exercise: row.exercise, sets }] : [];
  });
  return recordWorkoutInputSchema.parse({
    occurred_on: draft.date,
    time_zone: draft.timeZone,
    session_type: "strength_training",
    ...(draft.planId ? { plan_id: draft.planId } : {}),
    detail: { strength_session: { version: 1, focus: draft.focus, exercises } },
  });
}
export function planWeekdays(plan: MenuPlan): number[] {
  const schedule = plan.workout_plan.schedule as { days?: unknown } | null;
  return Array.isArray(schedule?.days)
    ? [
        ...new Set(
          schedule.days.filter((day): day is number => Number.isInteger(day) && day >= 1 && day <= 7),
        ),
      ]
    : [];
}
export function suggestedPlan(plans: MenuPlan[], date: string): MenuPlan | undefined {
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay() || 7;
  return plans.find((plan) => planWeekdays(plan).includes(weekday)) ?? plans[0];
}
export function restSeconds(deadline: number, now: number): number {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}
export function workoutDraftKey(identityKey: string): string {
  return `life:training-session:v1:${identityKey}`;
}
export function readWorkoutDraft(storage: Pick<Storage, "getItem">, key: string): WorkoutDraft | null {
  try {
    const raw = storage.getItem(key);
    if (!raw || raw.length > 250_000) return null;
    const draft = JSON.parse(raw) as WorkoutDraft;
    if (
      draft.version !== 1 ||
      typeof draft.planId !== "string" ||
      typeof draft.started !== "boolean" ||
      !Number.isFinite(draft.restUntil) ||
      !Array.isArray(draft.exercises) ||
      draft.exercises.length > 30
    )
      return null;
    localDate.parse(draft.date);
    ianaTimeZone.parse(draft.timeZone);
    workoutFocusSchema.parse(draft.focus);
    const ids = new Set<string>();
    for (const row of draft.exercises) {
      row.exercise = workoutExerciseSchema.parse(row.exercise);
      if (ids.has(row.exercise.id) || !Array.isArray(row.sets) || row.sets.length < 1 || row.sets.length > 30)
        return null;
      ids.add(row.exercise.id);
      if (
        row.sets.some(
          (set) =>
            typeof set.value !== "string" ||
            typeof set.load !== "string" ||
            typeof set.completed !== "boolean" ||
            (set.completed && !validWorkoutSet(set, row.exercise)),
        )
      )
        return null;
    }
    return draft;
  } catch {
    return null;
  }
}
