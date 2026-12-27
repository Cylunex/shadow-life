import assert from "node:assert/strict";
import test from "node:test";
import { pgOnly, reviewFixture } from "./review-fixture.js";

const time_zone = "Asia/Shanghai";
const range = { from_on: "2026-12-01", to_on: "2026-12-07", time_zone };

test(
  "review days span currencies, snapshots keep historical evidence and require current permissions",
  pgOnly,
  async (t) => {
    const { run, context, queries } = await reviewFixture(t);
    const input = { ...range, domains: ["money", "meals"] };
    const original = await run("money.record_entry", {
      occurred_on: range.from_on,
      entry_type: "expense",
      amount: "9.00",
      currency: "CNY",
      time_zone,
    });
    for (const occurred_on of ["2026-12-02", "2026-12-03"]) {
      await run("money.record_foreign_entry", {
        occurred_on,
        time_zone,
        entry_type: "expense",
        amount: "100",
        source_scale: 0,
        currency: "JPY",
      });
    }
    await run("money.record_entry", {
      occurred_on: "2026-12-03",
      entry_type: "income",
      amount: "3.00",
      currency: "CNY",
      time_zone,
    });
    const id = String((await run("life.generate_review", input)).actual_values.review_id);
    const first = (await queries.lifeReviews(context, { ...input, domains: ["meals", "money"] })).items[0]!;
    assert.deepEqual(first.coverage.money, {
      records: 4,
      period_days: 7,
      days_recorded: 3,
      evidence_included: 4,
      evidence_truncated: false,
    });
    assert.equal(first.id, id);
    assert.equal((await queries.lifeReviews(context, { ...input, time_zone: "UTC" })).items.length, 0);
    await run("money.record_refund", {
      original_entry_id: original.actual_values.money_entry_id,
      amount: "2.00",
      currency: "CNY",
      occurred_on: "2026-12-05",
      time_zone,
    });
    await run("life.generate_review", { ...input, review_id: id, expected_revision: 1 });
    const current = (await queries.lifeReviews(context, { id, revision: 2 })).items[0]!;
    assert.equal(current.revision, 2);
    assert.notDeepEqual(current.metrics, first.metrics);
    assert.deepEqual((await queries.lifeReviews(context, { id, revision: 1 })).items, [first]);
    assert.deepEqual((await queries.lifeReviews(context, { id, revision: 3 })).items, []);
    await assert.rejects(() => queries.lifeReviews(context, { revision: 1 }));
    await assert.rejects(
      () => run("life.generate_review", { ...input, review_id: id, expected_revision: 1 }),
      /revision/,
    );
    for (const other of [
      { ...context, subjectId: "another_subject" },
      { ...context, effects: new Set(["life.review.read", "money.entry.read"]) },
    ]) {
      assert.deepEqual((await queries.lifeReviews(other, { id, revision: 1 })).items, []);
    }
  },
);

test(
  "review filters paginate after authorization and include reading-only days without duplicate evidence",
  pgOnly,
  async (t) => {
    const { pool, queries, run, context } = await reviewFixture(t);
    for (const [i, created] of ["2026-11-10", "2026-12-03"].entries()) {
      const id = (await run("library.capture", { item_type: "note", title: "读书" + i, text: "内容" }))
        .actual_values.library_item_id;
      await run("library.set_reading_state", {
        item_id: id,
        item_revision: 1,
        locator: {},
        progress: 0.4,
        state: "active",
      });
      await pool.query("update library_items set created_at=$1::date where id=$2", [created, id]);
      await pool.query("update library_reading_states set updated_at='2026-11-30T17:00Z' where item_id=$1", [
        id,
      ]);
    }
    await run("life.generate_review", { ...range, domains: ["library"] });
    await run("life.generate_review", { ...range, domains: ["money", "library"], to_on: "2026-12-15" });
    await run("life.generate_review", { ...range, domains: ["library"], to_on: "2026-12-09" });
    await run("life.generate_review", { ...range, domains: ["meals"] });
    const ctx = { ...context, effects: new Set(["life.review.read", "library.item.read", "life.meal.read"]) };
    const filters = { on: "2026-12-07", domain: "library", limit: 1 };
    const page = await queries.lifeReviews(ctx, filters);
    assert.equal(page.next_offset, 1);
    assert.equal(page.items[0]?.to_on, "2026-12-09");
    const last = await queries.lifeReviews(ctx, { ...filters, offset: page.next_offset });
    assert.equal(last.next_offset, undefined);
    assert.deepEqual(last.items[0]?.metrics.library, { captured: 1, reading_activity: 2 });
    assert.deepEqual(last.items[0]?.coverage.library, {
      records: 2,
      period_days: 7,
      days_recorded: 2,
      evidence_included: 2,
      evidence_truncated: false,
    });
    assert.deepEqual((await queries.lifeReviews(ctx, { on: "2026-12-10" })).items, []);
    await pool.query(
      "insert into meals(id,subject_id,occurred_on,time_zone,meal_type) select 'meal_rev_'||n,$1,'2026-12-04','UTC','lunch' from generate_series(1,105) n",
      [ctx.subjectId],
    );
    const id = (await run("life.generate_review", { ...range, domains: ["meals", "items"] })).actual_values
      .review_id;
    const bounded = (await queries.lifeReviews(context, { id })).items[0]!;
    assert.equal(bounded.evidence.length, 100);
    assert.deepEqual(bounded.coverage.meals, {
      records: 105,
      period_days: 7,
      days_recorded: 1,
      evidence_included: 100,
      evidence_truncated: true,
    });
  },
);
