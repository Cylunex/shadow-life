import assert from "node:assert/strict";
import test from "node:test";
import {
  defaultTakeoutRule,
  setTakeoutReminderSchema,
  takeoutContextSchema,
  capabilityRegistry,
} from "@shadow/contracts";
import { pgOnly, reviewFixture, mealInput } from "./review-fixture.js";

const rule = { ...defaultTakeoutRule, enabled: true };
const update = { expected_revision: 0, rule };
test("takeout settings constrain dates, platforms and local evening bounds", () => {
  assert.equal(
    capabilityRegistry["life.set_takeout_reminder"].resolveEffects(update).includes("library.item.write"),
    true,
  );
  for (const bad of [
    { start_minute: 500 },
    { end_minute: 1440 },
    { end_minute: 361 },
    { end_minute: 1199 },
    { end_minute: 1200 },
    { platforms: [] },
    { platforms: ["other"] },
    { platforms: ["taobao", "taobao"] },
    { weekdays: [0] },
    { rest_dates: ["2026-02-31"] },
    { work_dates: ["2026-02-01"], rest_dates: ["2026-02-01"] },
    { screen: true },
  ]) {
    assert(!setTakeoutReminderSchema.safeParse({ ...update, rule: { ...rule, ...bad } }).success);
  }
  assert(setTakeoutReminderSchema.safeParse(update).success);
  for (const end_minute of [0, 360, 1290, 1439]) {
    assert(
      setTakeoutReminderSchema.safeParse({
        ...update,
        rule: { ...rule, start_minute: 1110, end_minute },
      }).success,
    );
  }
});

test("takeout settings are versioned independently, with fresh scoped dinner evidence", pgOnly, async (t) => {
  const f = await reviewFixture(t);
  const read = async (c = f.context, date = mealInput.occurred_on) =>
    takeoutContextSchema.parse(
      await f.queries.captureCompletion(c, "life.capture_takeout", { date, time_zone: mealInput.time_zone }),
    );
  assert.deepEqual((await read()).rule, defaultTakeoutRule);
  const cmd = f.command("life.set_takeout_reminder", update);
  const first = await f.executor.execute(f.context, cmd);
  assert.equal(first.actual_values.revision, 1);
  await f.executor.execute(f.context, cmd);
  await assert.rejects(f.run("life.set_takeout_reminder", update));
  await f.run("life.set_capture_policy", { expected_revision: 0, process_recordings: false });
  assert.deepEqual((await read()).rule, rule);
  assert.equal((await read()).revision, 1);
  await f.run("life.record_meal", mealInput);
  assert.equal((await read()).dinner_recorded, false);
  const dinner = await f.run("life.record_meal", { ...mealInput, meal_type: "dinner" });
  assert.equal((await read()).dinner_recorded, true);
  assert.equal((await read(f.context, "2026-09-11")).dinner_recorded, false);
  const limited = { ...f.context, effects: new Set(["library.item.read" as const]) };
  assert.equal((await read(limited)).dinner_recorded, null);
  await assert.rejects(read({ ...f.context, effects: new Set() }));
  await assert.rejects(f.run("life.set_takeout_reminder", { ...update, expected_revision: 1 }, limited));
  const other = await read({ ...f.context, subjectId: "different_subject" });
  assert.equal(other.revision, 0);
  assert.equal(other.dinner_recorded, false);
  await f.pool.query("update meals set state='voided' where id=$1", [dinner.actual_values.meal_id]);
  assert.equal((await read()).dinner_recorded, false);
  const evening = { ...rule, start_minute: 1110, end_minute: 1290 };
  await f.run("life.set_takeout_reminder", { expected_revision: 1, rule: evening });
  assert.deepEqual((await read()).rule, evening);
  await f.run("life.set_takeout_reminder", { expected_revision: 2, rule: defaultTakeoutRule });
  assert.equal((await read()).rule.enabled, false);
});
