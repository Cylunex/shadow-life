import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { pgOnly, reviewFixture } from "./review-fixture.js";
import { materializeRecurringOccurrences } from "../src/index.js";

test(
  "item deadlines apply before pagination and stock pages prioritize available lots",
  pgOnly,
  async (t) => {
    const { pool, context, queries, run } = await reviewFixture(t);
    const on = "2026-12-12",
      time_zone = "Asia/Shanghai";
    for (const [index, days] of [-1, 0, 7, 8, 30, 31].entries()) {
      const date = new Date(Date.parse(on) + days * 86400000).toISOString().slice(0, 10);
      await run("life.save_owned_item", {
        ownership_state: "owned",
        name: "测试物品" + index,
        location_path: ["书房", "底柜"],
        return_by: date,
        warranty_ends_on: date,
      });
    }
    await run("life.save_owned_item", { ownership_state: "returned", name: "测试物品已退货", return_by: on });
    const filter = { query: "书房 底柜", deadline: "return", limit: 1, on, time_zone };
    const first = await queries.ownedItems(context, filter);
    const last = await queries.ownedItems(context, { ...filter, offset: 1 });
    assert.equal(first.truncated, true);
    assert.equal(last.truncated, false);
    assert.deepEqual([first.items[0]?.name, last.items[0]?.name].sort(), ["测试物品1", "测试物品2"]);
    assert.equal((await queries.ownedItems(context, { deadline: "warranty", on })).items.length, 4);
    assert.equal((await queries.ownedItems(context, { deadline: "past", on })).items[0]?.name, "测试物品0");
    assert.equal((await queries.ownedItems(context, { deadline: "return", on })).items.length, 2);
    assert.equal(
      (await queries.ownedItems({ ...context, subjectId: "subject_other" }, filter)).items.length,
      0,
    );
    await assert.rejects(() => queries.ownedItems(context, { offset: -1 }));
    await pool.query(
      `insert into food_stock_lots (id,subject_id,name,quantity,unit,expires_on)
    select 'stock_testing_'||n,$1,'合成食材'||n,case when n=0 then 0 else 3 end,'份',$2::date+n
    from generate_series(0,101) n`,
      [context.subjectId, on],
    );
    const a = await queries.mealPlanning(context, { on, time_zone });
    const b = await queries.mealPlanning(context, { on, time_zone, stock_offset: 100 });
    assert.equal(a.stock_truncated, true);
    assert.equal(a.stock_lots[0]?.name, "合成食材1");
    assert.equal(b.stock_truncated, false);
    assert.deepEqual(
      b.stock_lots.map((lot) => lot.name),
      ["合成食材101", "合成食材0"],
    );
    assert.equal(b.stock_attention?.items[1]?.state, "empty");
    const filtered = async (stock_state: string, stock_q?: string) =>
      queries.mealPlanning(context, { on, time_zone, stock_state, stock_q });
    const match = await queries.mealPlanning(context, { on, time_zone, stock_q: "食材１０１" });
    assert.deepEqual(
      match.stock_lots.map((lot) => lot.name),
      ["合成食材101"],
    );
    assert.equal(match.stock_truncated, false);
    assert.equal((await filtered("soon")).stock_lots.length, 7);
    assert.equal((await filtered("empty", "食材0")).stock_lots.length, 1);
    assert.equal((await filtered("past")).stock_lots.length, 0);
    assert.equal((await filtered("unknown")).stock_lots.length, 0);
    assert.equal((await filtered("urgent", "%")).stock_lots.length, 0);
    assert.equal(
      (
        await queries.mealPlanning(
          { ...context, subjectId: "subject_other" },
          { on, time_zone, stock_q: "食材101" },
        )
      ).stock_lots.length,
      0,
    );
    await assert.rejects(() => filtered("bad"));
    await assert.rejects(() => filtered("soon", "x".repeat(201)));
    await assert.rejects(() => queries.mealPlanning(context, { stock_offset: 0.5 }));

    const plan = await run("life.save_meal_plan", {
      title: "餐单",
      starts_on: on,
      ends_on: on,
      time_zone,
      entries: [{ title: "用餐", plan_date: on, meal_type: "lunch", servings: "1" }],
    });
    const ingredients = ["合成食材101", "合成食材0", "没有记录"].map((name) => ({
      name,
      quantity: "3.000001",
      unit: "份",
    }));
    const list = await run("life.build_shopping_list", {
      meal_plan_id: plan.actual_values.meal_plan_id,
      expected_meal_plan_revision: 1,
      title: "采购",
      extras: ingredients,
    });
    const listId = list.actual_values.shopping_list_id;
    const getList = async () =>
      (await queries.mealPlanning(context, { on, time_zone })).shopping_lists.find(
        (row) => row.id === listId,
      )!;
    const initial = await getList();
    assert.equal(initial.required_on, on);
    assert.equal(initial.shortfall_on, null);
    assert.deepEqual(initial.items.find((row) => row.name === "合成食材101")?.stock_check, {
      available: "3",
      missing: "0.000001",
    });
    assert.deepEqual(initial.items.find((row) => row.name === "合成食材0")?.stock_check, {
      available: "0",
      missing: "3.000001",
    });
    assert.equal(initial.items.find((row) => row.name === "没有记录")?.stock_check, null);
    await run("life.set_food_stock", {
      name: "合成食材101",
      unit: "份",
      quantity: "1",
      expires_on: "2026-12-11",
    });
    await run("life.set_food_stock", { name: "合成食材101", unit: "袋", quantity: "1", expires_on: on });
    assert.equal(
      (await getList()).items.find((row) => row.name === "合成食材101")?.stock_check?.missing,
      "0.000001",
    );
    await run("life.set_food_stock", { name: "合成食材101", unit: "份", quantity: "2", expires_on: on });
    assert.deepEqual((await getList()).items.find((row) => row.name === "合成食材101")?.stock_check, {
      available: "5",
      missing: "0",
    });

    // Round-trip the migration on the disposable database. A pre-existing list cannot be classified from its title.
    const migration = (path: string) =>
      readFile(
        new URL("../migrations/" + path + "0081_shopping_list_quantity_dates.sql", import.meta.url),
        "utf8",
      );
    await pool.query(await migration("down/"));
    await pool.query(await migration(""));
    const legacy = await getList();
    assert.equal(legacy.required_on, null);
    assert.equal(legacy.shortfall_on, null);
    assert.ok(legacy.items.every((row) => row.stock_check === null));
    assert.deepEqual(
      legacy.items.map((row) => row.quantity),
      initial.items.map((row) => row.quantity),
    );
  },
);

