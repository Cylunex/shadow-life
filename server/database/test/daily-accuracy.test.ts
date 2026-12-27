import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import test from "node:test";
import { pgOnly, reviewFixture } from "./review-fixture.js";
import { materializeNotifications, materializeRecurringOccurrences } from "../src/index.js";

test(
  "weekly chart reads seven dates, picks the latest projection, keeps end-day readings and excludes private notes",
  pgOnly,
  async (t) => {
    const { pool, queries, context } = await reviewFixture(t);
    const workout = {
      id: "workout_example",
      session_type: "跑步",
      duration_minutes: 20,
      distance_km: "3",
      calories_kcal: "180",
    };
    const weight = { id: "weight_example", kind: "measurement", key: "weight", value: "55", unit: "kg" };
    const activity = {
      steps: 0,
      steps_reconciliation: {
        steps: 0,
        selected_origin: null,
        policy: "nonoverlap-origin-max-v1",
        day_attribution: "interval_start",
      },
      active_minutes: null,
      device_summary_calories_kcal: null,
      workout_sum_calories_kcal: null,
      calories_kcal: null,
      calories_source: null,
    };
    for (const [date, version] of [
      ["2026-11-30", 1],
      ["2026-12-01", 1],
      ["2026-12-07", 1],
      ["2026-12-07", 2],
      ["2026-12-08", 1],
    ] as const) {
      const result = {
        activity: version === 1 ? null : activity,
        sleep: null,
        workouts: [{ ...workout, detail: { note: "private" } }],
        facts: [weight, { ...weight, key: "other" }],
        wellbeing: [{ notes: "private" }],
      };
      await pool.query(
        `insert into health_daily_summaries(subject_id,occurred_on,algorithm_version,result,source_set_hash,updated_at)
      values($1,$2,$3,$4,$5,$6)`,
        [context.subjectId, date, "v" + version, result, "1".repeat(64), "2026-12-0" + version],
      );
    }
    const input = { to: "2026-12-07" };
    const week = await queries.healthWeek(context, input);
    assert.deepEqual(
      week.days.map((d) => d.occurred_on),
      ["2026-12-01", "2026-12-07"],
    );
    const long = await queries.healthWeek(context, { ...input, days: 1096 });
    assert.equal(long.period_days, 1096);
    assert.deepEqual(
      long.days.map((d) => d.occurred_on),
      ["2026-11-30", "2026-12-01", "2026-12-07"],
    );
    assert.deepEqual((await queries.healthWeek(context, { ...input, days: 1 })).days, week.days.slice(-1));
    await assert.rejects(queries.healthWeek(context, { ...input, days: 1097 }));
    const nights = await queries.healthSleepInsights(context, { ...input, days: 1096 });
    assert.equal(nights.from, "2023-12-08");
    assert.equal(nights.to, input.to);
    await assert.rejects(queries.healthSleepInsights(context, { ...input, days: 1097 }));
    assert.deepEqual(week.days[0]?.result, { activity: null, sleep: null });
    assert.deepEqual(week.days[1]?.result, { activity, sleep: null, facts: [weight], workouts: [workout] });
    assert.deepEqual((await queries.healthWeek({ ...context, subjectId: "subject_other" }, input)).days, []);
    await assert.rejects(queries.healthWeek({ ...context, effects: new Set() }, input));
    await assert.rejects(queries.healthWeek(context, { to: "2026-02-29" }));
  },
);

test(
  "recurring suggestions respect owner, refunds, existing plans and payment channel",
  pgOnly,
  async (t) => {
    const { queries, run, context } = await reviewFixture(t);
    const time_zone = "Asia/Shanghai",
      input = { period: "2026-12" };
    const read = () => queries.recurringSuggestions(context, input);
    for (const counterparty of ["合成月刊", "合成会员", "不同渠道"]) {
      for (const month of [10, 11, 12]) {
        const fact = { occurred_on: "2026-" + month + "-04", time_zone, currency: "CNY", amount: "30.00" };
        const receipt = await run("money.record_entry", {
          ...fact,
          counterparty,
          entry_type: "expense",
          payment_method: counterparty === "不同渠道" && month === 11 ? "wechat" : "alipay",
        });
        if (month === 11 && counterparty === "合成会员")
          await run("money.record_refund", {
            ...fact,
            amount: "1.00",
            original_entry_id: receipt.actual_values.money_entry_id,
          });
      }
    }
    assert.deepEqual(
      (await read()).items.map((i) => i.title),
      ["合成月刊"],
    );
    assert.deepEqual(
      (await queries.recurringSuggestions({ ...context, subjectId: "subject_other" }, input)).items,
      [],
    );
    await assert.rejects(queries.recurringSuggestions({ ...context, effects: new Set() }, input));
    await run("money.set_recurring_plan", {
      title: "合成月刊",
      cadence: "monthly",
      next_due_on: "2027-01-04",
      time_zone,
    });
    assert.deepEqual((await read()).items, []);
  },
);

