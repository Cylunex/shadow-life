import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { capabilityRegistry } from "../shared/contracts/src/index.ts";
import { startOfflineWeb } from "./offline-web.mjs";
import { mkdir, mkdtemp } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { withOfflinePostgres } from "./offline-postgres.mjs";
import { AssetService, PostgresUnitOfWork, migrate } from "../server/database/src/index.ts";
import {
  CommandExecutor,
  QueryService,
  sha256Fingerprinter,
  systemClock,
  uuidIds,
} from "../server/kernel/src/index.ts";
import { createApp } from "../server/api/src/app.ts";
const output =
  process.env.SHADOW_WEB_TEST_ARTIFACTS ?? (await mkdtemp(join(tmpdir(), "life-personal-records-")));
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
    const context = {
      actorId: "subject_example",
      subjectId: "subject_example",
      clientId: "client_fixture",
      traceId: "trace_fixture",
      effects: new Set(Object.values(capabilityRegistry).flatMap((c) => c.possibleEffects)),
    };
    const run = (capability, input) =>
      executor.execute(context, {
        protocol: "shadow.command",
        capability,
        command_id: "cmd_" + randomUUID(),
        input,
      });
    const date = { occurred_on: "2026-11-13", time_zone: "Asia/Shanghai" };
    const purchase = await run("life.record_purchase", {
      ...date,
      scene: "delivery",
      items: [{ raw_name: "合成退款商品", line_amount: "2.00" }],
      payment: { ...date, amount: "2.00", currency: "CNY" },
    });
    const item = (await pool.query("select id from purchase_items")).rows[0];
    await run("money.record_refund", {
      ...date,
      original_entry_id: purchase.actual_values.money_entry_id,
      amount: "1.00",
      currency: "CNY",
    });
    await run("money.save_return_case", {
      purchase_item_id: item.id,
      expected_amount: "1.00",
      currency: "CNY",
    });
    const trip = await run("travel.create_trip", {
      title: "合成长周末",
      starts_on: "2026-11-13",
      ends_on: "2026-11-14",
      time_zone: "Asia/Shanghai",
    });
    const tripId = trip.actual_values.trip_id;
    const visit = await run("travel.record_visit", { ...date, trip_id: tripId, place_name: "河边步道" });
    await run("travel.record_visit", {
      ...date,
      occurred_on: "2026-11-14",
      trip_id: tripId,
      place_name: "次日博物馆",
    });
    const assets = new AssetService(pool);
    const image = await assets.store(context.subjectId, "image/png", Buffer.from("synthetic photo"));
    const photo = await run("library.capture", {
      title: "步道照片",
      item_type: "image",
      source: { kind: "image", captured_on: date.occurred_on, asset_version_id: image.asset_version_id },
    });
    const audio = await assets.store(context.subjectId, "audio/wav", Buffer.from("synthetic audio"));
    const segmentId = "audio_walk_fixture";
    await run("life.register_recording", {
      segment_id: segmentId,
      session_id: "recording_walk_fixture",
      segment_index: 0,
      title: "步道录音",
      started_at: "2026-11-13T17:00:00Z",
      ended_at: "2026-11-13T17:01:00Z",
      time_zone: "Asia/Shanghai",
      asset_version_id: audio.asset_version_id,
    });
    await run("life.record_purchase", {
      ...date,
      scene: "online_purchase",
      merchant_name_raw: "合成折叠订单",
      items: [{ raw_name: "茶包等多件" }],
      payment: { ...date, amount: "3.00", currency: "CNY" },
    });
    const food = await run("life.save_food", { name: "原味燕麦", nutrients: { energy_kcal: "150" } });
    await run("money.record_foreign_entry", {
      ...date,
      entry_type: "income",
      amount: "4.125",
      currency: "KWD",
      source_scale: 3,
    });
    await run("life.generate_review", {
      from_on: date.occurred_on,
      to_on: date.occurred_on,
      time_zone: date.time_zone,
      domains: ["money", "meals", "items"],
    });
    const app = createApp({ unitOfWork, executor, queries, developmentAuth: true });
    web = await startOfflineWeb(app, "chrome");
    const { browser, origin } = web;
    const page = await browser.newPage({
        viewport: { width: 1440, height: 1000 },
        timezoneId: "America/Los_Angeles",
      }),
      errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(origin + "?tab=record&section=timeline");
    const panel = page
      .locator("details")
      .filter({ has: page.locator("summary", { hasText: "生活记录与复盘" }) })
      .first();
    await panel.locator("summary").first().click();
    await panel.getByLabel("方向", { exact: true }).selectOption({ label: "线下时间线" });
    await panel.getByLabel("操作", { exact: true }).selectOption({ label: "补记或更正区间" });
    await panel.getByLabel("时区", { exact: true }).fill("Asia/Shanghai");
    await panel.getByLabel("标题", { exact: true }).fill("合成散步");
    await panel.getByLabel("开始时刻", { exact: true }).fill("2026-11-13T09:00");
    await panel.getByLabel("结束时刻", { exact: true }).fill("2026-11-13T09:30");
    await panel.getByRole("button", { name: "补记或更正区间", exact: true }).click();
    await panel.getByText(/已保存 ·/).waitFor();
    await panel.getByLabel("操作", { exact: true }).selectOption({ label: "查看当天区间" });
    await panel.getByLabel("日期", { exact: true }).fill("2026-11-13");
    await panel.getByRole("button", { name: "查询", exact: true }).click();
    await panel.getByText(/已记录 30 分钟/).waitFor();
    await panel.getByLabel("日期", { exact: true }).fill("2026-11-14");
    assert.equal(
      await panel.getByRole("button", { name: /补记 2026-11-13/u }).count(),
      0,
      "changing day clears old gaps before querying",
    );
    await panel.getByLabel("日期", { exact: true }).fill("2026-11-13");
    await panel.getByRole("button", { name: "查询", exact: true }).click();
    await panel.getByRole("button", { name: /补记 2026-11-13 09:30/u }).click();
    assert.equal(await panel.getByLabel("开始时刻", { exact: true }).inputValue(), "2026-11-13T09:30");
    await panel.getByLabel("标题", { exact: true }).fill("合成阅读");
    await panel.getByLabel("结束时刻", { exact: true }).fill("2026-11-13T10:00");
    await panel.getByRole("button", { name: "补记或更正区间", exact: true }).click();
    await panel.getByText(/已保存 ·/).waitFor();
    await panel.getByLabel("操作", { exact: true }).selectOption({ label: "查看当天区间" });
    await panel.getByRole("button", { name: "查询", exact: true }).click();
    await panel.getByText(/已记录 60 分钟/).waitFor();
    await panel.getByRole("button", { name: "选择这条记录", exact: true }).first().click();
    await panel.getByLabel("操作", { exact: true }).selectOption({ label: "补记或更正区间" });
    assert.equal(await panel.getByLabel("开始时刻", { exact: true }).inputValue(), "2026-11-13T09:00");
    await panel.getByLabel("方向", { exact: true }).selectOption({ label: "售后与消费来源" });
    await panel.getByLabel("操作", { exact: true }).selectOption({ label: "售后进度" });
    await panel.getByRole("button", { name: "查询", exact: true }).click();
    await panel.getByRole("button", { name: "查看并分配到账退款" }).click();
    const allocation = panel.getByLabel(/已到账.*本项可分配/u);
    await allocation.pressSequentially("0.");
    assert.equal(await allocation.inputValue(), "0.");
    await allocation.pressSequentially("50");
    await panel.getByRole("button", { name: "记录寄回或退款分配", exact: true }).click();
    await panel.getByText(/已保存 ·/).waitFor();
    assert.equal(Number((await queries.returnCases(context, {})).items[0].received), 0.5);
    await panel.getByLabel("方向", { exact: true }).selectOption({ label: "收纳位置" });
    await panel.getByLabel("操作", { exact: true }).selectOption({ label: "新增或移动容器" });
    await panel.getByLabel("容器名称", { exact: true }).fill("合成蓝箱");
    await panel.getByRole("button", { name: "新增或移动容器", exact: true }).click();
    await panel.getByText(/已保存 ·/).waitFor();
    await panel.getByLabel("操作", { exact: true }).selectOption({ label: "浏览容器" });
    await panel.getByRole("button", { name: "查询", exact: true }).click();
    await panel.getByRole("button", { name: "显示容器二维码" }).click();
    await panel.getByAltText("容器二维码").waitFor();

    await pool.query(
      `insert into symptom_episodes(id,subject_id,title,started_on,ended_on,time_zone,points)
      select 'episode_fixture_'||n,$1,'合成发作'||n,'2026-11-07','2026-11-07','America/Los_Angeles','[]'
      from generate_series(1,41) n`,
      [context.subjectId],
    );
    await page.clock.setFixedTime(new Date("2026-11-13T23:59:00-08:00"));
    await panel.getByLabel("方向", { exact: true }).selectOption({ label: "不适发作" });
    await panel.getByLabel("操作", { exact: true }).selectOption({ label: "期间的发作" });
    await panel.getByRole("button", { name: "查询", exact: true }).click();
    const checkboxes = panel.getByLabel("加入导出");
    await checkboxes.first().check();
    await page.clock.setFixedTime(new Date("2026-11-14T00:01:00-08:00"));
    const secondPage = page.waitForRequest("**/api/health/episodes?*");
    await panel.getByRole("button", { name: "下一页" }).click();
    assert.equal(
      new URL((await secondPage).url()).searchParams.get("from"),
      "2026-11-07",
      "paging keeps the same date range past midnight",
    );
    await checkboxes.nth(40).waitFor();
    assert.equal(await panel.getByLabel("结束日期").inputValue(), "2026-11-13");
    assert.equal(await checkboxes.first().isChecked(), true, "paging preserves the export selection");
    await panel.getByLabel("开始日期").fill("2026-11-13");
    assert.equal(await checkboxes.count(), 0, "changing filters clears the previous result and selection");

    const originalPoints = [
      { at: "2026-11-13T01:15:29.125Z", note: "8 点后  观察" },
      { at: "2026-11-13T00:30:00Z", severity: 6 },
    ];
    await run("health.save_episode", {
      title: "合成跨区进展",
      started_on: "2026-11-13",
      started_at: "2026-11-13T00:00:00Z",
      time_zone: "Asia/Shanghai",
      points: originalPoints,
    });
    await panel.getByRole("button", { name: "查询", exact: true }).click();
    const episode = panel.locator("article").filter({ hasText: "合成跨区进展" });
    await episode.getByText("按时间查看进展").click();
    assert.match(await episode.getByRole("listitem").first().innerText(), /08:30.*6\/10/);
    await episode.getByRole("button", { name: "补充发作记录" }).click();
    assert.equal(await panel.getByLabel("开始时刻", { exact: true }).inputValue(), "2026-11-13T08:00");
    assert.equal(await panel.getByLabel("程度 2", { exact: true }).inputValue(), "");
    await panel.getByRole("button", { name: "添加进展" }).click();
    await panel.getByLabel("进展时间 3").fill("2026-11-13T09:30");
    await panel.getByLabel("程度 3", { exact: true }).selectOption("0");
    await page.setViewportSize({ width: 390, height: 844 });
    await panel.getByLabel("进展时间 3").scrollIntoViewIfNeeded();
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
      "episode editor fits phone width",
    );
    await page.screenshot({ path: join(output, "episode-mobile.png") });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await panel.getByLabel("结束日期", { exact: true }).fill("2026-11-13");
    await panel.getByLabel("结束时刻", { exact: true }).fill("2026-11-13T10:00");
    await panel.getByRole("button", { name: "记录或结束发作" }).click();
    await panel.getByText("已保存发作记录。").waitFor();
    const savedEpisode = (await pool.query("select * from symptom_episodes where title='合成跨区进展'")).rows;
    assert.equal(savedEpisode.length, 1);
    assert.deepEqual(savedEpisode[0].points, [
      originalPoints[1],
      originalPoints[0],
      { at: "2026-11-13T01:30:00.000Z", severity: 0 },
    ]);
    await panel.getByLabel("操作", { exact: true }).selectOption({ label: "期间的发作" });
    await panel.getByRole("button", { name: "查询", exact: true }).click();
    await episode.getByText(/已结束.*120 分钟.*3 条进展.*最近评分 0\/10.*最高 6\/10/).waitFor();
    await page.goto(origin + "?tab=record&section=health#episodes");
    await page.locator("#episodes").getByText("合成跨区进展", { exact: true }).waitFor();
    await page.goto(origin + "?tab=record&section=food#meal-templates");
    await page.locator("#meal-templates").getByText("新建餐食模板", { exact: true }).waitFor();
    console.log("PASS cross-zone edits preserve note-only points, subsecond times and zero scores");

    await page.goto(origin + "?tab=plan&section=travel");
    const diary = page
      .locator("details")
      .filter({ has: page.locator("summary", { hasText: "旅行小记" }) })
      .first();
    await diary.locator("summary").first().click();
    await diary.getByLabel("操作", { exact: true }).selectOption({ label: "保存私人小记" });
    await diary.getByRole("option", { name: /合成长周末/ }).click();
    await diary.getByLabel("小记日期").fill("2026-11-13");
    const visits = diary.getByLabel("选择到访");
    await visits.selectOption({ label: "河边步道" });
    assert.equal(await visits.locator("option", { hasText: "次日博物馆" }).count(), 0);
    await diary.getByLabel("关联类型").selectOption({ label: "照片" });
    await diary.getByRole("option", { name: /步道照片/ }).click();
    await diary.getByLabel("关联类型").selectOption({ label: "录音" });
    await diary.getByLabel("选择录音").selectOption({ label: "步道录音" });
    await diary.getByLabel("小记内容").fill("沿河散步");
    await diary.getByRole("button", { name: "保存私人小记", exact: true }).click();
    await diary.getByText(/已保存 ·/).waitFor();
    const entries = await queries.tripDiary(context, { trip_id: tripId });
    const keptRefs = [
      { kind: "photo", id: photo.actual_values.library_item_id },
      { kind: "audio", id: segmentId },
    ];
    assert.deepEqual(
      entries.items[0].refs.map(({ kind, id }) => ({ kind, id })),
      [{ kind: "visit", id: visit.actual_values.visit_id }, ...keptRefs],
    );
    await diary.getByLabel("操作", { exact: true }).selectOption({ label: "按天翻小记" });
    await diary.getByRole("button", { name: "查询", exact: true }).click();
    await diary.getByRole("button", { name: "编辑小记" }).click();
    await diary.getByRole("button", { name: "移除 河边步道" }).click();
    await diary.getByRole("button", { name: "保存私人小记", exact: true }).click();
    await diary.getByText(/已保存 ·/).waitFor();
    assert.deepEqual(
      (await queries.tripDiary(context, { trip_id: tripId })).items[0].refs.map(({ kind, id }) => ({
        kind,
        id,
      })),
      keptRefs,
    );

    await page.goto(origin + "?tab=plan&section=supplies");
    await page.getByText("补录折叠订单中的商品", { exact: true }).click();
    await page.getByRole("textbox", { name: "查找购买记录" }).fill("茶包");
    await page.getByRole("option", { name: /茶包等多件/ }).click();
    await page.getByLabel("折叠摘要商品").selectOption({ label: "茶包等多件" });
    await page.getByLabel("具体商品名").fill("合成绿茶");
    await page.getByLabel("总数量").fill("8");
    await page.getByRole("button", { name: "补录商品", exact: true }).click();
    await page.getByText("商品明细已补录。", { exact: true }).waitFor();
    assert.equal(
      (await pool.query("select detail_role from purchase_items where raw_name='茶包等多件'")).rows[0]
        .detail_role,
      "folded_summary",
    );
    const supplies = page.locator(".consumables-panel");
    await supplies.getByLabel("名称", { exact: true }).fill("一袋燕麦");
    await supplies.getByLabel("使用状态").selectOption("in_use");
    await supplies.getByText("饮食自动扣减", { exact: true }).click();
    await supplies.getByLabel("扣减方式").selectOption("food_ref");
    await supplies.getByRole("option", { name: /原味燕麦/ }).click();
    await supplies.getByRole("button", { name: "保存消耗品" }).click();
    await supplies.getByText("消耗品已保存", { exact: true }).waitFor();
    assert.equal(
      (await pool.query("select match_value from use_cycles where item_name='一袋燕麦'")).rows[0].match_value,
      food.actual_values.food_id,
    );

    let release;
    const hold = new Promise((resolve) => {
      release = resolve;
    });
    await page.route("**/api/life/reviews?*", async (route) => {
      await hold;
      await route.continue();
    });
    await page.goto(origin + "?tab=plan&section=reviews");
    await page.getByText("正在读取复盘…", { exact: true }).waitFor();
    assert.equal(await page.getByText("没有符合条件的复盘。", { exact: true }).count(), 0);
    release();
    const review = page.locator(".life-reviews");
    await review.getByText("4.125", { exact: true }).first().waitFor();
    await review.getByText("净现金流", { exact: true }).last().waitFor();
    await review
      .locator("summary")
      .filter({ hasText: /^记录覆盖率$/u })
      .click();
    await review.getByText("证据是否截断", { exact: true }).first().waitFor();
    assert.equal(await review.getByText("net cashflow").count(), 0);
    await page.goto(origin + "?tab=plan&section=import&period=2026-11");
    await page.getByRole("heading", { name: "账单导入复核" }).waitFor();
    const canonical = new URL(page.url());
    assert.equal(canonical.searchParams.get("tab"), "record");
    assert.equal(canonical.searchParams.get("section"), "money");
    assert.equal(canonical.searchParams.get("money_tab"), "imports");
    assert.equal(canonical.searchParams.get("period"), "2026-11");
    await page.getByRole("button", { name: "消费明细", exact: true }).click();
    await page.getByRole("button", { name: "查找功能", exact: true }).click();
    await page.getByRole("link", { name: /账单导入与核对/ }).click();
    await page.getByRole("heading", { name: "账单导入复核" }).waitFor();
    await pool.query(
      `insert into notifications(id,subject_id,source_type,source_id,kind,redacted_title,redacted_body,scheduled_at)
      select 'notice_retry_'||n,$1,'manual','manual_retry_'||n,'reminder','合成提醒'||n,'合成内容',now()
      from generate_series(1,21) n`,
      [context.subjectId],
    );
    const button = (root, name) => root.getByRole("button", { name, exact: true });
    const failOnce = (path) => page.route(path, (route) => route.fulfill({ status: 503 }), { times: 1 });
    await page.goto(origin);
    const inbox = page.getByRole("region", { name: "提醒与静默" });
    await button(inbox, "加载更多提醒").waitFor();
    await failOnce("**/api/notifications?*");
    await button(inbox, "刷新提醒").click();
    await button(inbox, "重试").click();
    await inbox.getByText("正在读取提醒…").waitFor({ state: "detached" });
    assert.equal(await inbox.locator("li").count(), 20, "retrying a refresh must replace page one");
    await failOnce("**/api/notifications?*");
    await button(inbox, "加载更多提醒").click();
    await button(inbox, "重试").click();
    await inbox.locator("li").nth(20).waitFor();
    // The previous date rollover fixture uses a fixed historic clock.
    await page.clock.setFixedTime(new Date());
    await button(inbox, "延后").first().click();
    const targetTime = await inbox.getByLabel("下次提醒时间").inputValue();
    await button(inbox, "明天 09:00").click();
    await inbox.getByText("提醒已延后至 " + targetTime.replace("T", " ") + "。").waitFor();

    await pool.query(
      `insert into life_projects(id,subject_id,title,goal,state)
      select 'project_retry_'||n,$1,'重试项目'||n,'核对进度','active' from generate_series(1,21) n`,
      [context.subjectId],
    );
    await page.goto(origin + "?tab=plan&section=projects");
    const projects = page.locator(".life-projects");
    await button(projects, "加载更多项目").waitFor();
    await failOnce("**/api/life/projects?*");
    await button(projects, "暂停").first().click();
    await button(projects, "重新读取项目").click();
    await projects.locator(".status.paused").waitFor();
    assert.equal(await projects.locator(".project-list>li").count(), 20);
    await failOnce("**/api/life/projects?*");
    await button(projects, "加载更多项目").click();
    await button(projects, "重新读取项目").click();
    await projects.locator(".project-list>li").nth(20).waitFor();
    const project = projects.locator(".project-list>li").nth(20);
    const selected = await project.locator(".project-title b").innerText();
    await button(project, "＋ 添加到此项目").click();
    await projects.locator("input:focus").waitFor();
    assert.equal(await projects.locator(".review-range select option:checked").innerText(), selected);
    await projects.getByLabel("下一步").fill("确定回程车次");
    await button(projects, "添加行动").click();
    await projects.getByLabel("搜索项目").fill("确定回程车次");
    await projects.locator(".project-title").getByText(selected, { exact: true }).waitFor();
    await projects.locator(".action-list").getByText("确定回程车次").waitFor();
    await page.route("**/api/capabilities", async (route) => {
      const response = await route.fetch(),
        body = await response.json();
      body.capabilities = body.capabilities.filter((item) => item.name !== "life.save_project");
      await route.fulfill({ response, json: body });
    });
    await page.reload();
    await button(projects, "＋ 添加到此项目").first().click();
    await projects.getByLabel("下一步").waitFor();
    assert.equal(await button(projects, "编辑").count(), 0);
    assert.deepEqual(errors, []);
    console.log(
      "个人记录 Web 验证通过 · 跨时区记录、翻页选择、退款分配、容器二维码、旅行小记、购买补录、复盘、旧账单链接、项目和提醒重试",
    );
  } finally {
    await web?.close();
    await unitOfWork.close();
  }
});
