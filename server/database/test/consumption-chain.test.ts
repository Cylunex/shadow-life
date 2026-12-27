import assert from "node:assert/strict";
import test from "node:test";
import { pgOnly, reviewFixture, mealInput } from "./review-fixture.js";

const date = { occurred_on: "2026-09-10", time_zone: "Asia/Shanghai" };
test(
  "consumption list includes unpaid purchases once and keeps payment-only permissions",
  pgOnly,
  async (t) => {
    const f = await reviewFixture(t);
    const unpaid = await f.run("life.record_purchase", {
      ...date,
      scene: "offline_purchase",
      merchant_name_raw: "未付款示例店",
      items: [{ raw_name: "水果" }],
    });
    const paid = await f.run("life.record_purchase", {
      ...date,
      scene: "delivery",
      merchant_name_raw: "已付款示例店",
      items: [{ raw_name: "米饭" }],
      payment: { ...date, amount: "20.00", currency: "CNY" },
    });
    const first = await f.queries.listDomain(f.context, "money", { limit: 1 });
    assert.ok(first.next_cursor);
    const second = await f.queries.listDomain(f.context, "money", { limit: 1, cursor: first.next_cursor });
    const rows = [...first.items, ...second.items];
    assert.equal(new Set(rows.map((row) => row.record_id)).size, 2);
    assert.equal(rows.find((row) => row.record_id === unpaid.actual_values.record_id)?.amount, null);
    assert.equal(rows.filter((row) => row.record_id === paid.actual_values.record_id).length, 1);
    const restricted = await f.queries.listDomain(
      { ...f.context, effects: new Set(["money.entry.read"]) },
      "money",
    );
    assert.equal(restricted.items.length, 1);
    assert.equal(restricted.items[0]?.kind, "money_entry");
    const searched = await f.queries.listDomain(f.context, "money", { query: "未付款示例店" });
    assert.equal(searched.items[0]?.record_id, unpaid.actual_values.record_id);
  },
);

test(
  "a meal linked to payment-only consumption is navigable both ways without double counting",
  pgOnly,
  async (t) => {
    const f = await reviewFixture(t);
    const payment = await f.run("money.record_entry", {
      ...date,
      entry_type: "expense",
      amount: "25.00",
      currency: "CNY",
      counterparty: "示例午餐",
      source: { kind: "text", captured_on: date.occurred_on, original_text: "合成邮件付款凭证" },
    });
    const meal = await f.run("life.record_meal", mealInput);
    await f.run("life.link_meal_consumption", {
      meal_id: meal.actual_values.meal_id,
      consumption_record_id: payment.actual_values.record_id,
      evidence: "user_confirmed",
    });
    const detail = await f.queries.lifeRecord(f.context, payment.actual_values.record_id as string);
    assert.ok(detail.kind === "record");
    assert.equal(detail.meals?.[0]?.id, meal.actual_values.meal_id);
    assert.equal(detail.sources?.[0]?.original_text, "合成邮件付款凭证");
    const reverse = await f.queries.lifeRecord(f.context, meal.actual_values.meal_id as string);
    assert.equal(reverse.related_records?.[0]?.id, payment.actual_values.record_id);
    assert.match(reverse.related_records![0]!.supporting, /手动确认关联/);
    const restricted = await f.queries.lifeRecord(
      { ...f.context, effects: new Set(["life.meal.read"]) },
      meal.actual_values.meal_id as string,
    );
    assert.deepEqual(restricted.related_records, []);
    assert.equal((await f.pool.query("select count(*)::int n from money_entries")).rows[0].n, 1);
    assert.equal((await f.pool.query("select count(*)::int n from meals")).rows[0].n, 1);
  },
);