test(
  "unreachable recurring schedules fail validation before they can stall a worker batch",
  pgOnly,
  async (t) => {
    const { pool, run } = await reviewFixture(t);
    const plan = {
      title: "二月账单",
      time_zone: "Asia/Shanghai",
      cadence: "yearly",
      next_due_on: "2026-02-28",
      recurrence_rule: "FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=31",
    };
    const validation = { status: 422, message: /周期规则/ };
    await assert.rejects(run("money.set_recurring_plan", plan), validation);
    await assert.rejects(
      run("money.set_recurring_plan", { ...plan, recurrence_rule: "FREQ=YEARLY;INTERVAL=999" }),
      validation,
    );
    assert.equal((await pool.query("select id from recurring_plans")).rowCount, 0);
    await run("money.set_recurring_plan", { ...plan, missing_date_policy: "last_day" });
    assert.equal(await materializeRecurringOccurrences(pool, plan.next_due_on), 1);
    assert.equal(
      (await pool.query("select next_due_on::text from recurring_plans")).rows[0].next_due_on,
      "2027-02-28",
    );
  },
);

test(
  "live recurring batches use each plan's local day and preserve previous decisions",
  pgOnly,
  async (t) => {
    const { pool, run } = await reviewFixture(t);
    const east = "Pacific/Kiritimati";
    const west = "Pacific/Pago_Pago";
    const { day } = (await pool.query("select (now() at time zone $1)::date::text as day", [east])).rows[0];
    const create = (title: string, time_zone: string) =>
      run("money.set_recurring_plan", { title, time_zone, cadence: "daily", next_due_on: day });
    const first = await create("东区一", east);
    await create("东区二", east);
    await create("西区", west);
    const counts = await Promise.all([
      materializeRecurringOccurrences(pool, undefined, 1),
      materializeRecurringOccurrences(pool, undefined, 1),
    ]);
    assert.deepEqual(counts, [1, 1]);
    assert.equal(await materializeRecurringOccurrences(pool), 0);
    const plans = await pool.query("select title, revision from recurring_plans order by revision");
    assert.equal(plans.rows[0].title, "西区");
    assert.deepEqual(
      plans.rows.map((row) => row.revision),
      [1, 2, 2],
    );

    const planId = first.actual_values.recurring_plan_id;
    await pool.query("update recurring_occurrences set state='dismissed' where plan_id=$1", [planId]);
    await pool.query("update recurring_plans set next_due_on=$2 where id=$1", [planId, day]);
    assert.equal(await materializeRecurringOccurrences(pool, day), 1);
    const occurrences = await pool.query(
      "select plan_id, state, due_on::text from recurring_occurrences order by plan_id",
    );
    assert.equal(occurrences.rowCount, 3);
    assert.equal(occurrences.rows.find((row) => row.plan_id === planId)?.state, "dismissed");
    assert.ok(occurrences.rows.every((row) => row.due_on === day));
    assert.equal(await materializeRecurringOccurrences(pool, day), 0);
  },
);

test(
  "today follows effective day across month boundaries and suppresses a still-snoozed reminder",
  pgOnly,
  async (t) => {
    const { pool, run, queries, context } = await reviewFixture(t);
    const time_zone = "Asia/Shanghai";
    await run("money.set_recurring_plan", {
      title: "跨月原账单",
      cadence: "monthly",
      next_due_on: "2020-11-30",
      time_zone,
    });
    await materializeRecurringOccurrences(pool, "2020-11-30");
    const occurrence = (await queries.moneyPlanning(context, "2020-11")).occurrences[0]!;
    const change = (revision: number, until: string) =>
      run("money.set_occurrence_state", {
        occurrence_id: occurrence.id,
        expected_revision: revision,
        state: "snoozed",
        effective_due_on: "2020-12-12",
        snoozed_until: until,
      });
    const today = async (date: string) =>
      (await queries.lifeToday(context, { date, time_zone })).domains.money!;
    await change(1, "2020-12-11T19:00:00Z");
    assert.equal((await today("2020-12-11")).due_count, 0);
    const item = (await today("2020-12-12")).due_items[0]!;
    assert.equal(item.effective_due_on, "2020-12-12");
    assert.equal(item.due_on, "2020-11-30");
    await change(2, "2099-12-12T02:00:00Z");
    assert.equal((await today("2020-12-12")).due_count, 0);
  },
);

