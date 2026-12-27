import assert from "node:assert/strict";
import test from "node:test";
import { materializeNotifications } from "../src/notification-worker.js";
import { pgOnly, reviewFixture } from "./review-fixture.js";

test("repairs folded purchase detail without duplicating the order or money", pgOnly, async (t) => {
  const { pool, executor, context, command } = await reviewFixture(t);
  const purchase = await executor.execute(
    context,
    command("life.record_purchase", {
      occurred_on: "2026-06-13",
      time_zone: "Asia/Shanghai",
      scene: "online_purchase",
      merchant_name_raw: "京东",
      items: [{ raw_name: "小熊电火锅等多件" }],
      payment: { amount: "225.96", currency: "CNY", occurred_on: "2026-06-13", time_zone: "Asia/Shanghai" },
    }),
  );
  const folded = (
    await pool.query("select id from purchase_items where purchase_id=$1", [
      purchase.actual_values.purchase_id,
    ])
  ).rows[0].id as string;
  const updateCommand = command("life.update_purchase_items", {
    record_id: purchase.actual_values.record_id,
    expected_revision: 1,
    detail_state: "supplemented",
    folded_item_ids: [folded],
    changes: [{ action: "append", item: { raw_name: "西麦即食燕麦片", quantity: "1854", unit: "g" } }],
    reason: "订单来源把多件商品折叠为首件摘要，按用户确认补录燕麦",
  });
  const first = await executor.execute(context, updateCommand),
    replayed = await executor.execute(context, updateCommand);
  assert.equal(replayed.execution_id, first.execution_id);
  await executor.execute(
    context,
    command("life.update_purchase_items", {
      record_id: purchase.actual_values.record_id,
      expected_revision: 2,
      detail_state: "supplemented",
      folded_item_ids: [folded],
      changes: [
        {
          action: "replace",
          item_id: first.actual_values.changed_item_id,
          item: { raw_name: "西麦即食燕麦片，共1854g，3袋", quantity: "1854", unit: "g" },
        },
      ],
      reason: "补全商品标题中的包装规格",
    }),
  );
  const rows = await pool.query(
    "select raw_name,detail_role,quantity::text,unit from purchase_items where purchase_id=$1 order by position",
    [purchase.actual_values.purchase_id],
  );
  assert.deepEqual(rows.rows, [
    { raw_name: "小熊电火锅等多件", detail_role: "folded_summary", quantity: null, unit: null },
    {
      raw_name: "西麦即食燕麦片，共1854g，3袋",
      detail_role: "supplemented_item",
      quantity: "1854.000000",
      unit: "g",
    },
  ]);
  assert.equal(
    (
      await pool.query("select count(*)::int count from purchases where id=$1", [
        purchase.actual_values.purchase_id,
      ])
    ).rows[0].count,
    1,
  );
  assert.equal(
    (
      await pool.query("select count(*)::int count from money_entries where record_id=$1", [
        purchase.actual_values.record_id,
      ])
    ).rows[0].count,
    1,
  );
  assert.equal(
    (
      await pool.query("select amount::text from money_entries where record_id=$1", [
        purchase.actual_values.record_id,
      ])
    ).rows[0].amount,
    "225.960000",
  );
  assert.equal(
    (
      await pool.query("select count(*)::int count from consumption_record_revisions where record_id=$1", [
        purchase.actual_values.record_id,
      ])
    ).rows[0].count,
    2,
  );
  await assert.rejects(
    () =>
      executor.execute(
        context,
        command("life.update_purchase_items", {
          record_id: purchase.actual_values.record_id,
          expected_revision: 1,
          detail_state: "supplemented",
          folded_item_ids: [folded],
          changes: [{ action: "append", item: { raw_name: "重复燕麦", quantity: "1854", unit: "g" } }],
          reason: "陈旧版本",
        }),
      ),
    /revision changed/u,
  );
});

