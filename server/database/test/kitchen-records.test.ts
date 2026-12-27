import assert from "node:assert/strict";
import test from "node:test";
import { capabilityVisible, capabilityRegistry } from "@shadow/contracts";
import { reviewFixture, pgOnly } from "./review-fixture.js";

test(
  "kitchen records remain exactly addressable beyond browse limits with separate recipe and planning permissions",
  pgOnly,
  async (t) => {
    const f = await reviewFixture(t);
    const date = "2026-11-30";
    const recipe = await f.run("life.save_recipe", {
      title: "番茄汤",
      servings: "2",
      items: [{ name: "番茄", quantity: "2", unit: "个", estimate: false }],
      instructions: "切块",
    });
    const recipeId = String(recipe.actual_values.recipe_id);
    const plan = await f.run("life.save_meal_plan", {
      title: "周一餐单",
      starts_on: date,
      ends_on: date,
      time_zone: "Asia/Shanghai",
      state: "active",
      entries: [
        {
          plan_date: date,
          meal_type: "lunch",
          title: "午餐汤",
          servings: "2",
          recipe_id: recipeId,
          recipe_revision: 1,
        },
      ],
    });
    const planId = String(plan.actual_values.meal_plan_id);
    const lot = await f.run("life.set_food_stock", {
      name: "番茄",
      quantity: "1",
      unit: "个",
      expires_on: "2026-12-05",
      note: "冰箱",
    });
    const lotId = String(lot.actual_values.lot_id);
    const command = f.command("life.build_shopping_list", {
      meal_plan_id: planId,
      expected_meal_plan_revision: 1,
      title: "周一采购",
      shortfall_on: date,
    });
    const list = await f.executor.execute(f.context, command);
    assert.equal((await f.executor.execute(f.context, command)).replayed, true);
    const listId = String(list.actual_values.shopping_list_id);
    const get = (kind: string, id: string, effects = f.context.effects, subject = f.context.subjectId) =>
      f.queries.kitchenRecord({ ...f.context, subjectId: subject, effects }, { kind, id });
    const before = await get("shopping_list", listId);
    assert.ok(before.kind === "shopping_list");
    assert.equal(before.record.meal_plan_revision, 1);
    assert.equal(Number(before.record.items[0]?.quantity), 1);
    const item = before.record.items[0]!;
    await f.run("life.update_shopping_item", {
      shopping_item_id: item.id,
      expected_revision: 1,
      state: "bought",
    });
    await assert.rejects(
      f.run("life.update_shopping_item", {
        shopping_item_id: item.id,
        expected_revision: 1,
        state: "skipped",
      }),
      /revision/i,
    );
    const needPlan = new Set<string>(["life.meal_plan.read"]),
      needRecipe = new Set<string>(["life.meal.read"]);
    assert.ok(capabilityVisible(capabilityRegistry["life.kitchen_record"], needPlan));
    assert.ok(capabilityVisible(capabilityRegistry["life.kitchen_record"], needRecipe));
    await f.pool.query(
      "insert into meal_plans(id,subject_id,title,starts_on,ends_on,time_zone,state,updated_at) select 'meal_plan_other_'||g,$1,'同名新餐单',$2,$2,'Asia/Shanghai','active',now()+interval '1 day' from generate_series(1,60) g",
      [f.context.subjectId, date],
    );
    await f.pool.query(
      "insert into food_stock_lots(id,subject_id,name,quantity,unit,expires_on) select 'food_stock_other_'||g,$1,'其他',1,'个','2026-11-28' from generate_series(1,120) g",
      [f.context.subjectId],
    );
    await f.pool.query(
      "insert into recipes(id,subject_id,title,servings,state,updated_at) select 'recipe_other_'||g,$1,'同名',1,'active',now()+interval '1 day' from generate_series(1,105) g",
      [f.context.subjectId],
    );
    const browsing = await f.queries.mealPlanning(f.context, { on: date, limit: 50 });
    assert.equal(browsing.stock_truncated, true);
    assert.ok(
      !browsing.meal_plans.some((v) => v.id === planId) &&
        !browsing.stock_lots.some((v) => v.id === lotId) &&
        !browsing.shopping_lists.some((v) => v.id === listId),
    );
    assert.ok(
      !(await f.queries.foodCatalog(f.context, { limit: 100 })).recipes.some((v) => v.id === recipeId),
    );
    for (const [kind, id] of [
      ["meal_plan", planId],
      ["food_stock_lot", lotId],
      ["shopping_list", listId],
      ["recipe", recipeId],
    ] as const) {
      const effects = kind === "recipe" ? needRecipe : needPlan;
      const result = await get(kind, id, effects);
      assert.equal(result.kind, kind);
      assert.equal(result.record.id, id);
      await assert.rejects(get(kind, id, kind === "recipe" ? needPlan : needRecipe), /permission|denied/i);
      await assert.rejects(get(kind, id, effects, "subject_other_kitchen"), /not found/i);
      if (result.kind === "shopping_list") {
        assert.equal(result.record.items[0]?.state, "bought");
        assert.equal(result.record.state, "completed");
      }
      if (result.kind === "meal_plan") {
        assert.equal(result.record.entries[0]?.recipe_snapshot?.recipe.id, recipeId);
        assert.deepEqual([result.record.entries[0]?.id], item.source_entry_ids);
      }
    }
    await assert.rejects(get("shopping_list", planId), /not found/i);
    const firstDay = await f.queries.mealPlanning(f.context, { plan_date: date, limit: 1 });
    assert.equal(firstDay.plan_date, date);
    assert.deepEqual(
      firstDay.meal_plans.map((p) => p.id),
      [planId],
    );
    assert.equal(firstDay.next_plan_id, null);
    await f.run("life.save_meal_plan", {
      title: "当天的另一餐单",
      starts_on: date,
      ends_on: date,
      time_zone: "Asia/Shanghai",
      entries: [{ plan_date: date, meal_type: "dinner", title: "烤面包", servings: "1" }],
    });
    const first = await f.queries.mealPlanning(f.context, { plan_date: date, limit: 1 });
    const second = await f.queries.mealPlanning(f.context, {
      plan_date: date,
      after_plan_id: first.next_plan_id,
      limit: 1,
    });
    assert.ok(first.next_plan_id && first.meal_plans[0]!.id !== second.meal_plans[0]!.id);
    assert.equal(second.next_plan_id, null);
    assert.equal(
      (await f.queries.mealPlanning(f.context, { plan_date: "2022-01-01", limit: 1 })).meal_plans.length,
      0,
    );
    await assert.rejects(f.queries.mealPlanning(f.context, { after_plan_id: planId }), /invalid/);
  },
);