test(
  "direct meal payment exposes its original and voided facts cannot create new links",
  pgOnly,
  async (t) => {
    const f = await reviewFixture(t);
    const meal = await f.run("life.record_meal", {
      ...mealInput,
      source: { kind: "text", captured_on: date.occurred_on, original_text: "合成手动午餐" },
      payment: { ...date, amount: "12.00", currency: "CNY", note: "合成付款" },
    });
    const recordId = meal.actual_values.record_id as string,
      mealId = meal.actual_values.meal_id as string;
    const search = async () =>
      (await f.queries.lifeSearch(f.context, { q: "合成", types: ["meals", "money"] })).items;
    assert.ok((await search()).some((row) => row.id === mealId));
    const detail = await f.queries.lifeRecord(f.context, recordId);
    assert.ok(detail.kind === "record");
    assert.equal(detail.sources?.[0]?.original_text, "合成手动午餐");
    await f.pool.query("update meals set state='deleted' where id=$1", [mealId]);
    assert.ok(!(await search()).some((row) => row.id === mealId));
    assert.ok((await search()).some((row) => row.record_id === recordId));
    const removed = await f.queries.lifeRecord(f.context, recordId);
    assert.ok(removed.kind === "record");
    assert.deepEqual(removed.meals, []);
    assert.deepEqual(removed.sources, []);
    await assert.rejects(
      () =>
        f.run("life.link_meal_consumption", {
          meal_id: mealId,
          consumption_record_id: recordId,
          evidence: "user_confirmed",
        }),
      /active meal/,
    );
    await f.pool.query("update meals set state='active' where id=$1", [mealId]);
    await f.pool.query("update consumption_records set state='voided',voided_at=now() where id=$1", [
      recordId,
    ]);
    await assert.rejects(
      () =>
        f.run("life.link_meal_consumption", {
          meal_id: mealId,
          consumption_record_id: recordId,
          evidence: "user_confirmed",
        }),
      /confirmed consumption/,
    );
    assert.ok(!(await search()).some((row) => row.record_id === recordId));
    const reverse = await f.queries.lifeRecord(f.context, mealId);
    assert.ok(reverse.kind === "meal");
    assert.deepEqual(reverse.payments, []);
  },
);

test(
  "direct meal links serialize competing claims and distinguish purchases from unrelated money",
  pgOnly,
  async (t) => {
    const f = await reviewFixture(t);
    const meal = async () => String((await f.run("life.record_meal", mealInput)).actual_values.meal_id);
    const [first, second] = await Promise.all([meal(), meal()]);
    const entry = async (entry_type: string) =>
      String(
        (await f.run("money.record_entry", { ...date, entry_type, amount: "8.00", currency: "CNY" }))
          .actual_values.record_id,
      );
    const link = (meal_id: string, consumption_record_id: string) =>
      f.run("life.link_meal_consumption", { meal_id, consumption_record_id, evidence: "user_confirmed" });
    await assert.rejects(link(first, await entry("income")), /confirmed consumption/);
    const expense = await entry("expense");
    const race = await Promise.allSettled([link(first, expense), link(second, expense)]);
    assert.equal(race.filter((result) => result.status === "fulfilled").length, 1);
    const winner = race[0]!.status === "fulfilled" ? first : second;
    await link(winner, expense);
    const direct = await f.run("life.record_meal", {
      ...mealInput,
      payment: { ...date, amount: "8.00", currency: "CNY" },
    });
    await assert.rejects(link(first, String(direct.actual_values.record_id)), /同日同餐次/);
    const unpaid = await f.run("life.record_purchase", {
      ...date,
      scene: "delivery",
      items: [{ raw_name: "盒饭" }],
    });
    await link(first, String(unpaid.actual_values.record_id));
  },
);