test(
  "recomputes use-cycle remaining from effective intake and materializes one reminder",
  pgOnly,
  async (t) => {
    const { pool, run, queries, context } = await reviewFixture(t);
    const purchase = await run("life.record_purchase", {
      occurred_on: "2026-06-13",
      time_zone: "Asia/Shanghai",
      scene: "online_purchase",
      merchant_name_raw: "京东",
      items: [{ raw_name: "西麦即食燕麦片", quantity: "1854", unit: "g" }],
    });
    const purchaseItem = (
      await pool.query("select id from purchase_items where purchase_id=$1", [
        purchase.actual_values.purchase_id,
      ])
    ).rows[0].id as string;
    const created = await run("money.set_use_cycle", {
      purchase_record_id: purchase.actual_values.record_id,
      purchase_item_id: purchaseItem,
      item_name: "西麦燕麦（最后一袋，已开封）",
      started_on: "2026-09-15",
      state: "active",
      initial_quantity: "618",
      quantity_unit: "g",
      expected_daily_usage: "45",
      replenish_threshold: "90",
      time_zone: "Asia/Shanghai",
      match_mode: "exact_name",
      match_value: "西麦OATS",
      reminder_enabled: true,
    });
    const meal = await run("life.record_meal", {
      occurred_on: "2026-09-15",
      time_zone: "Asia/Shanghai",
      meal_type: "breakfast",
      items: [
        { name: "西麦ＯＡＴＳ", quantity: "45", unit: "g", estimate: false },
        { name: "牛奶", quantity: "250", unit: "ml", estimate: false },
      ],
    });
    let planning = await queries.moneyPlanning(context, "2026-09");
    let cycle = planning.use_cycles.find((item) => item.id === created.actual_values.use_cycle_id)!;
    assert.equal(cycle.remaining_quantity, "573");
    assert.equal(cycle.purchase_item_id, purchaseItem);
    const intake = (
      await pool.query("select id,revision from intake_items where meal_id=$1 and unit='g'", [
        meal.actual_values.meal_id,
      ])
    ).rows[0];
    await run("life.correct_intake", {
      item_id: intake.id,
      expected_revision: intake.revision,
      item: { name: "西麦OATS", quantity: "573", unit: "g", estimate: false },
      reason: "修正实际用量",
    });
    planning = await queries.moneyPlanning(context, "2026-09");
    cycle = planning.use_cycles.find((item) => item.id === created.actual_values.use_cycle_id)!;
    assert.equal(cycle.remaining_quantity, "45");
    assert.equal(cycle.balance_status, "replenish_now");
    assert.equal(await materializeNotifications(pool), 1);
    assert.equal(await materializeNotifications(pool), 0);
    assert.equal(
      (
        await pool.query(
          "select count(*)::int count from notifications where source_type='use_cycle' and source_id=$1",
          [created.actual_values.use_cycle_id],
        )
      ).rows[0].count,
      1,
    );
    await run("life.remove_intake", { item_id: intake.id, expected_revision: 2, reason: "实际没有食用燕麦" });
    planning = await queries.moneyPlanning(context, "2026-09");
    cycle = planning.use_cycles.find((item) => item.id === created.actual_values.use_cycle_id)!;
    assert.equal(cycle.remaining_quantity, "618");
    assert.equal(cycle.matched_intakes, 0);
  },
);

test("unknown package specification stays explicit and never schedules a reminder", pgOnly, async (t) => {
  const { pool, run, queries, context } = await reviewFixture(t);
  const created = await run("money.set_use_cycle", {
    item_name: "规格未知的燕麦",
    started_on: "2026-09-15",
    state: "active",
    quantity_unit: "g",
    expected_daily_usage: "45",
    replenish_lead_days: 2,
    time_zone: "Asia/Shanghai",
    match_mode: "exact_name",
    match_value: "规格未知的燕麦",
    reminder_enabled: true,
  });
  const planning = await queries.moneyPlanning(context, "2026-09"),
    cycle = planning.use_cycles.find((item) => item.id === created.actual_values.use_cycle_id)!;
  assert.equal(cycle.balance_status, "needs_specification");
  assert.equal(cycle.projected_depletion_on, null);
  await materializeNotifications(pool);
  assert.equal(
    (
      await pool.query(
        "select count(*)::int count from notifications where source_type='use_cycle' and source_id=$1",
        [created.actual_values.use_cycle_id],
      )
    ).rows[0].count,
    0,
  );
});

