import test from "node:test";
import assert from "node:assert/strict";
import { pgOnly, reviewFixture } from "./review-fixture.js";

test("interval history uses visible live sources, calendar days and stable replay", pgOnly, async (t) => {
  const { run, queries, context, executor, command } = await reviewFixture(t);
  const event = await run("life.save_interval_event", { name: "换滤芯", remind_after_days: 10 });
  const event_id = event.actual_values.event_id,
    time_zone = "Asia/Shanghai";
  const record = (day: string) => ({ event_id, time_zone, occurred_on: "2026-10-" + day });
  const due = async (ctx = context, offset = 0) =>
    (
      await queries.intervalEvents(ctx, {
        event_id,
        as_of: "2026-10-15",
        offset,
        history_limit: 1,
        reminders_only: "1",
      })
    ).events[0]?.next_due_on;
  assert.equal(await due(), null);
  const first = command("life.record_occurrence", record("01"));
  await executor.execute(context, first);
  await executor.execute(context, first);
  const last = await run("life.record_occurrence", record("13"));
  const read = async (ctx = context) =>
    (await queries.intervalEvents(ctx, { event_id, as_of: "2026-10-15" })).events[0]!.history;
  assert.deepEqual(
    (await read()).map((x) => [x.days_ago, x.interval_days]),
    [
      [2, 12],
      [14, null],
    ],
  );
  await run("life.record_occurrence", record("06"));
  await run("life.record_occurrence", record("06"));
  assert.deepEqual(
    (await read()).map((x) => x.interval_days),
    [7, 0, 5, null],
  );
  const slice = await queries.intervalEvents(context, {
    event_id,
    as_of: "2026-10-15",
    history_limit: 1,
    offset: 2,
  });
  assert.deepEqual(slice.events[0]?.cadence_summary, {
    count: 4,
    days: 3,
    shortest: 5,
    longest: 7,
    median: 6,
  });
  const card = await run("money.save_service_card", {
    name: "上门维护",
    total_units: 8,
    unit_label: "次",
    started_on: "2026-10-01",
    time_zone,
  });
  const card_id = card.actual_values.card_id;
  const use = await run("money.record_service_card_use", {
    card_id,
    expected_revision: 1,
    occurred_on: "2026-10-14",
    units: 1,
  });
  const linked = {
    event_id,
    time_zone,
    source_kind: "service_card_use",
    source_id: use.actual_values.use_id,
  };
  await run("life.record_occurrence", linked);
  await assert.rejects(() => run("life.record_occurrence", linked), /已存在/);
  assert.equal(await due(), "2026-10-24");
  assert.equal(await due(context, 2), "2026-10-24");
  assert.equal(await due({ ...context, effects: new Set(["life.project.read"]) }), "2026-10-23");
  assert.equal((await read())[0]!.days_ago, 1);
  assert.equal((await read({ ...context, effects: new Set(["life.project.read"]) }))[0]!.days_ago, 2);
  await run("money.record_service_card_use", {
    card_id,
    expected_revision: 2,
    use_id: use.actual_values.use_id,
    occurred_on: "2026-10-14",
    units: 1,
    state: "voided",
    reason: "录错",
  });
  assert.equal((await read())[0]!.days_ago, 2);
  await run("life.record_occurrence", {
    ...record("13"),
    occurrence_id: last.actual_values.occurrence_id,
    expected_revision: 1,
    voided: true,
  });
  assert.equal((await read())[0]!.days_ago, 9);
  assert.equal(await due(), "2026-10-16");
  await run("life.save_interval_event", { event_id, name: "换滤芯 2", expected_revision: 1 });
  assert.equal(await due(), "2026-10-16");
  await run("life.save_interval_event", {
    event_id,
    name: "换滤芯 2",
    expected_revision: 2,
    remind_after_days: null,
  });
  assert.equal(await due(), undefined);
  assert.deepEqual(
    (
      await queries.intervalEvents(
        { ...context, subjectId: "subject_other_interval" },
        { as_of: "2026-10-15" },
      )
    ).events,
    [],
  );
});

