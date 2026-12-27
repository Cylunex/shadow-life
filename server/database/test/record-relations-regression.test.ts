import assert from "node:assert/strict";
import test from "node:test";
import { reviewFixture, pgOnly, mealInput } from "./review-fixture.js";

const payment = {
  amount: "20.00",
  currency: "CNY",
  occurred_on: mealInput.occurred_on,
  time_zone: mealInput.time_zone,
};

test(
  "meal list and detail drop a voided payment together and keep other payments on replay",
  pgOnly,
  async (t) => {
    const { run, queries, context, command, executor } = await reviewFixture(t);
    const meal = await run("life.record_meal", { ...mealInput, payment });
    const mealId = String(meal.actual_values.meal_id);
    const listed = async () =>
      (await queries.listMeals(context, { occurred_on: payment.occurred_on })).items[0]!.payments;
    const original = await listed();
    assert.equal(original[0]?.amount, "20.00");
    const extra = await run("life.add_meal_payment", {
      meal_id: mealId,
      expected_meal_revision: 1,
      payment: { ...payment, amount: "2.00" },
    });
    assert.equal((await listed()).length, 2);
    const cancel = command("money.void_entry", {
      record_id: extra.actual_values.record_id,
      expected_revision: 1,
      reason: "误记加餐付款",
    });
    await executor.execute(context, cancel);
    assert.equal((await executor.execute(context, cancel)).replayed, true);
    const detail = await queries.lifeRecord(context, mealId);
    assert.ok(detail.kind === "meal");
    assert.deepEqual(
      detail.payments?.map((row) => row.id),
      original.map((row) => row.id),
    );
    assert.deepEqual(await listed(), original);
    assert.equal((await queries.lifeRecord(context, String(extra.actual_values.record_id))).state, "voided");
  },
);

test(
  "paged meals and budgets keep foreign precision and reject sub-cent CNY corrections",
  pgOnly,
  async (t) => {
    const { run, queries, context } = await reviewFixture(t);
    const period = payment.occurred_on.slice(0, 7);
    await run("money.set_budget", { period, amount: "120.00", currency: "CNY" });
    const meal = await run("life.record_meal", mealInput);
    const extra = await run("life.add_meal_payment", {
      meal_id: meal.actual_values.meal_id,
      expected_meal_revision: 1,
      payment,
    });
    const newer = await run("life.record_meal", { ...mealInput, occurred_on: "2026-09-11" });
    const correction = { ...payment, record_id: extra.actual_values.record_id, reason: "更正实付金额和币种" };
    await assert.rejects(
      run("money.correct_entry", {
        ...correction,
        expected_revision: 1,
        amount: "0.000001",
        currency: "CNY",
      }),
      /分以下/,
    );
    const changes = [
      { currency: "EUR", amount: "12.123456" },
      { currency: "CNY", amount: "0.01" },
    ];
    for (const [index, { currency, amount }] of changes.entries()) {
      await run("money.correct_entry", { ...correction, expected_revision: index + 1, amount, currency });
      const first = await queries.listMeals(context, { limit: 1 });
      assert.equal(first.items[0]?.id, newer.actual_values.meal_id);
      assert.ok(first.next_cursor);
      const list = await queries.listMeals(context, { limit: 1, cursor: first.next_cursor });
      assert.equal(list.items[0]?.id, meal.actual_values.meal_id);
      assert.equal(list.next_cursor, null);
      assert.deepEqual(list.items[0]?.payments, [
        { id: extra.actual_values.money_entry_id, amount, currency, payment_method: null },
      ]);
      const budget = (await queries.moneyPlanning(context, period)).budgets[0]!;
      assert.equal(budget.spent, currency === "CNY" ? "0.010000" : "0");
      const summary = await queries.summarizeMoney(context, { period });
      assert.equal(summary.expense_total, currency === "CNY" ? amount : "0.00");
      assert.equal(summary.totals[0]?.currency, currency);
      assert.equal(summary.totals[0]?.gross_expense, amount);
    }
    const limited = await queries.listMeals(
      { ...context, effects: new Set(["life.meal.read"]) },
      { occurred_on: payment.occurred_on },
    );
    assert.deepEqual(limited.items[0]?.payments, []);
  },
);