test("recurring notices follow the effective day and preserve explicit inbox choices", pgOnly, async (t) => {
  const { pool, run, queries, context } = await reviewFixture(t);
  const time_zone = "Asia/Shanghai";
  const { today, tomorrow, later } = (
    await pool.query(`
    select d::text today,(d+1)::text tomorrow,(d+30)::text later
    from (select (now() at time zone 'Asia/Shanghai')::date d) dates`)
  ).rows[0];
  const original = "2020-11-30";
  await run("money.set_recurring_plan", {
    title: "跨月原账单",
    cadence: "monthly",
    next_due_on: original,
    time_zone,
    local_time: "10:30",
  });
  await materializeRecurringOccurrences(pool, original);
  const occurrence = (await queries.moneyPlanning(context, "2020-11")).occurrences[0]!;
  const change = (revision: number, date: string, until?: string) =>
    run("money.set_occurrence_state", {
      occurrence_id: occurrence.id,
      expected_revision: revision,
      effective_due_on: date,
      state: until ? "snoozed" : "pending",
      ...(until ? { snoozed_until: until } : {}),
    });
  const notice = async () =>
    (await queries.notifications(context, {})).items.find((n) => n.target?.id === occurrence.id)!;
  await change(1, today);
  assert.equal(await materializeNotifications(pool), 1);
  const first = await notice();
  assert.equal(first.target?.on, original);
  assert.equal(Date.parse(first.scheduled_at), Date.parse(today + "T02:30:00Z"));
  await run("notifications.update", { notification_id: first.id, action: "mark_read" });
  await change(2, later, later + "T03:05:06.123456Z");
  const shifted = await notice();
  assert.equal(shifted.scheduled_at, later + "T03:05:06.123456Z");
  assert.equal(shifted.read_state, "read");
  assert.equal(shifted.id, first.id);
  await pool.query("update notifications set scheduled_at=now()-interval '1 day' where id=$1", [first.id]);
  assert.equal(await materializeNotifications(pool, "startup"), 0);
  assert.deepEqual(await notice(), shifted);
  assert.equal(await materializeNotifications(pool), 0);
  await change(3, tomorrow);
  assert.equal(Date.parse((await notice()).scheduled_at), Date.parse(tomorrow + "T02:30:00Z"));
  await pool.query("update notifications set scheduled_at=now()-interval '1 day' where id=$1", [first.id]);
  assert.equal(await materializeNotifications(pool), 0);
  assert.equal(Date.parse((await notice()).scheduled_at), Date.parse(tomorrow + "T02:30:00Z"));
  await run("notifications.update", {
    notification_id: first.id,
    action: "snooze",
    snoozed_until: later + "T04:00:00Z",
  });
  const snoozed = await notice();
  await change(4, today);
  assert.equal(await materializeNotifications(pool), 0);
  assert.deepEqual(await notice(), snoozed);
  await run("notifications.update", { notification_id: first.id, action: "dismiss" });
  await change(5, tomorrow);
  assert.equal(await materializeNotifications(pool), 0);
  assert.equal(await notice(), undefined);
});

test(
  "recurring notification creation uses the plan's local day, default time and a stable ID",
  pgOnly,
  async (t) => {
    const { pool, run, queries, context } = await reviewFixture(t);
    const time_zone = "Pacific/Kiritimati";
    const { edge, beyond } = (
      await pool.query(
        `
    select (d+7)::text edge,(d+8)::text beyond from (select (now() at time zone $1)::date d) dates`,
        [time_zone],
      )
    ).rows[0];
    for (const day of [edge, beyond])
      await run("money.set_recurring_plan", {
        title: "本地到期日 " + day,
        cadence: "monthly",
        next_due_on: day,
        time_zone,
      });
    await materializeRecurringOccurrences(pool, beyond);
    const counts = await Promise.all([materializeNotifications(pool), materializeNotifications(pool)]);
    assert.equal(counts[0] + counts[1], 1);
    const { items } = await queries.notifications(context, {});
    assert.equal(items.length, 1);
    const notice = items[0]!;
    assert.equal(notice.target?.on, edge);
    assert.equal(Date.parse(notice.scheduled_at), Date.parse(edge + "T09:00:00+14:00"));
    const identity = context.subjectId + ":recurring_occurrence:" + notice.target?.id + ":due";
    assert.equal(
      notice.id,
      "notification_" + createHash("sha256").update(identity).digest("hex").slice(0, 24),
    );
    await run("notifications.update", { notification_id: notice.id, action: "mark_delivered" });
    assert.equal(await materializeNotifications(pool, "startup"), 0);
    assert.deepEqual((await queries.notifications(context, {})).items, []);
  },
);