test(
  "reading filters follow the current revision, bind cursors and exclude private locators",
  pgOnly,
  async (t) => {
    const { context, queries, run } = await reviewFixture(t);
    const ids: string[] = [];
    for (const title of ["手记一", "手记二", "手记三"]) {
      const result = await run("library.capture", { title, item_type: "note", text: "片段", tags: [] });
      ids.push(String(result.actual_values.library_item_id));
    }
    await run("library.set_reading_state", {
      item_id: ids[0],
      item_revision: 1,
      state: "active",
      progress: 0.42,
      locator: { anchor: "不应出现在列表中" },
    });
    const query = { query: "手记", item_types: ["note"], reading_status: "unread", limit: 1 };
    const first = await queries.listDomain(context, "library", query);
    assert.ok(first.next_cursor);
    const second = await queries.listDomain(context, "library", { ...query, cursor: first.next_cursor });
    assert.deepEqual([first.items[0]?.id, second.items[0]?.id].sort(), ids.slice(1).sort());
    await assert.rejects(() =>
      queries.listDomain(context, "library", {
        ...query,
        reading_status: "active",
        cursor: first.next_cursor,
      }),
    );
    const active = await queries.listDomain(context, "library", { ...query, reading_status: "active" });
    assert.deepEqual(active.items[0]?.library_preview?.reading_state, { state: "active", progress: 0.42 });
    assert.equal(JSON.stringify(active).includes("不应出现在列表中"), false);
    await run("library.set_reading_state", {
      item_id: ids[0],
      item_revision: 1,
      state: "completed",
      progress: 1,
      locator: {},
    });
    assert.equal(
      (await queries.listDomain(context, "library", { reading_status: "completed" })).items.length,
      1,
    );
    await run("library.revise", {
      item_id: ids[0],
      expected_revision: 1,
      title: "手记一修订",
      text: "更正",
      tags: [],
      reason: "测试版本隔离",
    });
    const unread = await queries.listDomain(context, "library", { reading_status: "unread" });
    assert.equal(unread.items.length, 3);
    assert.equal(unread.items.find((item) => item.id === ids[0])?.library_preview?.reading_state, undefined);
    assert.equal(
      (await queries.listDomain(context, "library", { reading_status: "completed" })).items.length,
      0,
    );
    await assert.rejects(() => queries.listDomain(context, "money", { reading_status: "active" }));

    const position = { item_id: ids[0], item_revision: 2, state: "completed", progress: 1, locator: {} };
    await run("library.set_reading_state", position);
    await assert.rejects(
      run("library.set_reading_state", { ...position, item_revision: 1, progress: 0, state: "active" }),
      /更新版本的阅读进度/,
    );
    assert.equal(
      (await queries.listDomain(context, "library", { reading_status: "completed" })).items[0]?.id,
      ids[0],
    );
    await run("library.set_reading_state", { ...position, state: "active", progress: 0 });
    const reset = await queries.listDomain(context, "library", { reading_status: "active" });
    assert.deepEqual(reset.items[0]?.library_preview?.reading_state, { state: "active", progress: 0 });
  },
);

