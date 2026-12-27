import assert from "node:assert/strict";
import { startOfflineWeb } from "./offline-web.mjs";
import { mkdtemp, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { withOfflinePostgres } from "./offline-postgres.mjs";
import { PostgresUnitOfWork, migrate, processPendingHealth } from "../server/database/src/index.ts";
import {
  CommandExecutor,
  QueryService,
  sha256Fingerprinter,
  systemClock,
  uuidIds,
} from "../server/kernel/src/index.ts";
import { createApp } from "../server/api/src/app.ts";
import { capabilityRegistry } from "../shared/contracts/src/index.ts";
const output = await mkdtemp(join(tmpdir(), "life-consumption-web-"));
await withOfflinePostgres(async (url) => {
  const unitOfWork = new PostgresUnitOfWork({ connectionString: url }),
    pool = unitOfWork.pool;
  let web, page;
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
    const context = {
      actorId: "subject_example",
      subjectId: "subject_example",
      clientId: "browser_fixture",
      traceId: "consumption_fixture",
      effects: new Set(Object.values(capabilityRegistry).flatMap((c) => c.possibleEffects)),
    };
    const run = (capability, input) =>
      executor.execute(context, {
        protocol: "shadow.command",
        command_id: `cmd_${randomUUID()}`,
        capability,
        input,
      });
    const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai" }).format(new Date()),
      fact = { occurred_on: date, time_zone: "Asia/Shanghai" };
    const paid = await run("money.record_entry", {
      ...fact,
      entry_type: "expense",
      amount: "25.00",
      currency: "CNY",
      counterparty: "合成午餐店",
      source: { kind: "text", captured_on: date, original_text: "合成邮件：午餐实付25元" },
    });
    await run("life.record_purchase", {
      ...fact,
      scene: "offline_purchase",
      merchant_name_raw: "合成食材店",
      items: [{ raw_name: "水果", quantity: "1", unit: "袋", line_amount: "12.00" }],
    });
    const meal = await run("life.record_meal", {
      ...fact,
      meal_type: "lunch",
      items: [
        { name: "合成米饭", energy_kcal: "420", consumed_fraction: "0.5", estimate: false },
        { name: "合成青菜", estimate: false },
      ],
    });
    const yesterday = new Date(date + "T12:00:00Z");
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    const previousDay = yesterday.toISOString().slice(0, 10);
    await run("health.record_measurement", { ...fact, metric: "weight", value: "68.4", unit: "kg" });
    const time = (day, hour, minute) => new Date(`${day}T${hour}:${minute}:00+08:00`).toISOString();
    const start = time(previousDay, "23", "45"),
      midnight = time(date, "00", "00"),
      end = time(date, "00", "30");
    const ingest = (type, id, payload) =>
      run("health.ingest_raw", {
        source_type: "samsung",
        source_instance_key: "synthetic-watch",
        source_fingerprint: "fixture-permissions",
        record_type: type,
        client_record_id: id,
        payload,
        record_version: 3,
        sync_epoch: 1,
        change_kind: "upsert",
        parse_version: "samsung-data-4",
      });
    await ingest("sleep", "samsung-sleep-browser", {
      wake_date: date,
      time_zone: "Asia/Shanghai",
      started_at: start,
      ended_at: end,
      total_minutes: 45,
      light_minutes: 15,
      deep_minutes: 30,
      rem_minutes: 0,
    });
    await ingest("archive", "samsung-archive-sleep-browser", {
      samsung_data_type: "sleep",
      uid: "browser",
      fields: {
        sleep_score: 80,
        sessions: [
          {
            start_time: start,
            end_time: end,
            stages: [
              { start_time: start, end_time: midnight, stage: "LIGHT" },
              { start_time: midnight, end_time: end, stage: "DEEP" },
            ],
          },
        ],
      },
    });
    const walkedAt = time(date, "07", "30"),
      finished = time(date, "08", "00");
    await ingest("workout", "samsung-exercise-browser", {
      ...fact,
      session_type: "walking",
      started_at: walkedAt,
      duration_minutes: 30,
    });
    await ingest("archive", "samsung-archive-exercise-browser", {
      samsung_data_type: "exercise",
      uid: "browser",
      fields: {
        sessions: [
          {
            start_time: walkedAt,
            end_time: finished,
            route: [
              { timestamp: walkedAt, latitude: 1, longitude: 2 },
              { timestamp: finished, latitude: 1.01, longitude: 2.01 },
            ],
            log: [
              { timestamp: walkedAt, heart_rate: 86, speed: 1 },
              { timestamp: finished, heart_rate: 92, speed: 0 },
            ],
          },
        ],
      },
    });
    await processPendingHealth(pool);

    const staged = await run("money.stage_import", {
      format: "csv",
      source_name: "合成支付App账单.csv",
      time_zone: "Asia/Shanghai",
      content: `交易时间,交易类型,交易对方,商品,收/支,金额(元),支付方式,当前状态,交易单号\n${date} 12:00:00,商户消费,合成账单商家,午餐,支出,18.00,零钱,支付成功,synthetic-order-one`,
    });
    const app = createApp({ unitOfWork, executor, queries, developmentAuth: true });
    web = await startOfflineWeb(app);
    const { browser, origin } = web;
    page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, timezoneId: "Asia/Shanghai" });
    const errors = [];
    page.on("pageerror", (e) => {
      errors.push(e.message);
      console.error("PAGE ERROR", e.message);
    });
    await page.goto(origin + "?tab=record&section=timeline");
    await page.getByText("上次是什么时候", { exact: true }).click();
    await page.getByLabel("新事项").fill("换滤芯");
    await page.getByRole("button", { name: "创建事项" }).click();
    await page.getByRole("button", { name: "今天做了" }).click();
    await page.getByText(/上次 .*距今 0 天/).waitFor();
    await page.getByRole("button", { name: "更正记录" }).click();
    await page.getByRole("button", { name: "撤销这次记录" }).click();
    await page.getByRole("button", { name: "更正记录" }).waitFor({ state: "detached" });
    await page.goto(origin + "?tab=record&section=health");
    await page.getByRole("heading", { name: "健康概览", exact: true }).waitFor();
    await page.getByRole("link", { name: "68.4 kg", exact: true }).first().click();
    await page.locator(".record-hero").getByText(/体重/).first().waitFor();
    await page.getByRole("link", { name: "返回当天健康" }).click();
    await page.getByRole("link", { name: /主睡眠 · 45 分钟/ }).click();
    await page.getByLabel("查看睡眠阶段").press("End");
    await page.locator(".session-chart output").getByText("深睡 · 00:00–00:30").waitFor();
    await page.screenshot({ path: join(output, "health-sleep.png"), fullPage: true });
    await page.getByRole("link", { name: "返回当天健康" }).click();
    await page.getByRole("link", { name: /步行 · 07:30 · 30 分钟/ }).click();
    await page.getByRole("button", { name: "心率", exact: true }).click();
    await page.getByLabel("查看采样点").press("End");
    await page.getByRole("button", { name: "速度", exact: true }).click();
    await page.locator(".session-chart output").getByText("08:00 · 0 km/h").waitFor();
    await page.getByRole("link", { name: "返回当天健康" }).click();
    await page.getByLabel("查看日期", { exact: true }).fill(previousDay);
    await page.getByRole("link", { name: "查看同日饮食" }).click();
    assert.equal(await page.getByLabel("查看日期", { exact: true }).inputValue(), previousDay);
    await page.getByRole("link", { name: "查看同日健康" }).click();
    assert.equal(await page.getByLabel("查看日期", { exact: true }).inputValue(), previousDay);

    await page.goto(origin + "?tab=record&section=food&day=" + date);
    await page.locator(".daily-nutrition").getByText("1／2 项有热量").waitFor();
    assert.match(await page.locator(".daily-nutrition").innerText(), /210 kcal/);
    await page.getByRole("button", { name: "热量来源", exact: true }).click();
    const nutrients = page.locator(".diary-contributors");
    await nutrients.getByText("210 kcal", { exact: true }).waitFor();
    await nutrients.getByText("未记录", { exact: true }).waitFor();
    await page.getByRole("button", { name: "热量来源", exact: true }).click();
    await page.getByRole("link").filter({ hasText: "合成米饭" }).click();
    await page.getByRole("link", { name: /返回当天餐次/ }).waitFor();
    await page.getByText("编辑餐次", { exact: true }).click();
    await page.getByText("合成米饭 · 已吃 50%", { exact: true }).click();
    await page.getByRole("button", { name: "四分之一", exact: true }).click();
    await page.getByRole("button", { name: "保存份量", exact: true }).click();
    await page.getByText("合成米饭 · 已吃 25%", { exact: true }).waitFor();
    await page.locator(".daily-nutrition").getByText(/105/).waitFor();
    await page.getByText("合成青菜 · 食用比例未填", { exact: true }).click();
    const uncertainIntake = page.locator("details.intake-edit-row").filter({ hasText: "合成青菜" });
    await uncertainIntake.getByRole("button", { name: "全份", exact: true }).click();
    await uncertainIntake.getByRole("button", { name: "保存份量", exact: true }).click();
    await page.getByText("合成青菜 · 已吃 100%", { exact: true }).waitFor();
    await page.goBack();
    await page.locator(".daily-nutrition").getByText("1／2 项有热量").waitFor();
    await page.getByLabel("查看日期", { exact: true }).fill(previousDay);
    await page.getByText("当天还没有餐次。", { exact: true }).waitFor();
    await page.getByRole("button", { name: "记一餐", exact: true }).click();
    assert.equal(
      await page.getByRole("dialog", { name: "快速新增" }).locator("input[type=date]").inputValue(),
      previousDay,
    );
    await page.goto(origin);
    await page.getByRole("button", { name: "消费与账单 明细、关联与导入" }).click();
    await page.getByRole("heading", { name: "消费与账单", exact: true }).waitFor();
    await page.getByRole("link").filter({ hasText: "合成食材店" }).waitFor();
    assert.match(await page.locator(".money-workspace").innerText(), /未记录付款/);
    await page.screenshot({ path: join(output, "money-desktop.png"), fullPage: true });
    await page.getByRole("link").filter({ hasText: "合成食材店" }).click();
    await page.getByText("我的常购价", { exact: true }).click();
    await page.getByRole("button", { name: "补规格与口径" }).click();
    await page.getByLabel("整行购买份数").fill("2");
    await page.getByLabel("每份净含量").fill("500");
    await page.getByLabel("含量单位").selectOption("g");
    await page.getByRole("button", { name: "保存规格" }).click();
    await page.getByText(/12 CNY\/kg/).waitFor();
    await page.getByText("门店菜品偏好", { exact: true }).click();
    await page.getByLabel("从本单带入").selectOption({ label: "水果" });
    await page.getByLabel("下次选择").selectOption("repeat");
    await page.getByLabel("口味备注").fill("买小份");
    await page.getByRole("button", { name: "保存菜品偏好" }).click();
    await page.getByText("合成食材店 · 水果", { exact: true }).waitFor();
    assert.equal((await queries.dishPreferences(context, {})).items[0].note, "买小份");
    await page.getByRole("button", { name: "修改偏好" }).click();
    await page.getByRole("button", { name: "清除偏好" }).click();
    await page.getByText("还没有标记菜品。", { exact: true }).waitFor();
    await page.getByRole("link", { name: /返回消费与账单/ }).click();
    await page.getByRole("link").filter({ hasText: "合成午餐店" }).click();
    await page.getByRole("heading", { name: "消费、付款与饮食" }).waitFor();
    await page.getByText("核对金额来源", { exact: true }).click();
    await page.getByRole("button", { name: /实付 25 · 查看依据/ }).click();
    await page.locator("blockquote").filter({ hasText: "午餐实付25元" }).waitFor();
    await page.getByText("查看来源原文", { exact: true }).click();
    await page
      .locator(".source-original")
      .getByText("合成邮件：午餐实付25元", { exact: true })
      .or(page.locator("p.source-original").filter({ hasText: "午餐实付25元" }))
      .first()
      .waitFor();
    assert.equal(await page.locator('.record-detail [role=listbox][aria-label="选择餐次"]').count(), 0);
    await page.getByText("关联已有饮食记录", { exact: true }).click();
    await page.getByRole("option").filter({ hasText: "合成米饭" }).click();
    await page.getByRole("button", { name: "关联这餐", exact: true }).click();
    await page.getByText("已关联，并已重新读取实际结果。付款金额不会再记一次。", { exact: true }).waitFor();
    assert.equal(await page.locator(".record-detail-content").count(), 1);
    assert.equal(await page.locator(".record-hero").count(), 1);
    const detail = await queries.lifeRecord(context, paid.actual_values.record_id);
    assert.equal(detail.meals[0].id, meal.actual_values.meal_id);
    assert.equal((await pool.query("select count(*)::int n from money_entries")).rows[0].n, 1);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: join(output, "consumption-detail-narrow.png"), fullPage: true });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.getByRole("link", { name: /返回消费与账单/ }).click();
    const inbox = page.getByRole("button", { name: /账单待处理 · 1 笔/ });
    await inbox.waitFor();
    let monthReads = 0;
    const trackMonth = (request) => {
      if (new URL(request.url()).pathname === "/api/money/import-month") monthReads++;
    };
    page.on("request", trackMonth);
    await inbox.click();
    await page.getByRole("button").filter({ hasText: "合成支付App账单.csv" }).click();
    await page.getByText("合成账单商家", { exact: true }).waitFor();
    page.off("request", trackMonth);
    assert.equal(monthReads, 0, "opening an existing batch reuses the month already shown in navigation");
    assert.equal(await page.locator(".candidate-fields").count(), 0);
    await page.getByRole("button", { name: "修改", exact: true }).click();
    await page.locator(".candidate-fields").getByText("发生日", { exact: true }).waitFor();
    await page.getByRole("button", { name: "收起修改", exact: true }).click();
    await page.screenshot({ path: join(output, "import-narrow.png"), fullPage: true });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const review = await queries.moneyImportReview(context, staged.actual_values.batch_id);
    assert.equal(review.candidates.length, 1);
    await page.getByRole("button", { name: "确认写入", exact: true }).click();
    await page.getByRole("link", { name: "查看已入账记录 →" }).waitFor();
    await page.getByRole("link", { name: "查看已入账记录 →" }).click();
    await page.getByRole("heading", { name: "消费、付款与饮食" }).waitFor();
    assert.equal((await pool.query("select count(*)::int n from money_entries")).rows[0].n, 2);
    await page.getByRole("link", { name: /返回消费与账单/ }).click();
    await page.getByRole("link", { name: "查看已入账记录 →" }).waitFor();
    await page.getByRole("button", { name: "切换月份或批次" }).click();
    const source = page.getByLabel("来源账号");
    await source.selectOption({ index: 1 });
    await page.getByLabel("核对月份").fill("2000-01");
    await page.getByLabel("核对月份").fill(date.slice(0, 7));
    await page.getByRole("button").filter({ hasText: "合成支付App账单.csv" }).waitFor();
    assert.equal(await source.inputValue(), "");
    assert.equal(new URL(page.url()).searchParams.has("batch"), false);
    await page.getByRole("button", { name: "消费明细", exact: true }).click();
    await page.getByLabel("搜索本月消费").fill("合成食材店");
    await page.locator(".money-search").getByRole("button", { name: "搜索", exact: true }).click();
    await page.waitForFunction(() => document.querySelectorAll(".money-records li").length === 1);
    assert.match(await page.locator(".money-records").innerText(), /合成食材店/);

    await page.goto(origin + `?tab=record&section=money&period=${date.slice(0, 7)}`);
    await page.locator(".money-period-total").getByText("CNY 43.00").waitFor();
    await page.getByRole("button", { name: new RegExp(`^${date}，2 笔`) }).click();
    await page.waitForFunction(() => document.querySelectorAll(".money-records li").length === 2);
    await page
      .locator(".money-records")
      .getByRole("link", { name: /合成午餐店/ })
      .click();
    await page.getByRole("link", { name: /返回消费与账单/ }).click();
    assert.equal(new URL(page.url()).searchParams.get("money_on"), date);

    await page.getByRole("button", { name: /账单待处理/ }).click();
    await page.getByText("导入新的账单", { exact: true }).click();
    const csv = `交易时间,交易类型,交易对方,商品,收/支,金额(元),支付方式,当前状态,交易单号
${date} 11:00:00,商户消费,合成批量甲,样品,支出,3.50,零钱,支付成功,synthetic-bulk-one
${date} 13:00:00,商户消费,合成批量乙,样品,支出,4.50,零钱,支付成功,synthetic-bulk-two`;
    await page
      .getByLabel("选择账单文件")
      .setInputFiles({ name: "合成批量.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
    const submit = page.getByRole("button", { name: "生成复核候选" });
    await page.waitForFunction(() =>
      document.querySelector(".import-form textarea")?.value.includes("合成批量甲"),
    );
    await page
      .getByLabel("选择账单文件")
      .setInputFiles({ name: "无效.csv", mimeType: "text/csv", buffer: Buffer.alloc(0) });
    await page.getByText("文件没有可读取的账单内容").waitFor();
    assert.equal(await submit.isDisabled(), true);
    assert.equal(await page.getByLabel("账单内容").inputValue(), "");
    await page
      .getByLabel("选择账单文件")
      .setInputFiles({ name: "合成批量.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
    let stageRequests = 0;
    page.on("request", (request) => {
      if (new URL(request.url()).pathname === "/api/commands/money.stage_import") stageRequests++;
    });
    await page.route(
      "**/api/money/imports/*",
      (route) => route.fulfill({ status: 503, json: { message: "合成读取失败" } }),
      { times: 1 },
    );
    await submit.click();
    await page.getByRole("button", { name: "重新读取批次" }).click();
    assert.equal(stageRequests, 1, "retry only rereads the committed batch");
    await page.locator(".candidate-list").getByText("合成批量乙", { exact: true }).waitFor();
    assert.equal((await pool.query("select count(*)::int n from money_entries")).rows[0].n, 2);
    await page.getByRole("button", { name: "选择多笔入账" }).click();
    const preview = page.getByRole("region", { name: "批量入账预览" });
    await preview.getByRole("checkbox", { name: /合成批量甲/ }).check();
    await preview.getByRole("checkbox", { name: /合成批量乙/ }).check();
    await page.setViewportSize({ width: 320, height: 780 });
    await page.screenshot({ path: join(output, "bulk-narrow.png"), fullPage: true });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await preview.getByRole("button", { name: "确认入账 2 笔" }).click();
    await page.getByText("合成批量乙 · 已入账", { exact: true }).waitFor();
    assert.equal((await pool.query("select count(*)::int n from money_entries")).rows[0].n, 4);
    for (let index = 0; index < 34; index++) {
      await run("money.record_entry", {
        entry_type: "income",
        amount: "1.30",
        currency: "CNY",
        occurred_on: date,
        time_zone: "Asia/Shanghai",
        counterparty: `回看流水 ${String(index).padStart(2, "0")}`,
      });
    }
    await page.goto(
      origin + `?tab=record&section=money&period=${date.slice(0, 7)}&q=回看流水&entry_type=income`,
    );
    await page.getByRole("button", { name: "加载更多消费" }).click();
    const earlierPayment = page.locator(".money-records").getByRole("link", { name: /回看流水 00/ });
    await earlierPayment.click();
    await page.getByText("更正这条记录", { exact: true }).click();
    await page.getByLabel("金额", { exact: true }).fill("8.91");
    const corrected = page.waitForResponse(
      (response) => response.ok() && response.url().endsWith("/api/commands/money.correct_entry"),
    );
    await page.getByRole("button", { name: "保存修正" }).click();
    await corrected;
    let failContinuation = true;
    const onMoney = (route) => {
      if (failContinuation && new URL(route.request().url()).searchParams.has("cursor")) {
        failContinuation = false;
        return route.fulfill({ status: 503, json: { message: "合成续页不可读" } });
      }
      return route.continue();
    };
    await page.route("**/api/money?**", onMoney);
    await page.getByRole("link", { name: /返回消费与账单/ }).click();
    await page.locator(".money-workspace").getByRole("alert").filter({ hasText: "HTTP 503" }).waitFor();
    await earlierPayment.waitFor();
    assert.equal(await page.locator(".money-records li").count(), 34);
    assert.equal(await page.getByLabel("收支类型").inputValue(), "income");
    await page
      .locator(".money-workspace")
      .getByRole("alert")
      .getByRole("button", { name: "重试", exact: true })
      .click();
    await page
      .locator(".money-records")
      .getByRole("link", { name: /回看流水 00.*8\.91/ })
      .waitFor();
    await page.unroute("**/api/money?**", onMoney);
    console.log("PASS monthly detail keeps search, multiple pages and retry after correction");
    await page.goto(origin + "?tab=plan&section=meals");
    const planner = page.locator(".meal-planning");
    await planner.getByRole("button", { name: /新建餐单/ }).click();
    await planner.getByLabel("餐单名称").fill("自由餐单");
    await planner.getByLabel("想吃什么").fill("合成粥");
    await planner.getByRole("button", { name: "加入餐单" }).click();
    assert.equal(
      await planner
        .locator("form")
        .first()
        .evaluate((form) => form.checkValidity()),
      true,
    );
    await planner.getByRole("button", { name: "保存完整餐单" }).click();
    const plan = planner
      .locator(".plan-card")
      .filter({ hasText: "合成粥", has: page.getByRole("button", { name: "复制到下周" }) });
    await plan.getByRole("button", { name: "编辑", exact: true }).click();
    await planner.getByLabel("餐单名称").fill("更正餐单");
    await planner.getByRole("button", { name: "保存餐单修改" }).click();
    await plan.getByText("更正餐单", { exact: true }).waitFor();
    await plan.getByRole("button", { name: "复制到下周" }).click();
    await planner.getByRole("button", { name: "保存完整餐单" }).click();
    const copied = plan.filter({ hasText: "更正餐单（下周）" });
    const shifted = new Date(date + "T12:00:00Z");
    shifted.setUTCDate(shifted.getUTCDate() + 7);
    await copied
      .locator("small")
      .filter({ hasText: shifted.toISOString().slice(0, 10) })
      .waitFor();
    assert.equal(await plan.count(), 2);
    console.log("PASS free meal plan creation, edit and copy with dates shifted by seven days");
    await page.goto(origin + "?tab=plan&section=cards");
    const cards = page.locator(".service-cards-panel");
    await cards.getByText("还没有匹配的次卡。").waitFor();
    await cards.getByRole("button", { name: "新增次卡" }).click();
    await cards.getByLabel("卡名", { exact: true }).fill("测试次卡");
    await cards.getByLabel("总次数").fill("5");
    const endCard = new Date(date + "T12:00Z");
    endCard.setUTCDate(endCard.getUTCDate() + 6);
    await cards.getByLabel(/有效期至/).fill(endCard.toISOString().slice(0, 10));
    await page.route(
      "**/api/money/service-cards?**",
      (route) => route.fulfill({ status: 503, json: { message: "合成回读失败" } }),
      { times: 1 },
    );
    await cards.getByRole("button", { name: "保存次卡" }).click();
    await cards.getByText("次卡已保存", { exact: true }).waitFor();
    assert.equal(await cards.getByRole("button", { name: "保存次卡" }).count(), 0);
    await cards.getByRole("button", { name: "重新读取已保存的次卡" }).click();
    await cards.getByText("试排使用日 · 有效期内还剩 7 天").click();
    await cards.getByRole("button", { name: "周一", exact: true }).click();
    await cards.getByText("可安排 1 天 · 到期仍剩 4 次").waitFor();
    await cards.getByRole("button", { name: "记录使用", exact: true }).click();
    await cards
      .locator(".service-card-detail")
      .getByText(/剩余 4 次/)
      .waitFor();
    assert.equal(await cards.locator(".record-grid article").count(), 1);
    console.log("PASS service card save followed by failed read, retry and one deduction");
    await page.goto(origin + "?tab=record&section=money&money_tab=foreign");
    const foreign = page.locator(".foreign-money");
    await foreign.getByText("还没有外币记录。").waitFor();
    const writes = [];
    page.on("request", (request) => {
      const path = new URL(request.url()).pathname;
      if (request.method() === "POST" && path.startsWith("/api/commands/"))
        writes.push(path.split("/").at(-1));
    });
    await foreign.getByRole("button", { name: /记录外币付款/ }).click();
    await foreign.getByLabel("原币金额").fill("12.3250");
    await foreign.getByLabel("币种", { exact: true }).fill("USD");
    await foreign.getByLabel("共同费用参与者").fill("同伴");
    await foreign.getByLabel("其原币承担额").fill("5.123456");
    await foreign.getByRole("button", { name: "加入参与者" }).click();
    const failRead = () =>
      page.route("**/api/money/foreign?**", (route) => route.fulfill({ status: 503, json: {} }), {
        times: 1,
      });
    const retryRead = async () => {
      await foreign
        .getByRole("alert")
        .filter({ hasText: /已保存.*HTTP 503/ })
        .waitFor({ timeout: 5000 });
      assert.equal(await foreign.locator(".foreign-list").count(), 0);
      await foreign.getByRole("button", { name: "重试读取外币记录" }).click();
    };
    await failRead();
    await foreign.getByRole("button", { name: "保存原币事实" }).click();
    await retryRead();
    await foreign.getByText("12.3250 USD", { exact: true }).waitFor();
    await foreign.getByRole("button", { name: "补实际结算" }).click();
    await foreign.getByLabel("实际结算金额（CNY）").fill("88.1");
    await failRead();
    await foreign.getByRole("button", { name: "保存结算" }).click();
    await retryRead();
    await foreign.getByText(/实结 88[.]10 CNY/).waitFor();
    await failRead();
    await foreign.getByRole("button", { name: "已结清" }).click();
    await retryRead();
    await foreign.getByText("同伴 · 5.123456 USD · 已结清", { exact: true }).waitFor();
    assert.deepEqual(writes, [
      "money.record_foreign_entry",
      "money.settle_foreign_entry",
      "money.update_shared_allocation",
    ]);
    console.log(
      "PASS foreign payment, settlement and allocation preserve precision and retry reads without replay",
    );
    for (const [name, amount] of [
      ["甲饮品", "5.00"],
      ["乙饮品", "25.00"],
    ]) {
      await run("life.record_purchase", {
        ...fact,
        scene: "drink",
        merchant_name_raw: name,
        items: [{ raw_name: name }],
        payment: { ...fact, amount, currency: "USD", source_scale: 2 },
      });
    }
    await page.goto(origin + "?tab=record&section=stats");
    const stats = page.locator(".consumption-stats");
    await stats.getByLabel("消费场景").selectOption("drink_snack");
    await stats.getByText(/当前范围没有 CNY 金额/).waitFor();
    const request = page.waitForRequest(
      (req) => req.url().includes("/api/life/consumption-stats?") && req.url().includes("currency=USD"),
    );
    await stats.getByLabel("统计币种").selectOption("USD");
    await request;
    await stats.getByLabel("商家排序").selectOption("net_spend");
    await stats.getByText("区间净额（USD）").waitFor();
    await stats.getByText(/毛支出 30.00 · 退款 0.00/).waitFor();
    const ranking = await stats.locator(".stats-columns").innerText();
    assert.ok(ranking.indexOf("乙饮品") >= 0 && ranking.indexOf("乙饮品") < ranking.indexOf("甲饮品"));
    console.log("PASS currency choice follows server sorting and gross, refund and net totals");
    assert.deepEqual(errors, []);
    await writeFile(
      join(output, "result.json"),
      JSON.stringify(
        {
          passed: true,
          cases: [
            "currency sorting and totals",
            "health detail and date return",
            "device sleep stages across midnight",
            "workout time cursor",
            "same-day health and meals",
            "nutrient evidence and half portion",
            "formal month rollup and calendar filters",
            "statement file and explicit bulk confirmation",
            "320px batch preview",
            "diary day/coverage/half portion",
            "dated capture",
            "compact import review",
            "home navigation",
            "paid/unpaid unified list",
            "original text",
            "meal association reread without duplicate money",
            "import receipt opens record",
            "search",
            "390px layout",
            "meal plan edit and copy",
            "service card retry",
            "foreign payment, settlement and shared allocation retries",
          ],
          pageErrors: errors,
        },
        null,
        2,
      ),
    );
    console.log(`PASS consumption browser journey; artifacts: ${output}`);
  } catch (error) {
    if (page) {
      await page.screenshot({ path: join(output, "failure.png"), fullPage: true });
      console.error(await page.locator("body").innerText());
      console.error(`Failure artifact: ${output}`);
    }
    throw error;
  } finally {
    await web?.close();
    await unitOfWork.close();
  }
});
