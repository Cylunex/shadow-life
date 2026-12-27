import test from "node:test";
import assert from "node:assert/strict";
import { materializeRecurringOccurrences } from "../src/planning-worker.js";
import { pgOnly, reviewFixture } from "./review-fixture.js";

test(
  "exact planning cards resolve each owned record without a caller-supplied month or page",
  pgOnly,
  async (t) => {
    const { queries, run, context, pool } = await reviewFixture(t);
    const budget = await run("money.set_budget", {
      period: "2024-02",
      category: "通勤",
      currency: "CNY",
      amount: "120.00",
      if_absent: true,
    });
    await assert.rejects(
      () =>
        run("money.set_budget", {
          period: "2024-02",
          category: "通勤",
          currency: "CNY",
          amount: "30.00",
          if_absent: true,
        }),
      /revision/,
    );
    const plan = await run("money.set_recurring_plan", {
      title: "订阅",
      cadence: "monthly",
      next_due_on: "2024-02-29",
      amount: "12.30",
      currency: "CNY",
      time_zone: "Asia/Tokyo",
    });
    const wish = await run("money.set_spending_intent", {
      title: "心愿",
      state: "planned",
      expected_amount: "15.20",
      currency: "USD",
    });
    const supply = await run("money.set_use_cycle", {
      item_name: "纸巾",
      started_on: "2024-01-01",
      state: "active",
      initial_quantity: "4",
      quantity_unit: "count",
    });
    await materializeRecurringOccurrences(pool, "2024-02-29");
    const occurrence = (
      await pool.query(
        "select o.id from recurring_occurrences o join recurring_plans p on p.id=o.plan_id where p.subject_id=$1",
        [context.subjectId],
      )
    ).rows[0]?.id;
    const cases = [
      ["budget", budget.resources[0]!.id],
      ["recurring_plan", plan.resources.find((r) => r.type === "recurring_plan")!.id],
      ["recurring_occurrence", occurrence],
      ["spending_intent", wish.resources[0]!.id],
      ["use_cycle", supply.resources[0]!.id],
    ] as const;
    for (const [kind, id] of cases) {
      assert.ok(id, kind);
      const exact = await queries.moneyPlanningRecord(context, { kind, id });
      assert.equal(exact.kind, kind);
      assert.equal(exact.record.id, id);
      assert.ok(exact.record.revision > 0);
      await assert.rejects(
        () => queries.moneyPlanningRecord({ ...context, subjectId: "subject_other" }, { kind, id }),
        /not found/,
      );
      await assert.rejects(
        () => queries.moneyPlanningRecord({ ...context, effects: new Set() }, { kind, id }),
        /permission/i,
      );
    }
    const b = await queries.moneyPlanningRecord(context, { kind: "budget", id: budget.resources[0]!.id });
    assert.equal(b.period, "2024-02");
    await assert.rejects(
      () => queries.moneyPlanningRecord(context, { kind: "use_cycle", id: b.id }),
      /not found/,
    );
  },
);

test(
  "old foreign entries resolve by the owner's money ID independently of the list limit",
  pgOnly,
  async (t) => {
    const { queries, run, context } = await reviewFixture(t);
    const input = {
      occurred_on: "2020-03-01",
      time_zone: "Asia/Tokyo",
      entry_type: "expense",
      currency: "EUR",
      source_scale: 3,
      amount: "15.000",
      allocations: [{ participant_label: "同行人", original_amount: "4.500", state: "unsettled" }],
    };
    const first = await run("money.record_foreign_entry", input);
    await run("money.record_foreign_entry", { ...input, occurred_on: "2026-10-22" });
    const id = String(first.actual_values.money_entry_id);
    assert.notEqual((await queries.foreignEntries(context, { limit: 1 })).items[0]?.id, id);
    const exact = (await queries.foreignEntries(context, { id, limit: 1 })).items;
    assert.equal(exact.length, 1);
    assert.equal(exact[0]!.id, id);
    assert.equal(exact[0]!.allocations[0]!.participant_label, "同行人");
    assert.deepEqual(
      (await queries.foreignEntries({ ...context, subjectId: "subject_other_foreign" }, { id })).items,
      [],
    );
    await assert.rejects(
      () => queries.foreignEntries({ ...context, effects: new Set() }, { id }),
      /permission/i,
    );
  },
);

test(
  "wishlist scope, matching totals and linked expense validity are independent of the first 100 items",
  pgOnly,
  async (t) => {
    const { queries, run, context, pool } = await reviewFixture(t);
    await pool.query(
      "insert into spending_intents(id,subject_id,title,intended_on,state) select 'intent_old_'||i,$1,'其他计划'||i,'2024-01-01','planned' from generate_series(1,101) i",
      [context.subjectId],
    );
    const create = (title: string, extra: Record<string, unknown>) =>
      run("money.set_spending_intent", { title, state: "planned", ...extra });
    const first = await create("相机 50%", { expected_amount: "12.25", currency: "USD" });
    await create("相机 2", { expected_amount: "0", currency: "CNY", intended_on: "2024-02-29" });
    await create("相机 3", { intended_on: "2024-03-01" });
    const list = (input: Record<string, unknown>) =>
      queries.spendingIntents(context, { q: "相机", ...input });
    const one = await list({ limit: 1 });
    assert.equal(one.total, 3);
    assert.equal(one.unpriced, 1);
    assert.equal(one.next_offset, 1);
    assert.deepEqual(one.planned_totals, [
      { currency: "CNY", amount: "0.000000" },
      { currency: "USD", amount: "12.250000" },
    ]);
    assert.equal((await list({ q: "５０%" })).items[0]?.id, first.actual_values.spending_intent_id);
    assert.equal((await list({ scope: "undated" })).total, 1);
    assert.equal((await list({ scope: "month", on: "2024-02-01" })).total, 1);
    assert.equal((await list({ scope: "due", on: "2024-02-29" })).total, 1);
    assert.equal((await list({ offset: 1 })).items.length, 2);
    await assert.rejects(list({ scope: "month" }));
    await assert.rejects(queries.spendingIntents({ ...context, effects: new Set() }, {}));
    assert.equal((await queries.spendingIntents({ ...context, subjectId: "subject_other" }, {})).total, 0);
    const fact = { amount: "88.00", currency: "CNY", occurred_on: "2024-02-29", time_zone: "Asia/Shanghai" };
    const income = await run("money.record_entry", { ...fact, entry_type: "income" });
    const expense = await run("money.record_entry", { ...fact, entry_type: "expense" });
    const buy = (linked_record_id: unknown) =>
      run("money.set_spending_intent", {
        intent_id: first.actual_values.spending_intent_id,
        expected_revision: 1,
        title: "相机",
        state: "purchased",
        linked_record_id,
      });
    await assert.rejects(buy(income.actual_values.record_id), /已确认/);
    await buy(expense.actual_values.record_id);
    assert.equal((await list({ state: "purchased" })).items[0]?.expense?.amount, "88.000000");
    await run("money.void_entry", {
      record_id: expense.actual_values.record_id,
      expected_revision: 1,
      reason: "重复",
    });
    assert.equal((await list({ state: "purchased" })).items[0]?.expense, null);
    assert.equal((await list({ state: "planned" })).total, 2);
  },
);
