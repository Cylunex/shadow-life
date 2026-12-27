import assert from "node:assert/strict";
import test from "node:test";
import { mealInput, pgOnly, reviewFixture } from "./review-fixture.js";

test("day and memories page the same authorized facts by local date", pgOnly, async (t) => {
  const f = await reviewFixture(t);
  for (let index = 0; index < 3; index++)
    await f.run("life.record_meal", { ...mealInput, note: `合成餐次 ${index}`, occurred_on: "2025-09-10" });
  const item = await f.run("life.save_owned_item", {
    name: "相机",
    ownership_state: "owned",
    started_on: "2025-09-10",
    documents: [],
  });
  const first = await f.queries.lifeDay(f.context, {
    date: "2025-09-10",
    time_zone: "Asia/Shanghai",
    limit: 2,
  });
  assert.equal(first.total, 4);
  assert.equal(first.items.length, 2);
  assert.ok(first.next_cursor);
  const second = await f.queries.lifeDay(f.context, {
    date: "2025-09-10",
    time_zone: "Asia/Shanghai",
    limit: 2,
    cursor: first.next_cursor,
  });
  assert.equal(second.items.length, 2);
  assert.deepEqual(new Set([...first.items, ...second.items].map((value) => value.id)).size, 4);
  assert.equal(
    [...first.items, ...second.items].some((value) => value.id === item.actual_values.owned_item_id),
    true,
  );
  const cropped = await f.queries.lifeDay(
    { ...f.context, effects: new Set(["life.meal.read"]) },
    { date: "2025-09-10", time_zone: "Asia/Shanghai", limit: 10 },
  );
  assert.equal(cropped.total, 3);
  assert.equal(
    cropped.items.every((value) => value.domain === "meals"),
    true,
  );
  const memories = await f.queries.lifeMemories(f.context, {
    date: "2026-09-10",
    time_zone: "Asia/Shanghai",
  });
  assert.equal(memories.items.length, 4);
  assert.equal(
    memories.items.every((value) => value.years_ago === 1),
    true,
  );
  const empty = await f.queries.lifeMemories(f.context, { date: "2026-09-11", time_zone: "Asia/Shanghai" });
  assert.deepEqual(empty.items, []);
  const linkedMeal = await f.run("life.record_meal", {
    ...mealInput,
    occurred_on: "2025-09-12",
    payment: { amount: "20.00", currency: "CNY", occurred_on: "2025-09-12", time_zone: "Asia/Shanghai" },
  });
  const linked = await f.queries.lifeDay(f.context, {
    date: "2025-09-12",
    time_zone: "Asia/Shanghai",
    limit: 10,
  });
  const mealRow = linked.items.find((value) => value.id === linkedMeal.actual_values.meal_id);
  assert.equal(mealRow?.related[0]?.domain, "money");
  assert.equal(
    linked.items.find((value) => value.id === mealRow?.related[0]?.id)?.related[0]?.id,
    linkedMeal.actual_values.meal_id,
  );
  const hiddenMoney = await f.queries.lifeDay(
    { ...f.context, effects: new Set(["life.meal.read"]) },
    { date: "2025-09-12", time_zone: "Asia/Shanghai", limit: 10 },
  );
  assert.equal(hiddenMoney.items[0]?.related.length, 0);
  const timed = await f.run("life.record_meal", {
    ...mealInput,
    occurred_on: "2025-09-11",
    occurred_at: "2025-09-10T23:30:00Z",
  });
  const inUtc = await f.queries.lifeDay(f.context, { date: "2025-09-10", time_zone: "UTC", limit: 20 });
  const inShanghai = await f.queries.lifeDay(f.context, {
    date: "2025-09-11",
    time_zone: "Asia/Shanghai",
    limit: 20,
  });
  assert.equal(
    inUtc.items.some((value) => value.id === timed.actual_values.meal_id),
    true,
  );
  assert.equal(
    inShanghai.items.some((value) => value.id === timed.actual_values.meal_id),
    true,
  );
  await assert.rejects(
    () =>
      f.queries.lifeDay(f.context, {
        date: "2025-09-10",
        time_zone: "Asia/Shanghai",
        limit: 2,
        cursor: first.next_cursor?.slice(0, -1) + "x",
      }),
    /cursor/u,
  );
});

test(
  "a meal using an existing expense links in both directions, including on filtered days",
  pgOnly,
  async (t) => {
    const { context, queries, run } = await reviewFixture(t);
    const { occurred_on: date, time_zone } = mealInput;
    const expense = await run("money.record_entry", {
      occurred_on: date,
      time_zone,
      entry_type: "expense",
      currency: "CNY",
      amount: "12.00",
    });
    const meal = await run("life.record_meal", {
      ...mealInput,
      existing_consumption: {
        record_id: expense.actual_values.record_id,
        expected_record_revision: 1,
      },
    });
    const day = (domain: string, effects = context.effects) =>
      queries.lifeDay({ ...context, effects }, { date, time_zone, domain });
    const money = (await day("money")).items[0]!;
    const lunch = (await day("meals")).items[0]!;
    assert.equal(lunch.id, meal.actual_values.meal_id);
    assert.deepEqual(
      lunch.related.map((row) => row.id),
      [money.id],
    );
    assert.deepEqual(
      money.related.map((row) => row.id),
      [lunch.id],
    );
    assert.deepEqual((await day("money", new Set(["money.entry.read"]))).items[0]?.related, []);
    assert.deepEqual((await day("meals", new Set(["life.meal.read"]))).items[0]?.related, []);
  },
);