test(
  "expected revision checks an unpaid purchase independently of payment eligibility",
  pgOnly,
  async (t) => {
    const f = await reviewFixture(t);
    const purchase = await f.run("life.record_purchase", {
      ...date,
      scene: "delivery",
      items: [{ raw_name: "合成咖喱鸡" }],
    });
    const id = String(purchase.actual_values.record_id);
    const meal = await f.run("life.record_meal", mealInput);
    const input = {
      meal_id: meal.actual_values.meal_id,
      consumption_record_id: id,
      evidence: "user_confirmed",
    };
    await assert.rejects(
      () => f.run("life.link_meal_consumption", { ...input, expected_record_revision: 2 }),
      /原消费已变更/u,
    );
    assert.equal((await f.pool.query("select count(*)::int n from meal_consumption_links")).rows[0].n, 0);
    const writeOnly = {
      ...f.context,
      effects: new Set(["life.meal.write", "life.purchase.write"]) as typeof f.context.effects,
    };
    await f.run("life.link_meal_consumption", { ...input, expected_record_revision: 1 }, writeOnly);
    await f.run("life.link_meal_consumption", input, writeOnly);
    const record = await f.queries.lifeRecord(f.context, id);
    assert.ok(record.kind === "record");
    assert.equal(record.meals?.[0]?.id, meal.actual_values.meal_id);
    assert.equal(record.money_entry, null);
  },
);

test(
  "one purchase can feed separate snacks without multiplying spend or accepting a duplicate",
  pgOnly,
  async (t) => {
    const { run, queries, context, pool } = await reviewFixture(t);
    const day = { occurred_on: "2026-12-26", time_zone: "Asia/Shanghai" };
    const purchase = await run("life.record_purchase", {
      ...day,
      scene: "offline_purchase",
      merchant_name_raw: "焙壳",
      items: [
        { raw_name: "泡芙", quantity: "10", unit: "个" },
        { raw_name: "蛋挞", quantity: "3", unit: "个" },
      ],
      payment: { ...day, amount: "43.50", currency: "CNY" },
    });
    const record_id = String(purchase.actual_values.record_id);
    const existing_consumption = { record_id, expected_record_revision: 1 };
    const item = (name: string, quantity: string) => ({ name, quantity, unit: "个", estimate: false });
    const first = {
      ...day,
      meal_type: "snack",
      occurred_at: "2026-12-26T09:30:00Z",
      items: [item("泡芙", "10"), item("蛋挞", "1")],
      existing_consumption,
    };
    await run("life.record_meal", first);
    await assert.rejects(
      run("life.record_meal", { ...first, items: [...first.items].reverse() }),
      /同日同餐次/,
    );
    const later = {
      ...day,
      meal_type: "snack",
      occurred_at: "2026-12-26T12:00:00Z",
      items: [item("蛋挞", "2")],
    };
    const saved = await run("life.record_meal", later);
    const link = {
      meal_id: saved.actual_values.meal_id,
      consumption_record_id: record_id,
      evidence: "user_confirmed",
    };
    await run("life.link_meal_consumption", link);
    await run("life.link_meal_consumption", link);
    const detail = await queries.lifeRecord(context, record_id);
    assert.ok(detail.kind === "record");
    assert.equal(detail.meals?.length, 2);
    assert.equal((await pool.query("select count(*)::int n from meals")).rows[0].n, 2);
    const result = await queries.consumptionStats(context, {
      from_on: day.occurred_on,
      to_on_exclusive: "2026-12-27",
      time_zone: day.time_zone,
      currency: "CNY",
      limit: 20,
    });
    assert.equal(result.coverage.meal_linked_orders, 1);
    assert.equal(Number(result.monthly[0]?.spend[0]?.gross), 43.5);
    assert.equal((await pool.query("select count(*)::int n from money_entries")).rows[0].n, 1);
  },
);

test("distinct times or distinct untimed portions may share the same payment", pgOnly, async (t) => {
  const { run } = await reviewFixture(t);
  const payment = await run("money.record_entry", {
    ...date,
    entry_type: "expense",
    amount: "8.00",
    currency: "CNY",
  });
  const existing_consumption = { record_id: payment.actual_values.record_id, expected_record_revision: 1 };
  for (const occurred_at of ["2026-09-10T04:00:00Z", "2026-09-10T05:00:00Z"])
    await run("life.record_meal", { ...mealInput, occurred_at, existing_consumption });
  await run("life.record_meal", {
    ...mealInput,
    items: [{ ...mealInput.items[0], quantity: "2" }],
    existing_consumption,
  });
  await assert.rejects(run("life.record_meal", { ...mealInput, existing_consumption }), /同日同餐次/);
});
