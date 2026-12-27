import assert from "node:assert/strict";
import { startOfflineWeb } from "./offline-web.mjs";
import { mkdir, mkdtemp } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { withOfflinePostgres } from "./offline-postgres.mjs";
import { PostgresUnitOfWork, migrate } from "../server/database/src/index.ts";
import {
  CommandExecutor,
  QueryService,
  sha256Fingerprinter,
  systemClock,
  uuidIds,
} from "../server/kernel/src/index.ts";
import { createApp } from "../server/api/src/app.ts";
const output = process.env.SHADOW_WEB_TEST_ARTIFACTS ?? (await mkdtemp(join(tmpdir(), "life-experience-")));
await mkdir(output, { recursive: true });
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
    const app = createApp({ unitOfWork, executor, queries, developmentAuth: true });
    web = await startOfflineWeb(app, "chrome");
    const { browser, origin } = web;
    const page = await browser.newPage({
        viewport: { width: 1440, height: 1000 },
        timezoneId: "Asia/Shanghai",
      }),
      errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.clock.install({ time: new Date("2026-10-19T13:15:00Z") });
    let releaseAccess;
    const accessGate = new Promise((resolve) => (releaseAccess = resolve));
    await page.route("**/api/capabilities", async (route) => {
      await accessGate;
      await route.continue();
    });
    await page.goto(origin);
    await page.getByRole("button", { name: "查找功能", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "全部功能" });
    await dialog.waitFor();
    await dialog.getByLabel("找功能").fill("理发卡");
    await dialog.getByText("正在读取可用功能…").waitFor();
    releaseAccess();
    const cardResult = dialog.getByRole("button", { name: "次卡余额与使用" });
    await cardResult.waitFor();
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    await page.keyboard.press("Control+k");
    assert.equal(await dialog.getByRole("searchbox").inputValue(), "理发卡");
    await page.keyboard.press("ArrowDown");
    assert.equal(await cardResult.evaluate((element) => element === document.activeElement), true);
    await page.keyboard.press("Enter");
    await page.getByRole("heading", { name: "次卡与服务权益", exact: false }).waitFor();
    await page.goBack();
    await cardResult.waitFor();
    await page.waitForFunction(() => document.activeElement?.dataset.result === "次卡余额与使用");
    assert.equal(await dialog.getByRole("searchbox").inputValue(), "理发卡");
    await page.goForward();
    await page.getByRole("heading", { name: "次卡与服务权益", exact: false }).waitFor();
    await page.getByRole("button", { name: "快速新增", exact: true }).click();
    await page.getByRole("dialog", { name: "快速新增" }).waitFor();
    await page.goBack();
    await cardResult.waitFor();
    assert.equal(await page.getByRole("dialog").count(), 1, "browser Back must not stack two dialogs");
    await page.waitForFunction(() => document.activeElement?.dataset.result === "次卡余额与使用");
    await page.keyboard.press("ArrowUp");
    assert.equal(
      await dialog.getByRole("searchbox").evaluate((element) => element === document.activeElement),
      true,
    );
    await page.clock.pauseAt(new Date("2026-10-19T13:20:00Z"));
    let searches = 0;
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.pathname === "/api/search" && url.searchParams.get("q") === "保修") searches++;
    });
    await dialog.getByLabel("找功能").fill("保修");
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    await page.clock.runFor(500);
    assert.equal(searches, 0, "closing search cancels the pending request");
    assert.equal(
      await page
        .getByRole("button", { name: "查找功能", exact: true })
        .evaluate((element) => element === document.activeElement),
      true,
    );
    for (let i = 0; i < 2; i++) {
      await page.keyboard.press("Control+k");
      await dialog.waitFor();
      await page.clock.runFor(500);
      await dialog.getByText("没有匹配的生活记录").waitFor();
      await page.keyboard.press("Escape");
    }
    assert.equal(searches, 1, "resume unfinished search on reopen and reuse completed results");
    await page.clock.resume();
    await page
      .getByRole("navigation", { name: "主要导航" })
      .getByRole("button", { name: "记录", exact: true })
      .click();
    await page
      .getByRole("navigation", { name: "record二级导航" })
      .getByRole("button", { name: "健康", exact: true })
      .click();
    let release;
    const delayed = new Promise((resolve) => (release = resolve));
    await page.route("**/api/health/trend?**", async (route) => {
      const metric = new URL(route.request().url()).searchParams.get("metric_key");
      if (metric === "weight") await delayed;
      const body = {
        metric_key: metric,
        points: [
          {
            id: "test-" + metric,
            occurred_on: "2026-10-19",
            occurred_at: null,
            value: metric === "weight" ? "68.4" : "62",
            unit: metric === "weight" ? "kg" : "bpm",
            source_kind: "manual",
            revision: 1,
          },
        ],
        coverage: { from: "2026-10-19", to: "2026-10-19", points: 1, truncated: false },
        as_of: "2026-10-19T13:15:00Z",
      };
      await route.fulfill({ json: body });
    });
    const metric = page.locator(".health-panel select");
    await metric.selectOption("body_fat");
    await metric.selectOption("weight");
    await metric.selectOption("heart_rate");
    await page.locator(".trend-hero").getByText("62", { exact: false }).waitFor();
    release();
    await page.waitForTimeout(250);
    assert.match(await page.locator(".trend-hero").innerText(), /62/);
    assert.doesNotMatch(await page.locator(".trend-hero").innerText(), /68.4/);
    await page.setViewportSize({ width: 360, height: 800 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.screenshot({ path: join(output, "health-mobile.png"), fullPage: true });
    // One tab can hold an unfinished note, multiple types of plan and a quick capture.
    const go = async (tab, section) => {
      await page
        .getByRole("navigation", { name: "主要导航" })
        .getByRole("button", { name: tab, exact: true })
        .click();
      await page.locator(".section-nav").getByRole("button", { name: section, exact: true }).click();
    };
    await go("资料", "新建笔记");
    const note = page.locator(".workspace form").filter({ has: page.getByLabel("标题", { exact: true }) });
    await note.getByLabel("标题", { exact: true }).fill("未保存的笔记");
    await note.locator("textarea").fill("不应写入消费或计划");
    await go("计划", "新建");
    const plan = page.locator(".workspace form").filter({ has: page.getByLabel("计划类型") });
    await plan.getByLabel("金额", { exact: true }).fill("321");
    await plan.getByLabel("计划类型").selectOption("goal");
    assert.equal(await plan.getByLabel("目标值").inputValue(), "");
    assert.equal(await plan.getByLabel("计划名称").inputValue(), "");
    await plan.getByLabel("计划名称").fill("单独的目标");
    await plan.getByLabel("计划类型").selectOption("budget");
    assert.equal(await plan.getByLabel("金额", { exact: true }).inputValue(), "321");
    await go("资料", "新建笔记");
    await page.getByRole("button", { name: "快速新增", exact: true }).click();
    const capture = page.getByRole("dialog", { name: "快速新增" });
    await capture.getByRole("button", { name: /支出/u }).click();
    assert.equal(await capture.getByLabel("说明", { exact: true }).inputValue(), "");
    const merchant = capture.getByLabel("商家或对象（可选）");
    await merchant.fill("快记专用");
    const amount = capture.getByLabel("金额", { exact: true });
    await amount.fill("7.50");
    const back = capture.getByRole("button", { name: "返回", exact: true });
    await back.click();
    await capture.getByRole("button", { name: /收入/u }).click();
    assert.equal(await merchant.inputValue(), "");
    assert.equal(await amount.inputValue(), "");
    await amount.fill("120");
    await back.click();
    await capture.getByRole("button", { name: /支出.*继续填写/u }).click();
    assert.equal(await amount.inputValue(), "7.50");
    await capture.getByRole("button", { name: "清空本条" }).click();
    assert.equal(await amount.inputValue(), "");
    await capture.getByRole("button", { name: "撤销清空" }).click();
    assert.equal(await amount.inputValue(), "7.50");
    await page.keyboard.press("Escape");
    assert.equal(await note.getByLabel("标题", { exact: true }).inputValue(), "未保存的笔记");
    assert.equal(await note.locator("textarea").inputValue(), "不应写入消费或计划");
    await page.getByRole("button", { name: "快速新增", exact: true }).click();
    assert.equal(await merchant.inputValue(), "快记专用");
    const writes = [];
    await page.route("**/api/commands/money.record_entry", async (route) => {
      writes.push(route.request().postDataJSON());
      if (writes.length !== 1) return route.continue();
      // The server commits, but the original browser response is lost.
      const receipt = await route.fetch();
      assert.ok(receipt.ok());
      await route.abort();
    });
    const save = capture.getByRole("button", { name: "保存记录" });
    await save.click();
    await capture.getByText(/结果尚未确认/u).waitFor();
    await amount.fill("8.90");
    await save.click();
    await capture.getByText(/上一笔.*尚未提交/u).waitFor();
    assert.equal(await amount.inputValue(), "8.90");
    assert.equal(writes.length, 1);
    await save.click();
    await capture.getByRole("heading", { name: "已经记下" }).waitFor();
    assert.equal(writes.length, 2);
    assert.notEqual(writes[0].command_id, writes[1].command_id);
    const amounts = await pool.query(
      "select amount::text from money_entries where counterparty=$1 order by amount",
      ["快记专用"],
    );
    assert.deepEqual(
      amounts.rows.map((row) => Number(row.amount)),
      [7.5, 8.9],
    );
    await page.keyboard.press("Escape");
    assert.equal(await note.getByLabel("标题", { exact: true }).inputValue(), "未保存的笔记");
    await page.getByRole("button", { name: "快速新增", exact: true }).click();
    await capture.getByRole("button", { name: /支出/u }).click();
    assert.equal(await amount.inputValue(), "", "saved expense no longer has a draft");
    await back.click();
    await capture.getByRole("button", { name: /收入.*继续填写/u }).click();
    assert.equal(await amount.inputValue(), "120", "saving an expense keeps the income draft");
    await page.keyboard.press("Escape");
    console.log("PASS isolated drafts and recovery of a lost receipt after changing a quick entry.");

    await go("记录", "饮食");
    const openMeal = page.getByRole("button", { name: "记一餐", exact: true });
    const day = page.getByLabel("查看日期", { exact: true });
    const meal = capture.getByLabel("吃了什么", { exact: true });
    await day.fill("2026-10-18");
    await openMeal.click();
    await meal.fill("合成草稿");
    await page.keyboard.press("Escape");
    await day.fill("2026-10-17");
    await openMeal.click();
    assert.equal(await meal.inputValue(), "");
    await meal.fill("另一日的草稿");
    await page.keyboard.press("Escape");
    await day.fill("2026-10-18");
    await openMeal.click();
    assert.equal(await meal.inputValue(), "合成草稿");
    const occurred = capture.getByLabel("实际发生日");
    const paid = capture.getByLabel("支付日");
    await occurred.fill("2026-10-16");
    await capture.getByLabel("付款金额（可选）").fill("8.00");
    assert.equal(await paid.inputValue(), "2026-10-16");
    await paid.fill("2026-10-15");
    await occurred.fill("2026-10-15");
    await occurred.fill("2026-10-14");
    assert.equal(await paid.inputValue(), "2026-10-15", "an explicitly edited payment day stays independent");
    await save.click();
    await capture.getByRole("button", { name: "查看记录" }).click();
    await page
      .locator(".meal-diary")
      .getByRole("link", { name: /合成草稿/u })
      .waitFor();
    assert.equal(await day.inputValue(), "2026-10-14");
    await page.goBack();
    await page.waitForFunction(
      () => document.querySelector(".meal-diary input[type=date]")?.value === "2026-10-18",
    );
    await day.fill("2026-10-17");
    await openMeal.click();
    assert.equal(await meal.inputValue(), "另一日的草稿");
    console.log("PASS quick meal drafts by day, explicit payment dates and return to the original diary.");
    assert.deepEqual(errors, []);
    console.log("Artifacts: " + output);
    console.log(
      "PASS feature aliases, direct destination, browser back, modal focus and stale trend response.",
    );
  } finally {
    await web?.close();
    await unitOfWork.close();
  }
});
