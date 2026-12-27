import assert from "node:assert/strict";
import test from "node:test";
import { mealInput, pgOnly, reviewFixture } from "./review-fixture.js";

const day = { occurred_on: "2026-09-10", time_zone: "Asia/Shanghai" };

test("omitted measurement fields survive correction, explicit clears remove them", pgOnly, async (t) => {
  const { run, pool } = await reviewFixture(t);
  const fact = { ...day, metric: "weight", unit: "kg", value: "60" };
  const id = (
    await run("health.record_measurement", {
      ...fact,
      note: "original",
      occurred_at: "2026-09-10T10:00:00+08:00",
    })
  ).actual_values.measurement_id;
  const fields = async () =>
    (await pool.query("select note,occurred_at is not null timed from health_measurements where id=$1", [id]))
      .rows[0];
  const input = { ...fact, measurement_id: id, expected_revision: 1, value: "61", reason: "修正体重" };
  await run("health.correct_measurement", input);
  assert.deepEqual(await fields(), { note: "original", timed: true });
  await run("health.correct_measurement", {
    ...input,
    expected_revision: 2,
    clear_fields: ["note", "occurred_at"],
  });
  assert.deepEqual(await fields(), { note: null, timed: false });
});

test("manual measurement void preserves history and excludes device readings", pgOnly, async (t) => {
  const { run, pool, queries, context } = await reviewFixture(t);
  const measure = () =>
    run("health.record_measurement", { ...day, metric: "weight", unit: "kg", value: "60" });
  const id = (await measure()).actual_values.measurement_id;
  const input = { record_id: id, expected_revision: 1, reason: "重复录入" };
  const before = await queries.healthRecord(context, String(id));
  assert.ok(before.kind === "measurement" && before.fact.can_void);
  await run("health.void_measurement", input);
  await assert.rejects(() => queries.healthRecord(context, String(id)));
  await assert.rejects(() => run("health.void_measurement", { ...input, expected_revision: 2 }));
  assert.deepEqual(
    (await pool.query("select revision,effective from health_measurements where id=$1", [id])).rows,
    [{ revision: 2, effective: false }],
  );
  assert.equal(
    (await pool.query("select reason from health_measurement_revisions where measurement_id=$1", [id]))
      .rows[0].reason,
    input.reason,
  );
  const other = (await measure()).actual_values.measurement_id;
  const raw = await run("health.ingest_raw", {
    source_type: "scale",
    source_instance_key: "test-scale",
    source_fingerprint: "preview",
    record_type: "body",
    client_record_id: "sample",
    record_version: 1,
    sync_epoch: 1,
    change_kind: "upsert",
    parse_version: "health-normalizer",
    payload: { ...day, observations: [{ metric_key: "weight", value: "61", unit: "kg" }] },
  });
  await pool.query("update health_measurements set raw_id=$2 where id=$1", [other, raw.actual_values.raw_id]);
  await assert.rejects(() => run("health.void_measurement", { ...input, record_id: other }));
});

test("visit changes preserve coordinates and keep voids out of the current view", pgOnly, async (t) => {
  const { run, pool, queries, context } = await reviewFixture(t);
  const record = await run("travel.record_visit", {
    ...day,
    place_name: "原地点",
    latitude: 30,
    longitude: 110,
  });
  const id = String(record.actual_values.visit_id);
  const input = {
    record_id: id,
    expected_revision: 1,
    reason: "改正错字",
    place_name: "新地点",
    note: "合成备注",
  };
  assert.equal((await run("travel.correct_visit", input)).actual_values.trip_id, null);
  const visit = await queries.standaloneVisit(context, id);
  assert.equal(visit.can_edit, true);
  assert.equal(visit.place_name, input.place_name);
  assert.equal((await queries.travelWorkspace(context)).visits.find((row) => row.id === id)?.can_edit, true);
  assert.equal(Number(visit.latitude), 30);
  assert.equal(visit.revision, 2);
  await assert.rejects(() => run("travel.correct_visit", input));
  await run("travel.void_visit", { record_id: id, expected_revision: 2, reason: "同日重复" });
  await assert.rejects(() => queries.standaloneVisit(context, id));
  await assert.rejects(() => run("travel.correct_visit", { ...input, expected_revision: 3 }));
  const history = await pool.query(
    "select snapshot->>'place_name' as name from visit_revisions where visit_id=$1 order by revision",
    [id],
  );
  assert.deepEqual(history.rows, [{ name: "原地点" }, { name: "新地点" }]);
});

