import test from "node:test";
import assert from "node:assert/strict";
import { reviewFixture, pgOnly } from "./review-fixture.js";
import { parseGpx, serializeGpx, trackDistanceMeters } from "@shadow/kernel";
const on = "2026-09-10",
  time_zone = "Asia/Shanghai";
test(
  "document filters combine current tags, inclusive document dates, shortcuts and bound cursors",
  pgOnly,
  async (t) => {
    const { run, queries, context } = await reviewFixture(t);
    for (const [index, date] of [on, on, "2026-09-11", null, on].entries()) {
      const item = await run("library.capture", {
        item_type: "note",
        title: "原件",
        text: "原件",
        tags: ["旧"],
      });
      await run("library.revise", {
        item_id: item.actual_values.library_item_id,
        expected_revision: 1,
        title: "凭证" + index,
        category: "电子发票",
        document_date: date,
        tags: [index === 4 ? "报销单" : "报销"],
        text: "正文",
        reason: "核对",
      });
    }
    const filters = { document_from: on, document_to: on, document_kind: "发票", tag: "报销", limit: 1 };
    const page = await queries.listDomain(context, "library", filters);
    assert.ok(page.next_cursor);
    const next = await queries.listDomain(context, "library", { ...filters, cursor: page.next_cursor });
    assert.equal(next.next_cursor, null);
    assert.notEqual(page.items[0]!.id, next.items[0]!.id);
    await assert.rejects(
      queries.listDomain(context, "library", { ...filters, tag: "旧", cursor: page.next_cursor }),
    );
    assert.equal((await queries.listDomain(context, "library", { ...filters, tag: "旧" })).items.length, 0);
    await assert.rejects(queries.listDomain(context, "library", { ...filters, document_to: "2026-09-01" }));
  },
);

const gpx =
  '<gpx><trk><trkseg><trkpt lat="0" lon="0"/><trkpt lat="0" lon="1"/></trkseg><trkseg><trkpt lat="30" lon="20"/></trkseg></trk></gpx>';
test("GPX distance ignores gaps between segments and survives round trip", () => {
  const { points } = parseGpx(gpx);
  assert.equal(points.length, 3);
  assert.equal(trackDistanceMeters(points), 111195);
  assert.deepEqual(parseGpx(serializeGpx("路线", [{ name: "测试", points }])).points, points);
});
test(
  "trip summary uses confirmed personal expenses and hides amounts without money access",
  pgOnly,
  async (t) => {
    const { run, queries, context, pool } = await reviewFixture(t);
    const trip_id = (
      await run("travel.create_trip", { title: "环线", starts_on: on, ends_on: on, time_zone })
    ).actual_values.trip_id;
    await run("travel.import_track", { trip_id, gpx });
    for (const entry_type of ["income", "expense"]) {
      const entry = await run("money.record_entry", {
        entry_type,
        amount: "18.50",
        currency: "CNY",
        occurred_on: on,
        time_zone,
      });
      await pool.query("insert into trip_money_links(trip_id,money_entry_id,subject_id) values($1,$2,$3)", [
        trip_id,
        entry.actual_values.money_entry_id,
        context.subjectId,
      ]);
    }
    const page = await queries.travelWorkspace(context, { trip_id });
    assert.deepEqual(page.trip_spending, [{ entries: 1, currency: "CNY", amount: "18.500000" }]);
    assert.equal(page.tracks[0]?.distance_m, 111195);
    assert.equal(page.visits.length, 0);
    assert.equal(
      (await queries.travelWorkspace({ ...context, effects: new Set(["travel.trip.read"]) }, { trip_id }))
        .trip_spending,
      undefined,
    );
  },
);

