import assert from "node:assert/strict";
import test from "node:test";
import { pgOnly, reviewFixture } from "./review-fixture.js";

test("consumption statistics keep order, meal, item and refund facts deduplicated", pgOnly, async (t) => {
  const { run, queries, context, pool, unitOfWork } = await reviewFixture(t);
  const purchase = await run("life.record_purchase", {
    scene: "delivery",
    merchant_name_raw: "示例饭店（人民广场店）",
    occurred_on: "2026-09-01",
    occurred_at: "2026-08-31T16:30:00Z",
    time_zone: "Asia/Shanghai",
    items: [
      { raw_name: "牛肉饭", quantity: "1", unit: "份", line_amount: "28.00" },
      { raw_name: "包装费", quantity: "1", unit: "份", line_amount: "2.00" },
    ],
    payment: { amount: "30.00", currency: "CNY", occurred_on: "2026-09-01", time_zone: "Asia/Shanghai" },
  });
  const meal = await run("life.record_meal", {
    occurred_on: "2026-09-01",
    occurred_at: "2026-09-01T04:40:00Z",
    time_zone: "Asia/Shanghai",
    meal_type: "lunch",
    items: [{ name: "牛肉饭", quantity: "1", unit: "份", consumed_fraction: "0.8", estimate: false }],
  });
  // Existing records may already have revisions; the association receipt must not invent revision 1.
  await pool.query("update meals set revision=3 where id=$1", [meal.actual_values.meal_id]);
  await pool.query("update consumption_records set revision=4 where id=$1", [
    purchase.actual_values.record_id,
  ]);
  const link = await run("life.link_meal_consumption", {
    meal_id: meal.actual_values.meal_id,
    consumption_record_id: purchase.actual_values.record_id,
    evidence: "user_confirmed",
  });
  assert.equal(link.resources.find((ref) => ref.type === "meal")?.revision, 3);
  assert.equal(link.resources.find((ref) => ref.type === "consumption_record")?.revision, 4);
  const linked = await queries.lifeRecord(context, purchase.actual_values.record_id as string);
  assert.ok(linked.kind === "record" && linked.meals?.some((row) => row.id === meal.actual_values.meal_id));
  await run("money.record_refund", {
    original_entry_id: purchase.actual_values.money_entry_id,
    amount: "5.00",
    currency: "CNY",
    occurred_on: "2026-09-10",
    time_zone: "Asia/Shanghai",
  });
  const input = {
    from_on: "2026-09-01",
    to_on_exclusive: "2026-10-01",
    time_zone: "Asia/Shanghai",
    currency: "CNY",
    limit: 20,
  };
  const result = await queries.consumptionStats(context, input);
  assert.equal(result.coverage.orders, 1);
  assert.equal(result.coverage.meal_linked_orders, 1);
  assert.equal(result.coverage.excluded_service_lines, 1);
  assert.deepEqual(result.monthly[0]?.spend, [{ currency: "CNY", gross: "30", refund: "5", net: "25" }]);
  assert.equal(result.items.find((item) => item.canonical_name === "牛肉饭")?.purchased_orders, 1);
  assert.equal(result.items.find((item) => item.canonical_name === "牛肉饭")?.confirmed_consumptions, 1);
  assert.deepEqual(
    result.items
      .find((item) => item.canonical_name === "牛肉饭")
      ?.quantities.map((row) => [row.basis, row.quantity]),
    [
      ["consumed", "0.8"],
      ["purchased", "1"],
    ],
  );
  assert.equal(
    result.items.some((item) => item.canonical_name === "包装费"),
    false,
  );
  const mealOnly = await queries.consumptionStats(
    { ...context, effects: new Set(["life.meal.read"]) },
    input,
  );
  assert.equal(mealOnly.coverage.money_authorized, false);
  assert.deepEqual(mealOnly.monthly[0]?.spend, []);
  const window = { fromOn: input.from_on, toOnExclusive: input.to_on_exclusive, timeZone: input.time_zone };
  const orders = await unitOfWork.read((store) => store.diningPurchases(context.subjectId, window));
  assert.equal(orders.length, 1);
  assert.equal(orders[0]?.purchase_amount, null);
  assert.equal(orders[0]?.expense, null);
  assert.deepEqual(orders[0]?.refunds, []);
  assert.ok(orders[0]?.items.every((item) => item.line_amount === null));
  assert.deepEqual(orders[0]?.meal_ids, [meal.actual_values.meal_id]);
  const previousWindow = { ...window, fromOn: "2026-08-01", toOnExclusive: "2026-09-01" };
  assert.deepEqual(
    await unitOfWork.read((store) => store.diningPurchases(context.subjectId, previousWindow)),
    [],
  );
  await assert.rejects(
    () =>
      queries.consumptionStats(
        { ...context, effects: new Set(["life.meal.read"]) },
        { ...input, merchant_rank_by: "net_spend" },
      ),
    /money.entry.read/,
  );
  await pool.query("update consumption_records set state='voided', voided_at=now() where id=$1", [
    purchase.actual_values.record_id,
  ]);
  const unlinked = await queries.consumptionStats(context, { ...input, scopes: ["unknown"] });
  assert.equal(unlinked.coverage.orders, 0);
  assert.equal(unlinked.monthly[0]?.confirmed_meals, 1);
});
