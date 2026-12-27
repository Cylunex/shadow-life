import assert from "node:assert/strict";
import { startOfflineWeb } from "./offline-web.mjs";
import { mkdir, mkdtemp, writeFile, unlink } from "node:fs/promises";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { withOfflinePostgres } from "./offline-postgres.mjs";
const root = resolve(import.meta.dirname, "..");
const { AssetService, PostgresUnitOfWork, migrate, materializeRecurringOccurrences } = await import(
  `${root}/server/database/src/index.ts`
);
const { CommandExecutor, QueryService, sha256Fingerprinter, systemClock, uuidIds } = await import(
  `${root}/server/kernel/src/index.ts`
);
const { capabilityRegistry, paymentMethodSchema, homeWorkoutMenu } = await import(
  `${root}/shared/contracts/src/index.ts`
);
const { createApp } = await import(`${root}/server/api/src/app.ts`);
const { renderOfflineItinerary } = await import(`${root}/client/web/src/travel-offline.ts`);
const output =
  process.env.SHADOW_WEB_TEST_ARTIFACTS ?? (await mkdtemp(join(tmpdir(), "life-daily-offline-")));
await mkdir(output, { recursive: true });
await withOfflinePostgres(async (url) => {
  const unitOfWork = new PostgresUnitOfWork({ connectionString: url }),
    pool = unitOfWork.pool;
  let web, debugPage;
  try {
    await migrate(pool);
    await pool.query("update write_epochs set stage='life',epoch=epoch+1");
    await unitOfWork.ensurePrincipal("subject_example");
    const executor = new CommandExecutor({
        unitOfWork,
        ids: uuidIds,
        clock: systemClock,
        fingerprinter: sha256Fingerprinter,
      }),
      queries = new QueryService(unitOfWork);
    const ctx = {
      actorId: "subject_example",
      subjectId: "subject_example",
      clientId: "client_daily_fixture",
      traceId: "trace_daily_fixture",
      effects: new Set(Object.values(capabilityRegistry).flatMap((value) => value.possibleEffects)),
    };
    const run = (capability, input) =>
      executor.execute(ctx, {
        protocol: "shadow.command",
        capability,
        command_id: `cmd_${randomUUID()}`,
        input,
      });
    const date = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    const offset = (days) =>
      new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
    const dish = await run("life.remember_merchant_dish", {
      merchant: "合成食堂",
      dish: "清蒸豆腐",
      evidence: { kind: "note", note: "合成来源" },
      profile: {
        portion: {
          quantity: "1",
          unit: "勺",
          grams: "80",
          basis: "合成称重",
          estimated: true,
          nutrients: { energy_kcal: "60", calcium_mg: "40", iron_mg: "2" },
        },
      },
    });
    await run("life.save_meal_template", {
      name: "合成早餐模板",
      items: [{ name: "模板鸡蛋", estimate: false }],
    });
    await run("life.save_recipe", {
      title: "牛奶粥",
      servings: "1",
      items: [
        { name: "临期牛奶", quantity: "1", unit: "份", estimate: false },
        { name: "用完的米", quantity: "1", unit: "份", estimate: false },
      ],
      state: "active",
    });
    await run("life.save_food", {
      name: "原味燕麦",
      serving_amount: "40",
      serving_unit: "g",
      nutrients: { energy_kcal: "150", protein_g: "5", sodium_mg: "0" },
      provenance: "合成包装标签",
    });
    await run("life.save_food", { name: "小番茄", nutrients: { energy_kcal: "25" } });
    for (const [name, quantity, expires_on] of [
      ["临期牛奶", "1", offset(2)],
      ["用完的米", "0", offset(-2)],
      ["未标日干货", "1", null],
    ])
      await run("life.set_food_stock", { name, quantity, unit: "份", expires_on, note: "保留批次备注" });
    await run("life.save_owned_item", {
      name: "合成耳机",
      ownership_state: "owned",
      return_by: offset(2),
      warranty_ends_on: offset(20),
      location_path: ["书房", "抽屉"],
      documents: [],
    });
    await run("life.save_owned_item", {
      name: "已退的耳机",
      ownership_state: "returned",
      return_by: offset(2),
      documents: [],
    });
    await run("money.set_budget", { period: "2026-10", category: null, amount: "1000.00", currency: "CNY" });
    const expense = await run("money.record_entry", {
      entry_type: "expense",
      amount: "123.45",
      currency: "CNY",
      occurred_on: "2026-10-10",
      time_zone: "Asia/Shanghai",
    });
    await run("money.record_refund", {
      original_entry_id: expense.actual_values.money_entry_id,
      amount: "23.45",
      currency: "CNY",
      occurred_on: "2026-10-11",
      time_zone: "Asia/Shanghai",
    });
    const subscription = await run("money.set_recurring_plan", {
      title: "合成订阅",
      amount: "9.99",
      currency: "CNY",
      cadence: "monthly",
      next_due_on: "2026-10-22",
    });
    await run("money.set_recurring_plan", {
      title: "未知金额事项",
      cadence: "monthly",
      next_due_on: "2026-10-22",
    });
    await materializeRecurringOccurrences(pool, "2026-10-22");
    const occurrence = (await queries.moneyPlanning(ctx, "2026-10")).occurrences.find(
      (item) => item.plan_id === subscription.actual_values.recurring_plan_id,
    );
    assert.ok(occurrence);
    await run("money.set_occurrence_state", {
      occurrence_id: occurrence.id,
      expected_revision: occurrence.revision,
      state: "snoozed",
      effective_due_on: "2026-11-01",
      snoozed_until: "2026-11-01T00:00:00Z",
      linked_record_id: expense.actual_values.record_id,
      feedback: { note: "keep-source" },
    });
    const library = [];
    for (let i = 0; i < 65; i++)
      library.push(
        await run("library.capture", {
          title: `分页资料 ${String(i).padStart(3, "0")}`,
          item_type: "note",
          text: `合成正文 ${i}`,
          tags: [],
        }),
      );
    const app = createApp({ unitOfWork, executor, queries, developmentAuth: true });
    web = await startOfflineWeb(app);
    const { browser, origin } = web;
    const context = await browser.newContext({
        viewport: { width: 1440, height: 1000 },
        timezoneId: "Asia/Shanghai",
      }),
      page = await context.newPage(),
      errors = [],
      external = [];
    debugPage = page;
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/*", async (route) => {
      const requestUrl = route.request().url();
      if (!requestUrl.startsWith(origin) && !requestUrl.startsWith("data:")) {
        external.push(requestUrl);
        await route.abort();
      } else await route.continue();
    });
    const navigate = (tab, section) => page.goto(`${origin}?tab=${tab}&section=${section}`);
    const screenshot = async (name) => {
      await page.screenshot({ path: `${output}/${name}.png`, fullPage: true });
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        `${name} must fit viewport`,
      );
    };
    await navigate("plan", "wishes");
    const wishes = page.getByRole("region", { name: "消费心愿" });
    await wishes.getByRole("button", { name: /新增心愿/ }).click();
    await wishes.getByLabel("想买什么").fill("合成键盘");
    await wishes.getByLabel("预计金额（可选）").fill("150");
    await wishes.getByRole("button", { name: "保存心愿" }).click();
    await wishes.getByLabel("按期望日期").selectOption("undated");
    await wishes.getByText(/想买合计 150.00 CNY/).waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    await screenshot("wishes-mobile");
    const beforeLink = (await pool.query("select count(*) n from money_entries")).rows[0].n;
    await wishes.getByRole("button", { name: "标记已购" }).click();
    await wishes.getByRole("option", { name: /123\.45/ }).click();
    await wishes.getByRole("button", { name: "保存心愿" }).click();
    await wishes.getByRole("link", { name: /关联支出 123\.45 CNY/ }).waitFor();
    assert.equal((await pool.query("select count(*) n from money_entries")).rows[0].n, beforeLink);
    await wishes.getByLabel("按状态").selectOption("planned");
    await wishes.getByText("没有匹配的心愿。").waitFor();
    await page.setViewportSize({ width: 1440, height: 1000 });
    console.log("PASS undated wishlist, totals, confirmed expense and no duplicate payment");
    for (const [section, label] of [
      ["travel", "旅行小记与票据"],
      ["reviews", "精选录音、线下时间线"],
    ]) {
      await navigate("plan", section);
      await page.locator("summary").getByText(label, { exact: true }).waitFor();
    }
    await navigate("plan", "meals");
    await page.locator("summary").getByText("门店食品库", { exact: true }).waitFor();
    await page.getByLabel("筛选库存批次").selectOption("soon");
    await page.getByText("临期牛奶 · 1 份", { exact: true }).waitFor();
    assert.equal(await page.locator(".stock-attention-list li").count(), 1);
    const recipes = page.locator(".stock-attention-list details");
    await recipes.getByText("用这批食材找菜", { exact: true }).click();
    await recipes.getByRole("heading", { name: "牛奶粥 · 1 份" }).waitFor();
    await recipes.getByRole("button", { name: "加入当日餐单" }).click();
    await recipes.getByRole("button", { name: "把缺项加入购物清单" }).click();
    await recipes.getByRole("button", { name: "已生成缺项清单" }).waitFor();
    const list = page.locator(".shopping-card").filter({ hasText: "牛奶粥缺项" });
    await list.getByText(/用于 .*牛奶粥/).waitFor();
    await list.getByRole("button", { name: "直接标记买到" }).click();
    await list.getByText(/已买到 · 1 项/).click();
    assert.equal((await pool.query("select count(*)::int n from food_stock_lots")).rows[0].n, 3);
    await list.getByRole("button", { name: "记录实际入库" }).click();
    const amount = list.getByLabel("实际入库数量");
    // The only rice batch is expired. Missing valid stock is unknown, not a confirmed zero.
    assert.equal(await amount.inputValue(), "");
    await list.getByLabel("入库单位").fill("份");
    await amount.fill("0");
    await list.getByRole("button", { name: "保存入库" }).click();
    await list.getByRole("alert").filter({ hasText: "大于零" }).waitFor();
    await amount.fill("3");
    await list.getByLabel("批次备注").fill("厨房米桶");
    await page.setViewportSize({ width: 390, height: 850 });
    await screenshot("shopping-stock-mobile");
    await list.getByRole("button", { name: "保存入库" }).click();
    await list.getByText("用完的米 已入库 3 份。").waitFor();
    await list.getByRole("button", { name: "已入库 · 查看批次" }).click();
    await list.getByText(/余量 3 份.*厨房米桶/).waitFor();
    await page.reload();
    await list.getByText(/已买到 · 1 项/).click();
    await list.getByText("已入库 · 查看批次").waitFor();
    assert.equal(await list.getByRole("button", { name: "记录实际入库" }).count(), 0);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.getByLabel("筛选库存批次").selectOption("soon");
    await page.waitForFunction(() => document.querySelectorAll(".stock-attention-list li").length === 1);
    await page
      .locator(".stock-attention-list li")
      .filter({ hasText: "临期牛奶" })
      .getByRole("button", { name: "校正" })
      .click();
    await page.getByLabel("实际数量").fill("0");
    await page.getByRole("button", { name: "保存库存批次", exact: true }).click();
    await page.getByText("当前筛选下没有库存批次。", { exact: true }).waitFor();
    await page.getByLabel("筛选库存批次").selectOption("empty");
    await page.waitForFunction(() => document.querySelectorAll(".stock-attention-list li").length === 2);
    assert.equal(
      (await pool.query("select note from food_stock_lots where name='临期牛奶'")).rows[0].note,
      "保留批次备注",
    );
    await screenshot("food-desktop");
    console.log("PASS food expiry filter, zero stock and visible edit form");
    await navigate("record", "food");
    const diary = page.locator(".meal-diary");
    const diaryDate = diary.getByLabel("查看日期");
    await diaryDate.fill(offset(-1));
    await diary.getByText("当天还没有餐次。").waitFor();
    await page
      .locator("summary")
      .filter({ hasText: /^门店食品库$/u })
      .click();
    const canteen = page.locator(".personal-records-form");
    await canteen.getByLabel("门店（可用常去食堂）").fill("合成食堂");
    await canteen.getByRole("button", { name: "查询", exact: true }).click();
    await canteen.getByRole("button", { name: "记下这道菜" }).click();
    assert.equal(await canteen.getByLabel("发生日期").inputValue(), offset(-1));
    assert.equal(await canteen.getByRole("checkbox", { name: /按档案记 1 勺/u }).isChecked(), true);
    await canteen.getByRole("button", { name: "记入本次餐食" }).click();
    await canteen.getByRole("status").filter({ hasText: "已保存" }).waitFor();
    await diary.getByRole("link", { name: /清蒸豆腐/u }).waitFor();
    const snapshot = (
      await pool.query(
        "select quantity,unit,amount_g,calcium_mg,iron_mg,provenance,estimate,evidence_note from intake_items where food_ref_id=$1",
        [dish.actual_values.food_id],
      )
    ).rows[0];
    assert.deepEqual(
      [
        Number(snapshot.quantity),
        snapshot.unit,
        Number(snapshot.amount_g),
        Number(snapshot.calcium_mg),
        Number(snapshot.iron_mg),
      ],
      [1, "勺", 80, 40, 2],
    );
    assert.equal(snapshot.provenance, "reference_snapshot");
    assert.equal(snapshot.estimate, true);
    assert.match(snapshot.evidence_note, /合成称重/u);
    await canteen.getByLabel("本次估重（克）").fill("95");
    await canteen.getByLabel("发生日期").fill(offset(-3));
    await diaryDate.fill(offset(-2));
    assert.equal(await canteen.getByLabel("发生日期").inputValue(), offset(-3));
    await canteen.getByRole("button", { name: "记入本次餐食" }).click();
    await canteen.getByRole("status").filter({ hasText: "已保存" }).waitFor();
    const override = (
      await pool.query(
        "select quantity,calcium_mg,iron_mg,m.occurred_on::text as occurred_on from intake_items i join meals m on m.id=i.meal_id where food_ref_id=$1 and amount_g=95",
        [dish.actual_values.food_id],
      )
    ).rows[0];
    assert.deepEqual(override, { quantity: null, calcium_mg: null, iron_mg: null, occurred_on: offset(-3) });
    assert.equal(await canteen.getByLabel("发生日期").inputValue(), offset(-2));
    console.log(
      "PASS canteen quick entry snapshots the chosen serving and leaves nutrition unknown for a manual weight",
    );
    // The catalog stays readable when meal recording is no longer available.
    let allowMeal = true;
    await page.route("**/api/capabilities", async (route) => {
      const response = await route.fetch(),
        body = await response.json();
      body.capabilities = body.capabilities.filter(
        (item) =>
          !["life.save_food", "life.save_recipe"].includes(item.name) &&
          (allowMeal || item.name !== "life.record_meal"),
      );
      await route.fulfill({ response, json: body });
    });
    await page.reload();
    const catalog = page.locator(".food-panel");
    await catalog.getByRole("button", { name: "＋ 按食谱记餐" }).click();
    const recipeMeal = catalog.locator(".recipe-meal");
    assert.equal(await recipeMeal.getByLabel("用餐日").inputValue(), offset(-2));
    await recipeMeal.getByRole("combobox", { name: /^食谱/u }).selectOption({ label: "牛奶粥 · v1" });
    await recipeMeal.getByLabel("实际食用比例").fill("0.5");
    await diaryDate.fill(offset(-4));
    assert.equal(await recipeMeal.getByLabel("用餐日").inputValue(), offset(-4));
    await recipeMeal.getByLabel("用餐日").fill(offset(-5));
    await diaryDate.fill(offset(-6));
    assert.equal(await recipeMeal.getByLabel("用餐日").inputValue(), offset(-5));
    await diaryDate.fill(offset(-5));
    assert.equal(await recipeMeal.getByLabel("实际食用比例").inputValue(), "0.5");
    await recipeMeal.getByRole("button", { name: "记录实际用餐" }).click();
    await diary.getByRole("link", { name: /临期牛奶/u }).waitFor();
    const foodSearch = catalog.getByRole("textbox", { name: "搜索食物或食谱" });
    await foodSearch.fill("燕麦");
    await foodSearch.press("Enter");
    await catalog.getByRole("button", { name: "原味燕麦加入本餐" }).click();
    const selected = catalog.getByRole("form", { name: "本餐已选食物" });
    await selected.getByLabel("原味燕麦食用份量").selectOption("0.5");
    await foodSearch.fill("小番茄");
    await foodSearch.press("Enter");
    await catalog.getByRole("button", { name: "小番茄加入本餐" }).click();
    await selected.getByText("已知热量 75 kcal · 1／2 项有依据").waitFor();
    await foodSearch.fill("不存在的测试食物");
    await foodSearch.press("Enter");
    await catalog.getByText("没有匹配的食物或食谱。").waitFor();
    await selected.getByLabel("餐次").selectOption("breakfast");
    await selected.getByRole("button", { name: "保存为一餐" }).click();
    await diary.getByRole("link", { name: /早餐.*原味燕麦、小番茄/u }).waitFor();
    const combo = await pool.query(
      `select m.id,i.name,i.quantity::float,i.energy_kcal::float,i.protein_g::float,i.sodium_mg::float,
      i.consumed_fraction::float,i.provenance,i.evidence_note from meals m join intake_items i on m.id=i.meal_id
      where m.occurred_on=$1 and m.meal_type='breakfast' order by i.position`,
      [offset(-5)],
    );
    assert.equal(combo.rowCount, 2);
    assert.equal(combo.rows[0].id, combo.rows[1].id);
    const [oats, tomato] = combo.rows;
    assert.deepEqual(
      [
        oats.quantity,
        oats.energy_kcal,
        oats.protein_g,
        oats.sodium_mg,
        oats.consumed_fraction,
        oats.provenance,
      ],
      [40, 150, 5, 0, 0.5, "reference_snapshot"],
    );
    assert.match(oats.evidence_note, /合成包装标签/u);
    assert.deepEqual([tomato.quantity, tomato.energy_kcal], [null, null]);
    console.log(
      "PASS multi-food catalog meal across searches with serving evidence and a single dated receipt",
    );
    await foodSearch.fill("燕麦");
    await foodSearch.press("Enter");
    await catalog.getByRole("button", { name: "原味燕麦加入本餐" }).click();
    await selected.getByLabel("原味燕麦食用份量").selectOption("1.5");
    await selected.getByText("已知热量 225 kcal · 1／1 项有依据").waitFor();
    await selected.getByLabel("餐次").selectOption("lunch");
    await selected.getByRole("button", { name: "保存为一餐" }).click();
    await diary.getByRole("link", { name: /午餐.*原味燕麦/u }).waitFor();
    const extra = await pool.query(
      `select (i.amount_g*i.consumed_fraction)::float grams,
      (i.energy_kcal*i.consumed_fraction)::float kcal from meals m join intake_items i on m.id=i.meal_id
      where m.occurred_on=$1 and m.meal_type='lunch'`,
      [offset(-5)],
    );
    assert.deepEqual(extra.rows, [{ grams: 60, kcal: 225 }]);
    allowMeal = false;
    await page.reload();
    await foodSearch.fill("燕麦");
    await foodSearch.press("Enter");
    await catalog.locator("summary").filter({ hasText: "原味燕麦 · 每份 40 g" }).click();
    await catalog.getByText("钠 0 mg", { exact: true }).waitFor();
    assert.equal(await catalog.getByRole("button", { name: "原味燕麦加入本餐" }).count(), 0);
    await page.unroute("**/api/capabilities");
    console.log("PASS diary backfill from the canteen and recipe, manual date overrides and receipt refresh");
    await diaryDate.fill(offset(-1));
    await diary.getByRole("button", { name: "上一周" }).click();
    assert.equal(await diaryDate.inputValue(), offset(-8));
    await diary.getByRole("button", { name: "下一周" }).click();
    assert.equal(await diaryDate.inputValue(), offset(-1));
    await diary.getByText("按模板记餐", { exact: true }).click();
    await diary.getByText("新建餐食模板", { exact: true }).click();
    await diary.getByLabel("模板名称").fill("自建早餐");
    await diary.getByLabel("食物 1", { exact: true }).fill("自建水煮蛋");
    await diary.getByRole("button", { name: "保存餐食模板", exact: true }).click();
    await diary.getByText("已保存模板「自建早餐」。", { exact: true }).waitFor();
    await diary
      .getByLabel("餐食模板")
      .locator("option", { hasText: "自建早餐" })
      .waitFor({ state: "attached" });
    await diary.getByLabel("查找模板").fill("早餐 水煮");
    assert.equal(await diary.getByLabel("餐食模板").locator("option").count(), 2);
    await diary.getByLabel("餐食模板").selectOption({ label: "自建早餐" });
    await diary.getByText("管理模板", { exact: true }).click();
    await diary.getByLabel("修改名称").fill("改名后的早餐");
    await diary.getByRole("button", { name: "保存名称", exact: true }).click();
    await diary.getByText("已更新名称", { exact: true }).waitFor();
    await diary
      .getByLabel("餐食模板")
      .locator("option:checked", { hasText: "改名后的早餐" })
      .waitFor({ state: "attached" });
    await diary.getByText("管理模板", { exact: true }).click();
    await diary.getByRole("button", { name: "归档模板", exact: true }).click();
    await diary.getByText("已归档模板", { exact: true }).waitFor();
    await diary.getByText("管理模板", { exact: true }).click();
    assert.equal(await diary.getByRole("button", { name: "记录这份餐食" }).count(), 0);
    await diary.getByRole("button", { name: "恢复模板", exact: true }).click();
    await diary.getByText("已恢复模板", { exact: true }).waitFor();
    await diary.getByLabel("餐食模板").selectOption({ label: "合成早餐模板" });
    await diary.getByLabel("餐次", { exact: true }).selectOption("breakfast");
    await diary.getByRole("button", { name: "记录这份餐食" }).click();
    const templateMeal = diary.getByRole("link", { name: /模板鸡蛋/u });
    await templateMeal.waitFor();
    await page.evaluate(() => {
      window.lifeSpaFixture = true;
    });
    await templateMeal.click();
    assert.equal(await page.evaluate(() => window.lifeSpaFixture), true);
    await page.getByText("按这餐的食物创建模板", { exact: true }).click();
    assert.equal(await page.getByLabel("食物 1", { exact: true }).inputValue(), "模板鸡蛋");
    await page.getByLabel("模板名称").fill("以该餐命名的模板");
    await page.getByRole("button", { name: "保存餐食模板", exact: true }).click();
    await page.getByText("已保存模板「以该餐命名的模板」。", { exact: true }).waitFor();
    await page.getByText("编辑餐次", { exact: true }).click();
    await page.getByLabel("补记食物").fill("合成补记项");
    await page.getByRole("button", { name: "添加食物", exact: true }).click();
    const intake = page.locator(".intake-edit-row").filter({ hasText: "合成补记项" });
    await intake.locator("summary").first().click();
    await intake.getByText("移除这项食物", { exact: true }).click();
    await intake.getByLabel("作废原因").fill("合成测试误记");
    await intake.getByRole("button", { name: "确认作废" }).click();
    await intake.waitFor({ state: "detached" });
    const mealId = new URL(page.url()).searchParams.get("id");
    await page.getByText("作废餐次", { exact: true }).click();
    const voidForm = page.getByRole("form", { name: "作废餐次" });
    await voidForm.getByLabel("作废原因").fill("合成测试误记");
    const voidedMeal = page.waitForResponse(
      (response) => response.url().endsWith("/api/commands/life.void_meal") && response.ok(),
    );
    await voidForm.getByRole("button", { name: "确认作废", exact: true }).click();
    await voidedMeal;
    assert.equal((await pool.query("select state from meals where id=$1", [mealId])).rows[0].state, "voided");
    console.log("PASS week navigation, template receipt, SPA meal details and meal correction");
    await navigate("record", "items");
    await page.getByLabel("售后期限").selectOption("return");
    await page.getByRole("button", { name: "合成耳机", exact: true }).waitFor();
    assert.equal(await page.locator(".owned-item-list li").count(), 1);
    await page.getByLabel("搜索全部物品").fill("抽屉");
    await page.getByRole("button", { name: "合成耳机", exact: true }).waitFor();
    assert.equal(await page.locator(".owned-item-list li").count(), 1);
    await screenshot("items-desktop");
    console.log("PASS item deadline and location filters exclude returned items");
    await navigate("plan", "budget");
    await page.getByLabel("查看月份").fill("2026-10");
    await page.getByText("123.45 / 1000.00 CNY", { exact: true }).waitFor();
    await page.getByText("金额未记录", { exact: true }).waitFor();
    await page.getByRole("button", { name: "修改预算", exact: true }).click();
    await page.getByLabel("预算金额（CNY）", { exact: true }).fill("1500.00");
    await page.getByRole("button", { name: "保存预算", exact: true }).click();
    await page.getByText("123.45 / 1500.00 CNY", { exact: true }).waitFor();
    const snoozed = page.locator(".occurrence-list li").filter({ hasText: "调整至 2026-11-01" });
    await snoozed.getByRole("button", { name: "标记已处理" }).click();
    await page.waitForFunction(() => !document.querySelector(".money-planning [role=status]"));
    await page
      .locator(".occurrence-list li")
      .filter({ hasText: "调整至 2026-11-01" })
      .getByText("已处理 · 已关联记录", { exact: true })
      .waitFor();
    const preserved = (
      await pool.query(
        "select state,linked_record_id,feedback,effective_due_on::text from recurring_occurrences where id=$1",
        [occurrence.id],
      )
    ).rows[0];
    assert.equal(preserved.state, "handled");
    assert.equal(preserved.linked_record_id, expense.actual_values.record_id);
    assert.equal(preserved.feedback.note, "keep-source");
    assert.equal(preserved.effective_due_on, "2026-11-01");
    await page.getByRole("button", { name: "＋ 周期事项", exact: true }).click();
    await page.getByLabel("事项名称", { exact: true }).fill("新增无金额事项");
    await page.getByLabel("下次日期", { exact: true }).fill("2026-10-30");
    await page.getByLabel("遇到不存在的日期").selectOption("last_day");
    await page.getByRole("button", { name: "保存周期事项", exact: true }).click();
    await page.getByText("新增无金额事项", { exact: true }).waitFor();
    assert.equal(
      (await pool.query("select amount from recurring_plans where title='新增无金额事项'")).rows[0].amount,
      null,
    );
    assert.equal(
      (await pool.query("select count(*)::int n from money_entries")).rows[0].n,
      2,
      "planning UI does not invent transactions",
    );
    await screenshot("money-desktop");
    console.log(
      "PASS money gross budget, edit revision, unknown amount and period state preserve evidence without payment",
    );
    await page.goto(origin);
    await page
      .locator(".next-actions")
      .getByRole("button", { name: /未知金额事项/u })
      .click();
    await page.getByRole("heading", { name: "预算与周期事项" }).waitFor();
    assert.equal(await page.getByLabel("查看月份").inputValue(), "2026-10");
    await page
      .locator(".occurrence-list li")
      .filter({ hasText: "未知金额事项" })
      .getByRole("button", { name: "标记已处理" })
      .waitFor();
    await page.getByRole("button", { name: "快速新增", exact: true }).click();
    const capture = page.getByRole("dialog", { name: "快速新增" });
    await capture.getByRole("button", { name: /支出/u }).click();
    const paymentOptions = (select) =>
      select.locator("option").evaluateAll((options) => options.map((option) => option.value));
    const capturePayment = capture.getByLabel("支付方式");
    assert.deepEqual(await paymentOptions(capturePayment), ["", ...paymentMethodSchema.options]);
    await capturePayment.selectOption({ label: "京东白条" });
    await capture.getByLabel("金额", { exact: true }).fill("1.23");
    await capture.getByRole("button", { name: "保存记录" }).click();
    await capture.getByRole("heading", { name: "已经记下" }).waitFor();
    assert.equal(
      (await pool.query("select payment_method from money_entries where amount=1.23")).rows[0].payment_method,
      "jd_baitiao",
    );
    const detailQuery = new URLSearchParams({
      tab: "record",
      section: "timeline",
      domain: "money",
      kind: "money_entry",
      id: expense.actual_values.record_id,
    });
    await page.goto(`${origin}?${detailQuery}`);
    await page.getByText("更正这条记录", { exact: true }).click();
    const editPayment = page.getByLabel("支付方式");
    assert.deepEqual(await paymentOptions(editPayment), ["", ...paymentMethodSchema.options]);
    await editPayment.selectOption({ label: "礼品卡" });
    const isCorrection = (request) =>
      request.method() === "POST" && request.url().endsWith("/api/commands/money.correct_entry");
    let corrections = 0;
    const countCorrections = (request) => {
      if (isCorrection(request)) corrections++;
    };
    page.on("request", countCorrections);
    await page.route(
      `**/api/life/records/${expense.actual_values.record_id}`,
      (route) => route.fulfill({ status: 503, json: {} }),
      { times: 1 },
    );
    const corrected = page.waitForResponse((response) => isCorrection(response.request()) && response.ok());
    await page.getByRole("button", { name: "保存修正" }).click();
    await corrected;
    await page
      .getByRole("alert")
      .filter({ hasText: /已保存.*HTTP 503/u })
      .waitFor({ timeout: 5000 });
    assert.equal(await page.getByRole("button", { name: "保存修正" }).count(), 0);
    await page.getByRole("button", { name: "重试读取详情" }).click();
    await page.getByText("更正这条记录", { exact: true }).click();
    assert.equal(await editPayment.inputValue(), "gift_card");
    page.off("request", countCorrections);
    assert.equal(corrections, 1);
    assert.equal(
      (
        await pool.query("select payment_method from money_entries where id=$1", [
          expense.actual_values.money_entry_id,
        ])
      ).rows[0].payment_method,
      "gift_card",
    );
    console.log("PASS plan modules, overdue bill month and payment choices for new and corrected records");
    await navigate("record", "timeline");
    const asked = page.waitForRequest(
      (request) => new URL(request.url()).searchParams.get("domains") === "money",
    );
    const filter = page.locator(".record-browser").getByLabel("筛选记录领域", { exact: true });
    await filter.selectOption("money");
    await asked;
    await page.waitForFunction(
      () => document.querySelector('[aria-label="筛选记录领域"]')?.value === "money",
    );
    const moneyRow = page.locator(".record-browser .record-list li a").first();
    await moneyRow.waitFor();
    const itemHref = await moneyRow.getAttribute("href");
    assert.match(itemHref, /domain=money/u);
    await page.evaluate(() => {
      window.lifeSpaFixture = true;
    });
    await moneyRow.click();
    assert.equal(await page.evaluate(() => window.lifeSpaFixture), true);
    await page.goBack();
    assert.equal(await filter.inputValue(), "money");
    console.log("PASS server-side timeline filter and preserved selection after browser Back");
    for (let index = 0; index < 33; index++) {
      await run("money.record_entry", {
        entry_type: "income",
        amount: "1.21",
        currency: "CNY",
        occurred_on: offset(-2),
        time_zone: "Asia/Shanghai",
        counterparty: `翻页收支 ${String(index).padStart(2, "0")}`,
      });
    }
    await page.reload();
    await filter.selectOption("money");
    await page.getByRole("button", { name: "加载更早记录" }).click();
    const olderRecord = page.locator(".record-list").getByRole("link", { name: /翻页收支 00/u });
    await olderRecord.waitFor();
    let rejectLaterPage = true,
      unfilteredAfterWrite = 0;
    const observeRefresh = async (route) => {
      const query = new URL(route.request().url()).searchParams;
      if (!query.has("domains")) unfilteredAfterWrite++;
      if (rejectLaterPage && query.get("domains") === "money" && query.has("cursor")) {
        rejectLaterPage = false;
        return route.fulfill({ status: 503, json: { message: "合成分页读取失败" } });
      }
      await route.continue();
    };
    await page.route("**/api/timeline?**", observeRefresh);
    await page.getByRole("button", { name: "快速新增", exact: true }).click();
    await capture.getByRole("button", { name: /收入/u }).click();
    await capture.getByLabel("商家或对象（可选）").fill("筛选时记下的收入");
    await capture.getByLabel("金额", { exact: true }).fill("2.34");
    await capture.getByRole("button", { name: "保存记录" }).click();
    await capture.getByRole("heading", { name: "已经记下" }).waitFor();
    await page.keyboard.press("Escape");
    await page
      .locator(".record-browser")
      .getByRole("alert")
      .filter({ hasText: /HTTP 503/u })
      .waitFor();
    await olderRecord.waitFor();
    await page.getByRole("button", { name: "重试刷新", exact: true }).click();
    await page
      .locator(".record-list")
      .getByRole("link", { name: /筛选时记下的收入/u })
      .waitFor();
    assert.equal(unfilteredAfterWrite, 0);
    await page.unroute("**/api/timeline?**", observeRefresh);
    await olderRecord.click();
    await page.getByText("更正这条记录", { exact: true }).click();
    await page.getByLabel("金额", { exact: true }).fill("9.89");
    const editedParams = new URL(page.url()).searchParams;
    const editedId = editedParams.get("record_id") ?? editedParams.get("id");
    const editedPath = `/api/life/records/${editedId}`;
    let releaseEditedRead;
    const editedReadGate = new Promise((resolve) => {
      releaseEditedRead = resolve;
    });
    await page.route(`**${editedPath}`, async (route) => {
      const result = await route.fetch();
      await editedReadGate;
      await route.fulfill({ response: result });
    });
    try {
      const [editedRead] = await Promise.all([
        page.waitForRequest(
          (request) => request.method() === "GET" && new URL(request.url()).pathname === editedPath,
        ),
        page.getByRole("button", { name: "保存修正" }).click(),
      ]);
      await page.getByRole("link", { name: /返回记录/u }).click();
      await page
        .locator(".record-list")
        .getByRole("link", { name: /翻页收支 00.*9\.89/u })
        .waitFor();
      await page
        .locator(".record-list")
        .getByRole("link", { name: /筛选时记下的收入/u })
        .click();
      const displayedRecord = page
        .locator(".record-detail .record-hero")
        .getByText("筛选时记下的收入", { exact: true })
        .first();
      await displayedRecord.waitFor();
      releaseEditedRead();
      // Navigation may abort this request before the delayed response arrives.
      await editedRead.response();
      await page.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
      );
      await displayedRecord.waitFor();
      assert.equal(await page.locator(".record-detail").getByText("翻页收支 00", { exact: true }).count(), 0);
    } finally {
      releaseEditedRead();
      await page.unroute(`**${editedPath}`);
    }
    await page.getByRole("link", { name: /返回记录/u }).click();
    assert.equal(await filter.inputValue(), "money");
    await page.getByRole("button", { name: "查找功能", exact: true }).click();
    const directory = page.getByRole("dialog", { name: "全部功能" });
    await directory.getByLabel("找功能").fill("筛选时记下的收入");
    await directory.getByRole("link", { name: /筛选时记下的收入/u }).click();
    await directory.waitFor({ state: "detached" });
    await page.getByRole("link", { name: /返回记录/u }).waitFor();
    await page.getByRole("link", { name: /返回记录/u }).click();
    let rejectFirstPage = true;
    await page.route("**/api/timeline?**", (route) => {
      if (!rejectFirstPage) return route.continue();
      return route.fulfill({ status: 503, json: { message: "合成首屏读取失败" } });
    });
    await page.reload();
    await page
      .locator(".record-browser")
      .getByRole("alert")
      .filter({ hasText: /HTTP 503/u })
      .waitFor();
    assert.equal(await page.getByText("当前筛选没有记录。", { exact: true }).count(), 0);
    rejectFirstPage = false;
    await page.getByRole("button", { name: "重试刷新", exact: true }).click();
    await page.locator(".record-browser .record-list li a").first().waitFor();
    assert.equal(await page.locator(".record-browser").getByRole("alert").count(), 0);
    await page.unroute("**/api/timeline?**");
    console.log(
      "PASS filtered paging refresh after create and correction, and feature search dismisses on selection",
    );
    await navigate("library", "browse");
    await page.getByRole("button", { name: "加载更多资料", exact: true }).waitFor();
    assert.equal(await page.locator(".library-list li").count(), 50);
    await page.getByLabel("全文搜索").fill("分页资料");
    await page.getByRole("button", { name: "搜索", exact: true }).click();
    await page.getByRole("button", { name: "加载更多资料", exact: true }).waitFor();
    await page.getByLabel("全文搜索").fill("未提交的搜索");
    let failNext = true;
    await page.route("**/api/library?**", async (route) => {
      if (new URL(route.request().url()).searchParams.has("cursor") && failNext) {
        failNext = false;
        await route.abort("failed");
      } else await route.continue();
    });
    await page.getByRole("button", { name: "加载更多资料", exact: true }).click();
    await page.locator(".library-panel .inline-error").waitFor();
    assert.equal(await page.locator(".library-list li").count(), 50);
    await page.getByRole("button", { name: "加载更多资料", exact: true }).click();
    await page.waitForFunction(() => document.querySelectorAll(".library-list li").length === 65);
    assert.equal(await page.getByRole("button", { name: "加载更多资料", exact: true }).count(), 0);
    await page.unroute("**/api/library?**");
    let slowRequested, releaseSlow;
    const slowStarted = new Promise((resolve) => (slowRequested = resolve)),
      slowGate = new Promise((resolve) => (releaseSlow = resolve));
    await page.route("**/api/library?**", async (route) => {
      if (new URL(route.request().url()).searchParams.get("q") === "分页资料 001") {
        const response = await route.fetch();
        slowRequested();
        await slowGate;
        await route.fulfill({ response }).catch(() => {});
      } else await route.continue();
    });
    await page.getByLabel("全文搜索").fill("分页资料 001");
    await page.getByRole("button", { name: "搜索", exact: true }).click();
    await slowStarted;
    await page.getByLabel("全文搜索").fill("分页资料 064");
    await page.getByRole("button", { name: "搜索", exact: true }).click();
    await page
      .locator(".library-list li")
      .getByRole("button", { name: /分页资料 064/ })
      .waitFor();
    releaseSlow();
    await page.unroute("**/api/library?**", { behavior: "wait" });
    assert.equal(await page.locator(".library-list li").count(), 1);
    assert.match(await page.locator(".library-list li").textContent(), /064/);
    await page.getByLabel("全文搜索").fill("分页资料");
    await page.getByRole("button", { name: "搜索", exact: true }).click();
    await page.getByRole("button", { name: "加载更多资料", exact: true }).waitFor();
    let detailRequested, releaseDetail;
    const detailStarted = new Promise((resolve) => (detailRequested = resolve)),
      detailGate = new Promise((resolve) => (releaseDetail = resolve));
    const slowId = library[64].actual_values.library_item_id;
    await page.route(`**/api/library/items/${slowId}`, async (route) => {
      const response = await route.fetch();
      detailRequested();
      await detailGate;
      await route.fulfill({ response }).catch(() => {});
    });
    await page
      .locator(".library-list")
      .getByRole("button", { name: /分页资料 064/ })
      .click();
    await detailStarted;
    await page
      .locator(".library-list")
      .getByRole("button", { name: /分页资料 063/ })
      .click();
    await page.locator(".library-reader h3").filter({ hasText: "分页资料 063" }).waitFor();
    releaseDetail();
    await page.unroute(`**/api/library/items/${slowId}`, { behavior: "wait" });
    assert.equal(await page.locator(".library-reader h3").textContent(), "分页资料 063");
    await screenshot("library-desktop");
    console.log("PASS 65-row paging, retry, submitted query binding, search and reader response races");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator(".library-reader").getByRole("button", { name: "关闭", exact: true }).click();
    await page
      .locator(".library-list")
      .getByRole("button", { name: /分页资料 063/ })
      .click();
    await page.waitForFunction(() => {
      const reader = document.querySelector(".library-reader h3")?.getBoundingClientRect();
      return reader && reader.top >= 0 && reader.bottom < innerHeight;
    });
    await screenshot("library-narrow");
    const pdf = await new AssetService(pool).store(
      ctx.subjectId,
      "application/pdf",
      Buffer.from("%PDF-1.4 local test fixture"),
    );
    const document = await run("library.capture", {
      title: "合成 PDF",
      item_type: "document",
      source: { kind: "receipt", captured_on: date, asset_version_id: pdf.asset_version_id },
    });
    const previewRequests = [];
    page.on("request", (request) => {
      if (new URL(request.url()).pathname.endsWith(`/${pdf.asset_version_id}/preview`))
        previewRequests.push(request);
    });
    await page.goto(`${origin}?tab=library&section=browse&item=${document.actual_values.library_item_id}`);
    await page.getByText("PDF 原件可下载查看。", { exact: true }).waitFor();
    const downloading = page.waitForEvent("download");
    await page.getByRole("button", { name: "下载原件", exact: true }).click();
    assert.equal((await downloading).suggestedFilename(), "合成 PDF.pdf");
    assert.deepEqual(previewRequests, []);
    for (const [tab, section, name] of [
      ["plan", "meals", "food"],
      ["record", "items", "items"],
      ["plan", "budget", "money"],
    ]) {
      await navigate(tab, section);
      if (name === "money") await page.getByLabel("查看月份").fill("2026-10");
      await page
        .locator(
          name === "food"
            ? ".attention-toolbar"
            : name === "items"
              ? ".owned-item-list"
              : '.money-planning [aria-label="所选月份预算"]',
        )
        .waitFor();
      await screenshot(`${name}-narrow`);
    }
    const rule = "FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=-1";
    await run("money.set_recurring_plan", {
      title: "季度订阅",
      amount: "69.00",
      currency: "CNY",
      cadence: "monthly",
      next_due_on: "2026-10-31",
      recurrence_rule: rule,
      local_time: "09:15",
      category: "学习",
    });
    await navigate("plan", "budget");
    await page.getByLabel("查看月份").fill("2026-10");
    const quarterly = page.locator(".money-planning li").filter({ hasText: "季度订阅" });
    await quarterly.getByText(/每 3 个月/).waitFor();
    await quarterly.getByRole("button", { name: "暂停" }).click();
    await quarterly.getByRole("button", { name: "恢复" }).click();
    await quarterly.getByRole("button", { name: "暂停" }).waitFor();
    await quarterly.getByRole("button", { name: "编辑" }).click();
    await page.getByLabel("事项名称", { exact: true }).fill("季付订阅");
    await page.getByRole("button", { name: "保存周期事项" }).click();
    await page.getByText("季付订阅", { exact: true }).waitFor();
    const editedPlan = (await queries.moneyPlanning(ctx, "2026-10")).recurring_plans.find(
      (p) => p.title === "季付订阅",
    );
    assert.equal(editedPlan.recurrence_rule, rule);
    assert.equal(editedPlan.local_time, "09:15:00");
    assert.equal(editedPlan.category, "学习");
    assert.equal(editedPlan.revision, 4);
    await page.getByText(/当前全部启用计划/).waitFor();
    console.log("PASS custom recurring rule, amount and schedule survive pause, resume and rename");

    for (const days of [30, 31])
      await run("money.save_service_card", {
        name: `到期测试${days}`,
        total_units: 5,
        started_on: offset(-1),
        expires_on: offset(days),
        time_zone: "Asia/Shanghai",
      });
    await navigate("plan", "cards");
    await page.getByLabel("状态筛选").selectOption("expiring");
    await page.getByText("到期测试30").waitFor();
    assert.equal(await page.getByText("到期测试31").count(), 0);
    await page.getByText(/剩 30 天到期/).waitFor();

    const reminder = await run("life.save_interval_event", { name: "合成滤芯", remind_after_days: 5 });
    const event_id = reminder.actual_values.event_id;
    await run("life.record_occurrence", { event_id, occurred_on: offset(-6), time_zone: "Asia/Shanghai" });
    await page.goto(`${origin}?tab=today`);
    const reminderList = page.getByRole("region", { name: "间隔提醒" });
    await reminderList.getByText(/已逾期 1 天/).waitFor();
    await reminderList.getByRole("button", { name: "今天做了" }).click();
    await reminderList.getByText(/已记录「合成滤芯」/).waitFor();
    assert.equal(
      (await queries.intervalEvents(ctx, { event_id, as_of: date })).events[0].next_due_on,
      offset(5),
    );
    for (const distance of [12, 12])
      await run("life.record_occurrence", {
        event_id,
        occurred_on: offset(-distance),
        time_zone: "Asia/Shanghai",
      });
    await page.goto(`${origin}?tab=record&section=timeline&interval_event=${event_id}`);
    await page.getByText(/累计 4 次 · 分布在 3 天/).waitFor();
    await page.getByRole("button", { name: "填入典型间隔 6 天" }).click();
    assert.equal(await page.getByLabel("上次完成后隔几天提醒（留空关闭）").inputValue(), "6");
    assert.equal(
      (await queries.intervalEvents(ctx, { event_id, as_of: date })).events[0].remind_after_days,
      5,
    );
    console.log("PASS historical interval summary, reminder prefill and home check-in");

    await navigate("record", "items");
    const moneyBeforeRepair = (await pool.query("select count(*)::int n from money_entries")).rows[0].n;
    const headphones = page.locator(".owned-item-list li").filter({ hasText: "合成耳机" });
    await headphones.getByRole("button", { name: "编辑" }).click();
    await page.getByLabel("开始使用", { exact: true }).fill(offset(-9));
    await page.getByLabel("单件净购入成本").fill("100");
    for (const i of ["063", "062"]) {
      await page.getByRole("button", { name: "添加关联资料" }).click();
      await page.getByLabel("资料用途").selectOption("repair");
      await page.getByRole("option", { name: new RegExp("分页资料 " + i) }).click();
    }
    await page.getByRole("button", { name: "保存物品" }).click();
    await headphones.getByText(/2 份资料/).waitFor();
    await headphones.getByRole("button", { name: "合成耳机", exact: true }).click();
    await headphones.getByRole("button", { name: "记录事件" }).click();
    await page.getByRole("combobox", { name: "事件", exact: true }).selectOption("repair");
    await page.getByRole("option", { name: /123\.45/ }).click();
    await page.getByLabel("说明", { exact: true }).fill("更换耳罩");
    await page.getByRole("button", { name: "保存事件" }).click();
    await page.getByText("日均持有成本 · 22.345 CNY/天", { exact: true }).waitFor();
    await page.getByText("维护与维修支出", { exact: true }).waitFor();
    await page.getByText("123.45 CNY", { exact: true }).waitFor();
    assert.equal(
      (await pool.query("select count(*)::int n from money_entries")).rows[0].n,
      moneyBeforeRepair,
    );
    const repaired = (await queries.ownedItems(ctx, { query: "合成耳机" })).items[0];
    assert.equal(repaired.documents.length, 2);
    const maintenance = await run("life.save_interval_event", { name: "定期换耳罩", remind_after_days: 90 });
    await run("life.record_occurrence", {
      event_id: maintenance.actual_values.event_id,
      time_zone: "Asia/Shanghai",
      source_kind: "owned_item_event",
      source_id: repaired.events[0].id,
    });
    await page.reload();
    const linkedMaintenance = page.getByRole("region", { name: "关联维护提醒" });
    await linkedMaintenance.getByText("定期换耳罩").waitFor();
    await linkedMaintenance.getByText(/还有 90 天/).waitFor();
    assert.equal(await linkedMaintenance.getByRole("button", { name: "今天做了" }).count(), 0);
    console.log(
      "PASS multiple repair documents, related reminder and original expense without double booking",
    );
    const timeZone = "Asia/Shanghai";
    const sourceDoc = await run("library.capture", {
      item_type: "document",
      title: "测试单据",
      text: "电子原件",
      tags: [],
    });
    await run("library.revise", {
      item_id: sourceDoc.actual_values.library_item_id,
      expected_revision: 1,
      title: "合成单据",
      category: "发票",
      document_date: date,
      tags: ["报销"],
      text: "电子原件",
      reason: "整理",
    });
    await navigate("library", "browse");
    await page.getByRole("button", { name: "发票", exact: true }).click();
    await page.getByLabel("资料日期从").fill(date);
    await page.getByLabel("资料日期至").fill(date);
    await page.getByLabel("精确标签").fill("报销");
    await page.getByRole("button", { name: "按标签筛选" }).click();
    await page.getByText("合成单据", { exact: true }).waitFor();
    assert.equal(await page.locator(".library-list li").count(), 1);

    const journey = await run("travel.create_trip", {
      title: "合成轨迹行程",
      starts_on: date,
      ends_on: date,
      time_zone: timeZone,
    });
    const tripId = journey.actual_values.trip_id;
    await run("travel.import_track", {
      trip_id: tripId,
      name: "离线轨迹",
      gpx: '<gpx><trk><trkseg><trkpt lat="0" lon="0"/><trkpt lat="0" lon="1"/></trkseg></trk></gpx>',
    });
    await pool.query("insert into trip_money_links(trip_id,money_entry_id,subject_id) values($1,$2,$3)", [
      tripId,
      expense.actual_values.money_entry_id,
      ctx.subjectId,
    ]);
    await page.goto(`${origin}?tab=plan&section=travel&trip=${tripId}`);
    await page.getByText(/离线轨迹 · 2 个点/).waitFor();
    await page.getByText("123.45 CNY", { exact: true }).first().waitFor();
    console.log("PASS library document filters, trip spending and GPX distance");

    const mealDish = await run("life.save_recipe", {
      title: "合成燕麦粥",
      servings: "1",
      state: "active",
      items: [{ name: "燕麦片", quantity: "100", unit: "g", estimate: false }],
    });
    await run("life.set_food_stock", { name: "燕麦片", quantity: "80", unit: "g", expires_on: date });
    await run("life.save_meal_plan", {
      title: "合成晚饭",
      starts_on: date,
      ends_on: date,
      time_zone: timeZone,
      state: "active",
      entries: [
        {
          plan_date: date,
          title: "合成燕麦粥",
          meal_type: "dinner",
          servings: "1",
          recipe_id: mealDish.actual_values.recipe_id,
          recipe_revision: 1,
        },
      ],
    });
    await run("life.record_purchase", {
      occurred_on: date,
      time_zone: timeZone,
      scene: "offline_purchase",
      merchant_name_raw: "合成商店",
      items: [{ raw_name: "燕麦片", quantity: "1", unit: "kg", line_amount: "20.00" }],
    });
    await navigate("plan", "meals");
    const kitchenDay = page.getByRole("region", { name: "今晚做什么" });
    const dailyOats = kitchenDay.locator("article").filter({ hasText: "合成燕麦粥" });
    await kitchenDay.getByText(/可估部分约 0.40 CNY/).waitFor();
    await dailyOats.locator("summary").click();
    await dailyOats.getByLabel(/燕麦片批次 1/).fill("35.5");
    await screenshot("cook-narrow");
    await dailyOats.getByRole("button", { name: "扣减所填用量" }).click();
    await dailyOats.getByRole("button", { name: "撤销本次扣减" }).waitFor();
    const dailyOatsLeft = async () =>
      (await pool.query("select quantity::text from food_stock_lots where name='燕麦片'")).rows[0].quantity;
    assert.equal(await dailyOatsLeft(), "44.500000");
    await dailyOats.getByRole("button", { name: "撤销本次扣减" }).click();
    await kitchenDay.getByText(/可估部分约 0.40 CNY/).waitFor();
    assert.equal(await dailyOatsLeft(), "80.000000");
    console.log("PASS daily kitchen gaps, estimate, batch deduction and undo");
    // Include a target outside the old monthly list and use a different local calendar day.
    const farZone =
      ["Pacific/Honolulu", "Pacific/Kiritimati"].find(
        (z) => new Intl.DateTimeFormat("en-CA", { timeZone: z }).format(new Date()) !== date,
      ) ?? "Pacific/Honolulu";
    const farDate = new Intl.DateTimeFormat("en-CA", { timeZone: farZone }).format(new Date());
    const stock = await run("money.set_use_cycle", {
      item_name: "合成洗衣液",
      usage_state: "pending",
      state: "active",
      time_zone: farZone,
      started_on: "2024-01-01",
      quantity_unit: "ml",
      initial_quantity: "100",
    });
    const supplyId = stock.actual_values.use_cycle_id;
    await pool.query(
      `insert into use_cycles(id,subject_id,item_name,started_on,state,usage_state)
      select 'daily_supply_'||n,$1,'合成包装'||n,'2025-01-01','active','pending' from generate_series(1,105)n`,
      [ctx.subjectId],
    );
    await page.goto(`${origin}?tab=plan&section=supplies&focus=${supplyId}`);
    const supplies = page.locator(".consumables-panel");
    await supplies.getByRole("button", { name: "今天开封启用" }).click();
    await supplies.getByRole("button", { name: "编辑规格" }).click();
    assert.equal(await supplies.getByLabel("实际启用日期").inputValue(), farDate);
    await supplies.getByLabel("补货阈值").fill("1");
    await supplies.getByLabel("启用补货提醒").check();
    await supplies.getByRole("button", { name: "保存消耗品" }).click();
    await supplies.getByText("消耗品已保存", { exact: true }).waitFor();
    await supplies.getByRole("button", { name: "记一次使用" }).click();
    await supplies.getByLabel("使用数量（毫升）").fill("99.5");
    await supplies.getByRole("button", { name: "记录使用", exact: true }).click();
    await supplies.getByText("剩余 < 1%", { exact: true }).waitFor();
    await supplies.getByRole("button", { name: "全部消耗品" }).click();
    await supplies.getByLabel("消耗品筛选").selectOption("replenish");
    await supplies.getByLabel("查找消耗品").fill("洗衣液");
    await supplies.getByText("剩余 < 1%", { exact: true }).waitFor();
    await screenshot("manual-supplies");
    const wd = new Date(date).getUTCDay() || 7;
    await run("health.set_plan", {
      kind: "workout",
      name: "下次拉伸",
      state: "active",
      schedule: { days: [(wd % 7) + 1] },
      detail: {},
    });
    await page.goto(origin);
    const train = page.locator(".training-home-card");
    await train.getByText(/下次计划 · 明天/).waitFor();
    const plan = await run("health.set_plan", {
      kind: "workout",
      name: "今日力量",
      state: "active",
      schedule: { days: [wd] },
      detail: {
        workout_menu: { ...homeWorkoutMenu, days: [{ weekday: wd, focus: "chest", secondary: [] }] },
      },
    });
    await run("health.set_plan", {
      kind: "workout",
      name: "今日慢跑",
      state: "active",
      schedule: { days: [wd] },
      detail: {},
    });
    await run("health.record_workout", {
      plan_id: plan.resources[0].id,
      occurred_on: date,
      time_zone: "Asia/Shanghai",
      session_type: "strength_training",
      duration_minutes: 20,
    });
    await page.reload();
    await train.getByText("今天安排 2 份计划").waitFor();
    await train.getByText("今日慢跑 · 待开始").waitFor();
    await train.getByText("今日力量 · 胸 · 已记录").waitFor();
    const attention = page.locator(".household-attention");
    await attention.getByText(/待补货/).waitFor();
    assert.ok((await attention.locator("a").count()) <= 2);
    await screenshot("attention-training");
    const { runSkill } = await import(`${root}/client/cli/src/skill.ts`);
    const config = join(output, `offline-${randomUUID()}.json`);
    await writeFile(config, JSON.stringify({ api: origin, token: `dev:${ctx.subjectId}` }), { mode: 0o600 });
    try {
      const stock = await runSkill(config, "call", "life.meal_planning", {
        stock_q: "牛奶",
        stock_state: "empty",
        limit: 1,
      });
      assert.deepEqual(
        stock.stock_lots?.map((lot) => lot.name),
        ["临期牛奶"],
      );
      assert.equal(stock.stock_attention?.items.length, 1);
      assert.equal(stock.stock_truncated, false);
      const belongings = await runSkill(config, "call", "life.owned_items", {
        id: repaired.id,
        on: date,
        time_zone: "Asia/Shanghai",
      });
      assert.equal(belongings.items[0].holding_cost.totals[0].daily, "22.345");
      const purchased = await runSkill(config, "call", "money.spending_intents", {
        q: "合成键盘",
        scope: "undated",
        state: "purchased",
      });
      assert.equal(purchased.total, 1);
      const low = await runSkill(config, "call", "money.use_cycles", {
        q: "洗衣液",
        balance_status: "replenish",
        limit: 1,
      });
      assert.equal(low.items?.[0]?.id, supplyId, JSON.stringify(low));
      const home = await runSkill(config, "call", "life.daily_attention", {
        section: "training",
        time_zone: "Asia/Shanghai",
      });
      assert.equal(home.training?.plans.length, 2, JSON.stringify(home));
      assert.equal(home.supplies, undefined);
    } finally {
      await unlink(config);
    }
    console.log("PASS local skill queries for filtered stock, supplies and daily training");
    console.log("PASS cross-zone supplies, manual threshold, focused record, home attention and training");
    const itinerary = renderOfflineItinerary(
      {
        trip: {
          title: "合成离线旅行",
          starts_on: "2026-10-22",
          ends_on: "2026-10-23",
          time_zone: "Asia/Shanghai",
        },
        day_plans: [],
        segments: [
          {
            origin: "出发点",
            destination: "目的地",
            mode: "rail",
            starts_at: "2026-10-21T08:00:00Z",
            ends_at: "2026-10-21T10:00:00Z",
          },
        ],
        reservations: [
          {
            title: "两晚住宿",
            reservation_type: "hotel",
            state: "confirmed",
            starts_at: "2026-10-21T06:00:00Z",
            ends_at: "2026-10-23T04:00:00Z",
            origin: null,
            destination: null,
            confirmation_code: "EXAMPLE",
          },
        ],
        visits: [],
      },
      {
        id: "list_export",
        trip_id: "trip_export",
        revision: 1,
        items: [{ id: "check_export", title: "证件", state: "packed", note: null }],
      },
    );
    await writeFile(`${output}/travel-offline.html`, itinerary);
    await page.setContent(itinerary);
    await context.setOffline(true);
    await page.getByText("☑ 证件（已备好）", { exact: true }).waitFor();
    await screenshot("travel-narrow");
    await page.setViewportSize({ width: 1440, height: 1000 });
    await screenshot("travel-desktop");
    console.log("PASS standalone itinerary stays readable without network");
    assert.deepEqual(errors, []);
    assert.deepEqual(external, []);
    await writeFile(
      `${output}/result.json`,
      JSON.stringify(
        {
          passed: true,
          cases: [
            "manual supplies and home attention",
            "multiple training plans and rest preview",
            "library tags and dates",
            "travel spending and GPX",
            "kitchen day estimates, stock take and undo",
            "custom plan pause/resume/edit",
            "card expiry search",
            "home check-in",
            "repair documents, costs and reminder",
            "expiry and stock correction",
            "canteen quick-entry serving and manual weight",
            "backdated canteen and recipe meals in the selected diary",
            "multi-food catalog meal and partial serving",
            "item deadline and location filters",
            "gross budget and revision",
            "occurrence evidence preservation",
            "unknown recurring amount",
            "plan panel routes",
            "overdue bill opens its original month",
            "payment method capture and correction",
            "week navigation and template meal",
            "meal intake correction and void",
            "server timeline filter and back navigation",
            "65-row pagination and retry",
            "query binding and search race",
            "reader response race and automatic reading position",
            "desktop and 390px layouts",
            "standalone offline itinerary",
          ],
          pageErrors: errors,
          externalRequests: external,
        },
        null,
        2,
      ),
    );
    console.log(`Browser artifacts: ${output}`);
  } catch (error) {
    if (debugPage) {
      await debugPage.screenshot({ path: `${output}/failure.png`, fullPage: true }).catch(() => {});
      await writeFile(`${output}/failure.html`, await debugPage.content()).catch(() => {});
      console.log(`Failure artifacts: ${output}`);
    }
    throw error;
  } finally {
    await web?.close();
    await unitOfWork.close();
  }
});
