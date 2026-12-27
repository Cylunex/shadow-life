import assert from "node:assert/strict";
import test from "node:test";
import { reviewFixture, pgOnly } from "./review-fixture.js";
import { recordPurchaseInputSchema } from "@shadow/contracts";

const purchaseInput = {
  occurred_on: "2026-09-01",
  time_zone: "Asia/Shanghai",
  scene: "online_purchase",
  items: [{ raw_name: "咖啡 80 袋" }],
  consumables: [
    {
      item_position: 0,
      initial_quantity: "80",
      quantity_unit: "count",
      quantity_label: "袋",
      expected_daily_usage: "1",
    },
  ],
  payment: { amount: "30.00", currency: "CNY", occurred_on: "2026-09-01", time_zone: "Asia/Shanghai" },
};
const cycleInput = {
  item_name: "咖啡 80 袋",
  state: "active",
  usage_state: "in_use",
  started_on: "2026-09-02",
  initial_quantity: "80",
  quantity_unit: "count",
  quantity_label: "袋",
  expected_daily_usage: "1",
};

test(
  "purchase atomically creates pending consumable; uses replay, correct and void without another payment",
  pgOnly,
  async (t) => {
    const { run, queries, context, pool, executor, command } = await reviewFixture(t);
    const intent = command("life.record_purchase", purchaseInput),
      purchase = await executor.execute(context, intent);
    assert.equal((await executor.execute(context, intent)).replayed, true);
    const id = purchase.resources.find((r) => r.type === "use_cycle")!.id;
    const read = async () =>
      (await queries.moneyPlanning(context, "2026-09")).use_cycles.find((c) => c.id === id)!;
    let cycle = await read();
    assert.equal(cycle.usage_state, "pending");
    assert.equal(cycle.remaining_quantity, null);
    assert.equal(cycle.estimated_remaining_quantity, null);
    assert.equal(cycle.projected_depletion_on, null);
    assert.equal(cycle.purchase_record_id, purchase.actual_values.record_id);
    await assert.rejects(
      () =>
        run("money.record_consumable_use", {
          cycle_id: id,
          expected_revision: 1,
          occurred_on: "2026-09-03",
          quantity: "1",
        }),
      /已启用/u,
    );
    await run("money.set_use_cycle", {
      ...cycleInput,
      cycle_id: id,
      expected_revision: 1,
      purchase_record_id: cycle.purchase_record_id,
      purchase_item_id: cycle.purchase_item_id,
    });
    const use = command("money.record_consumable_use", {
        cycle_id: id,
        expected_revision: 2,
        occurred_on: "2026-09-03",
        quantity: "1",
      }),
      saved = await executor.execute(context, use);
    assert.equal((await executor.execute(context, use)).replayed, true);
    cycle = await read();
    assert.equal(cycle.consumed_quantity, "1");
    assert.equal(cycle.remaining_quantity, "79");
    assert.equal(cycle.uses!.length, 1);
    assert.equal(cycle.quantity_label, "袋");
    await run("money.record_consumable_use", {
      cycle_id: id,
      expected_revision: 3,
      use_id: saved.actual_values.use_id,
      occurred_on: "2026-09-03",
      quantity: "2",
      reason: "实际两袋",
    });
    assert.equal((await read()).remaining_quantity, "78");
    await run("money.record_consumable_use", {
      cycle_id: id,
      expected_revision: 4,
      use_id: saved.actual_values.use_id,
      occurred_on: "2026-09-03",
      quantity: "2",
      state: "voided",
      reason: "记错批次",
    });
    assert.equal((await read()).remaining_quantity, "80");
    assert.equal((await pool.query("select count(*)::int n from money_entries")).rows[0].n, 1);
    assert.equal((await pool.query("select count(*)::int n from use_cycles")).rows[0].n, 1);
    assert.equal((await pool.query("select count(*)::int n from consumable_use_revisions")).rows[0].n, 2);
  },
);