test(
  "foreign purchase retains original precision, refunds and totals without converting to CNY",
  pgOnly,
  async (t) => {
    const { run, queries, context } = await reviewFixture(t);
    const payment = { ...day, currency: "USD", amount: "15.1234", source_scale: 4 };
    const purchase = {
      ...day,
      scene: "online_purchase",
      merchant_name_raw: "示例商店",
      items: [{ raw_name: "画册" }],
      payment,
    };
    await assert.rejects(() =>
      run("life.record_purchase", { ...purchase, payment: { ...payment, source_scale: 2 } }),
    );
    await assert.rejects(() =>
      run("life.record_purchase", { ...purchase, items: [{ raw_name: "画册", line_amount: "12.00" }] }),
    );
    const saved = await run("life.record_purchase", purchase);
    const item = await queries.lifeRecord(context, String(saved.actual_values.record_id));
    assert.ok(
      item.kind === "record" && item.money_entry?.currency === "USD" && item.money_entry.source_scale === 4,
    );
    await assert.rejects(() =>
      run("life.update_purchase_items", {
        record_id: saved.actual_values.record_id,
        expected_revision: 1,
        detail_state: "complete",
        reason: "补价",
        changes: [{ action: "append", item: { raw_name: "笔", line_amount: "1.00" } }],
      }),
    );
    const refund = {
      ...day,
      original_entry_id: saved.actual_values.money_entry_id,
      amount: "2.00",
      currency: "USD",
    };
    await assert.rejects(() => run("money.record_refund", { ...refund, currency: "CNY" }));
    await run("money.record_refund", refund);
    const summary = await queries.summarizeMoney(context, { period: "2026-09" });
    assert.equal(summary.expense_total, "0.00");
    assert.equal(Number(summary.totals.find((row) => row.currency === "USD")?.net_spending), 13.1234);
    const stats = await queries.consumptionStats(context, {
      from_on: "2026-09-01",
      to_on_exclusive: "2026-10-01",
      time_zone: day.time_zone,
      currency: "USD",
      limit: 20,
    });
    assert.deepEqual(stats.monthly[0]?.spend, [
      { currency: "USD", gross: "15.1234", refund: "2", net: "13.1234" },
    ]);
  },
);

test("sharing a trip never grants another member permission to change a visit", pgOnly, async (t) => {
  const { run, queries, context, unitOfWork, pool } = await reviewFixture(t);
  const other = { ...context, actorId: "subject_other_editor", subjectId: "subject_other_editor" };
  await unitOfWork.ensurePrincipal(other.subjectId);
  const trip = await run("travel.create_trip", {
    title: "同行",
    starts_on: day.occurred_on,
    ends_on: day.occurred_on,
    time_zone: day.time_zone,
  });
  const tripId = String(trip.actual_values.trip_id);
  await pool.query(
    "insert into trip_members(trip_id,subject_id,role,visibility) values($1,$2,'editor','shared')",
    [tripId, other.subjectId],
  );
  const visit = await run("travel.record_visit", {
    ...day,
    trip_id: tripId,
    place_name: "展览馆",
    visibility: "shared",
    note: "个人感想",
  });
  const id = String(visit.actual_values.visit_id);
  const input = { record_id: id, expected_revision: 1, reason: "重复" };
  assert.equal((await queries.travelTrip(context, tripId)).visits[0]?.can_edit, true);
  const shared = (await queries.travelTrip(other, tripId)).visits[0];
  assert.ok(shared && shared.can_edit === false && !("note" in shared));
  for (const [viewer, canEdit] of [
    [context, true],
    [other, false],
  ] as const) {
    const entry = (await queries.travelWorkspace(viewer, { trip_id: tripId })).visits.find(
      (row) => row.id === id,
    );
    assert.equal(entry?.can_edit, canEdit);
    assert.ok(entry && !("note" in entry));
  }
  await assert.rejects(() => run("travel.void_visit", input, other));
  await assert.rejects(() => run("travel.correct_visit", { ...input, place_name: "新地点" }, other));
  const corrected = await run("travel.correct_visit", { ...input, place_name: "新展览馆" });
  assert.equal(corrected.actual_values.trip_id, tripId);
  assert.equal((await queries.travelTrip(context, tripId)).visits[0]?.note, "个人感想");
  input.expected_revision++;
  const attempts = await Promise.allSettled([
    run("travel.void_visit", input),
    run("travel.void_visit", input),
  ]);
  assert.equal(attempts.filter((value) => value.status === "fulfilled").length, 1);
  for (const viewer of [context, other]) {
    assert.equal((await queries.travelTrip(viewer, tripId)).visits.length, 0);
    assert.equal(
      (await queries.listDomain(viewer, "travel", {})).items.some((row) => row.id === id),
      false,
    );
  }
});

