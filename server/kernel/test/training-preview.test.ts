import assert from "node:assert/strict";
import test from "node:test";
import { homeWorkoutMenu } from "@shadow/contracts";
import { trainingPreview } from "../src/training-preview.js";

test("preview wraps Sunday to Monday, preserving all next plans without carrying over session credit", () => {
  const menu = { ...homeWorkoutMenu, days: [{ weekday: 1, focus: "legs", secondary: [] }] };
  const plan = { id: "a", title: "下肢", days: [1, 4], menu, recorded: true };
  const plans = [plan, { ...plan, id: "b", title: "伸展", menu: null }, { ...plan, id: "c", days: [2] }];
  const preview = trainingPreview(plans, "2026-12-20", 1);
  assert.equal(preview.days_ahead, 1);
  assert.deepEqual(preview.plans, [
    { id: "a", title: "下肢", theme: "腿", recorded: false },
    { id: "b", title: "伸展", theme: null, recorded: false },
  ]);
  const thursday = trainingPreview([plan], "2026-12-24", 1);
  assert.equal(thursday.days_ahead, 0);
  assert.equal(thursday.plans[0]?.theme, null);
  assert.equal(thursday.plans[0]?.recorded, true);
  assert.equal(trainingPreview([], "2026-12-24", 0).days_ahead, null);
});
