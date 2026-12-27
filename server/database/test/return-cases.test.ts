import test from "node:test";
import assert from "node:assert/strict";
import { pgOnly, reviewFixture } from "./review-fixture.js";
test("split refund allocations use only linked money actually received", pgOnly, async (t) => {
  const { run, queries, context, pool } = await reviewFixture(t);
  const date = { occurred_on: "2026-11-01", time_zone: "Asia/Shanghai" };
  await run("life.record_purchase", {
    ...date,
    scene: "offline_purchase",
    items: [
      { raw_name: "甲", line_amount: "30.00", quantity: "1", unit: "件" },
      { raw_name: "乙", line_amount: "20.00", quantity: "1", unit: "件" },
    ],
    payment: { ...date, amount: "50.00", currency: "CNY" },
  });
  const original = (await pool.query("select id,record_id from money_entries")).rows[0];
  const items = (await pool.query("select id from purchase_items order by raw_name desc")).rows;
  for (const line of items)
    await run("life.save_owned_item", { name: "测试物品", purchase_item_id: line.id });
  const costs = async () => (await queries.ownedItems(context, { on: date.occurred_on })).items;
  const save = (idx: number) => ({ purchase_item_id: items[idx].id, expected_amount: "20", currency: "CNY" });
  const a = await run("money.save_return_case", save(0)),
    b = await run("money.save_return_case", save(1));
  await run("money.record_refund", {
    ...date,
    original_entry_id: original.id,
    currency: "CNY",
    amount: "20.00",
  });
  assert.ok(
    (await queries.purchasePrices(context, {})).items.every(
      (row) => row.unavailable_reason === "unallocated_refund",
    ),
  );
  assert.ok((await costs()).every((item) => item.cost_unavailable === "refund" && !item.holding_cost));
  const { refund_entry_id } = (await pool.query("select refund_entry_id from refunds")).rows[0];
  const allocate = (idx: number, id: unknown) =>
    run("money.save_return_case", {
      ...save(idx),
      case_id: id,
      expected_revision: 1,
      allocations: [{ refund_entry_id, amount: "20" }],
    });
  const settled = await Promise.allSettled([
    allocate(0, a.actual_values.case_id),
    allocate(1, b.actual_values.case_id),
  ]);
  assert.equal(settled.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(
    (await costs()).reduce((sum, row) => sum + Number(row.holding_cost?.totals[0]?.daily), 0),
    30,
  );
  assert.deepEqual(
    (await queries.returnCases(context, {})).items.map((i) => Number(i.remaining)).sort((a, b) => a - b),
    [0, 20],
  );
  assert.deepEqual(await queries.consumptionSources(context, { record_id: original.record_id }), {
    record_id: original.record_id,
    state: "confirmed",
    items: [],
  });
});

test(
  "exact return cases preserve inactive allocations, edit selected refunds and expose verified revision history",
  pgOnly,
  async (t) => {
    const { run, queries, context, pool, executor, command } = await reviewFixture(t);
    const date = { occurred_on: "2026-11-01", time_zone: "Asia/Shanghai" };
    const purchase = await run("life.record_purchase", {
      ...date,
      scene: "offline_purchase",
      items: [{ raw_name: "甲", line_amount: "50.00" }],
      payment: { ...date, amount: "50.00", currency: "CNY" },
    });
    const record = String(purchase.actual_values.record_id);
    const source = await queries.lifeRecord(context, record, ["money", "purchase"]);
    assert.ok(source.kind === "record" && source.purchase_items?.[0] && source.money_entry);
    const item = source.purchase_items[0].id,
      origin = source.money_entry.id;
    const input = { purchase_item_id: item, expected_amount: "18.50", currency: "CNY", note: "原备注" };
    const first = await run("money.save_return_case", input),
      id = String(first.actual_values.case_id);
    const createRefund = () =>
      run("money.record_refund", { ...date, original_entry_id: origin, currency: "CNY", amount: "10.00" });
    const [firstRefund, secondRefund] = await Promise.all([createRefund(), createRefund()]);
    const one = String(firstRefund.actual_values.money_entry_id),
      two = String(secondRefund.actual_values.money_entry_id);
    const change = {
      ...input,
      case_id: id,
      expected_revision: 1,
      allocation_changes: [
        { refund_entry_id: one, amount: "8.25" },
        { refund_entry_id: two, amount: "3.50" },
      ],
    };
    const c = command("money.save_return_case", change);
    await executor.execute(context, c);
    assert.equal((await executor.execute(context, c)).replayed, true);
    const get = () => queries.returnCases(context, { case_id: id, limit: 1 });
    assert.equal((await get()).items[0]!.received, "11.750000");
    assert.deepEqual(
      (await get()).history?.map((event) => event.revision),
      [2, 1],
    );
    assert.deepEqual(
      (await queries.returnCases(context, { case_id: id, history_before_revision: 2 })).history?.map(
        (event) => event.revision,
      ),
      [1],
    );
    await assert.rejects(() => run("money.save_return_case", change), /已更新/);
    await assert.rejects(
      () =>
        run("money.save_return_case", {
          ...change,
          expected_revision: 2,
          allocation_changes: [{ refund_entry_id: two, amount: "99" }],
        }),
      /超出/,
    );
    const refunded = await queries.lifeRecord(context, one, ["money"]);
    assert.ok(refunded.kind === "record");
    await run("money.void_entry", {
      record_id: refunded.record_id,
      expected_revision: refunded.revision,
      reason: "合成误录",
    });
    let row = (await get()).items[0]!;
    assert.deepEqual(row.inactive_allocations, [{ refund_entry_id: one, allocated: "8.250000" }]);
    assert.equal(row.received, "3.500000");
    const legacy = {
      ...input,
      case_id: id,
      expected_revision: 2,
      allocations: [{ refund_entry_id: two, amount: "2.20" }],
    };
    await run("money.save_return_case", legacy);
    await run("money.save_return_case", {
      ...input,
      case_id: id,
      expected_revision: 3,
      returned_on: "2026-11-04",
      allocation_changes: [],
    });
    row = (await get()).items[0]!;
    assert.equal(row.returned_on, "2026-11-04");
    assert.equal(row.received, "2.200000");
    assert.equal(row.inactive_allocations?.[0]?.allocated, "8.250000");
    await run("money.save_return_case", {
      ...input,
      case_id: id,
      expected_revision: 4,
      allocation_changes: [{ refund_entry_id: two, amount: "0" }],
    });
    assert.equal(Number((await get()).items[0]!.received), 0);
    assert.equal(
      (
        await pool.query(
          "select count(*)::int n from return_allocations where case_id=$1 and refund_entry_id=$2",
          [id, one],
        )
      ).rows[0].n,
      1,
    );
    assert.deepEqual(
      (await queries.returnCases({ ...context, subjectId: "subject_other_case" }, { case_id: id })).items,
      [],
    );
    assert.deepEqual(
      (await queries.returnCases(context, { case_id: id, purchase_item_id: "item_other_case" })).items,
      [],
    );
    await assert.rejects(
      () => queries.returnCases({ ...context, effects: new Set() }, { case_id: id }),
      /money.entry.read/,
    );
  },
);

test("a purchase with a return case keeps its currency even without line amounts", pgOnly, async (t) => {
  const { run, pool } = await reviewFixture(t);
  const date = { occurred_on: "2026-11-01", time_zone: "Asia/Shanghai" };
  await run("life.record_purchase", {
    ...date,
    scene: "offline_purchase",
    items: [{ raw_name: "甲" }],
    payment: { ...date, amount: "50.00", currency: "CNY" },
  });
  const { record_id } = (await pool.query("select record_id from money_entries")).rows[0];
  const correction = { ...date, record_id, reason: "核对", amount: "100", currency: "CNY" };
  await run("money.correct_entry", { ...correction, expected_revision: 1 });
  assert.equal((await pool.query("select source_scale from money_entries")).rows[0].source_scale, 2);
  await run("money.save_return_case", {
    purchase_item_id: (await pool.query("select id from purchase_items")).rows[0].id,
    expected_amount: "20",
    currency: "CNY",
  });
  await assert.rejects(
    () => run("money.correct_entry", { ...correction, expected_revision: 2, currency: "USD" }),
    /售后单/,
  );
});
