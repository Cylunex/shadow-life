import assert from "node:assert/strict";
import { testReviewAndCompare } from "./fixtures/review-and-compare.mjs";
import { testRecallAndPlanning } from "./fixtures/recall-and-planning.mjs";
import { startOfflineWeb } from "./offline-web.mjs";
import { randomUUID } from "node:crypto";
import { withOfflinePostgres } from "./offline-postgres.mjs";
import {
  PostgresUnitOfWork,
  migrate,
  materializeRecurringOccurrences,
} from "../server/database/src/index.ts";
import {
  CommandExecutor,
  QueryService,
  sha256Fingerprinter,
  systemClock,
  uuidIds,
} from "../server/kernel/src/index.ts";
import { capabilityRegistry, dietDiaryStatements, dietDiaryKey } from "../shared/contracts/src/index.ts";
import { createApp } from "../server/api/src/app.ts";
await withOfflinePostgres(async (url) => {
  const unitOfWork = new PostgresUnitOfWork({ connectionString: url }),
    pool = unitOfWork.pool;
  let web;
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
      clientId: "client_survey_fixture",
      traceId: "trace_survey_fixture",
      effects: new Set(Object.values(capabilityRegistry).flatMap((value) => value.possibleEffects)),
    };
    const run = async (capability, input) => {
      const r = await executor.execute(ctx, {
        protocol: "shadow.command",
        capability,
        command_id: "cmd_" + randomUUID(),
        input,
      });
      if (!r.actual_values) throw Error(capability + " " + JSON.stringify(r).slice(0, 450));
      return r;
    };
    const date = "2026-12-12",
      time_zone = "Asia/Shanghai",
      fact = { occurred_on: date, time_zone };
    await run("money.set_recurring_plan", {
      title: "合成月费",
      amount: "9.99",
      currency: "CNY",
      cadence: "monthly",
      next_due_on: "2026-11-30",
      time_zone,
    });
    await materializeRecurringOccurrences(pool, "2026-11-30");
    const occ = (await queries.moneyPlanning(ctx, "2026-11")).occurrences[0];
    await run("money.set_occurrence_state", {
      occurrence_id: occ.id,
      expected_revision: occ.revision,
      state: "snoozed",
      effective_due_on: "2026-12-15",
      snoozed_until: "2026-12-15T01:00:00Z",
    });
    const expense = await run("money.record_entry", {
      entry_type: "expense",
      amount: "100.00",
      currency: "CNY",
      ...fact,
    });
    await run("money.record_refund", {
      original_entry_id: expense.actual_values.money_entry_id,
      amount: "20.00",
      currency: "CNY",
      ...fact,
    });
    await run("money.record_entry", { entry_type: "income", amount: "500.00", currency: "CNY", ...fact });
    const money = (await queries.lifeToday(ctx, { date, time_zone })).domains.money;
    assert.equal(money.due_count, 0);
    assert.equal(Number(money.totals[0].net_spending), 80);
    await run("life.record_meal", {
      ...fact,
      meal_type: "lunch",
      note: "合成午餐",
      items: [
        {
          name: "合成燕麦",
          quantity: "40",
          unit: "g",
          energy_kcal: "150",
          consumed_fraction: "0.5",
          estimate: true,
          evidence_note: "合成份量估算",
        },
      ],
    });
    await run("life.record_meal", {
      ...fact,
      meal_type: "dinner",
      note: "合成晚餐",
      items: [{ name: "冬瓜" }],
    });
    await run("agent.set_intention", {
      scope: "health",
      kind: "preference",
      category: "dietary",
      key: dietDiaryKey(date, time_zone),
      assertion: "explicit",
      statement: dietDiaryStatements.complete,
      valid_from: date,
      valid_to_exclusive: "2026-12-13",
    });
    const check = await queries.dailyRecordCheck(ctx, { date, time_zone });
    const diet = await queries.dietReview(ctx, { to: date, days: 1, time_zone });
    assert.equal(diet.diary[0].state, "complete");
    assert.equal(check.meals.diary_state, "complete");
    assert.equal(check.meals.count, 2);
    assert.ok(!check.actionable_messages.some((message) => message.includes("最低记录期望")));
    await run("travel.record_visit", { ...fact, place_name: "合成独立到访" });
    const tl = await queries.lifeTimeline(ctx, { view: "events" });
    const event = await run("life.save_interval_event", { name: "合成换滤芯", remind_after_days: 10 });
    await run("life.record_occurrence", {
      event_id: event.actual_values.event_id,
      time_zone,
      occurred_on: "2026-12-02",
    });
    for (const month of ["09", "10", "11", "12"]) {
      await run("money.record_entry", {
        entry_type: "expense",
        payment_method: "alipay",
        counterparty: "合成月刊",
        amount: month < "11" ? "4.00" : "6.00",
        currency: "CNY",
        occurred_on: "2026-" + month + "-04",
        time_zone,
      });
    }
    const suggestions = await queries.recurringSuggestions(ctx, { period: "2026-12" });
    assert.equal(suggestions.items.length, 1);
    assert.equal(suggestions.items[0].previous_amount, "4.00");
    assert.equal(suggestions.items[0].next_due_on, "2027-01-04");
    await run("money.set_budget", { period: "2026-12", category: null, amount: "100.00", currency: "CNY" });
    await run("money.set_budget", {
      period: "2026-12",
      category: "合成测试",
      amount: "200.00",
      currency: "CNY",
    });
    const project = await run("life.save_project", {
      title: "合成行前准备",
      goal: "核对行李",
      state: "active",
      links: [],
      milestones: [],
    });
    for (const [title, due_on, extra] of [
      ["合成取票", date, { scheduled_at: "2026-12-12T09:30:00Z", scheduled_time_zone: time_zone }],
      ["合成整理", "2026-12-13", {}],
      ["合成欠办", "2026-12-11", {}],
      ["合成已办", date, { state: "completed" }],
    ])
      await run("life.save_action_item", {
        project_id: project.actual_values.project_id,
        title,
        due_on,
        state: "open",
        ...extra,
      });
    const app = createApp({ unitOfWork, executor, queries, developmentAuth: true });
    web = await startOfflineWeb(app);
    const { browser, origin } = web;
    const context = await browser.newContext({
        viewport: { width: 1440, height: 960 },
        timezoneId: time_zone,
      }),
      page = await context.newPage();
    const errors = [];
    page.setDefaultTimeout(12000);
    page.on("pageerror", (e) => errors.push(e.message));
    await page.clock.setFixedTime(new Date("2026-12-12T07:00:00Z"));
    await context.route("**/*", (r) => (r.request().url().startsWith(origin) ? r.continue() : r.abort()));
    const weekResponse = await context.request.get(origin + "api/health/week?to=" + date, {
      headers: { authorization: "Bearer dev:subject_example" },
    });
    assert.equal(weekResponse.status(), 200);
    assert.deepEqual(await weekResponse.json(), { to: date, days: [] });
    await page.goto(origin);
    await page.getByRole("link", { name: /合成换滤芯/ }).waitFor();
    const agenda = page.locator(".upcoming-agenda");
    await agenda.locator("summary").click();
    await agenda.getByRole("link", { name: "合成取票" }).waitFor();
    await agenda.getByText("17:30", { exact: true }).waitFor();
    await agenda.getByText("未定时间", { exact: true }).waitFor();
    assert.equal(await agenda.getByText("合成已办").count(), 0);
    await agenda.getByRole("button", { name: "明天 2026-12-13" }).click();
    await agenda.getByRole("link", { name: "合成整理" }).waitFor();
    assert.equal(await agenda.getByText("合成取票").count(), 0);
    await agenda.getByRole("button", { name: "今天 2026-12-12" }).click();
    await agenda.getByRole("link", { name: "合成取票" }).waitFor();
    assert.equal(await agenda.getByText("合成整理").count(), 0);
    await agenda.getByText("看过去 7 天").click();
    await agenda.getByRole("link", { name: "合成欠办" }).waitFor();
    await agenda.getByText("看未来 7 天").click();
    await agenda.getByRole("link", { name: "合成月费" }).click();
    await page.waitForURL(
      (url) => url.searchParams.get("period") === "2026-11" && url.searchParams.get("focus") === occ.id,
    );
    await page
      .locator(".occurrence-list")
      .getByText(/调整至 2026-12-15/)
      .waitFor();
    await page.getByRole("button", { name: "查看本月全部期次" }).click();
    await page.getByLabel("筛选期次").selectOption("closed");
    await page.getByText("已加载的期次中没有符合条件的记录。").waitFor();
    await page.getByLabel("筛选期次").selectOption("open");
    await page
      .locator(".occurrence-list")
      .getByText(/调整至 2026-12-15/)
      .waitFor();
    await page.goto(origin);
    await page.getByRole("link", { name: /合成换滤芯/ }).waitFor();
    const cards = await page.locator(".key-summaries").innerText();
    for (const token of ["净支出", "80", "支出", "100", "退款", "20", "收入", "500"])
      assert.ok(cards.includes(token), cards);
    await page.locator(".key-summaries").getByText("今日净支出", { exact: true }).click();
    await page.waitForURL(
      (url) => url.searchParams.get("money_on") === date && url.searchParams.get("money_currency") === "CNY",
    );
    await page.goBack();
    await page.getByRole("link", { name: /合成换滤芯/ }).click();
    await page.getByText(/下次提醒 2026-12-12/).waitFor();
    await page.getByText("今天做了", { exact: true }).click();
    await page.getByText(/下次提醒 2026-12-22/).waitFor();
    await page.goto(origin + "?tab=plan&section=budget&period=2026-12");
    await page.locator(".budget-balance").getByText("超出 6.00 CNY · 已用 106%").waitFor();
    await page.getByText("含今天还剩 20 天 · 日均可用 10 CNY").waitFor();
    await page
      .locator(".plan-card")
      .filter({ hasText: "总预算" })
      .getByRole("link", { name: "查看支出明细" })
      .click();
    await page.waitForURL(
      (url) =>
        url.searchParams.get("period") === "2026-12" &&
        url.searchParams.get("entry_type") === "expense" &&
        url.searchParams.get("money_currency") === "CNY",
    );
    await page.locator(".money-records li").nth(1).waitFor();
    assert.equal(await page.locator(".money-records li").count(), 2);
    await page.goto(origin + "?tab=plan&section=budget&period=2026-12");
    await page.getByText("从账单找周期费用").click();
    await page.getByText("填入周期事项").click();
    assert.equal(await page.getByLabel("事项名称").first().inputValue(), "合成月刊");
    assert.equal(await page.getByLabel("下次日期").first().inputValue(), "2027-01-04");
    assert.equal((await queries.recurringSuggestions(ctx, { period: "2026-12" })).items.length, 1);
    await page.getByRole("button", { name: "保存周期事项" }).click();
    await page.getByText("合成月刊", { exact: true }).first().waitFor();
    const savedPlan = (await queries.moneyPlanning(ctx, "2027-01")).recurring_plans.find(
      (p) => p.title === "合成月刊",
    );
    assert.equal(savedPlan.recurrence_rule, "FREQ=MONTHLY;BYMONTHDAY=4");
    assert.equal((await queries.recurringSuggestions(ctx, { period: "2026-12" })).items.length, 0);
    assert.equal((await queries.lifeToday(ctx, { date, time_zone })).domains.money.entries, 3);
    const foreign = await browser.newPage({ timezoneId: "America/Los_Angeles" });
    await foreign.route("**/*", (r) => (r.request().url().startsWith(origin) ? r.continue() : r.abort()));
    await foreign.goto(origin + "?tab=record&section=timeline");
    const text = await foreign.locator("a").filter({ hasText: "合成午餐" }).first().innerText();
    assert.ok(text.includes(date) && !text.includes("00:00"), text);
    await foreign.close();
    await page.goto(origin + "?tab=record&section=timeline");
    await page.getByText("合成独立到访", { exact: false }).first().click();
    await page.getByRole("heading", { name: "到访 · 合成独立到访" }).waitFor();
    const meal = tl.items.find((r) => r.title === "合成午餐") ?? tl.items.find((r) => r.kind === "meal");
    await page.goto(origin + "?tab=record&section=timeline&domain=meals&kind=meal&id=" + meal.id);
    await page.getByText("按这餐的食物创建模板").click();
    await page.getByLabel("模板名称").fill("测试午餐");
    await page.getByRole("button", { name: "保存餐食模板", exact: true }).click();
    await page.getByText(/已保存模板/).waitFor();
    const food = (await queries.mealTemplates(ctx, {})).items[0].items[0];
    assert.equal(Number(food.energy_kcal), 150);
    assert.equal(Number(food.consumed_fraction), 0.5);
    assert.equal(food.unit, "g");
    assert.equal(food.evidence_note, "合成份量估算");
    await page.getByText("再吃一次").click();
    await page.getByLabel(/合成燕麦 实吃比例/).fill("75");
    await page.getByText("记录本次餐食").click();
    await page.getByText(/已记录，查看/).waitFor();
    const repeat = (await queries.listMeals(ctx, { occurred_on: date, limit: 20 })).items.find(
      (m) => Number(m.items[0]?.consumed_fraction) === 0.75,
    );
    assert.equal(Number(repeat.items[0].energy_kcal), 150);
    assert.deepEqual(repeat.payments, []);
    assert.equal((await queries.dailyRecordCheck(ctx, { date, time_zone })).meals.diary_state, "recheck");
    await page.route("**/api/today?*", (route) => route.fulfill({ status: 503, json: { message: "mock" } }));
    await page.goto(origin);
    await page.getByText("暂时无法核对今天的事项").waitFor();
    await page.unroute("**/api/today?*");
    await page.getByRole("button", { name: "重新读取", exact: true }).first().click();
    await page
      .getByText(/支出 .*退款 .*收入/)
      .first()
      .waitFor();
    for (let i = 1; i <= 25; i++)
      await run("library.capture", {
        title: "合成收据样本" + i,
        item_type: "note",
        text: "票据测试",
        tags: [],
      });
    const q = "合成收据样本";
    await page.getByRole("button", { name: "查找功能" }).click();
    await page.getByRole("searchbox").fill(q);
    const results = page.locator("section[aria-label=相关生活记录]");
    await results.locator("a").first().waitFor();
    assert.equal(await results.locator("a").count(), 10);
    await results.getByText("加载更多记录").click();
    await results.locator("a").nth(19).waitFor();
    await results.getByText("加载更多记录").click();
    await results.locator("a").nth(24).waitFor();
    await results.locator("a").last().click();
    await page.waitForURL(/domain=library/);
    await page.getByRole("button", { name: /返回搜索结果/ }).click();
    await results.locator("a").nth(24).waitFor();
    await page.waitForFunction(
      () => document.querySelector(".search-hit:last-of-type") === document.activeElement,
    );
    await page.getByText("筛选记录", { exact: true }).click();
    await page.getByLabel("记录领域").selectOption("library");
    await page.getByText("在本机保存筛选（含关键词）").click();
    await page.getByText("移除筛选").waitFor();
    await page.getByText("清空筛选").click();
    assert.equal(await page.getByLabel("记录领域").inputValue(), "");
    assert.equal(await page.getByRole("searchbox").inputValue(), q);
    await page.getByRole("button", { name: /资料 · 合成收据样本/ }).click();
    await results.locator("a").first().waitFor();
    assert.equal(await page.getByRole("searchbox").inputValue(), q);
    for (let i = 1; i <= 21; i++)
      await run("money.set_recurring_plan", {
        title: "测试月费" + i,
        amount: "1.00",
        currency: "CNY",
        cadence: "monthly",
        next_due_on: date,
        time_zone,
      });
    await materializeRecurringOccurrences(pool, date);
    const first = (await queries.lifeToday(ctx, { date, time_zone })).domains.money;
    assert.equal(first.due_count, 21);
    assert.equal(first.due_items.length, 20);
    const second = (await queries.lifeToday(ctx, { date, time_zone, due_offset: 20 })).domains.money;
    assert.equal(second.due_items.length, 1);
    assert.equal(new Set([...first.due_items, ...second.due_items].map((row) => row.id)).size, 21);
    await page.goto(origin);
    await page.getByText("全部到期账单 · 21 项").click();
    await page.getByText("加载更多到期账单").click();
    await page.locator(".today-lead .action-list li").nth(20).waitFor();
    await agenda.locator("summary").click();
    await agenda.getByText("加载更多安排").click();
    await agenda.getByRole("link", { name: "合成月费", exact: true }).waitFor();
    assert.equal(await agenda.locator(".agenda-entry").count(), 24);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(origin + "?tab=record&section=food&day=" + date);
    const morningRead = page.waitForResponse((r) => r.url().includes("/api/health/morning-window"));
    await page.getByText(/七天对照/).click();
    assert.equal((await morningRead).status(), 200);
    const week = page.getByRole("region", { name: "每日记录对照" });
    await week.locator("tbody tr").nth(6).waitFor();
    assert.equal(await week.locator("tbody tr").count(), 7);
    await week.getByText("12-11", { exact: true }).click();
    assert.equal(await week.getByText("12-11", { exact: true }).getAttribute("aria-pressed"), "true");
    assert.ok(await week.evaluate((el) => el.getBoundingClientRect().right <= window.innerWidth));
    await testPlanningLists({ page, origin, pool, run, ctx, date });
    await testRecallAndPlanning({ page, origin, pool, run, ctx, date, time_zone });
    await testReviewAndCompare({ page, origin, pool, run, ctx, date, time_zone });
    assert.deepEqual(errors, []);
    console.log("Daily accuracy browser regression passed.");
  } finally {
    await web?.close();
    await unitOfWork.close();
  }
});