test(
  "open agenda keeps real times, handles month shifts, scopes project links and skips closed work",
  pgOnly,
  async (t) => {
    const { context, queries, run, pool } = await reviewFixture(t);
    const day = "2026-12-12",
      time_zone = "Asia/Shanghai";
    const project = async (state: string) =>
      (
        await run("life.save_project", {
          title: "合成计划",
          goal: "检查日程",
          state,
          milestones: [],
          links: [],
        })
      ).actual_values.project_id;
    const project_id = await project("active");
    const action = (title: string, extra: object) =>
      run("life.save_action_item", { project_id, title, due_on: day, state: "open", ...extra });
    await action("当日待办", {});
    await action("定时待办", { scheduled_at: "2026-12-12T01:30:00Z", scheduled_time_zone: time_zone });
    await action("已办", { state: "completed" });
    await action("暂停", { project_id: await project("paused") });
    await action("窗口之外", { due_on: "2026-12-19" });
    await run("money.set_recurring_plan", {
      title: "月费",
      currency: "CNY",
      amount: "5.00",
      time_zone,
      cadence: "monthly",
      next_due_on: "2026-11-30",
    });
    await materializeRecurringOccurrences(pool, "2026-11-30");
    const occurrence = (await queries.moneyPlanning(context, "2026-11")).occurrences[0]!;
    await action("关联账单", { recurring_occurrence_id: occurrence.id, due_on: occurrence.due_on });
    await run("money.set_occurrence_state", {
      occurrence_id: occurrence.id,
      expected_revision: occurrence.revision,
      state: "snoozed",
      effective_due_on: "2026-12-13",
      snoozed_until: "2026-12-13T01:00:00Z",
    });
    const range = { time_zone, from_on: day, to_on_exclusive: "2026-12-19", view: "open" };
    const result = await queries.planningAgenda(context, { ...range, limit: 2 });
    assert.deepEqual(
      result.items.map((item) => item.title),
      ["定时待办", "当日待办"],
    );
    assert.equal(Date.parse(result.items[0]!.due_at!), Date.parse("2026-12-12T01:30:00Z"));
    assert.equal(result.items[1]?.due_at, null);
    assert.equal(result.truncated, true);
    const later = await queries.planningAgenda(context, { ...range, offset: 2 });
    assert.deepEqual(
      later.items.map((item) => item.title),
      ["月费"],
    );
    assert.equal(later.items[0]?.target.original_due_on, "2026-11-30");
    assert.equal(later.items[0]?.target.project_id, project_id);
    const money = await queries.planningAgenda({ ...context, effects: new Set(["money.entry.read"]) }, range);
    assert.equal(money.items.length, 1);
    assert.equal(money.items[0]?.target.project_id, null);
    assert.equal((await queries.planningAgenda(context, { ...range, view: "all" })).items.length, 5);
  },
);

test(
  "fixed estimates cover all current plans once and keep custom intervals and unknown amounts separate",
  pgOnly,
  async (t) => {
    const { run, queries, context, pool } = await reviewFixture(t);
    const plan = {
      title: "月付",
      amount: "9.99",
      currency: "CNY",
      cadence: "monthly",
      next_due_on: "2026-10-01",
    };
    await run("money.set_recurring_plan", plan);
    await run("money.set_recurring_plan", {
      ...plan,
      cadence: "yearly",
      amount: "100.00",
      next_due_on: "2027-01-01",
    });
    await run("money.set_recurring_plan", {
      ...plan,
      recurrence_rule: "FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=-1",
    });
    await run("money.set_recurring_plan", { ...plan, state: "paused" });
    await run("money.set_recurring_plan", { ...plan, amount: null, currency: null });
    await run("money.set_recurring_plan", { ...plan, title: "外币" });
    await pool.query("update recurring_plans set currency='USD' where title='外币'");
    const page = await queries.moneyPlanning(context, "2026-09");
    assert.equal(page.recurring_plans.length, 0);
    assert.deepEqual(page.recurring_summary, [
      {
        currency: "CNY",
        active_count: 4,
        monthly_count: 1,
        yearly_count: 1,
        unknown_amount_count: 1,
        other_cadence_count: 1,
        monthly_equivalent: "18.323333",
        yearly_equivalent: "219.880000",
      },
      {
        currency: "USD",
        active_count: 1,
        monthly_count: 1,
        yearly_count: 0,
        unknown_amount_count: 0,
        other_cadence_count: 0,
        monthly_equivalent: "9.990000",
        yearly_equivalent: "119.880000",
      },
    ]);
    assert.deepEqual(
      (await queries.moneyPlanning(context, "2026-10")).recurring_summary,
      page.recurring_summary,
    );
  },
);

