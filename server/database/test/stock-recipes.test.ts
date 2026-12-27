import test from "node:test";
import assert from "node:assert/strict";
import { pgOnly, reviewFixture } from "./review-fixture.js";
test(
  "expiry recipe matching sums valid batches, uses complete inventory and writes only actual shortfalls",
  pgOnly,
  async (t) => {
    const { run, queries, context } = await reviewFixture(t),
      on = "2026-11-13";
    const stock = (name: string, quantity: string, unit: string, expires_on: string) =>
      run("life.set_food_stock", { name, quantity, unit, expires_on });
    const selected = await stock("鸡蛋", "2", "个", on);
    await stock("鸡蛋", "2", "个", "2026-11-14");
    const expired = await stock("鸡蛋", "8", "个", "2026-11-12");
    await stock("番茄", "1", "个", on);
    await stock("面粉", "5", "袋", on);
    const ingredient = (name: string, quantity: string, unit: string) => ({
      name,
      quantity,
      unit,
      estimate: false,
    });
    const base = ingredient("鸡蛋", "4", "个");
    const recipe = (title: string, items: ReturnType<typeof ingredient>[]) =>
      run("life.save_recipe", { title, servings: "2", items, state: "active" });
    await recipe("煮蛋", [base]);
    const dish = await recipe("番茄炒蛋", [base, ingredient("番茄", "2", "个")]);
    await recipe("蛋饼", [base, ingredient("面粉", "100", "克")]);
    const read = (lot_id: unknown) => queries.stockRecipes(context, { lot_id, on });
    const result = await read(selected.actual_values.food_stock_lot_id ?? selected.resources[0]!.id);
    assert.deepEqual(
      result.items.map((r) => [r.title, r.short_count, r.unknown_count]),
      [
        ["煮蛋", 0, 0],
        ["番茄炒蛋", 1, 0],
        ["蛋饼", 0, 1],
      ],
    );
    assert.deepEqual((await read(expired.resources[0]!.id)).items, []);
    const plan = await run("life.save_meal_plan", {
      title: "午饭",
      starts_on: on,
      ends_on: on,
      time_zone: "Asia/Shanghai",
      entries: [
        {
          title: "番茄炒蛋",
          meal_type: "lunch",
          plan_date: on,
          servings: "2",
          recipe_id: dish.actual_values.recipe_id,
          recipe_revision: 1,
        },
      ],
    });
    const list = await run("life.build_shopping_list", {
      meal_plan_id: plan.actual_values.meal_plan_id,
      expected_meal_plan_revision: 1,
      title: "缺项",
      shortfall_on: on,
    });
    const resultList = (await queries.mealPlanning(context, { limit: 10 })).shopping_lists.find(
      (l) => l.id === list.actual_values.shopping_list_id,
    );
    assert.equal(resultList!.required_on, null);
    assert.equal(resultList!.shortfall_on, on);
    assert.equal(resultList!.items[0]?.stock_check, null);
    assert.deepEqual(
      resultList!.items.map((r) => [r.name, Number(r.quantity), r.unit]),
      [["番茄", 1, "个"]],
    );
  },
);

test(
  "bought lines record actual stock once, preserving list quantities and purchase provenance",
  pgOnly,
  async (t) => {
    const { run, queries, context, unitOfWork, pool } = await reviewFixture(t);
    const on = "2026-11-13";
    const plan = await run("life.save_meal_plan", {
      title: "晚餐",
      starts_on: on,
      ends_on: on,
      time_zone: "Asia/Shanghai",
      entries: [{ title: "汤", meal_type: "dinner", plan_date: on, servings: "2" }],
    });
    const list = await run("life.build_shopping_list", {
      meal_plan_id: plan.actual_values.meal_plan_id,
      expected_meal_plan_revision: 1,
      title: "采购",
      extras: [{ name: "番茄", quantity: "1", unit: "个" }, { name: "蛋" }],
    });
    async function read() {
      const result = await queries.kitchenRecord(context, {
        kind: "shopping_list",
        id: list.actual_values.shopping_list_id,
      });
      assert.ok(result.kind === "shopping_list");
      return result.record.items;
    }
    const items = await read(),
      tomato = items.find((i) => i.name === "番茄")!,
      egg = items.find((i) => i.name === "蛋")!;
    const input = {
      shopping_item_id: tomato.id,
      expected_shopping_item_revision: 2,
      name: "番茄",
      unit: "个",
      quantity: "3",
    };
    const stock = (values: object) => run("life.set_food_stock", values);
    await assert.rejects(stock({ ...input, expected_shopping_item_revision: 1 }), /已买项/);
    await run("life.update_shopping_item", {
      shopping_item_id: tomato.id,
      expected_revision: 1,
      state: "bought",
    });
    assert.equal((await pool.query("select * from food_stock_lots")).rowCount, 0);
    await assert.rejects(stock({ ...input, expected_shopping_item_revision: 1 }), /已变化/);
    await assert.rejects(stock({ ...input, quantity: "0" }));
    await assert.rejects(stock({ ...input, purchase_item_id: "purchase_item_unknown" }), /已变化/);
    const other = { ...context, subjectId: "subject_other_buyer", actorId: "subject_other_buyer" };
    await unitOfWork.ensurePrincipal(other.subjectId);
    await assert.rejects(run("life.set_food_stock", input, other), /已变化/);
    await assert.rejects(
      run("life.set_food_stock", input, { ...context, effects: new Set(["life.meal_plan.write"]) }),
    );
    const results = await Promise.all([stock(input), stock(input)]);
    const id = results[0]!.actual_values.lot_id;
    assert.equal(results[1]!.actual_values.lot_id, id);
    assert.equal(results.filter((r) => r.actual_values.reused).length, 1);
    assert.equal(results[0]!.actual_values.shopping_item_id, tomato.id);
    const after = (await read()).find((i) => i.id === tomato.id)!;
    assert.equal(after.stock_lot_id, id);
    assert.equal(Number(after.quantity), 1);
    await stock({ lot_id: id, expected_revision: 1, name: "番茄", unit: "个", quantity: "0" });
    await run("life.update_shopping_item", {
      shopping_item_id: tomato.id,
      expected_revision: 2,
      state: "needed",
    });
    await run("life.update_shopping_item", {
      shopping_item_id: tomato.id,
      expected_revision: 3,
      state: "bought",
    });
    assert.equal((await stock({ ...input, expected_shopping_item_revision: 4 })).actual_values.quantity, "0");
    const purchase = await run("life.record_purchase", {
      occurred_on: on,
      time_zone: "Asia/Shanghai",
      scene: "offline_purchase",
      items: [{ raw_name: "蛋", quantity: "1", unit: "盒" }],
    });
    const purchase_item_id = purchase.resources.find((r) => r.type === "purchase_item")!.id;
    await run("life.update_shopping_item", {
      shopping_item_id: egg.id,
      expected_revision: 1,
      state: "bought",
      purchase_item_id,
    });
    const eggInput = { ...input, shopping_item_id: egg.id, name: "鸡蛋", unit: "枚", quantity: "6" };
    await assert.rejects(stock(eggInput), /已变化/);
    const eggs = await stock({ ...eggInput, purchase_item_id });
    assert.equal(
      (await stock({ purchase_item_id, name: "鸡蛋", unit: "枚", quantity: "8" })).actual_values.lot_id,
      eggs.actual_values.lot_id,
    );
    assert.equal((await read()).find((i) => i.id === egg.id)?.stock_lot_id, eggs.actual_values.lot_id);
    assert.equal((await pool.query("select * from food_stock_lots")).rowCount, 2);
  },
);