test(
  "record detail follows explicit payment and consumption links in both directions with permission projection",
  pgOnly,
  async (t) => {
    const { run, queries, context, pool, unitOfWork } = await reviewFixture(t);
    const meal = await run("life.record_meal", { ...mealInput, payment });
    const mealId = String(meal.actual_values.meal_id);
    const entry = (
      await pool.query(
        "select entry.* from money_entries entry join meal_money_links link on link.money_entry_id=entry.id where link.meal_id=$1",
        [mealId],
      )
    ).rows[0];
    assert.ok(entry);
    const detail = await queries.lifeRecord(context, entry.record_id);
    assert.equal(detail.kind, "record");
    if (detail.kind !== "record") throw new Error("expected record");
    assert.deepEqual(
      detail.meals?.map((item) => item.id),
      [mealId],
    );
    const refund = await run("money.record_refund", {
      original_entry_id: entry.id,
      amount: "2.00",
      currency: "CNY",
      occurred_on: "2026-09-11",
      time_zone: "Asia/Shanghai",
    });
    const refundId = refund.resources.find((resource) => resource.type === "money_entry")!.id;
    assert.equal((await queries.lifeRecord(context, refundId)).related_records?.[0]?.id, entry.record_id);
    assert.equal(
      (await queries.lifeRecord(context, entry.record_id)).related_records?.[0]?.title,
      "关联退款",
    );
    const moneyOnly = await queries.lifeRecord(
      { ...context, effects: new Set(["money.entry.read"]) },
      entry.record_id,
    );
    assert.equal("meals" in moneyOnly, false);
    const mealOnly = await queries.lifeRecord(
      { ...context, effects: new Set(["life.meal.read"]) },
      entry.record_id,
    );
    assert.deepEqual(mealOnly.related_records, []);
    await unitOfWork.ensurePrincipal("subject_unrelated");
    await assert.rejects(
      () => queries.lifeRecord({ ...context, subjectId: "subject_unrelated" }, entry.record_id),
      /not found/,
    );
  },
);

test(
  "linked purchase and trip fare navigation retain subject and current effect boundaries",
  pgOnly,
  async (t) => {
    const { run, queries, context, pool } = await reviewFixture(t);
    const dining = await run("life.record_dining", {
      ...mealInput,
      merchant_name_raw: "餐厅",
      payment,
      sources: [
        { kind: "text", role: "receipt", captured_on: payment.occurred_on, original_text: "合成收据" },
      ],
    });
    const mealId = String(dining.actual_values.meal_id),
      recordId = String(dining.actual_values.consumption_record_id);
    const detail = await queries.lifeRecord(context, mealId);
    assert.ok(detail.kind === "meal" && detail.payments?.[0]?.source_id);
    assert.equal(detail.related_records?.[0]?.id, recordId);
    const moneyOnly = { ...context, effects: new Set(["money.entry.read"]) };
    const restricted = await queries.lifeRecord(moneyOnly, mealId);
    assert.ok(restricted.kind === "meal" && restricted.payments?.[0]);
    assert.equal(restricted.payments[0].id, detail.payments[0].id);
    assert.equal("source_id" in restricted.payments[0], false);
    assert.equal("sources" in restricted, false);
    const trip = await run("travel.create_trip", {
      title: "测试旅行",
      starts_on: "2026-09-10",
      ends_on: "2026-09-12",
      time_zone: "Asia/Shanghai",
    });
    const tripId = String(trip.actual_values.trip_id);
    await run("travel.add_reservation", {
      trip_id: tripId,
      reservation_type: "restaurant",
      title: "午餐预订",
      state: "confirmed",
      fare: { amount: "30.00", currency: "CNY", occurred_on: "2026-09-10", time_zone: "Asia/Shanghai" },
    });
    const entry = (
      await pool.query(
        "select entry.record_id from money_entries entry join reservations reservation on reservation.fare_entry_id=entry.id where reservation.trip_id=$1",
        [tripId],
      )
    ).rows[0];
    const links = (await queries.lifeRecord(context, entry.record_id)).related_records;
    assert.equal(links?.find((link) => link.kind === "trip")?.id, tripId);
    const noTravel = {
      ...context,
      effects: new Set([...context.effects].filter((effect) => effect !== "travel.trip.read")),
    };
    assert.equal(
      (await queries.lifeRecord(noTravel, entry.record_id)).related_records?.some(
        (link) => link.kind === "trip",
      ),
      false,
    );
    const noMoney = { ...context, effects: new Set(["travel.trip.read"]) };
    assert.equal("fare_entry_id" in (await queries.travelTrip(noMoney, tripId)).reservations[0]!, false);
  },
);

test("template and dining payments retain original currency and scale on disk", pgOnly, async (t) => {
  const { run, pool } = await reviewFixture(t);
  const date = { occurred_on: "2026-11-01", time_zone: "Asia/Shanghai" };
  const payment = { ...date, amount: "3.125", currency: "KWD", source_scale: 3 };
  const items = [{ name: "燕麦" }];
  const template = await run("life.save_meal_template", { name: "早餐", items });
  await run("life.record_meal_from_template", {
    ...date,
    template_id: template.actual_values.template_id,
    expected_template_revision: 1,
    meal_type: "breakfast",
    payment,
  });
  await run("life.record_dining", { ...date, meal_type: "lunch", items, payment });
  const rows = await pool.query("select currency, amount, source_scale from money_entries");
  assert.equal(rows.rowCount, 2);
  for (const row of rows.rows)
    assert.deepEqual(row, { currency: "KWD", amount: "3.125000", source_scale: 3 });
});
