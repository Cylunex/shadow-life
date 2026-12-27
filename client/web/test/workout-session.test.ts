import {
  workoutTotals,
  blankSet,
  replaceSessionExercise,
  buildSessionWorkout,
  completedSetCount,
  emptyWorkout,
  readWorkoutDraft,
  restSeconds,
  validWorkoutSet,
  workoutDraftKey,
  type WorkoutDraft,
} from "../src/workout-session.js";
import assert from "node:assert/strict";
import test from "node:test";
import { homeWorkoutMenu, strengthSessionSchema } from "@shadow/contracts";
const press = homeWorkoutMenu.exercises.find((item) => item.id === "floor_press")!;
const timed = homeWorkoutMenu.exercises.find((item) => item.unit === "seconds")!;
const draft = (): WorkoutDraft => ({
  ...emptyWorkout("2026-10-18", "Asia/Shanghai", "chest", "health_plan_test"),
  exercises: [{ exercise: press, sets: [blankSet()] }],
});
function actualSession({ detail }: ReturnType<typeof buildSessionWorkout>) {
  assert.ok(detail && typeof detail === "object" && !Array.isArray(detail));
  return strengthSessionSchema.parse(detail.strength_session);
}
test("only explicitly completed sets become facts; load is per set", () => {
  const input = draft();
  input.exercises[0]!.sets = [
    { value: "10", load: "4.5", completed: true },
    { value: "8", load: "5", completed: true },
    { value: "12", load: "9.5", completed: false },
  ];
  const result = buildSessionWorkout(input),
    session = actualSession(result);
  assert.deepEqual(session.exercises[0]!.sets, [
    { reps: 10, load_kg: "4.5" },
    { reps: 8, load_kg: "5" },
  ]);
  assert.equal(result.occurred_on, "2026-10-18");
  assert.equal(result.plan_id, "health_plan_test");
  assert.equal(result.duration_minutes, undefined);
  assert.equal(result.calories_kcal, undefined);
  input.exercises[0]!.sets.forEach((set) => (set.completed = false));
  assert.equal(completedSetCount(input), 0);
  assert.throws(() => buildSessionWorkout(input));
});
test("selection alone adds neither a set nor an empty exercise", () => {
  const input = draft();
  input.exercises.push({ exercise: timed, sets: [{ value: "20", load: "", completed: true }] });
  const session = actualSession(buildSessionWorkout(input));
  assert.deepEqual(session.exercises, [{ exercise: timed, sets: [{ seconds: 20 }] }]);
  input.exercises[0]!.sets = [{ value: "-1", load: "", completed: true }];
  assert.throws(() => buildSessionWorkout(input), /请检查/);
});
test("timed and bodyweight sets retain their units without invented load", () => {
  const input = {
    ...emptyWorkout("2026-10-18", "Asia/Shanghai"),
    exercises: [{ exercise: timed, sets: [{ value: "20", load: "", completed: true }] }],
  };
  assert.deepEqual(actualSession(buildSessionWorkout(input)).exercises[0]!.sets, [{ seconds: 20 }]);
  assert.equal(validWorkoutSet({ value: "1e2", load: "", completed: false }, press), false);
  assert.equal(validWorkoutSet({ value: "-1", load: "", completed: false }, press), false);
  assert.equal(validWorkoutSet({ value: "10", load: "-2", completed: false }, press), false);
});
test("draft reload preserves original date, completed flags, timer and account isolation", () => {
  const input = draft();
  input.started = true;
  input.restUntil = 100_000;
  input.exercises[0]!.sets = [{ value: "10", load: "", completed: true }];
  const key = workoutDraftKey("account-a"),
    storage = { getItem: (requested: string) => (requested === key ? JSON.stringify(input) : null) };
  assert.deepEqual(readWorkoutDraft(storage, key), input);
  assert.equal(readWorkoutDraft(storage, workoutDraftKey("account-b")), null);
  assert.equal(restSeconds(100_000, 99_001), 1);
  assert.equal(restSeconds(100_000, 160_000), 0);
});
test("corrupt or ambiguous persisted drafts cannot replay as actual exercise", () => {
  const storage = (input: unknown) => ({ getItem: () => JSON.stringify(input) });
  assert.equal(readWorkoutDraft(storage({ ...draft(), timeZone: "not-a-zone" }), "test"), null);
  assert.equal(readWorkoutDraft(storage({ ...draft(), timeZone: undefined }), "test"), null);
  assert.equal(readWorkoutDraft(storage({ ...draft(), date: "2026-02-29" }), "test"), null);
  assert.equal(readWorkoutDraft(storage({ ...draft(), focus: "constructor" }), "test"), null);
  const input = draft();
  input.exercises.push(input.exercises[0]!);
  assert.equal(readWorkoutDraft(storage(input), "test"), null);
  assert.equal(
    readWorkoutDraft(
      storage({
        ...draft(),
        exercises: [{ exercise: press, sets: [{ value: "", load: "", completed: true }] }],
      }),
      "test",
    ),
    null,
  );
});

test("replacement retains performed sets and resets the remaining inputs for the new unit", () => {
  const input = draft();
  input.started = true;
  input.restUntil = 1666;
  input.exercises[0]!.sets = [
    { value: "10", load: "4.5", completed: true },
    { value: "8", load: "4", completed: false },
  ];
  const next = replaceSessionExercise(input, press.id, timed);
  assert.equal(next.restUntil, 1666);
  assert.deepEqual(next.exercises[0]!.sets, [input.exercises[0]!.sets[0]]);
  assert.deepEqual(next.exercises[1]!.sets, [blankSet()]);
  const back = replaceSessionExercise(next, timed.id, press);
  assert.equal(back.exercises.length, 1);
  assert.deepEqual(back.exercises[0]!.sets, [input.exercises[0]!.sets[0], blankSet()]);
});

test("session feedback counts only confirmed movements, keeps seconds apart, and flags entered sets", () => {
  const input = draft();
  input.exercises[0]!.sets = [
    { value: "10", load: "4.5", completed: true },
    { value: "9", load: "", completed: false },
  ];
  input.exercises.push({ exercise: timed, sets: [{ value: "45", load: "", completed: true }, blankSet()] });
  assert.deepEqual(workoutTotals(input), { exercises: 2, sets: 2, reps: 10, seconds: 45, unconfirmed: 1 });
  input.exercises[0]!.sets[0]!.completed = false;
  assert.deepEqual(workoutTotals(input), { exercises: 1, sets: 1, reps: 0, seconds: 45, unconfirmed: 2 });
});