test(
  "consumable versions, dates, dimensions and actual stock reject conflicting writes",
  pgOnly,
  async (t) => {
    const { run, queries, context } = await reviewFixture(t);
    const created = await run("money.set_use_cycle", { ...cycleInput, initial_quantity: "2" }),
      id = created.actual_values.use_cycle_id;
    for (const date of ["2026-09-01", "2999-01-01"])
      await assert.rejects(
        () =>
          run("money.record_consumable_use", {
            cycle_id: id,
            expected_revision: 1,
            occurred_on: date,
            quantity: "1",
          }),
        /日期|未来/u,
      );
    const responses = await Promise.allSettled(
      [1, 2].map(() =>
        run("money.record_consumable_use", {
          cycle_id: id,
          expected_revision: 1,
          occurred_on: "2026-09-03",
          quantity: "1",
        }),
      ),
    );
    assert.equal(responses.filter((r) => r.status === "fulfilled").length, 1);
    await assert.rejects(
      () =>
        run("money.record_consumable_use", {
          cycle_id: id,
          expected_revision: 2,
          occurred_on: "2026-09-03",
          quantity: "2",
        }),
      /超过/u,
    );
    for (const change of [
      { initial_quantity: "0.5" },
      { usage_state: "pending" },
      { quantity_unit: "g" },
      { match_mode: "exact_name", match_value: "咖啡" },
      { started_on: "2026-09-04" },
    ])
      await assert.rejects(() =>
        run("money.set_use_cycle", {
          ...cycleInput,
          initial_quantity: "2",
          cycle_id: id,
          expected_revision: 2,
          ...change,
        }),
      );
    const other = { ...context, subjectId: "subject_other_consumable", actorId: "subject_other_consumable" };
    await assert.rejects(
      () =>
        run(
          "money.record_consumable_use",
          { cycle_id: id, expected_revision: 2, occurred_on: "2026-09-03", quantity: "1" },
          other,
        ),
      /不存在/u,
    );
    assert.equal((await queries.moneyPlanning(context, "2026-09")).use_cycles[0]!.remaining_quantity, "1");
  },
);

test(
  "purchase tracking needs planning permission; invalid item positions never write partial orders",
  pgOnly,
  async (t) => {
    const { run, context, pool } = await reviewFixture(t);
    const limited = { ...context, effects: new Set(["life.purchase.write", "money.entry.write"]) };
    await assert.rejects(() => run("life.record_purchase", purchaseInput, limited));
    assert.equal((await pool.query("select count(*)::int n from purchases")).rows[0].n, 0);
    for (const consumables of [[{ item_position: 1 }], [{ item_position: 0 }, { item_position: 0 }]])
      assert.equal(recordPurchaseInputSchema.safeParse({ ...purchaseInput, consumables }).success, false);
    const { consumables: _, ...regular } = purchaseInput;
    await run("life.record_purchase", regular, limited);
    assert.equal((await pool.query("select count(*)::int n from use_cycles")).rows[0].n, 0);
  },
);

test(
  "money titles and search use concrete purchase names only with purchase read permission",
  pgOnly,
  async (t) => {
    const { run, queries, context } = await reviewFixture(t);
    const purchase = await run("life.record_purchase", purchaseInput),
      id = purchase.actual_values.money_entry_id;
    assert.equal(
      (await queries.listDomain(context, "money")).items.find((i) => i.id === id)!.title,
      "咖啡 80 袋",
    );
    assert.equal(
      (await queries.lifeTimeline(context, {})).items.find((i) => i.id === id)!.title,
      "咖啡 80 袋",
    );
    assert.equal(
      (await queries.lifeSearch(context, { q: "咖啡", types: ["money"] })).items.find((i) => i.id === id)!
        .title,
      "咖啡 80 袋",
    );
    const limited = { ...context, effects: new Set(["money.entry.read"]) };
    assert.equal((await queries.listDomain(limited, "money")).items.find((i) => i.id === id)!.title, "支出");
    assert.equal((await queries.lifeSearch(limited, { q: "咖啡", types: ["money"] })).items.length, 0);
    assert.equal((await queries.lifeTimeline(limited, {})).items.find((i) => i.id === id)!.title, "支出");
  },
);