test(
  "daily kitchen estimates aggregate across plans and authorized stock takes undo by exact batch",
  pgOnly,
  async (t) => {
    const { run, queries, context, pool, executor, command } = await reviewFixture(t);
    const stock = async (quantity: string, expires_on: string) =>
      String(
        (await run("life.set_food_stock", { name: "牛奶", quantity, unit: "ml", expires_on })).actual_values
          .lot_id,
      );
    const second = await stock("200", "2026-09-12"),
      first = await stock("100", on),
      expired = await stock("900", "2026-09-01");
    const dish = await run("life.save_recipe", {
      title: "奶茶",
      servings: "2",
      state: "active",
      items: [
        { name: "牛奶", quantity: "500", unit: "ml", estimate: false },
        { name: "茶", quantity: "2", unit: "袋", estimate: false },
      ],
    });
    for (const state of ["active", "active", "draft", "cancelled"])
      await run("life.save_meal_plan", {
        title: "餐单",
        starts_on: on,
        ends_on: on,
        time_zone,
        state,
        entries: [
          {
            plan_date: on,
            title: "奶茶",
            meal_type: "dinner",
            servings: "1",
            recipe_id: dish.actual_values.recipe_id,
            recipe_revision: 1,
          },
        ],
      });
    await run("life.record_purchase", {
      occurred_on: on,
      time_zone,
      scene: "offline_purchase",
      merchant_name_raw: "社区店",
      items: [{ raw_name: "牛奶", quantity: "1", unit: "L", line_amount: "12.00" }],
    });
    await run("money.set_budget", { period: "2026-09", category: null, currency: "CNY", amount: "30.00" });
    const read = () => queries.kitchenDay(context, { on });
    const page = await read();
    assert.equal(page.meals.length, 2);
    assert.equal(page.needs[0]?.missing, "200");
    assert.equal(page.needs[1]?.missing, null);
    assert.equal(page.needs[0]?.quote?.amount, "2.400000");
    assert.equal(page.estimates?.[0]?.budget, "30.000000");
    const hidden = await queries.kitchenDay(
      { ...context, effects: new Set(["life.meal_plan.read"]) },
      { on },
    );
    assert.equal(hidden.estimates, undefined);
    assert.equal(hidden.needs[0]?.quote, undefined);
    assert.deepEqual(
      page.meals[0]?.ingredients[0]?.lots.map((l) => l.suggested),
      ["100", "150"],
    );
    const line = (lot_id: string, quantity: string, expected_revision = 1) => ({
      lot_id,
      quantity,
      expected_revision,
    });
    const base = { action: "take", entry_id: page.meals[0]!.entry_id, expected_plan_revision: 1, on };
    for (const invalid of [line(expired, "1"), line(second, "201"), line(second, "1", 2), line(first, "1")])
      await assert.rejects(run("life.recipe_stock", { ...base, lots: [line(first, "25"), invalid] }));
    const input = { ...base, lots: [line(first, "75.123456"), line(second, "110")] };
    const intent = command("life.recipe_stock", input);
    const take = await executor.execute(context, intent);
    assert.equal((await executor.execute(context, intent)).replayed, true);
    assert.equal((await read()).meals.length, 1);
    assert.equal((await read()).needs[0]?.available, "114.876544");
    await assert.rejects(run("life.recipe_stock", { ...base, lots: [line(second, "1", 2)] }));
    const next = await run("life.recipe_stock", {
      ...base,
      entry_id: page.meals[1]!.entry_id,
      lots: [line(second, "50", 2)],
    });
    const undo = { action: "undo", take_id: take.actual_values.take_id };
    await run("life.recipe_stock", undo);
    assert.equal((await read()).needs[0]?.available, "250");
    await assert.rejects(run("life.recipe_stock", undo));
    await run("life.set_food_stock", {
      lot_id: second,
      expected_revision: 4,
      name: "牛奶",
      quantity: "12",
      unit: "ml",
    });
    await assert.rejects(
      run("life.recipe_stock", { action: "undo", take_id: next.actual_values.take_id }),
      /盘点/,
    );
    assert.equal((await read()).takes.length, 1);
    assert.equal((await pool.query("select count(*)::int n from money_entries")).rows[0].n, 0);
  },
);

test(
  "fractional serving, concurrent take and changed plans preserve a single reversible stock fact",
  pgOnly,
  async (t) => {
    const { run, queries, context } = await reviewFixture(t);
    const lot = await run("life.set_food_stock", { name: "牛奶", quantity: "10", unit: "ml" });
    const dish = await run("life.save_recipe", {
      title: "牛奶",
      servings: "3",
      state: "active",
      items: [{ name: "牛奶", unit: "ml", quantity: "1", estimate: false }],
    });
    const input = {
      title: "晚餐",
      starts_on: on,
      ends_on: on,
      time_zone,
      state: "active",
      entries: [
        {
          plan_date: on,
          title: "牛奶",
          meal_type: "dinner",
          servings: "1",
          recipe_id: dish.actual_values.recipe_id,
          recipe_revision: 1,
        },
      ],
    };
    const plan = await run("life.save_meal_plan", input);
    const meal = (await queries.kitchenDay(context, { on })).meals[0]!;
    assert.equal(meal.ingredients[0]?.required, "0.333333");
    const command = {
      action: "take",
      on,
      entry_id: meal.entry_id,
      expected_plan_revision: 1,
      lots: [{ lot_id: lot.actual_values.lot_id, expected_revision: 1, quantity: "0.4" }],
    };
    await assert.rejects(
      run("life.recipe_stock", command, { ...context, effects: new Set(["life.meal_plan.read"]) }),
    );
    const results = await Promise.allSettled([
      run("life.recipe_stock", command),
      run("life.recipe_stock", command),
    ]);
    assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
    await run("life.save_meal_plan", {
      ...input,
      meal_plan_id: plan.actual_values.meal_plan_id,
      expected_revision: 1,
      state: "cancelled",
      reason: "取消后续安排",
    });
    const saved = (await queries.kitchenDay(context, { on })).takes[0]!;
    assert.equal(saved.lots[0]?.quantity, "0.4");
    await run("life.recipe_stock", { action: "undo", take_id: saved.take_id });
    assert.equal((await queries.mealPlanning(context, {})).stock_lots[0]?.quantity, "10");
  },
);