test("item costs accept confirmed expenses only and reflect voids and permissions", pgOnly, async (t) => {
  const { run, queries, context } = await reviewFixture(t);
  const item = await run("life.save_owned_item", { name: "咖啡机" });
  const payment = {
    amount: "123.45",
    currency: "CNY",
    occurred_on: "2026-10-01",
    time_zone: "Asia/Shanghai",
  };
  const income = await run("money.record_entry", { ...payment, entry_type: "income" });
  const expense = await run("money.record_entry", { ...payment, entry_type: "expense" });
  const repair = {
    owned_item_id: item.actual_values.owned_item_id,
    expected_revision: 1,
    event_kind: "repair",
    occurred_on: payment.occurred_on,
    note: "更换泵",
  };
  await assert.rejects(
    run("life.record_owned_item_event", { ...repair, cost_entry_id: income.actual_values.money_entry_id }),
    /已确认的支出/,
  );
  await run("life.record_owned_item_event", {
    ...repair,
    cost_entry_id: expense.actual_values.money_entry_id,
  });
  const read = async (ctx = context) => (await queries.ownedItems(ctx, {})).items[0]!.events[0]!;
  assert.equal((await read()).cost_amount, "123.450000");
  const hidden = await read({ ...context, effects: new Set(["life.item.read"]) });
  assert.equal(hidden.cost_entry_id, undefined);
  assert.equal(hidden.cost_amount, undefined);
  await run("money.void_entry", {
    record_id: expense.actual_values.record_id,
    expected_revision: 1,
    reason: "重复记录",
  });
  assert.equal((await read()).cost_amount, null);
});

test(
  "holding cost uses confirmed per-piece price, keeps manual overrides and separates currency",
  pgOnly,
  async (t) => {
    const { run, queries, context } = await reviewFixture(t);
    const time_zone = "Asia/Shanghai",
      on = "2026-12-10";
    const purchase = await run("life.record_purchase", {
      occurred_on: "2026-12-01",
      time_zone,
      scene: "offline_purchase",
      items: [{ raw_name: "耳机", quantity: "2", unit: "件", line_amount: "210.00" }],
    });
    const purchase_item_id = purchase.resources.find((r) => r.type === "purchase_item")!.id;
    const item = await run("life.save_owned_item", { name: "耳机", purchase_item_id });
    const id = String(item.actual_values.owned_item_id);
    const read = async (ctx = context) => (await queries.ownedItems(ctx, { id, on, time_zone })).items[0]!;
    assert.equal((await read()).holding_cost?.totals[0]?.daily, "10.5");
    await run("life.set_price_spec", {
      purchase_item_id,
      product: "耳机",
      pack_count: "2",
      pack_size: "1",
      unit: "件",
      price_basis: "listed",
      discount: "10",
    });
    assert.equal((await read()).holding_cost?.totals[0]?.daily, "10");
    const restricted = await read({ ...context, effects: new Set(["life.item.read", "life.meal.read"]) });
    assert.equal(restricted.holding_cost, undefined);
    assert.equal(restricted.purchase?.pricing, undefined);
    const edit = { owned_item_id: id, name: "耳机", reason: "核对单件实付" };
    await run("life.save_owned_item", {
      ...edit,
      expected_revision: 1,
      acquisition_cost: { amount: "60", currency: "USD" },
    });
    await run("life.save_owned_item", { ...edit, expected_revision: 2, location: "桌面" });
    const payment = await run("money.record_entry", {
      entry_type: "expense",
      amount: "8.00",
      currency: "CNY",
      occurred_on: "2026-12-02",
      time_zone,
    });
    const event = { owned_item_id: id, note: "更换耳垫", occurred_on: "2026-12-02" };
    for (const expected_revision of [3, 4])
      await run("life.record_owned_item_event", {
        ...event,
        expected_revision,
        event_kind: "repair",
        cost_entry_id: payment.actual_values.money_entry_id,
      });
    assert.deepEqual((await read()).holding_cost?.totals, [
      { currency: "USD", maintenance: "0", total: "60", daily: "6" },
      { currency: "CNY", maintenance: "8", total: "8", daily: "0.8" },
    ]);
    await run("life.record_owned_item_event", {
      ...event,
      expected_revision: 5,
      event_kind: "lost",
      occurred_on: "2026-12-03",
    });
    assert.equal((await read()).holding_cost?.days, 3);
    await run("life.record_owned_item_event", {
      ...event,
      expected_revision: 6,
      event_kind: "restore",
      occurred_on: "2026-12-09",
    });
    assert.equal((await read()).holding_cost?.days, 5);
    await run("life.save_owned_item", { ...edit, expected_revision: 7, acquisition_cost: null });
    assert.equal((await read()).holding_cost?.basis, "purchase");
    await run("money.void_entry", {
      record_id: payment.actual_values.record_id,
      expected_revision: 1,
      reason: "重复记录",
    });
    assert.deepEqual((await read()).holding_cost?.totals, [
      { currency: "CNY", maintenance: "0", total: "100", daily: "20" },
    ]);
    assert.equal(
      (await queries.ownedItems(context, { id, on: "2026-11-30" })).items[0]?.cost_unavailable,
      "future",
    );
    assert.equal(
      (await queries.ownedItems({ ...context, subjectId: "subject_unrelated" }, { id })).items.length,
      0,
    );
  },
);