test(
  "long purchase and note titles do not reject a money page or truncate stored facts",
  pgOnly,
  async (t) => {
    const { run, queries, context, pool } = await reviewFixture(t);
    const names = Array.from({ length: 8 }, (_, i) => `${"商品".repeat(40)}${i}`);
    const purchase = await run("life.record_purchase", {
      ...purchaseInput,
      consumables: [],
      items: names.map((raw_name) => ({ raw_name })),
    });
    const note = "说明".repeat(400) + "可检索尾部";
    const expense = await run("money.record_entry", {
      entry_type: "expense",
      amount: "12.00",
      currency: "CNY",
      occurred_on: "2026-09-01",
      time_zone: "Asia/Shanghai",
      note,
    });
    const page = await queries.listDomain(context, "money", { limit: 50 });
    assert.equal(page.items.length, 2);
    for (const item of page.items) {
      assert.ok(item.title.length <= 500);
      assert.ok(item.title.endsWith("…"));
    }
    assert.equal(
      (await queries.listDomain(context, "money", { query: "可检索尾部" })).items[0]!.id,
      expense.actual_values.money_entry_id,
    );
    assert.equal(
      (await pool.query("select note from money_entries where id=$1", [expense.actual_values.money_entry_id]))
        .rows[0].note,
      note,
    );
    assert.deepEqual(
      (
        await pool.query("select raw_name from purchase_items where purchase_id=$1 order by position", [
          purchase.actual_values.purchase_id,
        ])
      ).rows.map((row) => row.raw_name),
      names,
    );
    const first = await queries.listDomain(context, "money", { limit: 1 });
    const next = await queries.listDomain(context, "money", { limit: 1, cursor: first.next_cursor! });
    assert.notEqual(first.items[0]!.id, next.items[0]!.id);
  },
);

test(
  "explicit intake links deplete their own gross-weight lot across meals and reverse exactly once",
  pgOnly,
  async (t) => {
    const { run, queries, context, pool, command, executor } = await reviewFixture(t);
    const purchase = await run("life.record_purchase", {
      ...purchaseInput,
      items: [{ raw_name: "带壳坚果" }],
      consumables: [{ item_position: 0, initial_quantity: "100", quantity_unit: "g" }],
    });
    const cycle_id = purchase.resources.find((r) => r.type === "use_cycle")!.id;
    const read = async () =>
      (await queries.moneyPlanning(context, "2026-09")).use_cycles.find((c) => c.id === cycle_id)!;
    const cycle = await read();
    const purchase_item_id = cycle.purchase_item_id!;
    const base = {
      item_name: "坚果",
      started_on: "2026-09-01",
      state: "active",
      usage_state: "in_use",
      quantity_unit: "g",
      initial_quantity: "100",
      time_zone: "Asia/Shanghai",
    };
    await run("money.set_use_cycle", {
      ...base,
      cycle_id,
      expected_revision: 1,
      purchase_record_id: cycle.purchase_record_id,
      purchase_item_id,
    });
    const auto = await run("money.set_use_cycle", { ...base, match_mode: "exact_name", match_value: "坚果" });
    const autoRead = async () =>
      (await queries.moneyPlanning(context, "2026-09")).use_cycles.find(
        (c) => c.id === auto.actual_values.use_cycle_id,
      )!;
    const stock = await run("life.set_food_stock", {
      purchase_item_id,
      name: "带壳坚果",
      unit: "克",
      quantity: "100",
    });
    const lot_id = String(stock.actual_values.lot_id);
    const remaining = async () =>
      Number(
        (await pool.query("select quantity from food_stock_lots where id=$1", [lot_id])).rows[0].quantity,
      );
    const meal = async (occurred_on: string) => {
      const receipt = await run("life.record_meal", {
        occurred_on,
        time_zone: "Asia/Shanghai",
        meal_type: "snack",
        items: [{ name: "坚果", amount_g: "20", estimate: false }],
        existing_consumption: { record_id: cycle.purchase_record_id, expected_record_revision: 1 },
      });
      return receipt.resources.find((r) => r.type === "intake_item")!.id;
    };
    const occurred_on = "2026-09-03";
    const intake_item_id = await meal(occurred_on);
    const input = {
      cycle_id,
      occurred_on,
      expected_revision: 2,
      quantity: "45",
      intake_item_id,
      stock: { lot_id, expected_revision: 1 },
    };
    assert.equal((await autoRead()).consumed_quantity, "20");
    for (const effects of [
      ["money.plan.write", "life.meal.read"],
      ["money.plan.write", "life.meal_plan.write"],
    ]) {
      await assert.rejects(
        run("money.record_consumable_use", input, { ...context, effects: new Set(effects) }),
      );
    }
    await assert.rejects(run("money.record_consumable_use", { ...input, quantity: "10" }), /毛重/);
    await assert.rejects(
      run("money.record_consumable_use", { ...input, stock: { lot_id, expected_revision: 2 } }),
      /库存版本/,
    );
    assert.equal(await remaining(), 100);
    const write = command("money.record_consumable_use", input);
    const saved = await executor.execute(context, write);
    assert.equal((await executor.execute(context, write)).replayed, true);
    assert.equal(await remaining(), 55);
    assert.equal((await autoRead()).consumed_quantity, "0");
    assert.equal((await read()).uses?.[0]?.intake_item_id, intake_item_id);
    await assert.rejects(run("money.record_consumable_use", { ...input, expected_revision: 3 }), /重复扣减/);
    await assert.rejects(
      run("life.remove_intake", { item_id: intake_item_id, expected_revision: 1, reason: "误记" }),
      /关联消耗/,
    );
    const later = "2026-09-04";
    const second = {
      ...input,
      occurred_on: later,
      intake_item_id: await meal(later),
      expected_revision: 3,
      quantity: "55",
      stock: { lot_id, expected_revision: 2 },
    };
    const use = await run("money.record_consumable_use", second);
    assert.equal(await remaining(), 0);
    assert.equal((await read()).remaining_quantity, "0");
    const correction = {
      ...second,
      use_id: use.actual_values.use_id,
      reason: "复称",
      quantity: "50",
      expected_revision: 4,
      stock: { lot_id, expected_revision: 3 },
    };
    await run("money.record_consumable_use", correction);
    assert.equal(await remaining(), 5);
    await run("money.record_consumable_use", {
      ...correction,
      state: "voided",
      expected_revision: 5,
      stock: { lot_id, expected_revision: 4 },
    });
    assert.equal(await remaining(), 55);
    assert.equal((await read()).remaining_quantity, "55");
    assert.equal((await autoRead()).consumed_quantity, "20");
    assert.ok(saved.actual_values.use_id);
    assert.equal((await pool.query("select count(*)::int n from money_entries")).rows[0].n, 1);
  },
);