test(
  "new and additional meal payments preserve original precision and separate currency totals",
  pgOnly,
  async (t) => {
    const { run, queries, context, pool } = await reviewFixture(t);
    const payment = { ...day, currency: "USD", amount: "12.3401", source_scale: 4 };
    await assert.rejects(() =>
      run("life.record_meal", { ...mealInput, payment: { ...payment, source_scale: 2 } }),
    );
    const meal = await run("life.record_meal", { ...mealInput, payment });
    const mealId = meal.resources.find((row) => row.type === "meal")!.id;
    await run("life.add_meal_payment", {
      meal_id: mealId,
      expected_meal_revision: 1,
      payment: { ...payment, amount: "1.000100", source_scale: 6 },
    });
    const rows = await pool.query(
      "select currency,source_scale from meal_money_links l join money_entries e on e.id=l.money_entry_id where meal_id=$1 order by source_scale",
      [mealId],
    );
    assert.deepEqual(rows.rows, [
      { currency: "USD", source_scale: 4 },
      { currency: "USD", source_scale: 6 },
    ]);
    const summary = await queries.summarizeMoney(context, { period: "2026-09" });
    assert.equal(summary.expense_total, "0.00");
    assert.equal(Number(summary.totals.find((row) => row.currency === "USD")?.net_spending), 13.3402);
  },
);

test("omitted visit notes survive corrections and an explicit empty note clears them", pgOnly, async (t) => {
  const { run, queries, context } = await reviewFixture(t);
  const record = await run("travel.record_visit", { ...day, place_name: "原地点", note: "保留备注" });
  const id = String(record.actual_values.visit_id);
  const input = { record_id: id, reason: "核对地点", place_name: "新地点" };
  await run("travel.correct_visit", { ...input, expected_revision: 1 });
  assert.equal((await queries.standaloneVisit(context, id)).note, "保留备注");
  await run("travel.correct_visit", { ...input, expected_revision: 2, note: "" });
  assert.equal((await queries.standaloneVisit(context, id)).note, null);
});

test(
  "trip owner can see an editor's shared visit and edit rights reflect a role change",
  pgOnly,
  async (t) => {
    const { run, queries, context, unitOfWork, pool } = await reviewFixture(t);
    const other = { ...context, actorId: "subject_trip_guest", subjectId: "subject_trip_guest" };
    await unitOfWork.ensurePrincipal(other.subjectId);
    const trip = await run("travel.create_trip", {
      title: "出行",
      starts_on: day.occurred_on,
      ends_on: day.occurred_on,
      time_zone: day.time_zone,
    });
    const tripId = String(trip.actual_values.trip_id);
    await pool.query(
      "insert into trip_members(trip_id,subject_id,role,visibility) values($1,$2,'editor','shared')",
      [tripId, other.subjectId],
    );
    const recorded = await run(
      "travel.record_visit",
      { ...day, trip_id: tripId, place_name: "观景台", visibility: "shared", note: "私人备注" },
      other,
    );
    const id = String(recorded.actual_values.visit_id);
    const workspaceVisit = async (viewer: typeof context) =>
      (await queries.travelWorkspace(viewer, { trip_id: tripId })).visits.find((row) => row.id === id);
    assert.equal((await workspaceVisit(context))?.can_edit, false);
    assert.equal((await workspaceVisit(other))?.can_edit, true);
    await pool.query("update trip_members set role='viewer' where trip_id=$1 and subject_id=$2", [
      tripId,
      other.subjectId,
    ]);
    assert.equal((await workspaceVisit(other))?.can_edit, false);
    assert.equal((await queries.travelTrip(other, tripId)).visits[0]?.can_edit, false);
    await assert.rejects(() =>
      run(
        "travel.correct_visit",
        { record_id: id, expected_revision: 1, reason: "更名", place_name: "北观景台" },
        other,
      ),
    );
  },
);