async function testPlanningLists({ page, origin, pool, run, ctx, date }) {
  // The return filter uses server today, independent of the historical meal plan below.
  const returnBy = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai" }).format(
    Date.now() + 2 * 86400000,
  );
  const item = await run("life.save_owned_item", {
    name: "合成扫描仪",
    ownership_state: "owned",
    location_path: ["书房", "顶柜"],
    return_by: returnBy,
    documents: [],
  });
  const itemId = item.resources.find((r) => r.type === "owned_item").id;
  await pool.query(
    `insert into owned_items(id,subject_id,name,ownership_state)
    select 'owned_fixture_'||n,$1,'其他物品'||n,'owned' from generate_series(1,100) n`,
    [ctx.subjectId],
  );
  await page.goto(origin + "?tab=record&section=items&item=" + itemId);
  const items = page.locator(".owned-items");
  await items.locator(".record-detail h3").filter({ hasText: "合成扫描仪" }).waitFor();
  assert.equal(await items.locator(".owned-item-list li").count(), 100);
  await items.getByRole("button", { name: "加载更多物品" }).click();
  await items.locator(".owned-item-list li").nth(100).waitFor();
  assert.equal(await items.locator(".owned-item-list li").count(), 101);
  await page.getByLabel("售后期限").selectOption("return");
  await items.getByRole("button", { name: "合成扫描仪", exact: true }).waitFor();
  assert.equal(await items.locator(".owned-item-list li").count(), 1);
  await page.getByLabel("搜索全部物品").fill("顶柜");
  await items.getByRole("button", { name: "合成扫描仪", exact: true }).waitFor();
  await page.getByLabel("搜索全部物品").fill("别处");
  await items.getByText("没有符合条件的物品。").waitFor();
  await items.locator(".record-detail h3").filter({ hasText: "合成扫描仪" }).waitFor();

  await pool.query(
    `insert into food_stock_lots(id,subject_id,name,quantity,unit,expires_on)
    select 'food_fixture_'||n,$1,'合成食材'||n,1,'份',$2::date+n from generate_series(1,101) n`,
    [ctx.subjectId, date],
  );
  const plan = await run("life.save_meal_plan", {
    title: "分页库存核对",
    starts_on: date,
    ends_on: date,
    time_zone: "Asia/Shanghai",
    entries: [{ title: "采购计划", plan_date: date, meal_type: "dinner", servings: "1" }],
  });
  const base = {
    meal_plan_id: plan.actual_values.meal_plan_id,
    expected_meal_plan_revision: 1,
    extras: [{ name: "合成食材101", quantity: "2", unit: "份" }],
  };
  await run("life.build_shopping_list", { ...base, title: "按需求采购" });
  await run("life.build_shopping_list", { ...base, title: "按缺口采购", shortfall_on: date });
  await page.goto(origin + "?tab=plan&section=meals");
  const total = page.locator(".shopping-card").filter({ hasText: "按需求采购" });
  const short = page.locator(".shopping-card").filter({ hasText: "按缺口采购" });
  await total.getByText(/可用 1 份 · 缺口 1 份/).waitFor();
  await short.getByText(/已按 2026-12-12 扣除库存/).waitFor();
  await page.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true }),
  );
  await total.getByRole("button", { name: /复制采购缺口/ }).click();
  assert.match(await total.getByLabel("请手动复制").inputValue(), /^合成食材101 · 1(?:\.0+)? 份$/);
  await page.getByRole("button", { name: "继续加载库存" }).waitFor();
  const searchStock = page.getByLabel("搜索全部食品库存");
  await searchStock.fill("合成食材1");
  const lookup = page.waitForRequest(
    (request) => new URL(request.url()).searchParams.get("stock_q") === "合成食材101",
  );
  await searchStock.fill("合成食材101");
  await lookup;
  await page.locator(".stock-attention-list").getByText("合成食材101 · 1 份").waitFor();
  assert.equal(await page.locator(".stock-attention-list li").count(), 1);
  assert.equal(await page.getByRole("button", { name: "继续加载库存" }).count(), 0);
  await searchStock.fill("");
  await page.getByRole("button", { name: "继续加载库存" }).click();
  await page.locator(".stock-attention-list").getByText("合成食材101 · 1 份").waitFor();
  assert.doesNotMatch(await short.innerText(), /已有库存足够|缺口 0/);
  assert.match(await total.innerText(), /可用 1 份 · 缺口 1 份/);

  const extras = page.locator(".extra-items");
  await extras.getByLabel("名称").fill("合成食材101");
  await extras.getByLabel("数量").fill("2");
  await extras.getByLabel("单位").fill("份");
  await page
    .locator(".plan-card")
    .filter({ hasText: "分页库存核对" })
    .getByRole("button", { name: /只买缺项/ })
    .click();
  const generated = page.locator(".shopping-card").filter({ hasText: "分页库存核对缺项" });
  await generated.getByText(/已按 2026-12-12 扣除库存/).waitFor();
  assert.match(await generated.innerText(), /合成食材101 · 1(?:\.0+)? 份/);
  await generated.getByRole("button", { name: "直接标记买到" }).click();
  await generated.getByText(/已买到 · 1 项/).click();
  await generated.getByRole("button", { name: "记录实际入库" }).click();
  assert.equal(Number(await generated.getByLabel("实际入库数量").inputValue()), 1);
  await generated.getByRole("button", { name: "取消", exact: true }).click();
  await total.getByRole("button", { name: "直接标记买到" }).click();
  await total.getByText(/已买到 · 1 项/).click();
  await total.getByRole("button", { name: "记录实际入库" }).click();
  assert.equal(await total.getByLabel("实际入库数量").inputValue(), "");
  await total.getByRole("button", { name: "取消", exact: true }).click();
  assert.equal(
    (await pool.query("select count(*)::int n from food_stock_lots where shopping_item_id is not null"))
      .rows[0].n,
    0,
  );

  const note = await run("library.capture", {
    title: "合成游记",
    item_type: "note",
    text: "沿途见闻 [a] 沿途笔记 [A]",
    tags: [],
  });
  await run("library.set_reading_state", {
    item_id: note.actual_values.library_item_id,
    item_revision: 1,
    locator: {},
    progress: 0.42,
    state: "active",
  });
  await page.goto(origin + "?tab=library&section=browse");
  const library = page.locator(".library-list");
  await library.getByLabel("阅读状态").selectOption("active");
  await library.getByLabel("资料类型").selectOption("note");
  await library.getByText(/在读 42%/).waitFor();
  await library.getByRole("button", { name: /合成游记/ }).click();
  const slider = page.locator(".library-reader").getByRole("slider");
  const find = page.getByRole("searchbox", { name: "查找当前正文" });
  await find.fill("[a]");
  await page.locator(".reader-body mark").getByText("[a]", { exact: true }).waitFor();
  await page.getByRole("button", { name: "下一处", exact: true }).click();
  await page.locator(".reader-body mark").getByText("[A]", { exact: true }).waitFor();
  await find.press("Escape");
  assert.equal(await page.locator(".reader-body mark").count(), 0);
  assert.equal(await slider.inputValue(), "0.42");
  await page
    .locator(".library-reader")
    .getByText(/还需约 1 分钟/)
    .waitFor();
  await slider.press("End");
  await page
    .locator(".library-reader")
    .getByText(/未保存/)
    .waitFor();
  await page.getByRole("button", { name: "保存阅读位置" }).click();
  await library.getByText("没有匹配资料。").waitFor();
  await library.getByLabel("阅读状态").selectOption("completed");
  await library
    .locator("li")
    .getByText(/已读完/)
    .waitFor();
  await page.getByRole("button", { name: "重设为在读 0%" }).click();
  await library.getByText("没有匹配资料。").waitFor();
  assert.equal(await slider.inputValue(), "0");
  await page.getByRole("button", { name: "标记已读完" }).click();
  await library
    .locator("li")
    .getByText(/已读完/)
    .waitFor();
  assert.equal(await slider.inputValue(), "1");
  const item_id = note.actual_values.library_item_id;
  await run("library.revise", {
    item_id,
    expected_revision: 1,
    title: "合成游记",
    text: "新版正文",
    tags: [],
    reason: "多端进度回归",
  });
  await run("library.set_reading_state", {
    item_id,
    item_revision: 2,
    locator: {},
    progress: 0.7,
    state: "active",
  });
  await page.getByRole("button", { name: "重设为在读 0%" }).click();
  await page.locator(".library-reader").getByRole("alert").waitFor();
  assert.equal(await slider.inputValue(), "1");
  await page.getByRole("button", { name: "重新读取资料" }).click();
  await page.locator(".library-reader").getByText("新版正文").waitFor();
  assert.equal(await slider.inputValue(), "0.7");
  assert.ok(await library.evaluate((el) => el.getBoundingClientRect().right <= window.innerWidth));
}