test("waiting for meal edits revalidates the actual intake before debiting a lot", pgOnly, async (t) => {
  const { run, pool, queries, context } = await reviewFixture(t);
  const purchase = await run("life.record_purchase", purchaseInput);
  const cycle_id = purchase.resources.find((row) => row.type === "use_cycle")!.id;
  const cycle = (await queries.moneyPlanning(context, "2026-09")).use_cycles.find(
    (row) => row.id === cycle_id,
  )!;
  const { purchase_item_id, purchase_record_id } = cycle;
  await run("money.set_use_cycle", {
    ...cycleInput,
    cycle_id,
    expected_revision: 1,
    purchase_record_id,
    purchase_item_id,
  });
  const lot = await run("life.set_food_stock", {
    purchase_item_id,
    name: "咖啡",
    unit: "袋",
    quantity: "80",
  });
  const occurred_on = "2026-09-03";
  const meal = await run("life.record_meal", {
    occurred_on,
    time_zone: "Asia/Shanghai",
    meal_type: "snack",
    items: [
      { name: "咖啡", quantity: "1", unit: "袋", estimate: false },
      { name: "牛奶", estimate: false },
    ],
    existing_consumption: { record_id: purchase_record_id, expected_record_revision: 1 },
  });
  const intake_item_id = meal.resources.find((r) => r.type === "intake_item")!.id;
  const edit = await pool.connect();
  try {
    await edit.query("begin");
    await edit.query("select id from meals where id=$1 for update", [meal.actual_values.meal_id]);
    const result = run("money.record_consumable_use", {
      cycle_id,
      expected_revision: 2,
      occurred_on,
      intake_item_id,
      quantity: "1",
      stock: { lot_id: lot.actual_values.lot_id, expected_revision: 1 },
    }).catch((e) => e);
    for (let n = 0; ; n++) {
      const waiting = await edit.query(
        "select 1 from pg_stat_activity where datname=current_database() and pg_backend_pid()=any(pg_blocking_pids(pid))",
      );
      if (waiting.rowCount) break;
      assert.ok(n < 250, "waiting for consumption to reach meal lock");
      await new Promise((resolve) => setTimeout(resolve, 20));
      await edit.query("select pg_stat_clear_snapshot()");
    }
    await edit.query("update intake_items set effective=false,revision=revision+1 where id=$1", [
      intake_item_id,
    ]);
    await edit.query("update meals set revision=revision+1 where id=$1", [meal.actual_values.meal_id]);
    await edit.query("commit");
    assert.match(String(await result), /摄入行有效/);
    assert.equal((await pool.query("select count(*)::int n from consumable_uses")).rows[0].n, 0);
    assert.equal(Number((await pool.query("select quantity from food_stock_lots")).rows[0].quantity), 80);
  } finally {
    await edit.query("rollback");
    edit.release();
  }
});
