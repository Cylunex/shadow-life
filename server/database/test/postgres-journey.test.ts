import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import test from "node:test";
import { Pool } from "pg";
import { CommandExecutor, QueryService, sha256Fingerprinter, systemClock, uuidIds } from "@shadow/kernel";
import {
  AgentRepository,
  AssetService,
  PostgresUnitOfWork,
  maintainAgentChanges,
  materializeNotifications,
  materializeRecurringOccurrences,
  migrate,
  normalizeHealthRaw,
  processPendingHealth,
  processPendingLibrary,
} from "../src/index.js";
import { trackPoolShutdown } from "./pool-teardown.js";

const connectionString = process.env.TEST_DATABASE_URL;
async function countPoolStatements<T>(
  pool: Pool,
  work: () => Promise<T>,
): Promise<{ value: T; statements: number }> {
  const countedPool = pool as unknown as { query: (...args: unknown[]) => unknown },
    originalQuery = countedPool.query;
  let statements = 0;
  countedPool.query = (...args: unknown[]) => {
    statements++;
    return originalQuery.apply(pool, args);
  };
  try {
    return { value: await work(), statements };
  } finally {
    countedPool.query = originalQuery;
  }
}

test(
  "complete Life journey uses PostgreSQL transactions and survives replay",
  { skip: connectionString === undefined },
  async (t) => {
    const admin = new Pool({ connectionString }),
      name = `journey_${randomUUID().replaceAll("-", "")}`;
    await admin.query(`create database "${name}"`);
    const url = new URL(connectionString!);
    url.pathname = `/${name}`;
    const pool = new Pool({ connectionString: url.toString() });
    const closePool = trackPoolShutdown(pool);
    t.after(async () => {
      await closePool();
      try {
        await admin.query(`drop database "${name}"`);
      } finally {
        await admin.end();
      }
    });
    const migrationDirectory = resolve(import.meta.dirname, "../migrations");
    const initialMigrations = await Promise.all(
      ["0001_initial.sql", "0002_first_release.sql"].map(async (name) => ({
        name,
        contents: await readFile(resolve(migrationDirectory, name), "utf8"),
      })),
    );
    const intermediateInitial = initialMigrations[0]!.contents.replace(
      "capability_version integer NOT NULL, ",
      "",
    );
    await Promise.all([migrate(pool), migrate(pool)]);
    await migrate(pool);
    assert.equal(
      createHash("sha256").update(initialMigrations[0]!.contents).digest("hex"),
      "c418d9faaf5ed2017433a8069b9a8ba863233aa9c1969e8d0920675ebf4fd73f",
    );
    const expectedMigrations = (await readdir(migrationDirectory))
      .filter((name) => /^\d{4}_.+\.sql$/u.test(name))
      .sort();
    assert.deepEqual(
      (await pool.query("select name from schema_migrations order by name")).rows.map((row) => row.name),
      expectedMigrations,
    );
    assert.deepEqual(
      (await pool.query("select distinct stage from write_epochs")).rows.map((row) => row.stage),
      ["read_only"],
    );
    await pool.query("update schema_migrations set checksum='invalid' where name='0001_initial.sql'");
    await assert.rejects(() => migrate(pool), /checksum mismatch/u);
    await pool.query("update schema_migrations set checksum=$1 where name='0001_initial.sql'", [
      createHash("sha256").update(initialMigrations[0]!.contents).digest("hex"),
    ]);
    assert.equal(
      createHash("sha256").update(intermediateInitial).digest("hex"),
      "bd38674d5476ffe2c4030c3fba0d460298e37a591bc65586cdb09502952155ad",
    );
    await pool.query("drop schema public cascade; create schema public");
    await pool.query(intermediateInitial);
    await pool.query(initialMigrations[1]!.contents);
    await pool.query(
      "create table schema_migrations(name text primary key, checksum text not null, applied_at timestamptz not null default now())",
    );
    await pool.query(
      "insert into schema_migrations(name,checksum) values('0001_initial.sql',$1),('0002_first_release.sql',$2)",
      [
        createHash("sha256").update(intermediateInitial).digest("hex"),
        createHash("sha256").update(initialMigrations[1]!.contents).digest("hex"),
      ],
    );
    await migrate(pool);
    assert.deepEqual(
      (await pool.query("select name from schema_migrations order by name")).rows.map((row) => row.name),
      expectedMigrations,
    );
    assert.deepEqual(
      (
        await pool.query(
          "select column_name from information_schema.columns where table_name='operations' and column_name in ('capability_version','legacy_capability_version')",
        )
      ).rows.map((row) => row.column_name),
      ["legacy_capability_version"],
    );
    await pool.query("drop schema public cascade; create schema public");
    for (const migration of initialMigrations) await pool.query(migration.contents);
    await pool.query("insert into principals(id) values('subject_legacy')");
    await pool.query(
      "insert into money_entries(id,subject_id,entry_type,amount,currency,occurred_on,time_zone) values('money_legacy','subject_legacy','expense',10.0010,'USD','2026-09-01','Asia/Shanghai')",
    );
    await pool.query(
      "insert into purchases(id,subject_id,merchant,amount,currency,occurred_on,time_zone) values('purchase_legacy','subject_legacy','旧商家',10.0010,'USD','2026-09-01','Asia/Shanghai')",
    );
    const legacyInput = {
        metric: "weight",
        value: "70",
        unit: "kg",
        occurred_on: "2026-09-01",
        time_zone: "Asia/Shanghai",
      },
      legacyResult = {
        protocol: "shadow.execution-result.v2",
        capability: "health.record_measurement",
        capability_version: 1,
        command_id: "cmd_legacy_operation",
        execution_id: "exec_legacy_operation",
        status: "committed",
        result_kind: "record",
        resources: [{ type: "health_measurement", id: "health_legacy_operation", revision: 1 }],
        actual_values: {
          measurement_id: "health_legacy_operation",
          metric: "weight",
          value: "70",
          unit: "kg",
        },
        warnings: [],
        replayed: false,
      };
    await pool.query(
      "insert into operations(execution_id,subject_id,command_id,capability,capability_version,fingerprint,result) values($1,$2,$3,$4,$5,$6,$7)",
      [
        legacyResult.execution_id,
        "subject_legacy",
        legacyResult.command_id,
        legacyResult.capability,
        1,
        sha256Fingerprinter.fingerprint({
          capability: legacyResult.capability,
          capability_version: 1,
          input: legacyInput,
        }),
        legacyResult,
      ],
    );
    await pool.query(
      "insert into outbox(id,subject_id,event_type,aggregate_id,payload) values('event_legacy_operation','subject_legacy','health.record_measurement.committed.v1','health_legacy_operation','{}')",
    );
    await pool.query(
      "create table schema_migrations(name text primary key, checksum text not null, applied_at timestamptz not null default now())",
    );
    for (const migration of initialMigrations)
      await pool.query("insert into schema_migrations(name,checksum) values($1,$2)", [
        migration.name,
        createHash("sha256").update(migration.contents).digest("hex"),
      ]);
    await migrate(pool);
    assert.deepEqual(
      (await pool.query("select name from schema_migrations order by name")).rows.map((row) => row.name),
      expectedMigrations,
    );
    assert.deepEqual(
      (
        await pool.query(
          "select legacy_capability_version,result->>'protocol' protocol from operations where execution_id='exec_legacy_operation'",
        )
      ).rows[0],
      { legacy_capability_version: 1, protocol: "shadow.execution-result" },
    );
    assert.equal(
      (await pool.query("select event_type from outbox where id='event_legacy_operation'")).rows[0]
        .event_type,
      "health.record_measurement.committed",
    );
    const legacyExecutor = new CommandExecutor({
      unitOfWork: new PostgresUnitOfWork(pool),
      ids: uuidIds,
      clock: systemClock,
      fingerprinter: sha256Fingerprinter,
    });
    const legacyReplay = await legacyExecutor.execute(
      {
        actorId: "subject_legacy",
        subjectId: "subject_legacy",
        clientId: "client_legacy",
        traceId: "trace_legacy",
        effects: new Set(["health.measurement.write"]),
      },
      {
        protocol: "shadow.command",
        capability: "health.record_measurement",
        command_id: "cmd_legacy_operation",
        input: legacyInput,
      },
    );
    assert.equal(legacyReplay.replayed, true);
    assert.equal(legacyReplay.protocol, "shadow.execution-result");
    const legacyRoots = await pool.query(
      "select p.record_id purchase_record,m.record_id money_record,m.amount::text amount,m.currency from purchases p cross join money_entries m where p.id='purchase_legacy' and m.id='money_legacy'",
    );
    assert.notEqual(legacyRoots.rows[0].purchase_record, legacyRoots.rows[0].money_record);
    assert.equal(legacyRoots.rows[0].amount, "10.001000");
    assert.equal(legacyRoots.rows[0].currency, "USD");
    await pool.query("truncate principals cascade");
    await pool.query("update write_epochs set stage='read_only'");
    assert.deepEqual(
      (await pool.query("select distinct stage from write_epochs")).rows.map((row) => row.stage),
      ["read_only"],
    );
    await pool.query(
      "update write_epochs set stage='life',epoch=epoch+1 where domain in ('health','ledger')",
    );
    const unitOfWork = new PostgresUnitOfWork(pool);
    await unitOfWork.ensurePrincipal("subject_journey");
    const executor = new CommandExecutor({
      unitOfWork,
      ids: uuidIds,
      clock: systemClock,
      fingerprinter: sha256Fingerprinter,
    });
    const queries = new QueryService(unitOfWork);
    const context = {
      actorId: "subject_journey",
      subjectId: "subject_journey",
      clientId: "client_journey",
      traceId: "trace_journey",
      effects: new Set([
        "life.meal.write",
        "life.purchase.write",
        "life.item.write",
        "life.item.read",
        "life.review.write",
        "life.review.read",
        "money.entry.write",
        "money.refund.write",
        "money.budget.write",
        "money.plan.write",
        "health.measurement.write",
        "health.raw.ingest",
        "travel.trip.write",
        "travel.reservation.write",
        "travel.visit.write",
        "library.item.write",
        "library.source.link",
        "agent.run",
        "notifications.read",
        "notifications.write",
      ]),
    };
    const command = {
      protocol: "shadow.command",
      capability: "life.record_meal",
      command_id: "cmd_journey_0001",
      input: {
        occurred_on: "2026-09-08",
        time_zone: "Asia/Shanghai",
        meal_type: "lunch",
        items: [{ name: "牛肉面", quantity: "1", unit: "碗", estimate: false }],
        payment: { amount: "35.00", currency: "CNY", occurred_on: "2026-09-08", time_zone: "Asia/Shanghai" },
        source: {
          kind: "text",
          external_id: "share-001",
          captured_at: "2026-09-08T12:00:00+08:00",
          time_zone: "Asia/Shanghai",
          original_text: "午饭牛肉面，35 元",
        },
      },
    } as const;
    const result = await executor.execute(context, command);
    const replay = await executor.execute(context, command);
    assert.equal(replay.execution_id, result.execution_id);
    assert.equal(replay.replayed, true);
    await pool.query(
      "update write_epochs set stage='read_only',epoch=epoch+1 where domain in ('health','ledger')",
    );
    const fencedMeal = { ...command, command_id: "cmd_journey_fenced_meal" } as const;
    await assert.rejects(
      () => executor.execute(context, fencedMeal),
      (error: unknown) => (error as { detail?: { code?: string } }).detail?.code === "retryable_not_applied",
    );
    await assert.rejects(
      () =>
        executor.execute(context, {
          protocol: "shadow.command",
          capability: "health.record_measurement",
          command_id: "cmd_journey_fenced_health",
          input: {
            metric: "weight",
            value: "68.5",
            unit: "kg",
            occurred_on: "2026-09-08",
            time_zone: "Asia/Shanghai",
          },
        }),
      (error: unknown) => (error as { detail?: { code?: string } }).detail?.code === "retryable_not_applied",
    );
    assert.equal((await executor.execute(context, command)).replayed, true);
    assert.equal((await pool.query("select count(*)::int count from meals")).rows[0].count, 1);
    await pool.query(
      "update write_epochs set stage='life',epoch=epoch+1 where domain in ('health','ledger')",
    );
    const ledgerEpoch = Number(
      (await pool.query("select epoch from write_epochs where domain='ledger'")).rows[0].epoch,
    );
    await assert.rejects(
      () =>
        executor.execute(
          { ...context, writeEpochs: { ledger: ledgerEpoch - 1 } },
          { ...command, command_id: "cmd_journey_stale_epoch" },
        ),
      (error: unknown) => (error as { detail?: { code?: string } }).detail?.code === "conflict",
    );
    const counts = await pool.query(
      "select (select count(*) from meals)::int meals, (select count(*) from money_entries)::int money, (select count(*) from sources)::int sources, (select count(*) from operations)::int operations, (select count(*) from outbox)::int outbox",
    );
    assert.deepEqual(counts.rows[0], { meals: 1, money: 1, sources: 1, operations: 1, outbox: 1 });
    const concurrentCommand = { ...command, command_id: "cmd_journey_concurrent" } as const;
    const [concurrentFirst, concurrentReplay] = await Promise.all([
      executor.execute(context, concurrentCommand),
      executor.execute(context, concurrentCommand),
    ]);
    assert.equal(concurrentFirst.execution_id, concurrentReplay.execution_id);
    assert.equal([concurrentFirst.replayed, concurrentReplay.replayed].filter(Boolean).length, 1);
    const afterConcurrent = await pool.query(
      "select (select count(*) from meals)::int meals, (select count(*) from sources)::int sources",
    );
    assert.deepEqual(afterConcurrent.rows[0], { meals: 2, sources: 1 });
    await assert.rejects(() =>
      executor.execute(context, {
        ...command,
        command_id: "cmd_journey_source_conflict",
        input: {
          ...command.input,
          source: { ...command.input.source, original_text: "different source bytes" },
        },
      }),
    );
    await assert.rejects(() =>
      executor.execute(context, {
        ...command,
        input: { ...command.input, payment: { amount: "36.00", currency: "CNY" } },
      }),
    );
    const afterConflict = await pool.query("select count(*)::int count from meals");
    assert.equal(afterConflict.rows[0].count, 2);
    const moneyTime = await pool.query("select occurred_on::text, occurred_at from money_entries");
    assert.equal(moneyTime.rows[0].occurred_on, "2026-09-08");
    assert.equal(moneyTime.rows[0].occurred_at, null);
    const restrictedMealRead = await countPoolStatements(pool, () =>
      queries.listMeals({ ...context, effects: new Set([...context.effects, "life.meal.read"]) }),
    );
    assert.equal(restrictedMealRead.statements, 4);
    const restrictedMealView = restrictedMealRead.value.items;
    const fullMealRead = await countPoolStatements(pool, () =>
      queries.listMeals({
        ...context,
        effects: new Set([...context.effects, "life.meal.read", "money.entry.read"]),
      }),
    );
    assert.equal(fullMealRead.statements, 5);
    const mealView = fullMealRead.value.items;
    assert.equal(
      restrictedMealView.every((meal) => meal.payments.length === 0),
      true,
    );
    assert.deepEqual(restrictedMealView[0]?.sources ?? [], [
      { id: restrictedMealView[0]?.source_ids[0], kind: "text", role: "evidence", asset_version_id: null },
    ]);
    const moneyView = await queries.summarizeMoney({
      ...context,
      effects: new Set([...context.effects, "money.summary.read"]),
    });
    assert.equal(mealView.length, 2);
    assert.equal(mealView[0]?.payments[0]?.amount, "35.00");
    assert.equal(moneyView.expense_total, "70.00");
    assert.deepEqual(moneyView.totals[0], {
      currency: "CNY",
      gross_expense: "70",
      refund: "0",
      net_spending: "70",
      income: "0",
      net_cashflow: "-70",
      entries: 2,
    });
    const corrected = await executor.execute(context, {
      protocol: "shadow.command",
      capability: "life.correct_intake",
      command_id: "cmd_journey_correction",
      input: {
        item_id: mealView[0]!.items[0]!.id,
        expected_revision: 1,
        item: {
          name: "牛肉面（大碗）",
          quantity: "1",
          unit: "碗",
          provenance: "estimated",
          estimate: true,
          evidence_note: "按大碗份量估算",
        },
        reason: "补充份量",
      },
    });
    assert.equal(corrected.actual_values.revision, 2);
    assert.deepEqual(corrected.warnings, ["部分营养值为估算，已保留依据。"]);
    assert.equal(
      (await queries.listMeals({ ...context, effects: new Set([...context.effects, "life.meal.read"]) }))
        .items[0]!.items[0]!.name,
      "牛肉面（大碗）",
    );
    const mealPageOne = await queries.listMeals(
      { ...context, effects: new Set([...context.effects, "life.meal.read"]) },
      { limit: 1 },
    );
    assert.equal(mealPageOne.items.length, 1);
    assert.ok(mealPageOne.next_cursor);
    await pool.query(
      "insert into meals(id,subject_id,occurred_on,time_zone,meal_type,created_at) values('meal_page_late','subject_journey','2099-01-01','Asia/Shanghai','other',$1::timestamptz+interval '1 second')",
      [mealPageOne.as_of],
    );
    const mealPageTwo = await queries.listMeals(
      { ...context, effects: new Set([...context.effects, "life.meal.read"]) },
      { limit: 100, cursor: mealPageOne.next_cursor! },
    );
    assert.equal(
      mealPageTwo.items.some((item) => item.id === "meal_page_late"),
      false,
    );
    assert.equal(
      mealPageTwo.items.some((item) => item.id === mealPageOne.items[0]!.id),
      false,
    );
    const prepaidMeal = await executor.execute(context, {
      protocol: "shadow.command",
      capability: "life.record_meal",
      command_id: "cmd_journey_prepaid_meal",
      input: {
        occurred_on: "2026-09-08",
        occurred_at: "2026-09-08T12:00:00+08:00",
        time_zone: "Asia/Shanghai",
        meal_type: "dinner",
        note: "少辣",
        items: [{ name: "套餐", estimate: false }],
        payment: {
          amount: "12.00",
          currency: "CNY",
          occurred_on: "2026-09-07",
          time_zone: "Asia/Shanghai",
          payment_method: "alipay",
        },
      },
    });
    const prepaidDate = await pool.query(
      "select occurred_on::text,occurred_at,payment_method from money_entries where id=$1",
      [prepaidMeal.actual_values.money_entry_id],
    );
    assert.equal(prepaidDate.rows[0].occurred_on, "2026-09-07");
    assert.equal(prepaidDate.rows[0].occurred_at, null);
    assert.equal(prepaidDate.rows[0].payment_method, "alipay");
    assert.equal(
      (await pool.query("select note from meals where id=$1", [prepaidMeal.actual_values.meal_id])).rows[0]
        .note,
      "少辣",
    );
    const timedMeal = (
      await queries.listMeals({ ...context, effects: new Set([...context.effects, "life.meal.read"]) })
    ).items.find((item) => item.id === prepaidMeal.actual_values.meal_id);
    assert.equal(timedMeal?.occurred_at, "2026-09-08T04:00:00.000000Z");
    async function execute(capability: string, suffix: string, input: unknown) {
      return executor.execute(context, {
        protocol: "shadow.command",
        capability,
        command_id: `cmd_journey_${suffix}`,
        input,
      });
    }
    const oats = await execute("life.save_food", "food_oats", {
      name: "燕麦",
      serving_amount: "40",
      serving_unit: "g",
      nutrients: { energy_kcal: "150", protein_g: "5" },
      provenance: "包装营养标签",
      state: "active",
    });
    await assert.rejects(
      () => execute("life.save_food", "food_duplicate", { name: " 燕麦 ", nutrients: {}, state: "active" }),
      /already exists/u,
    );
    await unitOfWork.ensurePrincipal("subject_food_other");
    const otherContext = { ...context, actorId: "subject_food_other", subjectId: "subject_food_other" };
    const foreignFood = await executor.execute(otherContext, {
      protocol: "shadow.command",
      capability: "life.save_food",
      command_id: "cmd_other_food",
      input: { name: "他人食物", nutrients: {}, state: "active" },
    });
    await assert.rejects(
      () =>
        execute("life.save_recipe", "recipe_foreign", {
          title: "无权食谱",
          servings: "1",
          items: [
            {
              name: "他人食物",
              food_ref_id: foreignFood.actual_values.food_id,
              quantity: "1",
              unit: "份",
              estimate: false,
            },
          ],
          state: "active",
        }),
      /another subject/u,
    );
    const recipe = await execute("life.save_recipe", "recipe_breakfast", {
      title: "燕麦早餐",
      servings: "2",
      items: [
        {
          name: "燕麦",
          food_ref_id: oats.actual_values.food_id,
          quantity: "80",
          unit: "g",
          energy_kcal: "300",
          estimate: false,
        },
        {
          name: "牛奶",
          quantity: "500",
          unit: "ml",
          energy_kcal: "320",
          provenance: "estimated",
          estimate: true,
          evidence_note: "按常见全脂牛奶估算",
        },
      ],
      instructions: "混合后冷藏",
      state: "active",
    });
    const recipeMeal = await execute("life.record_meal_from_recipe", "recipe_meal", {
      recipe_id: recipe.actual_values.recipe_id,
      expected_recipe_revision: 1,
      occurred_on: "2026-09-10",
      time_zone: "Asia/Shanghai",
      meal_type: "breakfast",
      consumed_fraction: "0.5",
      note: "实际吃了一半",
    });
    assert.deepEqual(recipeMeal.warnings, ["部分营养值为估算，已保留依据。"]);
    const originalRecipeMealItems = (
      await pool.query(
        "select name,quantity::text,consumed_fraction::text,provenance,grouping_origin from intake_items where meal_id=$1 order by position",
        [recipeMeal.actual_values.meal_id],
      )
    ).rows;
    assert.deepEqual(originalRecipeMealItems, [
      {
        name: "燕麦",
        quantity: "80.000000",
        consumed_fraction: "0.500000",
        provenance: "reference_snapshot",
        grouping_origin: "actual_meal",
      },
      {
        name: "牛奶",
        quantity: "500.000000",
        consumed_fraction: "0.500000",
        provenance: "reference_snapshot",
        grouping_origin: "actual_meal",
      },
    ]);
    await execute("life.save_food", "food_oats_update", {
      food_id: oats.actual_values.food_id,
      expected_revision: 1,
      name: "燕麦",
      serving_amount: "40",
      serving_unit: "g",
      nutrients: { energy_kcal: "152", protein_g: "5" },
      provenance: "复核后的包装标签",
      state: "active",
      reason: "核对新包装",
    });
    assert.equal(
      (
        await pool.query("select count(*)::int count from food_revisions where food_id=$1", [
          oats.actual_values.food_id,
        ])
      ).rows[0].count,
      1,
    );
    await execute("life.save_recipe", "recipe_breakfast_update", {
      recipe_id: recipe.actual_values.recipe_id,
      expected_revision: 1,
      title: "燕麦早餐",
      servings: "2",
      items: [
        {
          name: "燕麦",
          food_ref_id: oats.actual_values.food_id,
          quantity: "100",
          unit: "g",
          energy_kcal: "375",
          estimate: false,
        },
      ],
      instructions: "加量",
      state: "active",
      reason: "增加燕麦",
    });
    assert.equal(
      (
        await pool.query("select count(*)::int count from recipe_revisions where recipe_id=$1", [
          recipe.actual_values.recipe_id,
        ])
      ).rows[0].count,
      1,
    );
    assert.deepEqual(
      (
        await pool.query(
          "select name,quantity::text,consumed_fraction::text,provenance,grouping_origin from intake_items where meal_id=$1 order by position",
          [recipeMeal.actual_values.meal_id],
        )
      ).rows,
      originalRecipeMealItems,
    );
    await assert.rejects(
      () =>
        execute("life.record_meal_from_recipe", "stale_recipe_meal", {
          recipe_id: recipe.actual_values.recipe_id,
          expected_recipe_revision: 1,
          occurred_on: "2026-09-10",
          time_zone: "Asia/Shanghai",
          meal_type: "breakfast",
          consumed_fraction: "1",
        }),
      /revision changed/u,
    );
    const foodCatalog = await queries.foodCatalog(
      { ...context, effects: new Set([...context.effects, "life.meal.read"]) },
      { query: "燕麦", limit: 20 },
    );
    assert.equal(foodCatalog.foods[0]!.id, oats.actual_values.food_id);
    assert.equal(foodCatalog.foods[0]!.revision, 2);
    assert.equal(foodCatalog.recipes[0]!.revision, 2);
    const isolatedCatalog = await queries.foodCatalog(
      { ...otherContext, effects: new Set([...otherContext.effects, "life.meal.read"]) },
      { limit: 20 },
    );
    assert.equal(
      isolatedCatalog.foods.some((item) => item.id === oats.actual_values.food_id),
      false,
    );
    assert.equal(isolatedCatalog.recipes.length, 0);
    const purchase = await execute("life.record_purchase", "purchase", {
      scene: "offline_purchase",
      merchant_name_raw: "书店",
      occurred_on: "2026-09-08",
      time_zone: "Asia/Shanghai",
      items: [{ raw_name: "TypeScript", quantity: "1", line_amount: "88.00", category_key: "books" }],
      payment: { amount: "88.00", currency: "CNY", occurred_on: "2026-09-08", time_zone: "Asia/Shanghai" },
    });
    const money = await execute("money.record_entry", "entry", {
      entry_type: "expense",
      amount: "20.00",
      currency: "CNY",
      occurred_on: "2026-09-08",
      time_zone: "Asia/Shanghai",
    });
    const alipayMoney = await execute("money.record_entry", "entry_alipay", {
      entry_type: "expense",
      amount: "18.00",
      currency: "CNY",
      occurred_on: "2026-09-08",
      time_zone: "Asia/Shanghai",
      counterparty: "社区超市",
      category: "日用",
      note: "纸巾",
      payment_method: "alipay",
    });
    assert.deepEqual(
      (
        await pool.query("select payment_method,counterparty,category,note from money_entries where id=$1", [
          alipayMoney.actual_values.money_entry_id,
        ])
      ).rows[0],
      { payment_method: "alipay", counterparty: "社区超市", category: "日用", note: "纸巾" },
    );
    await pool.query(
      "insert into consumption_records(id,subject_id,record_kind,state,occurred_on,time_zone,note,confirmed_at,created_at) values ('record_precision_probe','subject_journey','money_only','confirmed','2026-09-01','Asia/Shanghai','precision_probe',now(),'2026-09-01T00:00:00.124000Z');insert into money_entries(id,record_id,subject_id,entry_type,amount,currency,occurred_on,time_zone,note) values ('money_precision_probe','record_precision_probe','subject_journey','expense','9007199254740993.123456','USD','2026-09-01','Asia/Shanghai','precision_probe')",
    );
    const moneyReadContext = { ...context, effects: new Set([...context.effects, "money.entry.read"]) };
    const precisionPage = await queries.listDomain(moneyReadContext, "money", { query: "precision_probe" });
    assert.equal(precisionPage.items[0]!.amount, "9007199254740993.123456");
    assert.equal(typeof precisionPage.items[0]!.amount, "string");
    assert.equal(precisionPage.items[0]!.entry_type, "expense");
    for (const [id, stamp] of [
      ["money_cursor_900", "2026-09-01T00:00:00.123900Z"],
      ["money_cursor_800", "2026-09-01T00:00:00.123800Z"],
      ["money_cursor_700", "2026-09-01T00:00:00.123700Z"],
    ] as const) {
      const recordId = id.replace("money_", "record_");
      await pool.query(
        "insert into consumption_records(id,subject_id,record_kind,state,occurred_on,time_zone,note,confirmed_at,created_at) values($1,'subject_journey','money_only','confirmed','2026-09-01','Asia/Shanghai','cursor_probe',now(),$2)",
        [recordId, stamp],
      );
      await pool.query(
        "insert into money_entries(id,record_id,subject_id,entry_type,amount,currency,occurred_on,time_zone,note) values($1,$2,'subject_journey','expense','1.00','CNY','2026-09-01','Asia/Shanghai','cursor_probe')",
        [id, recordId],
      );
    }
    const pagedIds: string[] = [];
    let moneyCursor: string | undefined;
    do {
      const page = await queries.listDomain(moneyReadContext, "money", {
        query: "cursor_probe",
        limit: 1,
        ...(moneyCursor ? { cursor: moneyCursor } : {}),
      });
      pagedIds.push(...page.items.map((item) => String(item.id)));
      assert.equal(typeof page.items[0]?.record_id, "string");
      assert.equal(page.items[0]?.happened_on, "2026-09-01");
      assert.equal(page.items[0]?.supporting, "2026-09-01");
      assert.deepEqual(
        Object.keys(page.items[0] ?? {}).sort(),
        [
          "amount",
          "currency",
          "entry_type",
          "happened_on",
          "id",
          "kind",
          "record_id",
          "revision",
          "state",
          "supporting",
          "title",
        ].sort(),
      );
      moneyCursor = page.next_cursor ?? undefined;
    } while (moneyCursor);
    assert.deepEqual(pagedIds, ["money_cursor_900", "money_cursor_800", "money_cursor_700"]);
    await execute("money.record_refund", "refund", {
      original_entry_id: money.actual_values.money_entry_id,
      amount: "5.00",
      currency: "CNY",
      occurred_on: "2026-09-08",
      time_zone: "Asia/Shanghai",
    });
    await assert.rejects(() =>
      execute("money.record_refund", "over_refund", {
        original_entry_id: money.actual_values.money_entry_id,
        amount: "20.00",
        currency: "CNY",
        occurred_on: "2026-09-08",
        time_zone: "Asia/Shanghai",
      }),
    );
    await assert.rejects(() =>
      execute("money.correct_entry", "entry_too_small", {
        record_id: money.actual_values.record_id,
        expected_revision: 1,
        amount: "4.00",
        currency: "CNY",
        occurred_on: "2026-09-08",
        time_zone: "Asia/Shanghai",
        reason: "错误缩小",
      }),
    );
    const correctedMoney = await execute("money.correct_entry", "entry_correct", {
      record_id: money.actual_values.record_id,
      expected_revision: 1,
      amount: "25.00",
      currency: "CNY",
      occurred_on: "2026-09-08",
      time_zone: "Asia/Shanghai",
      reason: "补正金额",
    });
    assert.equal(correctedMoney.actual_values.revision, 2);
    await assert.rejects(() =>
      execute("money.void_entry", "entry_void_with_refund", {
        record_id: money.actual_values.record_id,
        expected_revision: 2,
        reason: "仍有退款",
      }),
    );
    const refundRecord = await pool.query(
      "select record_id from money_entries where id in(select refund_entry_id from refunds where original_entry_id=$1)",
      [money.actual_values.money_entry_id],
    );
    await execute("money.void_entry", "refund_void", {
      record_id: refundRecord.rows[0].record_id,
      expected_revision: 1,
      reason: "退款录错",
    });
    const voidedExpense = await execute("money.void_entry", "entry_void", {
      record_id: money.actual_values.record_id,
      expected_revision: 2,
      reason: "支出录错",
    });
    assert.equal(voidedExpense.actual_values.state, "voided");
    const correctionRaceBase = await execute("money.record_entry", "correction_race_base", {
      entry_type: "expense",
      amount: "50.00",
      currency: "CNY",
      occurred_on: "2026-09-08",
      time_zone: "Asia/Shanghai",
    });
    const correctionRaces = await Promise.allSettled([
      execute("money.correct_entry", "correction_race_a", {
        record_id: correctionRaceBase.actual_values.record_id,
        expected_revision: 1,
        amount: "40.00",
        currency: "CNY",
        occurred_on: "2026-09-08",
        time_zone: "Asia/Shanghai",
        reason: "客户端 A",
      }),
      execute("money.correct_entry", "correction_race_b", {
        record_id: correctionRaceBase.actual_values.record_id,
        expected_revision: 1,
        amount: "60.00",
        currency: "CNY",
        occurred_on: "2026-09-08",
        time_zone: "Asia/Shanghai",
        reason: "客户端 B",
      }),
    ]);
    assert.equal(correctionRaces.filter((result) => result.status === "fulfilled").length, 1);
    const concurrentBase = await execute("money.record_entry", "refund_base", {
      entry_type: "expense",
      amount: "100.00",
      currency: "CNY",
      occurred_on: "2026-09-08",
      time_zone: "Asia/Shanghai",
    });
    const races = await Promise.allSettled([
      execute("money.record_refund", "race_a", {
        original_entry_id: concurrentBase.actual_values.money_entry_id,
        amount: "80.00",
        currency: "CNY",
        occurred_on: "2026-09-08",
        time_zone: "Asia/Shanghai",
      }),
      execute("money.record_refund", "race_b", {
        original_entry_id: concurrentBase.actual_values.money_entry_id,
        amount: "80.00",
        currency: "CNY",
        occurred_on: "2026-09-08",
        time_zone: "Asia/Shanghai",
      }),
    ]);
    assert.equal(races.filter((result) => result.status === "fulfilled").length, 1);
    const statement =
        "交易日期,收支类型,金额,交易对方,分类,支付方式,交易单号,备注\n2026-09-08,支出,60.00,网上超市,日用,支付宝,trade-import-1,纸巾\n2026-09-09,退款,10.00,网上超市,日用,支付宝,trade-import-2,部分退款\n错误日期,,12.345,未知商家,,,trade-import-3,待修正",
      staged = await execute("money.stage_import", "stage_import", {
        format: "csv",
        source_name: "平台账单.csv",
        content: statement,
        time_zone: "Asia/Shanghai",
      }),
      batchId = String(staged.actual_values.batch_id),
      importReview = (await queries.moneyImportReview(moneyReadContext, batchId)) as {
        batch: { total: number; pending: number; invalid: number; status: string };
        candidates: Array<{
          id: string;
          status: string;
          revision: number;
          external_id: string | null;
          issues: string[];
          raw: Record<string, unknown>;
          warnings: string[];
          duplicate_of_record_id: string | null;
        }>;
      };
    assert.deepEqual(
      {
        total: importReview.batch.total,
        pending: importReview.batch.pending,
        invalid: importReview.batch.invalid,
        status: importReview.batch.status,
      },
      { total: 3, pending: 2, invalid: 1, status: "review" },
    );
    assert.equal(importReview.candidates[0]!.raw.交易对方, "网上超市");
    const importedExpense = await execute("money.resolve_import_candidate", "confirm_import_expense", {
      candidate_id: importReview.candidates[0]!.id,
      expected_revision: 1,
      decision: "confirm",
      remember_rule: true,
      reason: "核对账单原文并记住商家规则",
    });
    await assert.rejects(() =>
      execute("money.resolve_import_candidate", "confirm_import_refund_missing_link", {
        candidate_id: importReview.candidates[1]!.id,
        expected_revision: 1,
        decision: "confirm",
        reason: "缺少原交易",
      }),
    );
    const importedRefund = await execute("money.resolve_import_candidate", "confirm_import_refund", {
      candidate_id: importReview.candidates[1]!.id,
      expected_revision: 1,
      decision: "confirm",
      original_entry_id: importedExpense.actual_values.money_entry_id,
      reason: "核对原交易",
    });
    assert.equal(
      (
        await pool.query("select original_entry_id from refunds where refund_entry_id=$1", [
          importedRefund.actual_values.money_entry_id,
        ])
      ).rows[0].original_entry_id,
      importedExpense.actual_values.money_entry_id,
    );
    await execute("money.resolve_import_candidate", "repair_import_candidate", {
      candidate_id: importReview.candidates[2]!.id,
      expected_revision: 1,
      decision: "confirm",
      corrections: {
        entry_type: "income",
        amount: "12.34",
        currency: "CNY",
        occurred_on: "2026-09-10",
        time_zone: "Asia/Shanghai",
        counterparty: "未知商家",
        note: "人工核对",
      },
      reason: "根据原平台详情修正",
    });
    const completedImport = (await queries.moneyImportReview(moneyReadContext, batchId)) as {
      batch: { status: string; confirmed: number; pending: number; invalid: number };
      candidates: unknown[];
    };
    assert.equal(completedImport.batch.status, "completed");
    assert.equal(completedImport.batch.confirmed, 3);
    assert.equal(completedImport.batch.pending, 0);
    assert.equal(completedImport.batch.invalid, 0);
    const stagedReplay = await execute("money.stage_import", "stage_import_duplicate", {
      format: "csv",
      source_name: "重复下载.csv",
      content: statement,
      time_zone: "Asia/Shanghai",
    });
    assert.equal(stagedReplay.actual_values.batch_id, batchId);
    assert.equal(stagedReplay.actual_values.duplicate_source, true);
    const duplicateBatch = await execute("money.stage_import", "stage_import_same_transaction", {
        format: "json",
        source_name: "增量账单.json",
        content: JSON.stringify([
          {
            date: "2026-09-08",
            type: "expense",
            amount: "60.00",
            merchant: "网上超市",
            transaction_id: "trade-import-1",
            note: "同一交易再次导出",
          },
        ]),
        time_zone: "Asia/Shanghai",
      }),
      duplicateReview = (await queries.moneyImportReview(
        moneyReadContext,
        String(duplicateBatch.actual_values.batch_id),
      )) as {
        candidates: Array<{
          id: string;
          revision: number;
          duplicate_of_record_id: string | null;
          warnings: string[];
        }>;
      };
    assert.equal(
      duplicateReview.candidates[0]!.duplicate_of_record_id,
      importedExpense.actual_values.record_id,
    );
    assert.equal(duplicateReview.candidates[0]!.warnings.includes("duplicate_external_id"), true);
    await assert.rejects(
      () =>
        execute("money.resolve_import_candidate", "confirm_duplicate_transaction", {
          candidate_id: duplicateReview.candidates[0]!.id,
          expected_revision: 1,
          decision: "confirm",
          reason: "不应重复",
        }),
      /already links/u,
    );
    await execute("money.resolve_import_candidate", "ignore_duplicate_transaction", {
      candidate_id: duplicateReview.candidates[0]!.id,
      expected_revision: 1,
      decision: "ignore",
      reason: "同一交易重复导出",
    });
    await assert.rejects(
      () => queries.moneyImportReview({ ...moneyReadContext, subjectId: "subject_companion" }, batchId),
      /not found/u,
    );
    const ruleBatch = await execute("money.stage_import", "stage_import_rule_match", {
        format: "csv",
        source_name: "规则命中.csv",
        content: "date,amount,merchant,transaction_id\n2026-09-10,22.00,网上超市,trade-import-rule-1",
        time_zone: "Asia/Shanghai",
      }),
      ruleReview = (await queries.moneyImportReview(
        moneyReadContext,
        String(ruleBatch.actual_values.batch_id),
      )) as {
        candidates: Array<{
          id: string;
          revision: number;
          proposed: Record<string, unknown>;
          applied_rule_ids: string[];
          warnings: string[];
        }>;
        rules: Array<{
          id: string;
          match_value: string;
          state: string;
          revision: number;
          replacements: Record<string, unknown>;
        }>;
      };
    assert.equal(ruleReview.rules.length, 1);
    assert.equal(ruleReview.rules[0]!.match_value, "网上超市");
    assert.equal(ruleReview.candidates[0]!.proposed.category, "日用");
    assert.equal(ruleReview.candidates[0]!.proposed.payment_method, "alipay");
    assert.deepEqual(ruleReview.candidates[0]!.applied_rule_ids, [ruleReview.rules[0]!.id]);
    assert.equal(ruleReview.candidates[0]!.warnings.includes("import_rule_applied"), true);
    await execute("money.resolve_import_candidate", "confirm_import_rule_match", {
      candidate_id: ruleReview.candidates[0]!.id,
      expected_revision: 1,
      decision: "confirm",
      reason: "规则只提供可见候选，仍需确认",
    });
    const disabledRule = await execute("money.set_import_rule", "disable_import_rule", {
      rule_id: ruleReview.rules[0]!.id,
      expected_revision: ruleReview.rules[0]!.revision,
      match_value: ruleReview.rules[0]!.match_value,
      replacements: ruleReview.rules[0]!.replacements,
      state: "disabled",
    });
    assert.equal(disabledRule.actual_values.state, "disabled");
    const noRuleBatch = await execute("money.stage_import", "stage_import_disabled_rule", {
        format: "csv",
        source_name: "停用规则后.csv",
        content:
          "date,type,amount,merchant,transaction_id\n2026-09-10,expense,23.00,网上超市,trade-import-rule-2",
        time_zone: "Asia/Shanghai",
      }),
      noRuleReview = (await queries.moneyImportReview(
        moneyReadContext,
        String(noRuleBatch.actual_values.batch_id),
      )) as { candidates: Array<{ id: string; applied_rule_ids: string[] }> };
    assert.deepEqual(noRuleReview.candidates[0]!.applied_rule_ids, []);
    await execute("money.resolve_import_candidate", "ignore_import_without_rule", {
      candidate_id: noRuleReview.candidates[0]!.id,
      expected_revision: 1,
      decision: "ignore",
      reason: "仅验证停用规则",
    });
    const unknownPurchase = await executor.execute(context, {
      protocol: "shadow.command",
      capability: "life.record_purchase",
      command_id: "cmd_journey_unknown_purchase",
      input: {
        occurred_on: "2026-09-08",
        time_zone: "Asia/Shanghai",
        scene: "service",
        note: "金额稍后确认",
        items: [],
      },
    });
    assert.equal(unknownPurchase.actual_values.payment_known, false);
    const correctedPurchase = await execute("life.correct_purchase", "unknown_purchase_correct", {
      record_id: unknownPurchase.actual_values.record_id,
      expected_revision: 1,
      occurred_on: "2026-09-08",
      time_zone: "Asia/Shanghai",
      scene: "service",
      merchant_name_raw: "修理店",
      note: "金额仍未知",
      reason: "补充商家",
    });
    assert.equal(correctedPurchase.actual_values.revision, 2);
    await assert.rejects(() =>
      execute("life.correct_purchase", "unknown_purchase_stale", {
        record_id: unknownPurchase.actual_values.record_id,
        expected_revision: 1,
        occurred_on: "2026-09-08",
        time_zone: "Asia/Shanghai",
        scene: "service",
        merchant_name_raw: "错误覆盖",
        reason: "旧客户端",
      }),
    );
    const voidedPurchase = await execute("life.void_purchase", "unknown_purchase_void", {
      record_id: unknownPurchase.actual_values.record_id,
      expected_revision: 2,
      reason: "消费未发生",
    });
    assert.equal(voidedPurchase.actual_values.state, "voided");
    const crossDay = await executor.execute(context, {
      protocol: "shadow.command",
      capability: "life.record_purchase",
      command_id: "cmd_journey_cross_day",
      input: {
        occurred_on: "2026-09-08",
        time_zone: "Asia/Shanghai",
        scene: "dine_in",
        merchant_name_raw: "餐厅",
        items: [],
        payment: { amount: "30.00", currency: "CNY", occurred_on: "2026-09-07", time_zone: "Asia/Shanghai" },
      },
    });
    const paymentDate = await pool.query(
      "select m.occurred_on::text,p.amount purchase_amount from money_entries m inner join purchases p on p.record_id=m.record_id where m.id=$1",
      [crossDay.actual_values.money_entry_id],
    );
    assert.equal(paymentDate.rows[0].occurred_on, "2026-09-07");
    assert.equal(paymentDate.rows[0].purchase_amount, null);
    const mealLink = await execute("life.link_meal_consumption", "meal_link", {
      meal_id: mealView[0]!.id,
      consumption_record_id: crossDay.actual_values.record_id,
      evidence: "user_confirmed",
    });
    assert.equal(mealLink.actual_values.evidence, "user_confirmed");
    assert.equal(
      (
        await pool.query("select count(*)::int count from meal_consumption_links where meal_id=$1", [
          mealView[0]!.id,
        ])
      ).rows[0].count,
      1,
    );
    const template = await execute("life.save_meal_template", "template_create", {
      name: "训练日早餐",
      items: [
        {
          name: "燕麦",
          amount_g: "60",
          energy_kcal: "230",
          protein_g: "8",
          fat_g: "4",
          carb_g: "40",
          provenance: "reference_snapshot",
          estimate: false,
        },
      ],
    });
    const templateUpdate = await execute("life.save_meal_template", "template_update", {
      template_id: template.actual_values.template_id,
      expected_revision: 1,
      name: "训练日早餐（新版）",
      items: [
        {
          name: "燕麦",
          amount_g: "70",
          energy_kcal: "268",
          provenance: "estimated",
          estimate: true,
          evidence_note: "按原模板份量同比估算",
        },
      ],
    });
    assert.equal(templateUpdate.actual_values.revision, 2);
    const templateReadContext = { ...context, effects: new Set(["life.meal.read"] as const) };
    const storedTemplate = (await queries.mealTemplates(templateReadContext)).items[0];
    assert.equal(storedTemplate?.id, template.actual_values.template_id);
    assert.equal(storedTemplate?.revision, 2);
    assert.equal(storedTemplate?.items[0]?.evidence_note, "按原模板份量同比估算");
    assert.deepEqual(await queries.mealTemplates({ ...templateReadContext, subjectId: "subject_legacy" }), {
      items: [],
    });
    await assert.rejects(
      () => queries.mealTemplates({ ...templateReadContext, effects: new Set() }),
      /life.meal.read/u,
    );
    const templateMealInput = {
      template_id: template.actual_values.template_id,
      occurred_on: "2026-09-09",
      time_zone: "Asia/Shanghai",
      meal_type: "breakfast",
    };
    await assert.rejects(
      () =>
        execute("life.record_meal_from_template", "template_stale", {
          ...templateMealInput,
          expected_template_revision: 1,
        }),
      /meal template revision changed/u,
    );
    const templatedMeal = await execute("life.record_meal_from_template", "template_meal", {
      template_id: template.actual_values.template_id,
      expected_template_revision: 2,
      occurred_on: "2026-09-09",
      time_zone: "Asia/Shanghai",
      meal_type: "breakfast",
      payment: {
        amount: "8.00",
        currency: "CNY",
        occurred_on: "2026-09-09",
        time_zone: "Asia/Shanghai",
        payment_method: "wechat",
      },
    });
    assert.deepEqual(templatedMeal.warnings, ["部分营养值为估算，已保留依据。"]);
    assert.deepEqual(
      (
        await pool.query("select provenance,estimate,evidence_note from intake_items where meal_id=$1", [
          templatedMeal.actual_values.meal_id,
        ])
      ).rows[0],
      { provenance: "reference_snapshot", estimate: true, evidence_note: "按原模板份量同比估算" },
    );
    const templateSave = {
      template_id: storedTemplate!.id,
      name: storedTemplate!.name,
      items: storedTemplate!.items,
    };
    await execute("life.save_meal_template", "template_archive", {
      ...templateSave,
      expected_revision: 2,
      state: "archived",
    });
    assert.deepEqual(await queries.mealTemplates(templateReadContext), { items: [] });
    assert.equal(
      (await queries.mealTemplates(templateReadContext, { include_archived: "1" })).items[0]?.state,
      "archived",
    );
    await assert.rejects(
      () =>
        execute("life.record_meal_from_template", "template_archived", {
          ...templateMealInput,
          expected_template_revision: 3,
        }),
      /archived/u,
    );
    await execute("life.save_meal_template", "template_reactivate", {
      ...templateSave,
      expected_revision: 3,
      state: "active",
    });
    assert.equal((await queries.mealTemplates(templateReadContext)).items[0]?.revision, 4);
    await execute("life.set_personal_alias", "alias", {
      alias: "日常可乐",
      target_kind: "food",
      target_value: "无糖可乐 330ml",
    });
    await execute("life.set_personal_alias", "payment_alias", {
      alias: "日常卡",
      target_kind: "payment_method",
      target_value: "bank_card",
    });
    const mealAgentContext = await queries.agentPersonalContext({
      ...context,
      effects: new Set(["agent.run", "life.meal.read"]),
    });
    assert.deepEqual(
      mealAgentContext.aliases.map((item) => item.target_kind),
      ["food"],
    );
    assert.equal(mealAgentContext.mealTemplates.length, 1);
    const moneyAgentContext = await queries.agentPersonalContext({
      ...context,
      effects: new Set(["agent.run", "money.entry.read"]),
    });
    assert.deepEqual(
      moneyAgentContext.aliases.map((item) => item.target_kind),
      ["payment_method"],
    );
    assert.equal(moneyAgentContext.mealTemplates.length, 0);
    assert.deepEqual(await queries.agentPersonalContext({ ...context, effects: new Set(["agent.run"]) }), {
      aliases: [],
      mealTemplates: [],
    });
    const dining = await execute("life.record_dining", "dining", {
      occurred_on: "2026-09-09",
      occurred_at: "2026-09-09T12:29:00+08:00",
      time_zone: "Asia/Shanghai",
      meal_type: "lunch",
      consumed_items: [
        {
          name: "芹菜",
          amount_g: "120",
          energy_kcal: "20",
          fiber_g: "2.2",
          sodium_mg: "80",
          consumed_fraction: "0.5",
          provenance: "estimated",
          estimate: true,
          evidence_note: "按食堂份量和通用成分表估算",
        },
      ],
      purchased_items: [{ raw_name: "牛肉丸套餐", quantity: "1", unit: "份", line_amount: "18.00" }],
      merchant_name_raw: "食堂",
      scene: "dine_in",
      rating: 4,
      payment: {
        amount: "18.00",
        currency: "CNY",
        occurred_on: "2026-09-09",
        time_zone: "Asia/Shanghai",
        payment_method: "alipay",
      },
      visit: { place_name: "园区食堂" },
      sources: [
        {
          kind: "text",
          role: "order_screenshot",
          captured_on: "2026-09-09",
          original_text: "午餐 18 元，支付宝",
        },
      ],
    });
    assert.equal(dining.actual_values.payment_method, "alipay");
    assert.equal(dining.actual_values.consumed_items, 1);
    assert.equal(dining.actual_values.purchased_items, 1);
    assert.deepEqual(dining.warnings, ["部分营养值为估算，已保留依据。"]);
    assert.deepEqual(
      (
        await pool.query("select estimate,provenance,evidence_note from intake_items where meal_id=$1", [
          dining.actual_values.meal_id,
        ])
      ).rows[0],
      { estimate: true, provenance: "estimated", evidence_note: "按食堂份量和通用成分表估算" },
    );
    assert.equal(
      (
        await pool.query("select raw_name from purchase_items where purchase_id=$1", [
          dining.actual_values.purchase_id,
        ])
      ).rows[0].raw_name,
      "牛肉丸套餐",
    );
    assert.equal(
      (
        await pool.query("select count(*)::int count from meal_consumption_links where meal_id=$1", [
          dining.actual_values.meal_id,
        ])
      ).rows[0].count,
      1,
    );
    assert.equal(
      (
        await pool.query("select count(*)::int count from dining_visit_links where meal_id=$1", [
          dining.actual_values.meal_id,
        ])
      ).rows[0].count,
      1,
    );
    const diningDetail = (await queries.lifeRecord(
      { ...context, effects: new Set([...context.effects, "life.meal.read"]) },
      String(dining.actual_values.consumption_record_id),
    )) as Record<string, unknown> & { purchase_items: unknown[]; sources: unknown[] };
    assert.equal(diningDetail.purchase_items.length, 1);
    assert.equal(diningDetail.sources.length, 1);
    assert.equal("money_entry" in diningDetail, false);
    const diningMoney = (await queries.lifeRecord(
      { ...context, effects: new Set([...context.effects, "money.entry.read"]) },
      String(dining.actual_values.consumption_record_id),
    )) as Record<string, unknown>;
    assert.ok(diningMoney.money_entry);
    assert.equal("meals" in diningMoney, false);
    assert.equal("purchase" in diningMoney, false);
    await assert.rejects(
      () =>
        queries.lifeRecord(
          { ...context, effects: new Set([...context.effects, "life.meal.read"]) },
          String(dining.actual_values.consumption_record_id),
          ["money"],
        ),
      (error: unknown) => (error as { detail?: { code?: string } }).detail?.code === "permission_denied",
    );
    const added = await execute("life.add_intake", "add_banana_pear", {
      meal_id: dining.actual_values.meal_id,
      expected_meal_revision: 1,
      item: { name: "香蕉梨", provenance: "estimated", estimate: true, evidence_note: "根据回忆估算" },
      reason: "事后补充",
    });
    assert.deepEqual(added.warnings, ["部分营养值为估算，已保留依据。"]);
    await execute("life.remove_intake", "remove_banana_pear", {
      item_id: added.actual_values.intake_item_id,
      expected_revision: 1,
      reason: "实际没有吃",
    });
    await execute("life.correct_meal", "meal_time", {
      meal_id: dining.actual_values.meal_id,
      expected_revision: 3,
      occurred_on: "2026-09-09",
      occurred_at: "2026-09-09T12:29:00+08:00",
      time_zone: "Asia/Shanghai",
      meal_type: "lunch",
      reason: "补充准确时间",
    });
    await execute("money.set_budget", "budget", {
      period: "2026-09",
      category: "food",
      amount: "2000.00",
      currency: "CNY",
    });
    const totalBudget = await execute("money.set_budget", "total_budget", {
      period: "2026-09",
      category: null,
      amount: "5000.00",
      currency: "CNY",
    });
    await assert.rejects(() =>
      execute("money.set_budget", "total_budget_stale", {
        period: "2026-09",
        category: null,
        amount: "5100.00",
        currency: "CNY",
        expected_revision: Number(totalBudget.actual_values.revision) + 1,
      }),
    );
    const plan = await execute("money.set_recurring_plan", "plan", {
      title: "房租",
      amount: "3000.00",
      currency: "CNY",
      cadence: "monthly",
      next_due_on: "2026-10-01",
      time_zone: "Asia/Shanghai",
      state: "active",
    });
    const pausedPlan = await execute("money.set_recurring_plan", "plan_pause", {
      plan_id: plan.actual_values.recurring_plan_id,
      expected_revision: 1,
      title: "房租",
      amount: null,
      currency: null,
      cadence: "monthly",
      next_due_on: "2026-10-01",
      time_zone: "Asia/Shanghai",
      state: "paused",
    });
    assert.equal(pausedPlan.actual_values.amount_known, false);
    assert.equal(pausedPlan.actual_values.revision, 2);
    const intent = await execute("money.set_spending_intent", "intent", {
      title: "换跑鞋",
      expected_amount: "699.00",
      currency: "CNY",
      intended_on: "2026-10-01",
      state: "planned",
    });
    assert.equal(intent.actual_values.state, "planned");
    const cycle = await execute("money.set_use_cycle", "cycle", {
      purchase_record_id: crossDay.actual_values.record_id,
      item_name: "通勤鞋",
      started_on: "2026-09-01",
      state: "active",
    });
    assert.equal(cycle.actual_values.state, "active");
    await execute("money.set_recurring_plan", "due_plan", {
      title: "会员续费",
      amount: "20.00",
      currency: "CNY",
      cadence: "monthly",
      next_due_on: "2026-09-08",
      time_zone: "Asia/Shanghai",
      state: "active",
    });
    assert.equal(await materializeRecurringOccurrences(pool, "2026-09-09"), 1);
    const occurrence = (await pool.query("select id,revision from recurring_occurrences")).rows[0];
    await execute("money.set_occurrence_state", "occurrence_handle", {
      occurrence_id: occurrence.id,
      expected_revision: occurrence.revision,
      state: "handled",
      feedback: { note: "已处理" },
    });
    const monthEnd = await execute("money.set_recurring_plan", "month_end_plan", {
      title: "月末复盘",
      amount: "1.00",
      currency: "CNY",
      cadence: "monthly",
      next_due_on: "2026-01-31",
      anchor_on: "2026-01-31",
      local_time: "09:30",
      missing_date_policy: "last_day",
      recurrence_rule: "FREQ=MONTHLY;BYMONTHDAY=-1",
      time_zone: "Asia/Shanghai",
      state: "active",
    });
    assert.equal(monthEnd.actual_values.recurrence_rule, "FREQ=MONTHLY;BYMONTHDAY=-1");
    assert.equal(await materializeRecurringOccurrences(pool, "2026-01-31"), 1);
    assert.equal(await materializeRecurringOccurrences(pool, "2026-02-28"), 1);
    assert.deepEqual(
      (
        await pool.query(
          "select next_due_on::text,local_time::text,recurrence_rule from recurring_plans where id=$1",
          [monthEnd.actual_values.recurring_plan_id],
        )
      ).rows[0],
      { next_due_on: "2026-03-31", local_time: "09:30:00", recurrence_rule: "FREQ=MONTHLY;BYMONTHDAY=-1" },
    );
    const planning = (await queries.moneyPlanning(
      { ...context, effects: new Set([...context.effects, "money.entry.read"]) },
      "2026-09",
    )) as {
      budgets: Array<Record<string, unknown>>;
      recurring_plans: unknown[];
      occurrences: unknown[];
      spending_intents: unknown[];
      use_cycles: unknown[];
      window: { start_on: string; end_on_exclusive: string };
      truncated: Record<string, boolean>;
    };
    assert.equal(planning.budgets.length, 2);
    assert.equal(planning.recurring_plans.length, 1);
    assert.equal(planning.occurrences.length, 1);
    assert.equal(planning.spending_intents.length, 0);
    assert.equal(planning.use_cycles.length, 1);
    assert.deepEqual(planning.window, { start_on: "2026-09-01", end_on_exclusive: "2026-10-01" });
    assert.equal(
      Object.values(planning.truncated).every((value) => value === false),
      true,
    );
    const totalPlanningBudget = planning.budgets.find((budget) => budget.category === null)!;
    assert.equal(totalPlanningBudget.spent_basis, "gross_expense");
    const cnySpent = totalPlanningBudget.spent;
    const octoberPlanning = (await queries.moneyPlanning(
      { ...context, effects: new Set([...context.effects, "money.entry.read"]) },
      "2026-10",
    )) as {
      recurring_plans: unknown[];
      occurrences: unknown[];
      spending_intents: unknown[];
      use_cycles: unknown[];
    };
    assert.equal(octoberPlanning.recurring_plans.length, 2);
    assert.equal(octoberPlanning.occurrences.length, 0);
    assert.equal(octoberPlanning.spending_intents.length, 1);
    assert.equal(octoberPlanning.use_cycles.length, 1);
    const maxYearPlanning = (await queries.moneyPlanning(
      { ...context, effects: new Set([...context.effects, "money.entry.read"]) },
      "9999-12",
    )) as { window: { start_on: string; end_on_exclusive: string } };
    assert.deepEqual(maxYearPlanning.window, { start_on: "9999-12-01", end_on_exclusive: "10000-01-01" });
    await pool.query(
      "insert into spending_intents(id,subject_id,title,intended_on,state) select 'intent_window_'||lpad(value::text,3,'0'),'subject_journey','窗口探针','2026-09-15','planned' from generate_series(1,101) value",
    );
    const boundedPlanning = (await queries.moneyPlanning(
      { ...context, effects: new Set([...context.effects, "money.entry.read"]) },
      "2026-09",
    )) as {
      spending_intents: Array<{ id: string }>;
      truncated: { spending_intents: boolean };
      limits: { spending_intents: number };
    };
    assert.equal(boundedPlanning.spending_intents.length, 100);
    assert.equal(boundedPlanning.spending_intents[0]!.id, "intent_window_001");
    assert.equal(boundedPlanning.spending_intents.at(-1)!.id, "intent_window_100");
    assert.equal(boundedPlanning.truncated.spending_intents, true);
    assert.equal(boundedPlanning.limits.spending_intents, 100);
    await pool.query(
      "insert into consumption_records(id,subject_id,record_kind,state,occurred_on,time_zone,confirmed_at) values('record_usd_budget','subject_journey','money_only','confirmed','2026-09-08','Asia/Shanghai',now());insert into money_entries(id,record_id,subject_id,entry_type,amount,currency,occurred_on,time_zone) values('money_usd_budget','record_usd_budget','subject_journey','expense',10,'USD','2026-09-08','Asia/Shanghai')",
    );
    const planningAfterUsd = (await queries.moneyPlanning(
      { ...context, effects: new Set([...context.effects, "money.entry.read"]) },
      "2026-09",
    )) as { budgets: Array<Record<string, unknown>> };
    assert.equal(planningAfterUsd.budgets.find((budget) => budget.category === null)!.spent, cnySpent);
    const typedHealth = await execute("health.record_measurement", "health_manual_first", {
      metric: "weight",
      label: "晨起",
      value: "69",
      unit: "kg",
      occurred_on: "2026-09-10",
      time_zone: "Asia/Shanghai",
      note: "空腹",
    });
    assert.deepEqual(
      (
        await pool.query(
          "select metric,label,value::text,unit,occurred_on::text,time_zone,note from health_measurements where id=$1",
          [typedHealth.actual_values.measurement_id],
        )
      ).rows[0],
      {
        metric: "weight",
        label: "晨起",
        value: "69.000000",
        unit: "kg",
        occurred_on: "2026-09-10",
        time_zone: "Asia/Shanghai",
        note: "空腹",
      },
    );
    assert.equal(
      (
        await pool.query(
          "select valid from health_projection_invalidations where subject_id='subject_journey' and occurred_on='2026-09-10'",
        )
      ).rows[0].valid,
      false,
    );
    await processPendingHealth(pool);
    const manualDay = (await queries.healthDaily(
      { ...context, effects: new Set([...context.effects, "health.measurement.read"]) },
      "2026-09-10",
    )) as { revision: number; result: { facts: unknown[] } };
    assert.equal(manualDay.result.facts.length, 1);
    await execute("health.record_measurement", "health_manual_second", {
      metric: "weight",
      value: "68.9",
      unit: "kg",
      occurred_on: "2026-09-10",
      time_zone: "Asia/Shanghai",
    });
    await processPendingHealth(pool);
    const refreshedManualDay = (await queries.healthDaily(
      { ...context, effects: new Set([...context.effects, "health.measurement.read"]) },
      "2026-09-10",
    )) as { revision: number; result: { facts: unknown[] } };
    assert.equal(refreshedManualDay.revision, manualDay.revision + 1);
    assert.equal(refreshedManualDay.result.facts.length, 2);
    await execute("health.record_measurement", "health", {
      metric: "weight",
      value: "68.5",
      unit: "kg",
      occurred_on: "2026-09-08",
      time_zone: "Asia/Shanghai",
    });
    const habitPlan = await execute("health.set_plan", "habit_plan", {
      kind: "habit",
      name: "每日拉伸",
      state: "active",
      schedule: { days: [1, 2, 3, 4, 5] },
    });
    await execute("health.set_plan", "habit_plan_pause", {
      plan_id: habitPlan.actual_values.health_plan_id,
      expected_revision: 1,
      kind: "habit",
      name: "每日拉伸",
      state: "paused",
      schedule: { days: [1, 3, 5] },
    });
    await execute("health.set_plan", "goal_plan", {
      kind: "goal",
      name: "体重目标",
      state: "active",
      metric_key: "weight",
      target_value: "65",
      unit: "kg",
      due_on: "2026-12-31",
    });
    const workoutPlan = await execute("health.set_plan", "workout_plan", {
      kind: "workout",
      name: "5 公里训练",
      state: "active",
      schedule: { days: [2, 4, 6] },
      detail: { distance_km: 5 },
    });
    const manualWorkout = await execute("health.record_workout", "manual_workout", {
      plan_id: workoutPlan.actual_values.health_plan_id,
      session_type: "easy_run",
      occurred_on: "2026-09-10",
      time_zone: "Asia/Shanghai",
      duration_minutes: 35,
      distance_km: "5.2",
      calories_kcal: "320",
      rpe: 4,
      heart_rate_avg: 142,
      detail: { note: "轻松完成" },
    });
    assert.deepEqual(
      (
        await pool.query(
          "select plan_id,raw_id,raw_version,duration_minutes,distance_km::text from health_workout_sessions where id=$1",
          [manualWorkout.actual_values.workout_session_id],
        )
      ).rows[0],
      {
        plan_id: workoutPlan.actual_values.health_plan_id,
        raw_id: null,
        raw_version: null,
        duration_minutes: 35,
        distance_km: "5.200000",
      },
    );
    const unlinkedWorkout = await execute("health.record_workout", "manual_workout_unlinked", {
      session_type: "walk",
      occurred_on: "2026-09-10",
      time_zone: "Asia/Shanghai",
      duration_minutes: 20,
    });
    assert.equal(
      (
        await pool.query("select plan_id from health_workout_sessions where id=$1", [
          unlinkedWorkout.actual_values.workout_session_id,
        ])
      ).rows[0].plan_id,
      null,
    );
    await assert.rejects(
      () =>
        execute("health.record_workout", "missing_workout_plan", {
          plan_id: "health_plan_missing_12345678",
          session_type: "run",
          occurred_on: "2026-09-10",
          time_zone: "Asia/Shanghai",
        }),
      /plan does not exist/u,
    );
    const rawBase = {
      source_type: "health_connect",
      source_instance_key: "phone-fixture",
      source_fingerprint: "permission-fixture",
      record_type: "sleep",
      client_record_id: "sleep-001",
      provider_record_id: "provider-001",
      record_version: 1,
      sync_epoch: 1,
      change_kind: "upsert",
      payload: { wake_date: "2026-09-08", time_zone: "Asia/Shanghai", total_minutes: 420 },
      parse_version: "health-normalizer",
    } as const;
    const raw = await execute("health.ingest_raw", "raw", rawBase);
    const rawReplay = await execute("health.ingest_raw", "raw_replay", rawBase);
    assert.equal(rawReplay.actual_values.raw_id, raw.actual_values.raw_id);
    assert.equal(rawReplay.warnings.length, 1);
    const normalized = await normalizeHealthRaw(pool, String(raw.actual_values.raw_id), 1);
    assert.equal(normalized.state, "completed");
    assert.equal(
      (
        await pool.query("select total_minutes,effective from health_sleep_sessions where raw_id=$1", [
          raw.actual_values.raw_id,
        ])
      ).rows[0].total_minutes,
      420,
    );
    await assert.rejects(() =>
      execute("health.ingest_raw", "raw_conflict", {
        ...rawBase,
        payload: { wake_date: "2026-09-08", total_minutes: 300 },
      }),
    );
    await execute("health.ingest_raw", "raw_delete", {
      ...rawBase,
      record_version: 2,
      change_kind: "delete",
      payload: undefined,
    });
    const normalizedDelete = await normalizeHealthRaw(pool, String(raw.actual_values.raw_id), 2);
    assert.equal(normalizedDelete.state, "deleted");
    assert.equal(
      (
        await pool.query("select effective from health_sleep_sessions where raw_id=$1", [
          raw.actual_values.raw_id,
        ])
      ).rows[0].effective,
      false,
    );
    const staleRaw = await execute("health.ingest_raw", "raw_stale", { ...rawBase, record_version: 1 });
    assert.equal(staleRaw.actual_values.state, "deleted");
    const restoredRaw = await execute("health.ingest_raw", "raw_new_epoch", {
      ...rawBase,
      record_version: 3,
      sync_epoch: 2,
      payload: { wake_date: "2026-09-09", time_zone: "Asia/Shanghai", total_minutes: 430 },
    });
    assert.equal(restoredRaw.actual_values.state, "pending");
    assert.equal((await normalizeHealthRaw(pool, String(raw.actual_values.raw_id), 3)).state, "completed");
    const sleepProjection = await pool.query(
      "select wake_date::text,total_minutes,effective from health_sleep_sessions where raw_id=$1",
      [raw.actual_values.raw_id],
    );
    assert.deepEqual(sleepProjection.rows[0], {
      wake_date: "2026-09-09",
      total_minutes: 430,
      effective: true,
    });
    assert.equal(
      (
        await pool.query(
          "select count(*)::int count from health_projection_invalidations where occurred_on in('2026-09-08','2026-09-09')",
        )
      ).rows[0].count,
      2,
    );
    const activityRaw = await execute("health.ingest_raw", "activity_raw", {
      ...rawBase,
      record_type: "daily_activity",
      client_record_id: "activity-001",
      provider_record_id: "activity-provider-001",
      payload: {
        occurred_on: "2026-09-08",
        time_zone: "Asia/Shanghai",
        steps: 8000,
        device_calories_kcal: "300",
        workout_calories_kcal: "200",
        field_sources: { steps: "health_connect" },
      },
    });
    await normalizeHealthRaw(pool, String(activityRaw.actual_values.raw_id), 1);
    assert.equal(
      (
        await pool.query("select effective_calories_kcal::text from health_daily_activity where raw_id=$1", [
          activityRaw.actual_values.raw_id,
        ])
      ).rows[0].effective_calories_kcal,
      "300.000000",
    );
    const preciseWorkout = await execute("health.ingest_raw", "precise_workout", {
      ...rawBase,
      record_type: "workout",
      client_record_id: "samsung-workout-precision",
      provider_record_id: "samsung-workout-precision",
      payload: {
        occurred_on: "2026-09-07",
        time_zone: "Asia/Shanghai",
        session_type: "walking",
        distance_km: "2.07422705078125",
        calories_kcal: "167.89199879101562",
      },
    });
    assert.equal(
      (await normalizeHealthRaw(pool, String(preciseWorkout.actual_values.raw_id), 1)).state,
      "completed",
    );
    assert.deepEqual(
      (
        await pool.query(
          "select distance_km::text,calories_kcal::text from health_workout_sessions where raw_id=$1",
          [preciseWorkout.actual_values.raw_id],
        )
      ).rows[0],
      { distance_km: "2.074227", calories_kcal: "167.891999" },
    );
    await execute("health.ingest_raw", "workout_energy", {
      ...rawBase,
      record_type: "workout",
      client_record_id: "workout-energy-001",
      provider_record_id: undefined,
      payload: {
        occurred_on: "2026-09-08",
        time_zone: "Asia/Shanghai",
        session_type: "run",
        calories_kcal: "500",
      },
    });
    await processPendingHealth(pool);
    const workoutDay = (await queries.healthDaily(
      { ...context, effects: new Set([...context.effects, "health.measurement.read"]) },
      "2026-09-08",
    )) as { result: { activity: { calories_kcal: string; calories_source: string } } };
    assert.equal(workoutDay.result.activity.calories_kcal, "500.000000");
    assert.equal(workoutDay.result.activity.calories_source, "workout_sum");
    await execute("health.ingest_raw", "workout_energy_delete", {
      ...rawBase,
      record_type: "workout",
      client_record_id: "workout-energy-001",
      provider_record_id: undefined,
      record_version: 2,
      change_kind: "delete",
      payload: undefined,
    });
    await processPendingHealth(pool);
    const workoutDeletedDay = (await queries.healthDaily(
      { ...context, effects: new Set([...context.effects, "health.measurement.read"]) },
      "2026-09-08",
    )) as { result: { activity: { calories_kcal: string; calories_source: string } } };
    assert.equal(workoutDeletedDay.result.activity.calories_kcal, "300.000000");
    assert.equal(workoutDeletedDay.result.activity.calories_source, "device_summary");
    const habitRaw = await execute("health.ingest_raw", "habit_raw", {
      ...rawBase,
      record_type: "habit",
      client_record_id: "habit-001",
      provider_record_id: undefined,
      payload: {
        occurred_on: "2026-09-08",
        time_zone: "Asia/Shanghai",
        habit_key: "no_sugar",
        done_count: 0,
        explicit_denial: true,
      },
    });
    await normalizeHealthRaw(pool, String(habitRaw.actual_values.raw_id), 1);
    assert.deepEqual(
      (
        await pool.query("select done_count,explicit_denial from health_habit_logs where raw_id=$1", [
          habitRaw.actual_values.raw_id,
        ])
      ).rows[0],
      { done_count: 0, explicit_denial: true },
    );
    const batch = {
      source_type: "health_connect",
      source_instance_key: "batch-phone",
      source_fingerprint: "permissions-fixture",
      device_id: "device-fixture",
      record_type: "body",
      permission_fingerprint: "permissions-fixture",
      sync_epoch: 1,
      previous_cursor: null,
      next_cursor: "cursor-page-1",
      parse_version: "health-normalizer",
      records: [
        {
          client_record_id: "weight-001",
          record_version: 1789000000123,
          change_kind: "upsert",
          payload: {
            occurred_on: "2026-09-08",
            time_zone: "Asia/Shanghai",
            observations: [{ metric_key: "weight", value: "68.4", unit: "kg" }],
          },
        },
      ],
    };
    const batchResult = await execute("health.ingest_batch", "batch_page_1", batch);
    assert.equal(batchResult.actual_values.records, 1);
    assert.equal(
      batchResult.resources.some(
        (resource) => resource.type === "health_raw" && resource.revision === 1789000000124,
      ),
      true,
    );
    assert.equal(
      (await pool.query("select cursor from health_sync_cursors where device_id='device-fixture'")).rows[0]
        .cursor,
      "cursor-page-1",
    );
    await assert.rejects(() =>
      execute("health.ingest_batch", "batch_stale_cursor", { ...batch, next_cursor: "cursor-page-2" }),
    );
    assert.equal(
      (
        await pool.query(
          "select count(*)::int count from health_raw_records where client_record_id='weight-001'",
        )
      ).rows[0].count,
      1,
    );
    const emptyPage = await execute("health.ingest_batch", "batch_empty_page", {
      ...batch,
      previous_cursor: "cursor-page-1",
      next_cursor: "cursor-page-2",
      records: [],
    });
    assert.equal(emptyPage.actual_values.records, 0);
    const revoked = await execute("health.set_source_state", "source_revoked", {
      source_type: "health_connect",
      source_instance_key: "batch-phone",
      source_fingerprint: "permissions-revoked",
      sync_epoch: 2,
      permission_state: "revoked",
      reason: "user revoked Health Connect access",
    });
    assert.equal(revoked.actual_values.permission_state, "revoked");
    assert.equal(
      (await pool.query("select state from health_sync_cursors where device_id='device-fixture'")).rows[0]
        .state,
      "revoked",
    );
    await execute("health.set_source_state", "source_rescan", {
      source_type: "health_connect",
      source_instance_key: "batch-phone",
      source_fingerprint: "permissions-restored",
      sync_epoch: 3,
      permission_state: "rescan_required",
      reason: "changes token expired",
    });
    assert.equal(
      (await pool.query("select state from health_sync_cursors where device_id='device-fixture'")).rows[0]
        .state,
      "rescan_required",
    );
    await execute("health.ingest_batch", "batch_rescan", {
      ...batch,
      source_fingerprint: "permissions-restored",
      permission_fingerprint: "permissions-restored",
      sync_epoch: 3,
      previous_cursor: "cursor-page-2",
      next_cursor: "cursor-page-3",
      records: batch.records,
      rescan: {
        generation: "hcscan_journey_restored",
        window_start: "2026-09-01T00:00:00Z",
        window_end: "2026-09-10T00:00:00Z",
        complete: true,
      },
    });
    assert.deepEqual(
      (
        await pool.query(
          "select permission_state,sync_epoch from health_source_instances where instance_key='batch-phone'",
        )
      ).rows[0],
      { permission_state: "granted", sync_epoch: 3 },
    );
    const batchWork = await processPendingHealth(pool);
    assert.equal(
      batchWork.some((item) => item.state === "completed"),
      true,
    );
    const batchRaw = await pool.query(
      "select id,current_version,source_instance_id from health_raw_records where client_record_id='weight-001'",
    );
    assert.equal(
      (
        await pool.query("select state from health_normalization_queue where raw_id=$1 and raw_version=$2", [
          batchRaw.rows[0].id,
          batchRaw.rows[0].current_version,
        ])
      ).rows[0].state,
      "completed",
    );
    assert.equal(
      (
        await pool.query(
          "select count(*)::int count from health_daily_summaries where subject_id='subject_journey' and occurred_on='2026-09-08'",
        )
      ).rows[0].count,
      1,
    );
    const healthReadContext = {
      ...context,
      effects: new Set([...context.effects, "health.measurement.read"]),
    };
    assert.equal(
      ((await queries.healthDaily(healthReadContext, "2026-09-08")) as { occurred_on: string }).occurred_on,
      "2026-09-08",
    );
    const healthDetail = (await queries.healthRecord(
      healthReadContext,
      String(typedHealth.actual_values.measurement_id),
    )) as { kind: string; fact: { id: string; value: string; subject_id?: string }; source: null; raw: null };
    assert.equal(healthDetail.kind, "measurement");
    assert.equal(healthDetail.fact.value, "69.000000");
    assert.equal(healthDetail.fact.subject_id, undefined);
    await assert.rejects(
      () =>
        queries.healthRecord(
          { ...healthReadContext, subjectId: "subject_companion" },
          String(typedHealth.actual_values.measurement_id),
        ),
      /not found/u,
    );
    const correctedHealth = await execute("health.correct_measurement", "correct_manual_health", {
      measurement_id: typedHealth.actual_values.measurement_id,
      expected_revision: 1,
      metric: "weight",
      value: "69.1",
      unit: "kg",
      label: "晨起复核",
      occurred_on: "2026-09-10",
      time_zone: "Asia/Shanghai",
      note: "秤面复核",
      reason: "核对秤面读数",
    });
    assert.equal(correctedHealth.actual_values.revision, 2);
    assert.equal(
      (
        await pool.query(
          "select count(*)::int count from health_measurement_revisions where measurement_id=$1",
          [typedHealth.actual_values.measurement_id],
        )
      ).rows[0].count,
      1,
    );
    assert.equal(
      (
        (await queries.healthRecord(healthReadContext, String(typedHealth.actual_values.measurement_id))) as {
          fact: { value: string; revision: number };
        }
      ).fact.value,
      "69.100000",
    );
    await assert.rejects(
      () =>
        execute("health.correct_measurement", "stale_manual_health", {
          measurement_id: typedHealth.actual_values.measurement_id,
          expected_revision: 1,
          metric: "weight",
          value: "70",
          unit: "kg",
          occurred_on: "2026-09-10",
          time_zone: "Asia/Shanghai",
          reason: "陈旧修订",
        }),
      /revision changed/u,
    );
    const trend = await queries.healthTrend(healthReadContext, { metric_key: "weight", limit: 100 });
    assert.deepEqual(trend.points.map((point) => point.value).sort(), ["68.4", "68.5", "68.9", "69.1"]);
    assert.equal(trend.coverage.points, 4);
    await execute("health.record_measurement", "same_day_weight_morning", {
      metric: "weight",
      value: "70",
      unit: "kg",
      occurred_on: "2026-09-11",
      occurred_at: "2026-09-11T07:00:00+08:00",
      time_zone: "Asia/Shanghai",
    });
    await execute("health.record_measurement", "same_day_weight_evening", {
      metric: "weight",
      value: "67.8",
      unit: "kg",
      occurred_on: "2026-09-11",
      occurred_at: "2026-09-11T21:00:00+08:00",
      time_zone: "Asia/Shanghai",
    });
    const latestTrend = (await queries.healthTrend(healthReadContext, {
      metric_key: "weight",
      limit: 2,
    })) as { points: Array<{ value: string; occurred_at: string | null }>; coverage: { truncated: boolean } };
    assert.deepEqual(
      latestTrend.points.map((point) => point.value),
      ["70", "67.8"],
    );
    assert.deepEqual(
      latestTrend.points.map((point) => point.occurred_at),
      ["2026-09-10T23:00:00.000000Z", "2026-09-11T13:00:00.000000Z"],
    );
    assert.equal(latestTrend.coverage.truncated, true);
    const healthSourceRead = await countPoolStatements(pool, () => queries.healthSources(healthReadContext));
    assert.equal(healthSourceRead.statements, 2);
    const healthSources = healthSourceRead.value;
    assert.equal(
      healthSources.items.some((source) =>
        source.cursors.some(
          (cursor) => cursor.device_id === "device-fixture" && cursor.cursor === "cursor-page-3",
        ),
      ),
      true,
    );
    const repeatedMetrics = await execute("health.ingest_raw", "same_metric_report", {
      ...rawBase,
      record_type: "lab",
      client_record_id: "lab-repeat",
      provider_record_id: undefined,
      payload: {
        occurred_on: "2026-09-08",
        time_zone: "Asia/Shanghai",
        group_kind: "lab_report",
        observations: [
          { metric_key: "lab_value", value: "1.1", unit: "mmol/L", original_field: "样本 A" },
          { metric_key: "lab_value", value: "1.2", unit: "mmol/L", original_field: "样本 B" },
        ],
      },
    });
    assert.equal(
      (await normalizeHealthRaw(pool, String(repeatedMetrics.actual_values.raw_id), 1)).state,
      "completed",
    );
    assert.equal(
      (
        await pool.query("select count(*)::int count from health_observations where raw_id=$1", [
          repeatedMetrics.actual_values.raw_id,
        ])
      ).rows[0].count,
      2,
    );
    const healthRecords = await queries.listDomain(
      { ...context, effects: new Set([...context.effects, "health.measurement.read"]) },
      "health",
    );
    assert.equal(
      healthRecords.items.some((record) => record.kind === "sleep_session"),
      true,
    );
    assert.equal(
      healthRecords.items.some((record) => record.kind === "daily_activity"),
      true,
    );
    assert.equal(
      healthRecords.items.some((record) => record.kind === "habit_log"),
      true,
    );
    assert.equal(
      healthRecords.items.some((record) => record.kind === "habit_plan"),
      true,
    );
    assert.equal(
      healthRecords.items.some((record) => record.kind === "goal"),
      true,
    );
    assert.equal(
      healthRecords.items.some((record) => record.kind === "workout_plan"),
      true,
    );
    assert.equal(
      (await queries.listDomain(healthReadContext, "health", { query: "sleep_session" })).items.every(
        (item) => item.kind === "sleep_session",
      ),
      true,
    );
    const firstPage = await queries.listDomain(healthReadContext, "health", { limit: 2 });
    assert.equal(firstPage.items.length, 2);
    assert.ok(firstPage.next_cursor);
    const pageCursor = firstPage.next_cursor!;
    const lateMeasurement = await execute("health.record_measurement", "late_page_measurement", {
      metric: "weight",
      value: "68.1",
      unit: "kg",
      occurred_on: "2026-09-09",
      time_zone: "Asia/Shanghai",
    });
    await pool.query(
      "update health_measurements set created_at=$2::timestamptz+interval '1 second' where id=$1",
      [lateMeasurement.actual_values.measurement_id, firstPage.as_of],
    );
    const secondPage = await queries.listDomain(healthReadContext, "health", {
      limit: 2,
      cursor: pageCursor,
    });
    assert.equal(secondPage.as_of, firstPage.as_of);
    assert.equal(
      secondPage.items.some((item) =>
        firstPage.items.some((first) => first.id === item.id && first.kind === item.kind),
      ),
      false,
      JSON.stringify({
        first: firstPage.items.map((item) => ({ id: item.id, kind: item.kind })),
        second: secondPage.items.map((item) => ({ id: item.id, kind: item.kind })),
      }),
    );
    assert.equal(
      secondPage.items.some((item) => item.id === lateMeasurement.actual_values.measurement_id),
      false,
    );
    await assert.rejects(
      () => queries.listDomain(healthReadContext, "health", { limit: 2, query: "sleep", cursor: pageCursor }),
      /does not match/u,
    );
    const trip = await execute("travel.create_trip", "trip", {
      title: "杭州",
      starts_on: "2026-10-01",
      ends_on: "2026-10-03",
      time_zone: "Asia/Shanghai",
    });
    await unitOfWork.ensurePrincipal("subject_companion");
    const place = await execute("travel.save_place", "place", {
      name: "西湖",
      address: "杭州市西湖区",
      latitude: 30.25,
      longitude: 120.15,
      tags: ["景点"],
      favorite: true,
    });
    await execute("travel.set_day_plan", "day_plan", {
      trip_id: trip.actual_values.trip_id,
      plan_date: "2026-10-02",
      items: [{ title: "游览西湖", place_id: place.actual_values.place_id }],
    });
    await execute("travel.set_member", "trip_member", {
      trip_id: trip.actual_values.trip_id,
      member_subject_id: "subject_companion",
      role: "editor",
      visibility: "shared",
    });
    const editorContext = { ...context, actorId: "subject_companion", subjectId: "subject_companion" };
    await executor.execute(editorContext, {
      protocol: "shadow.command",
      capability: "travel.set_day_plan",
      command_id: "cmd_editor_day_plan",
      input: {
        trip_id: trip.actual_values.trip_id,
        plan_date: "2026-10-02",
        expected_revision: 1,
        items: [
          { title: "西湖", place_id: place.actual_values.place_id },
          { title: "西湖夜景", place_id: place.actual_values.place_id },
        ],
      },
    });
    const editorReservation = await executor.execute(editorContext, {
      protocol: "shadow.command",
      capability: "travel.add_reservation",
      command_id: "cmd_editor_reservation",
      input: {
        trip_id: trip.actual_values.trip_id,
        reservation_type: "restaurant",
        title: "晚餐",
        state: "confirmed",
      },
    });
    assert.equal(editorReservation.actual_values.trip_id, trip.actual_values.trip_id);
    const published = await execute("travel.publish_plan", "publish_plan", {
      trip_id: trip.actual_values.trip_id,
      label: "出发版",
    });
    const planVersionId = String(published.actual_values.plan_version_id);
    const plannedItems = (
      await pool.query("select items from trip_day_plans where trip_id=$1", [trip.actual_values.trip_id])
    ).rows[0].items as Array<{ stop_id: string }>;
    assert.equal(new Set(plannedItems.map((item) => item.stop_id)).size, 2);
    const run = await executor.execute(editorContext, {
      protocol: "shadow.command",
      capability: "travel.start_run",
      command_id: "cmd_editor_start_run",
      input: { trip_id: trip.actual_values.trip_id, plan_version_id: planVersionId },
    });
    const firstOutcome = await executor.execute(editorContext, {
      protocol: "shadow.command",
      capability: "travel.set_stop_outcome",
      command_id: "cmd_editor_first_stop",
      input: { run_id: run.actual_values.run_id, stop_id: plannedItems[0]!.stop_id, state: "arrived" },
    });
    assert.equal(firstOutcome.actual_values.run_completed, false);
    await executor.execute(editorContext, {
      protocol: "shadow.command",
      capability: "travel.set_day_plan",
      command_id: "cmd_editor_day_plan_v3",
      input: {
        trip_id: trip.actual_values.trip_id,
        plan_date: "2026-10-02",
        expected_revision: 2,
        items: [
          { ...plannedItems[0], title: "西湖", place_id: place.actual_values.place_id },
          { ...plannedItems[1], title: "西湖夜景", place_id: place.actual_values.place_id },
          { title: "灵隐寺", place_id: place.actual_values.place_id },
        ],
      },
    });
    const secondPublished = await execute("travel.publish_plan", "publish_plan_v2", {
      trip_id: trip.actual_values.trip_id,
      label: "调整版",
    });
    assert.notEqual(secondPublished.actual_values.plan_version_id, planVersionId);
    await assert.rejects(
      () =>
        executor.execute(editorContext, {
          protocol: "shadow.command",
          capability: "travel.start_run",
          command_id: "cmd_editor_wrong_resume",
          input: { trip_id: trip.actual_values.trip_id },
        }),
      /fixed to another plan version/u,
    );
    const resumed = await executor.execute(editorContext, {
      protocol: "shadow.command",
      capability: "travel.start_run",
      command_id: "cmd_editor_resume_run",
      input: { trip_id: trip.actual_values.trip_id, plan_version_id: planVersionId },
    });
    assert.equal(resumed.actual_values.resumed, true);
    const finalOutcome = await executor.execute(editorContext, {
      protocol: "shadow.command",
      capability: "travel.set_stop_outcome",
      command_id: "cmd_editor_last_stop",
      input: {
        run_id: run.actual_values.run_id,
        stop_id: plannedItems[1]!.stop_id,
        state: "skipped",
        note: "时间不足",
      },
    });
    assert.equal(finalOutcome.actual_values.run_completed, true);
    await assert.rejects(
      () =>
        execute("travel.correct_trip", "trip_shrink", {
          trip_id: trip.actual_values.trip_id,
          expected_revision: 1,
          title: "杭州",
          starts_on: "2026-10-01",
          ends_on: "2026-10-01",
          time_zone: "Asia/Shanghai",
          reason: "错误缩短",
        }),
      /exclude an existing day plan/u,
    );
    await execute("travel.correct_trip", "trip_correct", {
      trip_id: trip.actual_values.trip_id,
      expected_revision: 1,
      title: "杭州秋游",
      starts_on: "2026-10-01",
      ends_on: "2026-10-03",
      time_zone: "Asia/Shanghai",
      note: "确认行程",
      reason: "补充说明",
    });
    const reservation = await execute("travel.add_reservation", "reservation", {
      trip_id: trip.actual_values.trip_id,
      reservation_type: "rail",
      title: "G1234",
      state: "waitlisted",
      visibility: "shared",
      origin: "北京南",
      destination: "秦皇岛",
      service_number: "G1234",
      fare: {
        amount: "188.00",
        currency: "CNY",
        occurred_on: "2026-09-20",
        time_zone: "Asia/Shanghai",
        payment_method: "alipay",
      },
    });
    await execute("travel.correct_reservation", "reservation_confirm", {
      reservation_id: reservation.actual_values.reservation_id,
      expected_revision: 1,
      reservation_type: "rail",
      title: "G1234",
      state: "confirmed",
      visibility: "shared",
      origin: "北京南",
      destination: "秦皇岛",
      service_number: "G1234",
      seat: "05A",
      reason: "候补兑现",
    });
    await execute("travel.record_segment", "segment", {
      trip_id: trip.actual_values.trip_id,
      mode: "rail",
      origin: "北京南",
      destination: "秦皇岛",
      starts_at: "2026-10-01T08:00:00+08:00",
      ends_at: "2026-10-01T10:00:00+08:00",
    });
    const visitsBeforeMap = (
      await pool.query("select count(*)::int count from visits where subject_id=$1", [context.subjectId])
    ).rows[0].count;
    const travelMap = await execute("travel.save_map", "map_create", {
      title: "江南园林",
      description: "候选与锚点",
      items: [{ place_id: place.actual_values.place_id, status: "anchor", note: "行程中心" }],
    });
    assert.equal(
      (await pool.query("select count(*)::int count from visits where subject_id=$1", [context.subjectId]))
        .rows[0].count,
      visitsBeforeMap,
    );
    await execute("travel.save_map", "map_update", {
      map_id: travelMap.actual_values.travel_map_id,
      expected_revision: 1,
      title: "江南慢游",
      description: "候选与锚点",
      state: "active",
      items: [{ place_id: place.actual_values.place_id, status: "planned" }],
      reason: "纳入计划",
    });
    assert.equal(
      (
        await pool.query("select count(*)::int count from travel_map_revisions where map_id=$1", [
          travelMap.actual_values.travel_map_id,
        ])
      ).rows[0].count,
      1,
    );
    const companionPlace = await executor.execute(editorContext, {
      protocol: "shadow.command",
      capability: "travel.save_place",
      command_id: "cmd_companion_place",
      input: { name: "私人地点", favorite: true, tags: [] },
    });
    await assert.rejects(
      () =>
        execute("travel.save_map", "map_cross_subject", {
          title: "越权地图",
          items: [{ place_id: companionPlace.actual_values.place_id, status: "candidate" }],
        }),
      /not owned/u,
    );
    const track = await execute("travel.import_track", "track_import", {
      trip_id: trip.actual_values.trip_id,
      gpx: '<gpx><trk><name>湖滨步行</name><trkseg><trkpt lat="30.25" lon="120.15"><time>2026-10-02T01:00:00Z</time></trkpt><trkpt lat="30.26" lon="120.16"></trkpt></trkseg></trk></gpx>',
    });
    assert.equal(track.actual_values.points, 2);
    assert.equal(
      (await pool.query("select count(*)::int count from visits where subject_id=$1", [context.subjectId]))
        .rows[0].count,
      visitsBeforeMap,
    );
    await assert.rejects(
      () =>
        execute("travel.import_track", "track_entity", {
          trip_id: trip.actual_values.trip_id,
          gpx: '<!DOCTYPE gpx [<!ENTITY x SYSTEM "file:///etc/passwd">]><gpx><trkpt lat="1" lon="1"></trkpt></gpx>',
        }),
      /not allowed/u,
    );
    await execute("travel.record_visit", "visit", {
      trip_id: trip.actual_values.trip_id,
      place_name: "西湖",
      occurred_on: "2026-10-02",
      time_zone: "Asia/Shanghai",
      latitude: 30.25,
      longitude: 120.15,
    });
    const libraryItem = await execute("library.capture", "library", {
      title: "车票",
      item_type: "note",
      text: "杭州东站",
      tags: ["travel"],
    });
    await execute("library.capture", "library_chinese", {
      title: "午餐记录",
      item_type: "note",
      text: "今天中午在附近吃了牛肉面，非常满意。",
      tags: ["饮食"],
    });
    const librarySearch = await queries.listDomain(
      { ...context, effects: new Set([...context.effects, "library.item.read"]) },
      "library",
      { query: "牛肉面" },
    );
    assert.equal(librarySearch.items.length, 1);
    const assetService = new AssetService(pool),
      asset = await assetService.store("subject_journey", "image/jpeg", Buffer.from("synthetic-image")),
      assetReplay = await assetService.store("subject_journey", "image/jpeg", Buffer.from("synthetic-image"));
    assert.equal(assetReplay.asset_version_id, asset.asset_version_id);
    assert.equal(
      (
        await pool.query("select count(*)::int count from asset_versions where id=$1", [
          asset.asset_version_id,
        ])
      ).rows[0].count,
      1,
    );
    const originalText = "固定原件里的海盐柠檬阅读片段\n第二段保持原始字节",
      textAsset = await assetService.store("subject_journey", "text/plain", Buffer.from(originalText)),
      textCapture = await execute("library.capture", "library_text_asset", {
        title: "可处理文档",
        item_type: "document",
        tags: ["reading"],
        source: { kind: "import", captured_on: "2026-09-10", asset_version_id: textAsset.asset_version_id },
      }),
      textItemId = String(textCapture.actual_values.library_item_id),
      queued = await execute("library.queue_processing", "library_text_queue", {
        item_id: textItemId,
        source_asset_version_id: textAsset.asset_version_id,
        kind: "text_extract",
        requested_processor: "builtin-text-v1",
      });
    assert.equal(queued.actual_values.state, "queued");
    const processed = await processPendingLibrary(pool);
    assert.deepEqual(processed, [
      { job_id: queued.actual_values.library_processing_job_id, state: "completed" },
    ]);
    assert.equal(
      (
        await pool.query("select bytes from asset_blobs where asset_version_id=$1", [
          textAsset.asset_version_id,
        ])
      ).rows[0].bytes.toString(),
      originalText,
    );
    const libraryContext = { ...context, effects: new Set([...context.effects, "library.item.read"]) },
      snippetSearch = await queries.listDomain(libraryContext, "library", { query: "海盐柠檬" });
    assert.equal(
      snippetSearch.items.some((item) => item.id === textItemId),
      true,
    );
    await execute("library.set_reading_state", "library_reading", {
      item_id: textItemId,
      item_revision: 1,
      locator: { kind: "offset", value: 9 },
      progress: 0.42,
      state: "active",
    });
    const processedDetail = (await queries.libraryItem(libraryContext, textItemId)) as {
      processing_jobs: Array<{ state: string; attempts: number }>;
      snippets: Array<{ text: string }>;
      reading_state: { progress: number };
      legacy_links: Array<Record<string, unknown>>;
    };
    assert.deepEqual(
      processedDetail.processing_jobs.map((job) => ({ state: job.state, attempts: job.attempts })),
      [{ state: "completed", attempts: 1 }],
    );
    assert.match(processedDetail.snippets[0]!.text, /海盐柠檬/u);
    assert.equal(processedDetail.reading_state.progress, 0.42);
    assert.equal(processedDetail.legacy_links.length, 0);
    await assert.rejects(
      () =>
        executor.execute(editorContext, {
          protocol: "shadow.command",
          capability: "library.queue_processing",
          command_id: "cmd_library_cross_subject",
          input: {
            item_id: textItemId,
            source_asset_version_id: textAsset.asset_version_id,
            kind: "text_extract",
            requested_processor: "builtin-text-v1",
          },
        }),
      /fixed original/u,
    );
    const imageCapture = await execute("library.capture", "library_image_asset", {
        title: "不可文本提取的图片",
        item_type: "image",
        tags: [],
        source: { kind: "image", captured_on: "2026-09-10", asset_version_id: asset.asset_version_id },
      }),
      imageJob = await execute("library.queue_processing", "library_image_queue", {
        item_id: imageCapture.actual_values.library_item_id,
        source_asset_version_id: asset.asset_version_id,
        kind: "text_extract",
        requested_processor: "builtin-text-v1",
      }),
      failedProcessing = await processPendingLibrary(pool);
    assert.equal(failedProcessing[0]!.state, "failed");
    assert.match(failedProcessing[0]!.error!, /does not support image\/jpeg/u);
    const retry = await execute("library.retry_processing", "library_image_retry", {
      job_id: imageJob.actual_values.library_processing_job_id,
    });
    assert.equal(retry.actual_values.state, "queued");
    const ocrJob = await execute("library.queue_processing", "library_ocr_queue", {
        item_id: imageCapture.actual_values.library_item_id,
        source_asset_version_id: asset.asset_version_id,
        kind: "ocr",
        requested_processor: "external-ocr-v1",
      }),
      processorContext = {
        ...context,
        effects: new Set([...context.effects, "library.processor.write", "library.asset.read"]),
      },
      processorQueue = (await queries.libraryProcessingQueue(processorContext, { kind: "ocr" })) as {
        items: Array<{ id: string; sha256: string; media_type: string }>;
      };
    assert.equal(
      processorQueue.items.some(
        (item) =>
          item.id === ocrJob.actual_values.library_processing_job_id &&
          item.sha256 === asset.sha256 &&
          item.media_type === "image/jpeg",
      ),
      true,
    );
    await executor.execute(processorContext, {
      protocol: "shadow.command",
      capability: "library.claim_processing",
      command_id: "cmd_library_ocr_claim",
      input: { job_id: ocrJob.actual_values.library_processing_job_id, expected_attempt: 0 },
    });
    await executor.execute(processorContext, {
      protocol: "shadow.command",
      capability: "library.fail_processing",
      command_id: "cmd_library_ocr_fail",
      input: {
        job_id: ocrJob.actual_values.library_processing_job_id,
        attempt: 1,
        error: "fixture processor unavailable",
      },
    });
    await execute("library.retry_processing", "library_ocr_retry", {
      job_id: ocrJob.actual_values.library_processing_job_id,
    });
    await executor.execute(processorContext, {
      protocol: "shadow.command",
      capability: "library.claim_processing",
      command_id: "cmd_library_ocr_reclaim",
      input: { job_id: ocrJob.actual_values.library_processing_job_id, expected_attempt: 1 },
    });
    const externalOcrAsset = await assetService.store(
      "subject_journey",
      "text/plain",
      Buffer.from("图片识别出的灯塔文字"),
    );
    const completedOcr = await executor.execute(processorContext, {
      protocol: "shadow.command",
      capability: "library.complete_processing",
      command_id: "cmd_library_ocr_complete",
      input: {
        job_id: ocrJob.actual_values.library_processing_job_id,
        attempt: 2,
        derived_asset_version_id: externalOcrAsset.asset_version_id,
        processor_version: "external-ocr-v1.2",
        snippets: [{ text: "图片识别出的灯塔文字", locator: { page: 1, box: [0, 0, 10, 10] } }],
      },
    });
    assert.equal(completedOcr.actual_values.state, "completed");
    assert.equal(
      (await queries.listDomain(libraryContext, "library", { query: "灯塔文字" })).items.some(
        (item) => item.id === imageCapture.actual_values.library_item_id,
      ),
      true,
    );
    const contextMealRevision = Number(
      (await pool.query("select revision from meals where id=$1", [result.actual_values.meal_id])).rows[0]
        .revision,
    );
    const agentContext = {
        ...context,
        effects: new Set([...context.effects, "life.meal.read", "library.item.read"]),
      },
      contextPack = await executor.execute(agentContext, {
        protocol: "shadow.command",
        capability: "agent.create_context_pack",
        command_id: "cmd_agent_context_pack",
        input: {
          object_refs: [
            { kind: "meal", id: result.actual_values.meal_id, revision: contextMealRevision },
            { kind: "library_item", id: textItemId, revision: 1 },
          ],
          valid_from: "2026-09-08T00:00:00Z",
          valid_to: "2026-09-11T00:00:00Z",
          ttl_minutes: 15,
        },
      }),
      packId = String(contextPack.actual_values.context_pack_id),
      pack = (await queries.agentContextPack(agentContext, { context_pack_id: packId })) as {
        object_refs: unknown[];
      };
    assert.equal(pack.object_refs.length, 2);
    await assert.rejects(
      () =>
        queries.agentContextPack(
          { ...context, effects: new Set(["agent.run"]) },
          { context_pack_id: packId },
        ),
      (error: unknown) => (error as { detail?: { code?: string } }).detail?.code === "permission_denied",
    );
    const preferenceMemory = await executor.execute(context, {
      protocol: "shadow.command",
      capability: "agent.set_memory",
      command_id: "cmd_agent_memory_preference",
      input: {
        category: "explicit_preference",
        memory_key: "meal.spice",
        value: { preference: "mild" },
        evidence_refs: [],
        state: "active",
      },
    });
    assert.equal(preferenceMemory.actual_values.category, "explicit_preference");
    await executor.execute(agentContext, {
      protocol: "shadow.command",
      capability: "agent.set_memory",
      command_id: "cmd_agent_memory_aggregate",
      input: {
        category: "deterministic_aggregate",
        memory_key: "meal.record_count",
        value: { count: 1 },
        evidence_refs: [{ kind: "meal", id: result.actual_values.meal_id, revision: contextMealRevision }],
        algorithm_version: "meal-count-v1",
        state: "active",
      },
    });
    const allMemories = (await queries.agentMemories(agentContext)) as { items: unknown[] },
      limitedMemories = (await queries.agentMemories({
        ...context,
        effects: new Set(["agent.run"]),
      })) as unknown as { items: Array<{ category: string }> };
    assert.equal(allMemories.items.length, 2);
    assert.deepEqual(
      limitedMemories.items.map((item) => item.category),
      ["explicit_preference"],
    );
    await executor.execute(context, {
      protocol: "shadow.command",
      capability: "agent.revoke_context_pack",
      command_id: "cmd_agent_context_revoke",
      input: { context_pack_id: packId },
    });
    await assert.rejects(
      () => queries.agentContextPack(agentContext, { context_pack_id: packId }),
      /not found/u,
    );
    await processPendingLibrary(pool);
    assert.equal((await materializeNotifications(pool)) > 0, true);
    await executor.execute(context, {
      protocol: "shadow.command",
      capability: "notifications.set_preferences",
      command_id: "cmd_notifications_preferences",
      input: { enabled: false, quiet_start: "22:00", quiet_end: "07:00", time_zone: "Asia/Shanghai" },
    });
    const notificationView = (await queries.notifications(
      { ...context, effects: new Set([...context.effects, "library.item.read"]) },
      { limit: 50 },
    )) as {
      items: Array<{
        id: string;
        title: string;
        body: string;
        delivery_state: string;
        target?: { kind: string; id: string };
      }>;
      preferences: { enabled: boolean };
    };
    assert.equal(notificationView.preferences.enabled, false);
    assert.equal(
      notificationView.items.every(
        (item) =>
          item.delivery_state === "disabled" &&
          item.title.length > 0 &&
          !/\d{4,}|¥|￥/u.test(`${item.title}${item.body}`),
      ),
      true,
    );
    const failedNotice = notificationView.items.find((item) => item.title === "资料处理需要留意")!;
    assert.equal(failedNotice.target?.kind, "library_item");
    assert.ok(failedNotice.target?.id);
    await executor.execute(context, {
      protocol: "shadow.command",
      capability: "notifications.update",
      command_id: "cmd_notification_snooze",
      input: { notification_id: failedNotice.id, action: "snooze", snoozed_until: "2099-01-01T00:00:00Z" },
    });
    await executor.execute(context, {
      protocol: "shadow.command",
      capability: "notifications.update",
      command_id: "cmd_notification_read",
      input: { notification_id: failedNotice.id, action: "mark_read" },
    });
    await executor.execute(context, {
      protocol: "shadow.command",
      capability: "notifications.register_device",
      command_id: "cmd_notification_device",
      input: {
        installation_id: "installation_android_journey",
        platform: "android",
        authorization_state: "enabled",
      },
    });
    await executor.execute(context, {
      protocol: "shadow.command",
      capability: "notifications.set_delivery_state",
      command_id: "cmd_notification_delivery",
      input: {
        notification_id: failedNotice.id,
        installation_id: "installation_android_journey",
        state: "delivered",
        attempt: 1,
      },
    });
    const snoozedView = (await queries.notifications(
      { ...context, effects: new Set(["notifications.read"]) },
      { limit: 50 },
    )) as {
      items: Array<{ id: string; state: string; read_state: string; deliveries: Array<{ state: string }> }>;
    };
    const separated = snoozedView.items.find((item) => item.id === failedNotice.id);
    assert.equal(
      (separated as Record<string, unknown>)?.target,
      undefined,
      "notification-only readers cannot discover protected target identities",
    );
    assert.equal(separated?.state, "snoozed");
    assert.equal(separated?.read_state, "read");
    assert.equal(separated?.deliveries[0]?.state, "delivered");
    await pool.query(
      "insert into notifications(id,subject_id,source_type,source_id,kind,redacted_title,redacted_body,scheduled_at) values('notification_page_fixture','subject_journey','manual','manual_page_fixture','reminder','分页提醒','只用于验证稳定游标','2099-01-02T00:00:00Z')",
    );
    const notificationPageOne = (await queries.notifications(
      { ...context, effects: new Set(["notifications.read"]) },
      { limit: 1 },
    )) as { items: Array<{ id: string }>; next_cursor: string | null; as_of: string };
    assert.equal(notificationPageOne.items.length, 1);
    assert.ok(notificationPageOne.next_cursor);
    const notificationPageTwo = (await queries.notifications(
      { ...context, effects: new Set(["notifications.read"]) },
      { limit: 1, cursor: notificationPageOne.next_cursor! },
    )) as typeof notificationPageOne;
    assert.equal(notificationPageTwo.as_of, notificationPageOne.as_of);
    assert.equal(
      notificationPageTwo.items.some((item) => item.id === notificationPageOne.items[0]!.id),
      false,
    );
    await unitOfWork.ensurePrincipal("subject_asset_owner");
    const foreignAsset = await assetService.store(
      "subject_asset_owner",
      "image/png",
      Buffer.from("foreign-image"),
    );
    await assert.rejects(() =>
      execute("library.capture", "foreign_asset_denied", {
        title: "无权附件",
        item_type: "image",
        tags: [],
        source: { kind: "image", captured_on: "2026-09-09", asset_version_id: foreignAsset.asset_version_id },
      }),
    );
    await pool.query(
      "insert into asset_access_grants(asset_id,grantee_subject_id,permission) values($1,$2,\'read\')",
      [foreignAsset.asset_id, "subject_journey"],
    );
    const grantedCapture = await execute("library.capture", "foreign_asset_granted", {
      title: "已授权附件",
      item_type: "image",
      tags: [],
      source: { kind: "image", captured_on: "2026-09-09", asset_version_id: foreignAsset.asset_version_id },
    });
    assert.ok(grantedCapture.actual_values.library_item_id);
    const derivedAsset = await assetService.store("subject_journey", "text/plain", Buffer.from("ocr-result"));
    await execute("library.revise", "library_revision", {
      item_id: libraryItem.actual_values.library_item_id,
      expected_revision: 1,
      title: "车票（已核对）",
      text: "杭州东站 2026-10-01",
      tags: ["travel", "verified"],
      reason: "核对日期",
    });
    await execute("library.annotate", "library_annotation", {
      item_id: libraryItem.actual_values.library_item_id,
      anchor: { line: 1 },
      note: "确认出发站",
    });
    await execute("library.register_derivation", "library_derivation", {
      item_id: libraryItem.actual_values.library_item_id,
      source_asset_version_id: asset.asset_version_id,
      derived_asset_version_id: derivedAsset.asset_version_id,
      kind: "ocr",
      processor_version: "fixture",
    });
    const d1Context = {
        ...context,
        effects: new Set([
          ...context.effects,
          "life.meal.read",
          "money.entry.read",
          "health.measurement.read",
          "library.item.read",
        ]),
      },
      purchaseItemId = String(purchase.resources.find((resource) => resource.type === "purchase_item")!.id),
      owned = await executor.execute(d1Context, {
        protocol: "shadow.command",
        capability: "life.save_owned_item",
        command_id: "cmd_owned_item_create",
        input: {
          purchase_item_id: purchaseItemId,
          name: "TypeScript 参考书",
          ownership_state: "owned",
          location: "书房",
          return_by: "2026-09-15",
          warranty_ends_on: "2027-09-08",
          documents: [
            {
              library_item_id: libraryItem.actual_values.library_item_id,
              library_revision: 2,
              role: "receipt",
            },
          ],
        },
      }),
      ownedId = String(owned.actual_values.owned_item_id);
    assert.equal(owned.actual_values.revision, 1);
    const foreignPurchase = await executor.execute(otherContext, {
        protocol: "shadow.command",
        capability: "life.record_purchase",
        command_id: "cmd_other_purchase",
        input: {
          scene: "offline_purchase",
          merchant_name_raw: "他人商店",
          occurred_on: "2026-09-10",
          time_zone: "Asia/Shanghai",
          items: [{ raw_name: "他人物品" }],
        },
      }),
      foreignLine = String(
        foreignPurchase.resources.find((resource) => resource.type === "purchase_item")!.id,
      );
    await assert.rejects(
      () =>
        executor.execute(d1Context, {
          protocol: "shadow.command",
          capability: "life.save_owned_item",
          command_id: "cmd_owned_item_foreign",
          input: { purchase_item_id: foreignLine, name: "越权物品", ownership_state: "owned", documents: [] },
        }),
      /does not exist under this subject/u,
    );
    const ownedFull = (await queries.ownedItems(d1Context, { limit: 20 })) as {
      items: Array<{
        id: string;
        purchase: Record<string, unknown> | null;
        documents: Array<Record<string, unknown>>;
        events: Array<Record<string, unknown>>;
      }>;
    };
    assert.equal(
      ownedFull.items.find((item) => item.id === ownedId)?.purchase?.purchase_item_id,
      purchaseItemId,
    );
    assert.equal(ownedFull.items.find((item) => item.id === ownedId)?.documents[0]?.title, "车票（已核对）");
    const repaired = await executor.execute(d1Context, {
      protocol: "shadow.command",
      capability: "life.record_owned_item_event",
      command_id: "cmd_owned_item_repair",
      input: {
        owned_item_id: ownedId,
        expected_revision: 1,
        event_kind: "repair",
        occurred_on: "2026-09-10",
        note: "更换书封",
        cost_entry_id: alipayMoney.actual_values.money_entry_id,
        document: { library_item_id: libraryItem.actual_values.library_item_id, library_revision: 2 },
      },
    });
    assert.equal(repaired.actual_values.revision, 2);
    const returned = await executor.execute(d1Context, {
      protocol: "shadow.command",
      capability: "life.record_owned_item_event",
      command_id: "cmd_owned_item_return",
      input: {
        owned_item_id: ownedId,
        expected_revision: 2,
        event_kind: "return",
        occurred_on: "2026-09-10",
        note: "退回商家",
      },
    });
    assert.equal(returned.actual_values.ownership_state, "returned");
    await assert.rejects(
      () =>
        executor.execute(d1Context, {
          protocol: "shadow.command",
          capability: "life.record_owned_item_event",
          command_id: "cmd_owned_item_invalid_maintenance",
          input: {
            owned_item_id: ownedId,
            expected_revision: 3,
            event_kind: "maintenance",
            occurred_on: "2026-09-10",
            note: "不应接受",
          },
        }),
      /only an owned item/u,
    );
    const ownedLimited = (await queries.ownedItems(
        { ...context, effects: new Set(["life.item.read"]) },
        { limit: 20 },
      )) as {
        items: Array<{
          id: string;
          purchase: null;
          documents: Array<Record<string, unknown>>;
          events: Array<Record<string, unknown>>;
        }>;
      },
      limitedItem = ownedLimited.items.find((item) => item.id === ownedId)!;
    assert.equal(limitedItem.purchase, null);
    assert.equal("title" in limitedItem.documents[0]!, false);
    assert.equal(
      limitedItem.events.every((event) => !("cost_entry_id" in event)),
      true,
    );
    const reviewDomains = ["money", "meals", "health", "items", "library"] as const,
      review = await executor.execute(d1Context, {
        protocol: "shadow.command",
        capability: "life.generate_review",
        command_id: "cmd_life_review_create",
        input: {
          from_on: "2026-09-01",
          to_on: "2026-09-10",
          time_zone: "Asia/Shanghai",
          domains: reviewDomains,
        },
      }),
      reviewId = String(review.actual_values.review_id),
      reviewView = (await queries.lifeReviews(d1Context, { limit: 20 })) as unknown as {
        items: Array<{
          id: string;
          revision: number;
          metrics: {
            money: { totals: Array<{ currency: string; gross_expense: string }> };
            items: { by_state: Record<string, number> };
          };
          coverage: Record<string, { evidence_included: number; evidence_truncated: boolean }>;
          limitations: string[];
        }>;
      };
    const firstReview = reviewView.items.find((item) => item.id === reviewId)!;
    assert.equal(firstReview.metrics.items.by_state.returned, 1);
    assert.equal(
      firstReview.limitations.some((value) => value.includes("因果")),
      true,
    );
    assert.equal(
      Object.values(firstReview.coverage).every((value) => value.evidence_included <= 100),
      true,
    );
    const beforeGross = firstReview.metrics.money.totals.find(
      (total) => total.currency === "CNY",
    )!.gross_expense;
    await executor.execute(d1Context, {
      protocol: "shadow.command",
      capability: "money.correct_entry",
      command_id: "cmd_life_review_source_correction",
      input: {
        record_id: alipayMoney.actual_values.record_id,
        expected_revision: 1,
        amount: "19.00",
        currency: "CNY",
        occurred_on: "2026-09-08",
        time_zone: "Asia/Shanghai",
        counterparty: "社区超市",
        category: "日用",
        payment_method: "alipay",
        note: "纸巾",
        reason: "复盘时核对金额",
      },
    });
    const recomputed = await executor.execute(d1Context, {
      protocol: "shadow.command",
      capability: "life.generate_review",
      command_id: "cmd_life_review_recompute",
      input: {
        review_id: reviewId,
        expected_revision: 1,
        from_on: "2026-09-01",
        to_on: "2026-09-10",
        time_zone: "Asia/Shanghai",
        domains: reviewDomains,
      },
    });
    assert.equal(recomputed.actual_values.revision, 2);
    const secondReview = (
      (await queries.lifeReviews(d1Context, { limit: 20 })) as unknown as typeof reviewView
    ).items.find((item) => item.id === reviewId)!;
    assert.notEqual(
      secondReview.metrics.money.totals.find((total) => total.currency === "CNY")!.gross_expense,
      beforeGross,
    );
    assert.equal(
      (
        await pool.query("select count(*)::int count from life_review_revisions where review_id=$1", [
          reviewId,
        ])
      ).rows[0].count,
      1,
    );
    assert.equal(
      (
        (await queries.lifeReviews(
          { ...context, effects: new Set(["life.review.read", "life.item.read"]) },
          { limit: 20 },
        )) as { items: unknown[] }
      ).items.length,
      0,
    );
    const d2Context = {
        ...d1Context,
        effects: new Set([
          ...d1Context.effects,
          "life.project.write",
          "life.project.read",
          "life.meal_plan.write",
          "life.meal_plan.read",
          "travel.trip.read",
        ]),
      },
      project = await executor.execute(d2Context, {
        protocol: "shadow.command",
        capability: "life.save_project",
        command_id: "cmd_life_project_create",
        input: {
          title: "杭州秋游整理",
          goal: "把行程、物品和资料整理成可执行事项",
          starts_on: "2026-09-10",
          ends_on: "2026-10-05",
          state: "active",
          milestones: [{ title: "完成资料整理", due_on: "2026-09-20", state: "planned" }],
          links: [
            { kind: "trip", id: trip.actual_values.trip_id, revision: 2, role: "行程" },
            { kind: "owned_item", id: ownedId, revision: 3, role: "装备" },
            {
              kind: "library_item",
              id: libraryItem.actual_values.library_item_id,
              revision: 2,
              role: "凭证",
            },
          ],
        },
      }),
      projectId = String(project.actual_values.project_id);
    await executor.execute(d2Context, {
      protocol: "shadow.command",
      capability: "life.save_action_item",
      command_id: "cmd_life_project_action",
      input: { project_id: projectId, title: "核对出发资料", due_on: "2026-09-20", state: "open" },
    });
    const habitAction = await executor.execute(d2Context, {
      protocol: "shadow.command",
      capability: "life.save_action_item",
      command_id: "cmd_life_habit_action",
      input: {
        project_id: projectId,
        title: "完成每日拉伸",
        due_on: "2026-09-20",
        state: "open",
        health_habit_id: habitPlan.actual_values.health_plan_id,
      },
    });
    await assert.rejects(
      () =>
        executor.execute(d2Context, {
          protocol: "shadow.command",
          capability: "life.save_project",
          command_id: "cmd_life_project_stale_ref",
          input: {
            title: "错误项目",
            goal: "不应保存",
            state: "active",
            milestones: [],
            links: [{ kind: "recipe", id: recipe.actual_values.recipe_id, revision: 1, role: "过期食谱" }],
          },
        }),
      /project reference/u,
    );
    const projectView = (await queries.lifeProjects(d2Context, { state: "active", limit: 20 })) as {
        items: Array<{ id: string; links: Array<{ ref_kind: string }>; actions: Array<{ title: string }> }>;
      },
      savedProject = projectView.items.find((item) => item.id === projectId)!;
    assert.deepEqual(
      savedProject.links.map((link) => link.ref_kind),
      ["library_item", "owned_item", "trip"],
    );
    assert.equal(
      savedProject.actions.some((action) => action.title === "核对出发资料"),
      true,
    );
    const projectLimited = (await queries.lifeProjects(
      { ...context, effects: new Set(["life.project.read"]) },
      { limit: 20 },
    )) as typeof projectView;
    assert.deepEqual(projectLimited.items.find((item) => item.id === projectId)!.links, []);
    const agenda = await queries.planningAgenda(d2Context, {
      from_on: "2026-09-01",
      to_on_exclusive: "2026-10-01",
      time_zone: "Asia/Shanghai",
      limit: 20,
    });
    assert.equal(
      agenda.items.some(
        (item) =>
          item.source_kind === "project_action" &&
          item.title === "核对出发资料" &&
          item.target.id === projectId,
      ),
      true,
    );
    const habitAgenda = agenda.items.find((item) => item.source_kind === "health_habit")!;
    assert.equal(habitAgenda.primary_action?.target_id, habitAction.actual_values.action_item_id);
    assert.equal(habitAgenda.primary_action?.expected_revision, 1);
    const dueAgenda = agenda.items.find((item) => item.source_kind === "recurring_occurrence")!;
    assert.equal(dueAgenda.state, "handled");
    assert.equal(dueAgenda.primary_action?.expected_revision, 2);
    const mealPlan = await executor.execute(d2Context, {
        protocol: "shadow.command",
        capability: "life.save_meal_plan",
        command_id: "cmd_meal_plan_create",
        input: {
          title: "周末餐单",
          starts_on: "2026-09-12",
          ends_on: "2026-09-13",
          time_zone: "Asia/Shanghai",
          state: "active",
          entries: [
            {
              plan_date: "2026-09-12",
              meal_type: "breakfast",
              title: "双份燕麦早餐",
              servings: "4",
              recipe_id: recipe.actual_values.recipe_id,
              recipe_revision: 2,
            },
            {
              plan_date: "2026-09-13",
              meal_type: "breakfast",
              title: "第二份燕麦早餐",
              servings: "4",
              recipe_id: recipe.actual_values.recipe_id,
              recipe_revision: 2,
            },
          ],
        },
      }),
      mealPlanId = String(mealPlan.actual_values.meal_plan_id);
    await assert.rejects(
      () =>
        executor.execute(d2Context, {
          protocol: "shadow.command",
          capability: "life.build_shopping_list",
          command_id: "cmd_meal_plan_stale",
          input: { meal_plan_id: mealPlanId, expected_meal_plan_revision: 2, title: "过期清单", extras: [] },
        }),
      /meal plan revision/u,
    );
    const shopping = await executor.execute(d2Context, {
      protocol: "shadow.command",
      capability: "life.build_shopping_list",
      command_id: "cmd_meal_plan_shopping",
      input: { meal_plan_id: mealPlanId, expected_meal_plan_revision: 1, title: "周末采购", extras: [] },
    });
    assert.equal(shopping.actual_values.items, 1);
    const shoppingItemId = String(
        shopping.resources.find((resource) => resource.type === "shopping_list_item")!.id,
      ),
      mealsBeforeShopping = (
        await pool.query("select count(*)::int count from meals where subject_id=$1", [context.subjectId])
      ).rows[0].count;
    const bought = await executor.execute(d2Context, {
      protocol: "shadow.command",
      capability: "life.update_shopping_item",
      command_id: "cmd_meal_plan_bought",
      input: {
        shopping_item_id: shoppingItemId,
        expected_revision: 1,
        state: "bought",
        purchase_item_id: purchaseItemId,
      },
    });
    assert.equal(bought.actual_values.list_state, "completed");
    assert.equal(bought.actual_values.list_revision, 2);
    assert.equal(
      (await pool.query("select count(*)::int count from meals where subject_id=$1", [context.subjectId]))
        .rows[0].count,
      mealsBeforeShopping,
    );
    await execute("life.save_recipe", "recipe_breakfast_d2_update", {
      recipe_id: recipe.actual_values.recipe_id,
      expected_revision: 2,
      title: "燕麦早餐",
      servings: "2",
      items: [
        {
          name: "燕麦",
          food_ref_id: oats.actual_values.food_id,
          quantity: "120",
          unit: "g",
          energy_kcal: "450",
          estimate: false,
        },
      ],
      instructions: "再次加量",
      state: "active",
      reason: "验证餐单快照不漂移",
    });
    const mealWorkspace = (await queries.mealPlanning(d2Context, { limit: 20 })) as {
        meal_plans: Array<{
          id: string;
          entries: Array<{
            recipe_snapshot: { recipe: { revision: number }; items: Array<{ planned_quantity: string }> };
          }>;
        }>;
        shopping_lists: Array<{
          meal_plan_id: string;
          state: string;
          revision: number;
          items: Array<{
            quantity: string;
            state: string;
            purchase_item_id: string;
            source_entry_ids: string[];
          }>;
        }>;
      },
      savedMealPlan = mealWorkspace.meal_plans.find((item) => item.id === mealPlanId)!,
      savedList = mealWorkspace.shopping_lists.find((item) => item.meal_plan_id === mealPlanId)!;
    assert.equal(savedMealPlan.entries[0]!.recipe_snapshot.recipe.revision, 2);
    assert.equal(savedMealPlan.entries[0]!.recipe_snapshot.items[0]!.planned_quantity, "200");
    assert.equal(Number(savedList.items[0]!.quantity), 400);
    assert.equal(savedList.items[0]!.source_entry_ids.length, 2);
    assert.equal(savedList.items[0]!.state, "bought");
    assert.equal(savedList.items[0]!.purchase_item_id, purchaseItemId);
    assert.equal(savedList.state, "completed");
    assert.equal(savedList.revision, 2);
    const moneyBeforeInvalid = (
      await pool.query("select count(*)::int count from money_entries where subject_id=$1", [
        context.subjectId,
      ])
    ).rows[0].count;
    await assert.rejects(
      () =>
        executor.execute(d2Context, {
          protocol: "shadow.command",
          capability: "money.record_foreign_entry",
          command_id: "cmd_foreign_invalid_rate",
          input: {
            entry_type: "expense",
            amount: "1000",
            currency: "JPY",
            source_scale: 0,
            occurred_on: "2026-10-02",
            time_zone: "Asia/Shanghai",
            trip_id: trip.actual_values.trip_id,
            conversion: {
              base_amount: "49",
              base_currency: "CNY",
              rate: "0.048",
              quoted_at: "2026-10-02T00:00:00Z",
              source_kind: "manual",
            },
            allocations: [],
          },
        }),
      /does not match/u,
    );
    assert.equal(
      (
        await pool.query("select count(*)::int count from money_entries where subject_id=$1", [
          context.subjectId,
        ])
      ).rows[0].count,
      moneyBeforeInvalid,
    );
    await assert.rejects(
      () =>
        executor.execute(d2Context, {
          protocol: "shadow.command",
          capability: "money.record_foreign_entry",
          command_id: "cmd_foreign_overallocated",
          input: {
            entry_type: "expense",
            amount: "1000",
            currency: "JPY",
            source_scale: 0,
            occurred_on: "2026-10-02",
            time_zone: "Asia/Shanghai",
            conversion: {
              base_amount: "48",
              base_currency: "CNY",
              rate: "0.048",
              quoted_at: "2026-10-02T00:00:00Z",
              source_kind: "manual",
            },
            allocations: [{ participant_label: "同伴", original_amount: "1001", state: "unsettled" }],
          },
        }),
      /allocations exceed/u,
    );
    const foreignMoney = await executor.execute(d2Context, {
        protocol: "shadow.command",
        capability: "money.record_foreign_entry",
        command_id: "cmd_foreign_expense",
        input: {
          entry_type: "expense",
          amount: "1000",
          currency: "JPY",
          source_scale: 0,
          occurred_on: "2026-10-02",
          time_zone: "Asia/Shanghai",
          counterparty: "交通卡",
          category: "交通",
          trip_id: trip.actual_values.trip_id,
          conversion: {
            base_amount: "48",
            base_currency: "CNY",
            rate: "0.048",
            quoted_at: "2026-10-02T00:00:00Z",
            source_kind: "manual",
          },
          allocations: [{ participant_label: "同伴", original_amount: "400", state: "unsettled" }],
        },
      }),
      foreignView = (await queries.foreignEntries(d2Context, {
        trip_id: String(trip.actual_values.trip_id),
        limit: 20,
      })) as {
        items: Array<{
          id: string;
          amount: string;
          currency: string;
          source_scale: number;
          base_amount: string;
          base_currency: string;
          rate: string;
          trip_id: string | null;
          allocations: Array<{ participant_label: string; original_amount: string; state: string }>;
        }>;
      },
      savedForeign = foreignView.items.find((item) => item.id === foreignMoney.actual_values.money_entry_id)!;
    assert.equal(savedForeign.amount, "1000.000000");
    assert.equal(savedForeign.currency, "JPY");
    assert.equal(savedForeign.source_scale, 0);
    assert.equal(savedForeign.base_amount, "48.000000");
    assert.equal(savedForeign.base_currency, "CNY");
    assert.equal(Number(savedForeign.rate), 0.048);
    assert.equal(savedForeign.trip_id, trip.actual_values.trip_id);
    assert.deepEqual(
      savedForeign.allocations.map((item) => [
        item.participant_label,
        Number(item.original_amount),
        item.state,
      ]),
      [["同伴", 400, "unsettled"]],
    );
    const hiddenTrip = (
      (await queries.foreignEntries(
        { ...context, effects: new Set(["money.entry.read"]) },
        { limit: 20 },
      )) as typeof foreignView
    ).items.find((item) => item.id === foreignMoney.actual_values.money_entry_id)!;
    assert.equal(hiddenTrip.trip_id, null);
    await assert.rejects(
      () =>
        queries.foreignEntries(
          { ...context, effects: new Set(["money.entry.read"]) },
          { trip_id: String(trip.actual_values.trip_id), limit: 20 },
        ),
      (error: unknown) => (error as { detail?: { code?: string } }).detail?.code === "permission_denied",
    );
    const allocationId = String(
        foreignMoney.resources.find((resource) => resource.type === "shared_expense_allocation")!.id,
      ),
      settledAllocation = await executor.execute(d2Context, {
        protocol: "shadow.command",
        capability: "money.update_shared_allocation",
        command_id: "cmd_foreign_settled",
        input: {
          allocation_id: allocationId,
          expected_revision: 1,
          state: "settled",
          settled_on: "2026-10-03",
        },
      });
    assert.equal(settledAllocation.actual_values.revision, 2);
    await assert.rejects(
      () =>
        executor.execute(d2Context, {
          protocol: "shadow.command",
          capability: "money.update_shared_allocation",
          command_id: "cmd_foreign_settled_stale",
          input: { allocation_id: allocationId, expected_revision: 1, state: "waived" },
        }),
      /revision changed/u,
    );
    const settledForeign = (
      (await queries.foreignEntries(d2Context, {
        trip_id: String(trip.actual_values.trip_id),
        limit: 20,
      })) as typeof foreignView
    ).items.find((item) => item.id === foreignMoney.actual_values.money_entry_id)!;
    assert.deepEqual(
      settledForeign.allocations.map((item) => [
        item.participant_label,
        Number(item.original_amount),
        item.state,
      ]),
      [["同伴", 400, "settled"]],
    );
    assert.equal(
      (await pool.query("select revision from shared_expense_allocations where id=$1", [allocationId]))
        .rows[0].revision,
      2,
    );
    const domainCounts = await pool.query(
      "select (select count(*) from purchases)::int purchases,(select count(*) from refunds)::int refunds,(select count(*) from budgets)::int budgets,(select count(*) from recurring_plans)::int plans,(select count(*) from health_measurements)::int health,(select count(*) from trips)::int trips,(select count(*) from reservations)::int reservations,(select count(*) from visits)::int visits,(select count(*) from library_items)::int library",
    );
    assert.equal(domainCounts.rows[0].reservations, 2);
    assert.equal(domainCounts.rows[0].trips, 1);
    assert.equal(domainCounts.rows[0].library, 5);
    const travelContext = { ...context, effects: new Set([...context.effects, "travel.trip.read"]) },
      travel = await queries.listDomain(travelContext, "travel");
    assert.equal(
      travel.items.some((item) => item.kind === "reservation"),
      true,
    );
    assert.equal(
      travel.items.some((item) => item.kind === "trip_segment"),
      true,
    );
    assert.equal(
      (await queries.listDomain(travelContext, "travel", { query: "秦皇岛" })).items.length >= 2,
      true,
    );
    await pool.query(
      "insert into trip_segments(id,subject_id,trip_id,mode,origin,destination,voided_at) values('segment_voided', $1, $2, 'walk', '已作废起点', '已作废终点', now())",
      [context.subjectId, trip.actual_values.trip_id],
    );
    const tripDetail = (await queries.travelTrip(travelContext, String(trip.actual_values.trip_id))) as {
      reservations: unknown[];
      segments: unknown[];
      day_plans: unknown[];
      members: unknown[];
      plan_versions: unknown[];
      revisions: unknown[];
    };
    assert.equal(tripDetail.reservations.length, 2);
    assert.equal(tripDetail.segments.length, 1);
    assert.equal(tripDetail.day_plans.length, 1);
    assert.equal(tripDetail.members.length, 2);
    assert.equal(tripDetail.plan_versions.length, 2);
    assert.equal(tripDetail.revisions.length, 1);
    const workspace = (await queries.travelWorkspace(travelContext, {
      trip_id: String(trip.actual_values.trip_id),
    })) as {
      places: unknown[];
      maps: Array<{ revision: number; items: unknown[] }>;
      trips: unknown[];
      visits: unknown[];
      tracks: Array<{ points: unknown[] }>;
      active_run: null;
    };
    assert.equal(workspace.maps[0]!.revision, 2);
    assert.equal(workspace.maps[0]!.items.length, 1);
    assert.equal(workspace.visits.length, 1);
    assert.equal(workspace.tracks[0]!.points.length, 2);
    assert.equal(workspace.active_run, null);
    const allTravelWorkspace = (await queries.travelWorkspace(travelContext, {})) as {
      visits: unknown[];
      tracks: Array<{ points: unknown[] }>;
    };
    assert.equal(allTravelWorkspace.visits.length, 2);
    assert.equal(allTravelWorkspace.tracks[0]!.points.length, 2);
    const ownerBundle = await queries.travelExport(travelContext, {
      trip_id: String(trip.actual_values.trip_id),
      format: "bundle",
    });
    const sameBundle = await queries.travelExport(travelContext, {
      trip_id: String(trip.actual_values.trip_id),
      format: "bundle",
    });
    assert.equal(ownerBundle.sha256, sameBundle.sha256);
    assert.match(ownerBundle.content, /shadow-life\.travel-bundle\.v1/u);
    const ownerGpx = await queries.travelExport(travelContext, {
      trip_id: String(trip.actual_values.trip_id),
      format: "gpx",
    });
    assert.match(ownerGpx.content, /湖滨步行/u);
    const calendar = await queries.travelExport(travelContext, {
      trip_id: String(trip.actual_values.trip_id),
      format: "ics",
    });
    assert.match(calendar.content, /DTEND;VALUE=DATE:20261004/u);
    const sharedContext = {
        ...context,
        subjectId: "subject_companion",
        effects: new Set([...context.effects, "travel.trip.read"]),
      },
      sharedTrip = (await queries.travelTrip(sharedContext, String(trip.actual_values.trip_id))) as {
        reservations: Array<Record<string, unknown>>;
        my_runs: Array<{ state: string; outcomes: unknown[] }>;
        revisions: unknown[];
      };
    assert.ok(sharedTrip);
    const ownerReservation = sharedTrip.reservations.find((item) => item.title === "G1234")!;
    assert.equal("fare_entry_id" in ownerReservation, false);
    assert.equal("source_id" in ownerReservation, false);
    assert.equal(sharedTrip.my_runs[0]!.state, "completed");
    assert.equal(sharedTrip.my_runs[0]!.outcomes.length, 2);
    assert.equal(sharedTrip.revisions.length, 0);
    const sharedWorkspace = (await queries.travelWorkspace(sharedContext, {})) as {
      visits: unknown[];
      tracks: unknown[];
    };
    assert.equal(sharedWorkspace.visits.length, 0);
    assert.equal(sharedWorkspace.tracks.length, 0);
    const sharedBundle = await queries.travelExport(sharedContext, {
      trip_id: String(trip.actual_values.trip_id),
      format: "bundle",
    });
    const exported = JSON.parse(sharedBundle.content) as {
      exported_trip: { reservations: Array<Record<string, unknown>>; tracks: unknown[] };
    };
    const sharedOwnerReservation = exported.exported_trip.reservations.find(
      (item) => item.title === "G1234",
    )!;
    assert.equal("confirmation_code" in sharedOwnerReservation, false);
    assert.equal("fare_entry_id" in sharedOwnerReservation, false);
    assert.equal(exported.exported_trip.tracks.length, 0);
    const libraryDetail = (await queries.libraryItem(
      { ...context, effects: new Set([...context.effects, "library.item.read"]) },
      String(libraryItem.actual_values.library_item_id),
    )) as { revisions: unknown[]; annotations: unknown[]; derivations: unknown[]; proofs: unknown[] };
    assert.equal(libraryDetail.revisions.length, 2);
    assert.equal(libraryDetail.annotations.length, 1);
    assert.equal(libraryDetail.derivations.length, 1);
    assert.equal(libraryDetail.proofs.length, 2);
    const bundleSegments = JSON.parse(ownerBundle.content).exported_trip.segments as Array<{ id: string }>;
    assert.equal(bundleSegments.length, 1);
    assert.ok(bundleSegments.every((segment) => segment.id !== "segment_voided"));
    assert.equal((sharedTrip as unknown as { visits: unknown[] }).visits.length, 0);
    assert.equal(
      (sharedTrip as unknown as { reservations: Array<Record<string, unknown>> }).reservations.some(
        (item) => item.title === "晚餐",
      ),
      true,
    );
    const bundlePreview = (await queries.previewTravelPortable(travelContext, {
      format: "bundle",
      content: ownerBundle.content,
    })) as { counts: { places: number; maps: number; tracks: number }; sha256: string };
    assert.equal(bundlePreview.sha256, ownerBundle.sha256);
    assert.equal(bundlePreview.counts.places, 1);
    assert.equal(bundlePreview.counts.maps, 1);
    assert.equal(bundlePreview.counts.tracks, 1);
    await assert.rejects(
      () => queries.previewTravelPortable(travelContext, { format: "bundle", content: "{bad" }),
      /not valid JSON/u,
    );
    const restored = await execute("travel.restore_bundle", "bundle_restore", {
      bundle: ownerBundle.content,
      title: "杭州恢复副本",
    });
    assert.notEqual(restored.actual_values.trip_id, trip.actual_values.trip_id);
    assert.equal(restored.actual_values.places, 1);
    assert.equal(restored.actual_values.maps, 1);
    assert.equal(restored.actual_values.plan_versions, 2);
    const restoredCounts = (
      await pool.query(
        "select (select count(*) from reservations where trip_id=$1)::int reservations,(select count(*) from trip_segments where trip_id=$1)::int segments,(select count(*) from visits where trip_id=$1)::int visits,(select count(*) from trip_day_plans where trip_id=$1)::int days,(select count(*) from trip_plan_versions where trip_id=$1)::int versions,(select count(*) from trip_tracks where trip_id=$1)::int tracks",
        [restored.actual_values.trip_id],
      )
    ).rows[0];
    assert.deepEqual(restoredCounts, {
      reservations: 2,
      segments: 1,
      visits: 1,
      days: 1,
      versions: 2,
      tracks: 1,
    });
    const restoredMapLink = await pool.query(
      "select place.subject_id,map.subject_id from travel_maps map join travel_map_items item on item.map_id=map.id join places place on place.id=item.place_id where map.subject_id=$1 order by map.created_at desc limit 1",
      [context.subjectId],
    );
    assert.equal(restoredMapLink.rows[0].subject_id, context.subjectId);
    const restoredReplay = await execute("travel.restore_bundle", "bundle_restore", {
      bundle: ownerBundle.content,
      title: "杭州恢复副本",
    });
    assert.equal(restoredReplay.replayed, true);
    assert.equal(restoredReplay.actual_values.trip_id, restored.actual_values.trip_id);
    await execute("health.set_source_state", "source_today_alert", {
      source_type: "health_connect",
      source_instance_key: "batch-phone",
      source_fingerprint: "permissions-revoked-again",
      sync_epoch: 4,
      permission_state: "revoked",
      reason: "today attention probe",
    });
    const overviewContext = {
        ...context,
        effects: new Set([
          ...context.effects,
          "life.meal.read",
          "money.entry.read",
          "health.measurement.read",
          "travel.trip.read",
          "library.item.read",
        ]),
      },
      todayView = (await queries.lifeToday(overviewContext, {
        date: "2026-09-09",
        time_zone: "Asia/Shanghai",
      })) as { domains: Record<string, Record<string, unknown>> };
    assert.equal(todayView.domains.meals!.count, 2);
    assert.equal(todayView.domains.money!.entries, 3);
    assert.equal(todayView.domains.health!.facts, 2);
    assert.equal(todayView.domains.travel!.visits, 1);
    assert.equal("library" in todayView.domains, true);
    const todayNutrition = todayView.domains.meals!.nutrition as {
      energy_kcal: string | null;
      total_items: number;
      known_energy_items: number;
      complete_macros: boolean;
    };
    assert.equal(
      todayNutrition.energy_kcal,
      "278.000000",
      "268 kcal oats plus half of the 20 kcal vegetable portion",
    );
    assert.equal(todayNutrition.total_items, 2);
    assert.equal(todayNutrition.known_energy_items, 2);
    assert.equal(todayNutrition.complete_macros, false);
    const attentionView = (await queries.lifeToday(overviewContext, {
      date: "2026-10-02",
      time_zone: "Asia/Shanghai",
    })) as {
      domains: {
        money: { due_items: Array<{ title: string }> };
        health: {
          sync_issues: Array<{
            instance_key: string;
            permission_state: string;
            cursor_states: string[];
            source_type: string;
            sync_epoch: number;
          }>;
        };
        travel: { current_trips: Array<{ id: string; title: string }> };
      };
    };
    assert.equal(
      attentionView.domains.money.due_items.some((item) => item.title === "月末复盘"),
      true,
    );
    const syncIssue = attentionView.domains.health.sync_issues.find(
      (item) => item.instance_key === "batch-phone",
    )!;
    assert.equal(syncIssue.permission_state, "revoked");
    assert.deepEqual(syncIssue.cursor_states, ["revoked"]);
    assert.equal(syncIssue.source_type, "health_connect");
    assert.equal(syncIssue.sync_epoch, 4);
    assert.equal(
      attentionView.domains.travel.current_trips.some(
        (item) => item.id === trip.actual_values.trip_id && item.title === "杭州秋游",
      ),
      true,
    );
    await pool.query(
      "insert into meals(id,subject_id,occurred_on,time_zone,meal_type,state) values('meal_deleted_check', $1, '2026-09-09','Asia/Shanghai','snack','deleted')",
      [context.subjectId],
    );
    const recordCheck = await queries.dailyRecordCheck(overviewContext, {
      date: "2026-09-09",
      time_zone: "Asia/Shanghai",
      expectations: { minimum_meal_records: 3 },
    });
    assert.equal(recordCheck.meals.count, 2);
    assert.equal(recordCheck.meals.by_type.find((item) => item.meal_type === "snack")?.count, 0);
    assert.equal(recordCheck.meals.expectation_status, "missing");
    const dayMeals = await queries.listMeals(overviewContext, { occurred_on: "2026-09-09", limit: 1 });
    assert.equal(dayMeals.items[0]?.occurred_on, "2026-09-09");
    assert.ok(dayMeals.next_cursor);
    await assert.rejects(
      () => queries.listMeals(overviewContext, { occurred_on: "2026-09-08", cursor: dayMeals.next_cursor }),
      /meal cursor is invalid/u,
    );
    const moreMeals = await queries.listMeals(overviewContext, {
      occurred_on: "2026-09-09",
      cursor: dayMeals.next_cursor,
    });
    assert.equal(moreMeals.items.length, 1);
    assert.notEqual(moreMeals.items[0]?.id, "meal_deleted_check");
    const trendRequest = { from: "2026-09-01", to: "2026-09-30", limit: 4 };
    const trendBatch = await countPoolStatements(pool, () =>
      queries.healthTrendBatch(overviewContext, {
        ...trendRequest,
        metric_keys: ["weight", "missing_metric", "weight"],
      }),
    );
    assert.equal(trendBatch.statements, 1);
    assert.deepEqual(
      trendBatch.value.items.map((item) => item.metric_key),
      ["weight", "missing_metric"],
    );
    const singleWeight = await queries.healthTrend(overviewContext, {
      ...trendRequest,
      metric_key: "weight",
    });
    assert.deepEqual(trendBatch.value.items[0]?.points, singleWeight.points);
    assert.equal(trendBatch.value.items[1]?.coverage.points, 0);
    const changeContext = { ...overviewContext, effects: new Set([...overviewContext.effects, "agent.run"]) };
    await executor.execute(changeContext, {
      protocol: "shadow.command",
      capability: "agent.set_subscription",
      command_id: "cmd_daily_ready_subscription",
      input: { consumer: "daily-ready", scope: "health", kinds: ["health_daily_summary"], state: "active" },
    });
    let healthChanges = (await queries.foundation(changeContext, "agent.changes", {
      consumer: "daily-ready",
      after: "0",
      limit: 100,
    })) as {
      items: Array<{ type: string; refs: Array<{ kind: string; id: string; revision: number }> }>;
      cursor: string;
      has_more: boolean;
    };
    const ready = healthChanges.items.flatMap((event) => event.refs);
    while (healthChanges.has_more) {
      healthChanges = (await queries.foundation(changeContext, "agent.changes", {
        consumer: "daily-ready",
        after: healthChanges.cursor,
        limit: 100,
      })) as typeof healthChanges;
      ready.push(...healthChanges.items.flatMap((event) => event.refs));
    }
    assert.ok(ready.length);
    assert.ok(ready.every((ref) => ref.kind === "health_daily_summary" && ref.id.startsWith("healthday_")));
    const rawEvents = await pool.query<{ cursor: string }>(
      `with inserted as (
    insert into agent_changes(subject_id,event_id,event_type,refs)
    select $1,'synthetic-raw-'||i,'health_activity.changed','[{"kind":"health_activity","id":"activity_synthetic","revision":1}]'::jsonb
    from generate_series(1,510) i returning sequence)
    select max(sequence)::text cursor from inserted`,
      [context.subjectId],
    );
    const skipped = (await queries.foundation(changeContext, "agent.changes", {
      consumer: "daily-ready",
      after: healthChanges.cursor,
      limit: 100,
    })) as typeof healthChanges;
    assert.deepEqual(skipped.items, []);
    assert.equal(skipped.has_more, false);
    assert.equal(skipped.cursor, rawEvents.rows[0]?.cursor);

    await t.test(
      "prunes only aged changes acknowledged by every active consumer and preserves cursors",
      async () => {
        const subject = "subject_retention";
        await pool.query("insert into principals(id) values ($1)", [subject]);
        await pool.query(
          `insert into agent_subscriptions(id,subject_id,scope,business_key,data) values
      ('retention-fast',$1,'global','fast','{"state":"active"}'),
      ('retention-slow',$1,'global','slow','{"state":"active"}')`,
          [subject],
        );
        const { rows: events } = await pool.query<{ sequence: string }>(
          `insert into agent_changes(subject_id,event_id,event_type,refs,created_at)
      select $1,'retention-event-'||n,'synthetic.changed','[]',now() - case when n<4 then interval '31 days' else interval '1 day' end
      from generate_series(1,4) n returning sequence::text`,
          [subject],
        );
        const [first, second, third, last] = events.map((row) => row.sequence);
        await pool.query(
          "insert into agent_change_cursors(subject_id,consumer,cursor) values($1,'fast',$2)",
          [subject, last],
        );
        assert.equal(await maintainAgentChanges(pool, 1), 0);
        await pool.query(
          "insert into agent_change_cursors(subject_id,consumer,cursor) values($1,'slow',$2)",
          [subject, second],
        );
        assert.equal(await maintainAgentChanges(pool, 1), 1);
        assert.equal(await maintainAgentChanges(pool, 10), 1);
        const remaining = async () =>
          (
            await pool.query<{ sequence: string }>(
              `select sequence::text from agent_changes
      where subject_id=$1 and event_id like 'retention-event-%' order by agent_changes.sequence`,
              [subject],
            )
          ).rows.map((row) => row.sequence);
        assert.deepEqual(await remaining(), [third, last]);
        await pool.query(
          "update agent_change_cursors set cursor=$2 where subject_id=$1 and consumer='slow'",
          [subject, last],
        );
        assert.equal(await maintainAgentChanges(pool, 10), 1);
        assert.deepEqual(await remaining(), [last]);
        assert.ok(BigInt(first!) < BigInt(last!));
      },
    );

    await t.test(
      "recording a meal reuses an existing expense atomically and deduplicates concurrent attempts",
      async () => {
        const subjectId = "subject_canteen_reuse";
        await pool.query("insert into principals(id) values ($1)", [subjectId]);
        const writer = {
          ...context,
          subjectId,
          actorId: subjectId,
          effects: new Set([
            "money.entry.write",
            "money.entry.read",
            "life.meal.write",
            "life.meal.read",
            "life.purchase.write",
          ]),
        };
        const date = { occurred_on: "2026-11-18", time_zone: "Asia/Shanghai" };
        const original = await executor.execute(writer, {
          protocol: "shadow.command",
          capability: "money.record_entry",
          command_id: "cmd_canteen_existing_expense",
          input: {
            ...date,
            entry_type: "expense",
            amount: "8.20",
            currency: "CNY",
            counterparty: "示例食堂",
          },
        });
        const recordId = String(original.actual_values.record_id);
        const base = {
          ...date,
          meal_type: "lunch",
          items: [
            {
              name: "青菜",
              amount_g: "200",
              estimate: true,
              weight_basis: "payment_derived",
              evidence_note: "合成食堂秤重",
            },
          ],
          existing_consumption: { record_id: recordId, expected_record_revision: 1 },
        };
        const meal = (command_id: string, input: unknown = base, request = writer) =>
          executor.execute(request, {
            protocol: "shadow.command",
            capability: "life.record_meal",
            command_id,
            input,
          });
        await assert.rejects(
          meal("cmd_canteen_stale_payment", {
            ...base,
            existing_consumption: { record_id: recordId, expected_record_revision: 2 },
          }),
          /原消费已变更/u,
        );
        await assert.rejects(
          meal("cmd_canteen_missing_effect", base, {
            ...writer,
            effects: new Set(["life.meal.write", "life.purchase.write"]),
          }),
          /Missing permission/u,
        );
        const counts = async () =>
          (
            await pool.query(
              `select
      (select count(*)::int from meals where subject_id=$1) meals,
      (select count(*)::int from money_entries where subject_id=$1) payments,
      (select count(*)::int from meal_consumption_links where subject_id=$1) links`,
              [subjectId],
            )
          ).rows[0];
        assert.deepEqual(await counts(), { meals: 0, payments: 1, links: 0 });
        const results = await Promise.allSettled([
          meal("cmd_canteen_record_meal_a"),
          meal("cmd_canteen_record_meal_b"),
        ]);
        const successful = results.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
        assert.equal(successful.length, 1);
        const [saved] = successful;
        assert.equal(saved?.actual_values.consumption_record_id, recordId);
        assert.equal((await meal(saved!.command_id)).execution_id, saved!.execution_id);
        assert.deepEqual(await counts(), { meals: 1, payments: 1, links: 1 });
        const detail = (await queries.lifeRecord(writer, recordId, ["money", "meal"])) as {
          meals: Array<{ id: string; revision: number }>;
        };
        assert.ok(detail.meals.some((row) => row.id === saved!.actual_values.meal_id && row.revision === 1));
      },
    );

    const mealOnlyToday = (await queries.lifeToday(
      { ...context, effects: new Set([...context.effects, "life.meal.read"]) },
      { date: "2026-09-09", time_zone: "Asia/Shanghai" },
    )) as { domains: Record<string, unknown> };
    assert.deepEqual(Object.keys(mealOnlyToday.domains), ["meals"]);
    const globalTravelSearch = await queries.lifeSearch(overviewContext, {
      q: "杭州",
      types: ["travel"],
      from_on: "2026-01-01",
      to_on_exclusive: "2027-01-01",
      limit: 20,
    });
    assert.equal(
      globalTravelSearch.items.some(
        (item) => item.domain === "travel" && item.id === trip.actual_values.trip_id,
      ),
      true,
    );
    assert.deepEqual(globalTravelSearch.applied_filters.types, ["travel"]);
    const moneyTimeline = await queries.lifeTimeline(
      { ...context, effects: new Set([...context.effects, "money.entry.read"]) },
      { limit: 100 },
    );
    assert.equal(
      moneyTimeline.items.every((item) => item.domain === "money"),
      true,
    );
    assert.equal(
      moneyTimeline.items.every(
        (item) => typeof item.amount === "string" && typeof item.record_id === "string",
      ),
      true,
    );
    const travelTimeline = await queries.lifeTimeline(travelContext, { limit: 100 }),
      travelTripIds = new Set([trip.actual_values.trip_id, restored.actual_values.trip_id]);
    assert.equal(
      travelTimeline.items
        .filter((item) => item.kind === "trip" || item.kind === "reservation" || item.kind === "trip_segment")
        .every((item) => travelTripIds.has(item.record_id!)),
      true,
    );
    const mealTimeline = await queries.lifeTimeline(templateReadContext, { limit: 100 });
    assert.equal(
      mealTimeline.items.find((item) => item.id === dining.actual_values.meal_id)?.has_exact_time,
      true,
    );
    assert.equal(
      mealTimeline.items.find((item) => item.id === templatedMeal.actual_values.meal_id)?.has_exact_time,
      undefined,
    );
    const timelineFirst = await queries.lifeTimeline(overviewContext, { limit: 2 });
    assert.equal(timelineFirst.items.length, 2);
    assert.ok(timelineFirst.next_cursor);
    assert.equal(timelineFirst.items[0]!.happened_at >= timelineFirst.items[1]!.happened_at, true);
    await pool.query(
      "insert into meals(id,subject_id,occurred_on,time_zone,meal_type,created_at) values('meal_timeline_late','subject_journey','2099-01-01','Asia/Shanghai','other',$1::timestamptz+interval '1 second')",
      [timelineFirst.as_of],
    );
    const timelineSecond = await queries.lifeTimeline(overviewContext, {
      limit: 100,
      cursor: timelineFirst.next_cursor!,
    });
    assert.equal(
      timelineSecond.items.some((item) => item.id === "meal_timeline_late"),
      false,
    );
    assert.equal(
      timelineSecond.items.some((item) =>
        timelineFirst.items.some((first) => first.domain === item.domain && first.id === item.id),
      ),
      false,
    );
    assert.equal(purchase.actual_values.amount, "88.00");
    const agent = new AgentRepository(pool);
    await agent.createThread("subject_journey", "thread_journey", "测试");
    await agent.addMessage("thread_journey", "message_journey", "user", "记录午饭");
    await agent.createRun("thread_journey", "run_journey");
    assert.equal(
      await agent.appendEvent("run_journey", "run.state", {
        id: "run_journey:host:1",
        run_id: "run_journey",
        type: "run.state",
        state: "started",
      }),
      1,
    );
    await agent.finishRun("run_journey", "completed");
    assert.equal((await agent.events("subject_journey", "run_journey")).length, 1);
    const storedRun = await agent.run("subject_journey", "run_journey");
    assert.equal(storedRun?.status, "completed");
    assert.equal(storedRun?.last_sequence, 1);
    assert.equal(await agent.run("subject_companion", "run_journey"), undefined);
    const planner = await pool.connect();
    try {
      await planner.query("set enable_seqscan=off");
      const mealPlan = await planner.query(
        "explain (format json) select id from meals where subject_id=$1 order by occurred_on desc,created_at desc,id desc limit 20",
        ["subject_journey"],
      );
      assert.match(JSON.stringify(mealPlan.rows), /meals_subject_timeline_idx/u);
      const budgetPlan = await planner.query(
        "explain (format json) select sum(entry.amount) from money_entries entry join consumption_records record on record.id=entry.record_id where entry.subject_id=$1 and record.state='confirmed' and entry.entry_type='expense' and entry.currency=$2 and entry.occurred_on>=$3::date and entry.occurred_on<$4::date and entry.category=$5",
        ["subject_journey", "CNY", "2026-09-01", "2026-10-01", "food"],
      );
      assert.match(JSON.stringify(budgetPlan.rows), /money_entries_subject_budget_period_idx/u);
      const recurringPlan = await planner.query(
        "explain (format json) select id from recurring_plans where subject_id=$1 and next_due_on>=$2::date and next_due_on<$3::date order by next_due_on,id limit 100",
        ["subject_journey", "2026-09-01", "2026-10-01"],
      );
      assert.match(JSON.stringify(recurringPlan.rows), /recurring_plans_subject_due_idx/u);
      const recurringOccurrence = await planner.query(
        "explain (format json) select id from recurring_occurrences where due_on>=$1::date and due_on<$2::date order by due_on,id limit 500",
        ["2026-09-01", "2026-10-01"],
      );
      assert.match(JSON.stringify(recurringOccurrence.rows), /recurring_occurrences_due_plan_idx/u);
      const spendingIntent = await planner.query(
        "explain (format json) select id from spending_intents where subject_id=$1 and intended_on>=$2::date and intended_on<$3::date order by intended_on,id limit 100",
        ["subject_journey", "2026-09-01", "2026-10-01"],
      );
      assert.match(JSON.stringify(spendingIntent.rows), /spending_intents_subject_intended_idx/u);
      const useCycle = await planner.query(
        "explain (format json) select id from use_cycles where subject_id=$1 and started_on<$2::date and (ended_on is null or ended_on>=$3::date) order by started_on desc,id limit 100",
        ["subject_journey", "2026-10-01", "2026-09-01"],
      );
      assert.match(JSON.stringify(useCycle.rows), /use_cycles_subject_window_idx/u);
      const healthSourceCursors = await planner.query(
        "explain (format json) select device_id,record_type from health_sync_cursors where subject_id=$1 and source_instance_id=$2 order by source_instance_id,device_id,record_type",
        ["subject_journey", String(batchRaw.rows[0].source_instance_id)],
      );
      assert.match(JSON.stringify(healthSourceCursors.rows), /health_sync_cursors_subject_source_idx/u);
      const moneyTimelinePlan = await planner.query(
        "explain (format json) select id from money_entries where subject_id=$1 order by occurred_on desc,id desc limit 30",
        ["subject_journey"],
      );
      assert.match(JSON.stringify(moneyTimelinePlan.rows), /money_entries_subject_timeline_idx/u);
      const dueAttentionPlan = await planner.query(
        "explain (format json) select id from recurring_occurrences where due_on<=$1::date and state in('pending','reminded','snoozed') order by due_on,id limit 20",
        ["2026-10-02"],
      );
      assert.match(JSON.stringify(dueAttentionPlan.rows), /recurring_occurrences_open_due_idx/u);
      const tripAttentionPlan = await planner.query(
        "explain (format json) select id from trips where subject_id=$1 and starts_on<=$2::date and ends_on>=$2::date order by starts_on,id limit 20",
        ["subject_journey", "2026-10-02"],
      );
      assert.match(JSON.stringify(tripAttentionPlan.rows), /trips_subject_date_window_idx/u);
    } finally {
      await planner.query("reset enable_seqscan");
      planner.release();
    }
    const takeawayDining = await execute("life.record_dining", "takeaway_time_correction", {
      occurred_on: "2026-09-18",
      time_zone: "Asia/Shanghai",
      meal_type: "snack",
      consumed_items: [{ name: "日常可乐", provenance: "manual", estimate: false }],
      purchased_items: [{ raw_name: "日常可乐", quantity: "1", unit: "瓶" }],
      merchant_name_raw: "饮品店",
      scene: "takeaway",
    });
    const takeawayRecordId = String(takeawayDining.actual_values.consumption_record_id);
    const correctedTakeaway = await execute("life.correct_purchase", "takeaway_time_correction_update", {
      record_id: takeawayRecordId,
      expected_revision: 1,
      occurred_on: "2026-09-18",
      occurred_at: "2026-09-18T13:32:00+08:00",
      time_zone: "Asia/Shanghai",
      scene: "takeaway",
      merchant_name_raw: "饮品店",
      reason: "补充默认时间",
    });
    assert.equal(correctedTakeaway.actual_values.revision, 2);
    const takeawayPersisted = await pool.query(
      "select p.scene,(p.occurred_at at time zone 'UTC')::text as occurred_at,r.revision from purchases p join consumption_records r on r.id=p.record_id where r.id=$1",
      [takeawayRecordId],
    );
    assert.equal(takeawayPersisted.rows[0].scene, "takeaway");
    assert.match(takeawayPersisted.rows[0].occurred_at, /2026-09-18 05:32:00/u);
    assert.equal(takeawayPersisted.rows[0].revision, 2);
    const takeawaySnapshot = await pool.query(
      "select snapshot->'purchase'->>'scene' as scene from consumption_record_revisions where record_id=$1 and revision=1",
      [takeawayRecordId],
    );
    assert.equal(takeawaySnapshot.rows[0].scene, "takeaway");

    const foreignFare = {
      amount: "74.100",
      currency: "KWD",
      source_scale: 3,
      occurred_on: "2026-09-20",
      time_zone: "Asia/Shanghai",
    };
    const hotelInput = {
      trip_id: trip.actual_values.trip_id,
      reservation_type: "hotel",
      title: "外币住宿",
      fare: foreignFare,
    };
    const hotel = await execute("travel.add_reservation", "foreign_hotel", hotelInput);
    const hotelReplay = await execute("travel.add_reservation", "foreign_hotel", hotelInput);
    assert.equal(hotelReplay.execution_id, hotel.execution_id);
    const fareId = hotel.actual_values.money_entry_id;
    const storedFare = await pool.query(
      "select amount::text, currency, source_scale from money_entries where id=$1",
      [fareId],
    );
    assert.deepEqual(storedFare.rows, [{ amount: "74.100000", currency: "KWD", source_scale: 3 }]);
    const hotelId = hotel.actual_values.reservation_id;
    assert.equal(
      (await pool.query("select fare_entry_id from reservations where id=$1", [hotelId])).rows[0]
        .fare_entry_id,
      fareId,
    );
    await assert.rejects(
      () =>
        execute("travel.void_reservation", "foreign_hotel_stale", {
          reservation_id: hotelId,
          expected_revision: 2,
          reason: "误录",
        }),
      /reservation revision changed/u,
    );
    const voidedHotel = await execute("travel.void_reservation", "foreign_hotel_void", {
      reservation_id: hotelId,
      expected_revision: 1,
      reason: "误录",
    });
    assert.equal(voidedHotel.actual_values.state, "voided");
    assert.equal((await pool.query("select id from money_entries where id=$1", [fareId])).rowCount, 1);
    assert.equal(
      (
        await pool.query("select count(*)::int count from money_fx_snapshots where money_entry_id=$1", [
          fareId,
        ])
      ).rows[0].count,
      0,
    );
    const afterVoid = (await queries.travelTrip(travelContext, String(trip.actual_values.trip_id))) as {
      reservations: Array<{ id: string }>;
    };
    assert.equal(
      afterVoid.reservations.some((item) => item.id === hotelId),
      false,
    );
  },
);