test(
  "calendar counts match day scope and keep exact timestamps separate from date-only entries",
  pgOnly,
  async (t) => {
    const { run, queries, context } = await reviewFixture(t);
    const date = "2026-02-01",
      time_zone = "Asia/Shanghai";
    await run("life.record_meal", { ...mealInput, occurred_on: date, occurred_at: "2026-01-31T23:40:00Z" });
    await run("life.record_meal", { ...mealInput, occurred_on: date });
    await run("life.save_owned_item", {
      name: "手提箱",
      ownership_state: "owned",
      started_on: "2026-02-28",
      documents: [],
    });
    const args = { date, time_zone, include_month: true, limit: 1 };
    const full = await queries.lifeDay(context, args);
    assert.deepEqual(full.month_days, [
      { date: "2026-02-28", total: 1 },
      { date, total: 2 },
    ]);
    assert.equal(full.total, 2);
    assert.ok(full.next_cursor);
    const more = await queries.lifeDay(context, { ...args, include_month: false, cursor: full.next_cursor });
    assert.equal(more.month_days, undefined);
    assert.notEqual(more.items[0]?.id, full.items[0]?.id);
    await assert.rejects(
      () => queries.lifeDay(context, { ...args, domain: "meals", cursor: full.next_cursor }),
      /cursor/,
    );
    const mealOnly = { ...context, effects: new Set(["life.meal.read"]) };
    const utc = await queries.lifeDay(mealOnly, { ...args, time_zone: "UTC" });
    assert.deepEqual(utc.month_days, [{ date, total: 1 }]);
    assert.equal(utc.items[0]?.has_exact_time, undefined);
    const jan = await queries.lifeDay(mealOnly, { ...args, time_zone: "UTC", date: "2026-01-15" });
    assert.deepEqual(jan.month_days, [{ date: "2026-01-31", total: 1 }]);
    assert.equal(jan.total, 0);
    assert.deepEqual((await queries.lifeDay(context, { ...args, domain: "items" })).month_days, [
      { date: "2026-02-28", total: 1 },
    ]);
    await assert.rejects(() => queries.lifeDay(mealOnly, { ...args, domain: "items" }), /permission|denied/i);
    assert.deepEqual(
      (await queries.lifeDay({ ...context, subjectId: "subject_elsewhere" }, args)).month_days,
      [],
    );
  },
);

test("memories cap each year independently, retain totals and skip absent leap dates", pgOnly, async (t) => {
  const { pool, run, context, queries } = await reviewFixture(t);
  await pool.query(
    `insert into meals(id,subject_id,occurred_on,time_zone,meal_type,note)
    select 'meal_memory_'||n,$1,'2025-12-12','UTC','lunch','午饭'||n from generate_series(1,24) n`,
    [context.subjectId],
  );
  for (const occurred_on of ["2022-12-12", "2020-12-12", "2024-02-29", "2023-02-28", "2023-03-01"])
    await run("life.record_meal", { ...mealInput, occurred_on });
  const args = { date: "2026-12-12", domain: "meals", time_zone: "UTC" };
  const result = await queries.lifeMemories(context, args);
  assert.deepEqual(result.days, [
    { date: "2025-12-12", total: 24 },
    { date: "2022-12-12", total: 1 },
  ]);
  assert.equal(result.items.length, 21);
  assert.equal(result.items[20]?.years_ago, 4);
  const leap = await queries.lifeMemories(context, { ...args, date: "2028-02-29" });
  assert.deepEqual(leap.days, [{ date: "2024-02-29", total: 1 }]);
  assert.equal(leap.items[0]?.years_ago, 4);
  await assert.rejects(
    () => queries.lifeMemories({ ...context, effects: new Set(["life.item.read"]) }, args),
    /permission|denied/i,
  );
});

test("inbox filters span pages, honor snoozes and reject mismatched cursors", pgOnly, async (t) => {
  const { pool, context, queries, run } = await reviewFixture(t);
  await pool.query(
    `insert into notifications(id,subject_id,source_type,source_id,kind,redacted_title,redacted_body,scheduled_at)
    select 'notice_memory_'||n,$1,'manual','notice_source_'||n,'reminder','提醒'||n,'内容',now()-interval '2 days'
    from generate_series(1,4) n`,
    [context.subjectId],
  );
  const update = (n: number, action: string) =>
    run("notifications.update", {
      action,
      notification_id: "notice_memory_" + n,
      ...(action === "snooze" ? { snoozed_until: "2099-01-01T00:00:00Z" } : {}),
    });
  await update(1, "mark_read");
  await update(2, "snooze");
  const args = { read_state: "unread", timing: "due", limit: 1 };
  const first = await queries.notifications(context, args);
  assert.equal(first.items[0]?.id, "notice_memory_3");
  assert.ok(first.next_cursor);
  assert.equal(
    (await queries.notifications(context, { ...args, cursor: first.next_cursor })).items[0]?.id,
    "notice_memory_4",
  );
  await assert.rejects(
    () => queries.notifications(context, { ...args, timing: "later", cursor: first.next_cursor }),
    /cursor/,
  );
  await assert.rejects(
    () => queries.notifications(context, { ...args, read_state: "read", cursor: first.next_cursor }),
    /cursor/,
  );
  assert.deepEqual(
    (await queries.notifications(context, { timing: "later" })).items.map((r) => r.id),
    ["notice_memory_2"],
  );
  assert.deepEqual(
    (await queries.notifications(context, { read_state: "read" })).items.map((r) => r.id),
    ["notice_memory_1"],
  );
  await update(1, "mark_unread");
  await update(4, "dismiss");
  assert.equal(
    (await queries.notifications(context, { read_state: "unread", timing: "due" })).items.length,
    2,
  );
  assert.equal(
    (await queries.notifications({ ...context, subjectId: "subject_elsewhere" }, args)).items.length,
    0,
  );
});