test(
  "item cost distinguishes free from unknown and never double charges its own purchase",
  pgOnly,
  async (t) => {
    const { pool, run, queries, context } = await reviewFixture(t);
    const date = { occurred_on: "2024-02-29", time_zone: "America/Los_Angeles" };
    const purchase = await run("life.record_purchase", {
      ...date,
      scene: "offline_purchase",
      items: [
        { raw_name: "设备", quantity: "1", unit: "台", line_amount: "30.00" },
        { raw_name: "配件", line_amount: "10.00" },
      ],
      payment: { ...date, amount: "40.00", currency: "CNY" },
    });
    const lines = purchase.resources.filter((r) => r.type === "purchase_item");
    for (const line of lines)
      await run("life.save_owned_item", { name: "设备及配件", purchase_item_id: line.id });
    const read = async () =>
      (await queries.ownedItems(context, { on: date.occurred_on, time_zone: date.time_zone })).items;
    const first = await read(),
      device = first.find((i) => i.purchase?.raw_name === "设备")!,
      accessory = first.find((i) => i.purchase?.raw_name === "配件")!;
    assert.equal(accessory.cost_unavailable, "quantity");
    assert.equal(device.holding_cost?.days, 1);
    const entry = (await pool.query("select id from money_entries")).rows[0].id;
    await run("life.record_owned_item_event", {
      owned_item_id: device.id,
      expected_revision: 1,
      note: "同一笔付款",
      event_kind: "maintenance",
      occurred_on: date.occurred_on,
      cost_entry_id: entry,
    });
    await run("life.save_owned_item", {
      owned_item_id: accessory.id,
      expected_revision: 1,
      name: "赠品",
      reason: "随设备赠送",
      acquisition_cost: { amount: "0", currency: "CNY" },
    });
    const updated = await read();
    assert.equal(updated.find((i) => i.id === device.id)?.holding_cost?.totals[0]?.daily, "30");
    assert.equal(updated.find((i) => i.id === accessory.id)?.holding_cost?.totals[0]?.daily, "0");
  },
);

test("manual cost migration rolls back and reapplies without dropping old items", pgOnly, async (t) => {
  const { pool, run } = await reviewFixture(t);
  await run("life.save_owned_item", { name: "无金额旧物品" });
  for (const prefix of ["down/", ""])
    await pool.query(
      await readFile(new URL(`../migrations/${prefix}0088_owned_item_cost.sql`, import.meta.url), "utf8"),
    );
  assert.deepEqual(
    (await pool.query("select name,acquisition_amount,acquisition_currency from owned_items")).rows,
    [{ name: "无金额旧物品", acquisition_amount: null, acquisition_currency: null }],
  );
  await assert.rejects(
    pool.query("update owned_items set acquisition_amount=1"),
    /owned_item_acquisition_pair/u,
  );
});