test("retired owned item stops linked interval reminders while keeping history", pgOnly, async (t) => {
  const { run, queries, context } = await reviewFixture(t);
  const time_zone = "Asia/Shanghai";
  const item = await run("life.save_owned_item", { name: "空气净化器", ownership_state: "owned" });
  const item_id = String(item.actual_values.owned_item_id);
  const maintenance = await run("life.record_owned_item_event", {
    owned_item_id: item_id,
    expected_revision: 1,
    event_kind: "maintenance",
    occurred_on: "2026-10-01",
    note: "更换 HEPA 滤网",
  });
  const interval = await run("life.save_interval_event", { name: "净化器换滤网", remind_after_days: 30 });
  const event_id = String(interval.actual_values.event_id);
  await run("life.record_occurrence", {
    event_id,
    time_zone,
    source_kind: "owned_item_event",
    source_id: String(maintenance.actual_values.event_id),
  });
  const read = async () =>
    (await queries.intervalEvents(context, { event_id, as_of: "2026-10-15" })).events[0]!;
  assert.equal((await read()).next_due_on, "2026-10-31");
  assert.equal((await read()).history.length, 1);
  await run("life.record_occurrence", { event_id, time_zone, occurred_on: "2026-10-05" });
  const quick = () =>
    run("life.record_occurrence", {
      event_id,
      time_zone,
      occurred_on: "2026-11-04",
      expected_due_on: "2026-11-04",
    });
  assert.equal((await read()).next_due_on, "2026-11-04");
  // Retiring the owned item stops future reminders while preserving past maintenance history.
  await run("life.record_owned_item_event", {
    owned_item_id: item_id,
    expected_revision: 2,
    event_kind: "dispose",
    occurred_on: "2026-10-10",
    note: "旧机回收",
  });
  const retired = await read();
  assert.equal(retired.next_due_on, null);
  assert.equal(retired.reminder_paused, true);
  const linked = { owned_item_id: item_id, as_of: "2026-10-15", reminders_only: "1" };
  assert.deepEqual((await queries.intervalEvents(context, linked)).events, [retired]);
  assert.deepEqual(
    (await queries.intervalEvents(context, { ...linked, owned_item_id: "item_other" })).events,
    [],
  );
  await assert.rejects(
    queries.intervalEvents({ ...context, effects: new Set(["life.project.read"]) }, linked),
  );
  await assert.rejects(quick, /提醒已变化/);
  assert.equal(retired.history.length, 2);
  assert.equal(retired.history[1]!.occurred_on, "2026-10-01");
  // Restoring ownership resumes the reminder schedule automatically.
  await run("life.record_owned_item_event", {
    owned_item_id: item_id,
    expected_revision: 3,
    event_kind: "restore",
    occurred_on: "2026-10-12",
    note: "保留作备用机",
  });
  assert.equal((await read()).next_due_on, "2026-11-04");
  const results = await Promise.allSettled([quick(), quick()]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  const updated = (await queries.intervalEvents(context, { event_id, as_of: "2026-11-04" })).events[0]!;
  assert.equal(updated.history.length, 3);
  assert.equal(updated.next_due_on, "2026-12-04");
  const second = await run("life.save_owned_item", { name: "备用机" });
  const source = await run("life.record_owned_item_event", {
    owned_item_id: second.actual_values.owned_item_id,
    expected_revision: 1,
    event_kind: "maintenance",
    occurred_on: "2026-11-06",
    note: "新机换滤芯",
  });
  await run("life.record_occurrence", {
    event_id,
    time_zone,
    source_kind: "owned_item_event",
    source_id: source.actual_values.event_id,
  });
  assert.equal((await queries.intervalEvents(context, linked)).events.length, 1);
  assert.equal((await queries.intervalEvents(context, { ...linked, as_of: "2026-11-06" })).events.length, 0);
});