test(
  "manual reminders use confirmed totals, filter before paging, and redact unrelated attention",
  pgOnly,
  async (t) => {
    const { pool, queries, context, run } = await reviewFixture(t);
    const input = {
      item_name: "滤芯",
      usage_state: "in_use",
      started_on: "2025-01-01",
      state: "active",
      quantity_unit: "count",
      initial_quantity: "100",
      time_zone: "Pacific/Honolulu",
      replenish_threshold: "1",
      note: "抽屉",
      reminder_enabled: true,
    };
    await assert.rejects(run("money.set_use_cycle", { ...input, usage_state: "pending" }));
    const id = String((await run("money.set_use_cycle", input)).actual_values.use_cycle_id);
    await pool.query(
      `insert into use_cycles(id,subject_id,item_name,started_on,state,usage_state)
    select 'cycle_fixture_'||n,$1,'纸巾'||n,'2025-02-01','active','pending' from generate_series(1,105) n`,
      [context.subjectId],
    );
    await run("money.record_consumable_use", {
      cycle_id: id,
      expected_revision: 1,
      quantity: "99.5",
      occurred_on: "2025-01-02",
    });
    const first = await queries.useCycles(context, { limit: 10 });
    assert.equal(first.total, 106);
    assert.equal(first.next_offset, 10);
    assert.equal(first.replenish_count, 1);
    assert.equal((await queries.useCycles(context, { usage_state: "pending", offset: 100 })).items.length, 5);
    const last = await queries.useCycles(context, { balance_status: "replenish", q: "抽屉" });
    assert.equal(last.items[0]?.remaining_quantity, "0.5");
    assert.equal(last.items[0]?.uses?.length, 1);
    assert.equal((await queries.moneyPlanningRecord(context, { kind: "use_cycle", id })).record.id, id);
    assert.equal(await materializeNotifications(pool), 1);
    assert.equal(await materializeNotifications(pool), 0);
    const today = new Date().toISOString().slice(0, 10);
    await run("money.save_service_card", {
      name: "次卡",
      total_units: 1,
      started_on: "2025-01-01",
      expires_on: today,
      time_zone: "UTC",
    });
    await run("life.save_owned_item", {
      name: "耳机",
      ownership_state: "owned",
      return_by: today,
      warranty_ends_on: today,
    });
    const attention = await queries.dailyAttention(context, { time_zone: "UTC" });
    assert.deepEqual(
      [attention.supplies, attention.cards, attention.owned, attention.urgent.length],
      [1, 1, 1, 2],
    );
    const limited = { ...context, effects: new Set(["life.item.read"] as const) };
    const items = await queries.dailyAttention(limited, { time_zone: "UTC" });
    assert.equal(items.urgent.length, 1);
    assert.equal(items.supplies, undefined);
    assert.equal(items.training, undefined);
    await assert.rejects(queries.useCycles(limited, {}));
    await assert.rejects(queries.dailyAttention(limited, { time_zone: "UTC", section: "training" }));
  },
);

test("correcting stock withdraws a pending notice and only source withdrawals reopen", pgOnly, async (t) => {
  const { pool, run, queries, context } = await reviewFixture(t);
  const input = {
    item_name: "洗衣液",
    usage_state: "in_use",
    started_on: "2025-01-01",
    state: "active",
    quantity_unit: "ml",
    initial_quantity: "100",
    time_zone: "UTC",
    replenish_threshold: "10",
    reminder_enabled: true,
  };
  const cycle_id = String((await run("money.set_use_cycle", input)).actual_values.use_cycle_id);
  const use = { cycle_id, occurred_on: "2025-01-02", quantity: "95" };
  const saved = await run("money.record_consumable_use", { ...use, expected_revision: 1 });
  const notice = async () =>
    (await pool.query("select id,state from notifications where source_id=$1", [cycle_id])).rows[0];
  assert.equal(await materializeNotifications(pool), 1);
  const notification_id = (await notice()).id;
  await run("notifications.update", {
    notification_id,
    action: "snooze",
    snoozed_until: new Date(Date.now() + 3600000).toISOString(),
  });
  assert.equal(await materializeNotifications(pool), 0);
  assert.equal((await notice()).state, "snoozed");
  await run("money.record_consumable_use", {
    ...use,
    expected_revision: 2,
    use_id: saved.actual_values.use_id,
    state: "voided",
    reason: "误记",
  });
  assert.equal(await materializeNotifications(pool), 0);
  assert.equal((await notice()).state, "dismissed");
  await run("money.record_consumable_use", { ...use, expected_revision: 3 });
  assert.equal(await materializeNotifications(pool), 1);
  assert.equal((await notice()).state, "pending");
  await run("notifications.update", { notification_id, action: "dismiss" });
  await run("money.set_use_cycle", { ...input, cycle_id, expected_revision: 4, reminder_enabled: false });
  assert.equal((await queries.useCycles(context, {})).replenish_count, 1);
  await run("money.set_use_cycle", { ...input, cycle_id, expected_revision: 5 });
  assert.equal(await materializeNotifications(pool), 0);
  assert.equal((await notice()).state, "dismissed");
});

test(
  "training preview counts multiple plans and only credits explicitly linked sessions",
  pgOnly,
  async (t) => {
    const { queries, context, run } = await reviewFixture(t);
    const on = new Date().toISOString().slice(0, 10),
      day = new Date(on).getUTCDay() || 7;
    const plans = [];
    for (const name of ["A", "B"])
      plans.push(
        await run("health.set_plan", {
          name,
          kind: "workout",
          schedule: { days: [day] },
          detail: {},
          state: "active",
        }),
      );
    const session = {
      occurred_on: on,
      time_zone: "UTC",
      session_type: "strength_training",
      duration_minutes: 25,
    };
    await run("health.record_workout", session);
    await run("health.record_workout", { ...session, plan_id: plans[0]!.resources[0]!.id });
    const { training } = await queries.dailyAttention(context, { section: "training", time_zone: "UTC" });
    assert.equal(training?.sessions, 2);
    assert.deepEqual(
      training?.plans.map((r) => [r.title, r.recorded, r.theme]),
      [
        ["A", true, null],
        ["B", false, null],
      ],
    );
  },
);
