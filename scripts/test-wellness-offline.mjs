import assert from "node:assert/strict";
import { startOfflineWeb } from "./offline-web.mjs";
import { mkdtemp, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { withOfflinePostgres } from "./offline-postgres.mjs";
const root = resolve(import.meta.dirname, "..");
const { PostgresUnitOfWork, migrate, normalizeHealthRaw } = await import(
  `${root}/server/database/src/index.ts`
);
const { CommandExecutor, QueryService, sha256Fingerprinter, systemClock, uuidIds } = await import(
  `${root}/server/kernel/src/index.ts`
);
const { capabilityRegistry } = await import(`${root}/shared/contracts/src/index.ts`);
const { AssetService } = await import(`${root}/server/database/src/asset-service.ts`);
const { createApp } = await import(`${root}/server/api/src/app.ts`);
const output = await mkdtemp(join(tmpdir(), "life-wellness-browser-"));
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
    const ctx = {
      actorId: "subject_example",
      subjectId: "subject_example",
      clientId: "client_wellness_fixture",
      traceId: "trace_wellness_fixture",
      effects: new Set(Object.values(capabilityRegistry).flatMap((value) => value.possibleEffects)),
    };
    const run = (capability, input) =>
      executor.execute(ctx, {
        protocol: "shadow.command",
        capability,
        command_id: `cmd_${randomUUID()}`,
        input,
      });
    const date = "2026-10-23";
    const lunch = await run("life.record_meal", {
      occurred_on: date,
      time_zone: "Asia/Shanghai",
      meal_type: "lunch",
      items: [
        { name: "白米饭", energy_kcal: "600", protein_g: "25", consumed_fraction: "0.5" },
        { name: "蒸红薯" },
      ],
    });
    await run("health.record_measurement", {
      metric: "weight",
      value: "70.5",
      unit: "kg",
      occurred_on: date,
      time_zone: "Asia/Shanghai",
    });
    for (const [id, kg, hour] of [
      ["morning", "70", "01"],
      ["evening", "72", "14"],
    ]) {
      const raw = await run("health.ingest_raw", {
        source_type: "scale",
        source_instance_key: "browser-fixture-scale",
        source_fingerprint: "synthetic-scale",
        record_type: "body",
        client_record_id: id,
        record_version: 1,
        sync_epoch: 1,
        change_kind: "upsert",
        parse_version: "health-normalizer",
        payload: {
          occurred_on: date,
          occurred_at: date + "T" + hour + ":00:00Z",
          time_zone: "Asia/Shanghai",
          group_kind: "measurement",
          observations: [{ metric_key: "weight", value: kg, unit: "kg", original_field: "fixture:weight" }],
        },
      });
      assert.equal((await normalizeHealthRaw(pool, raw.actual_values.raw_id, 1)).state, "completed");
    }
    const before = (await pool.query("select count(*)::int n from operations")).rows[0].n;
    const app = createApp({ unitOfWork, executor, queries, developmentAuth: true });
    web = await startOfflineWeb(app);
    const { browser, origin } = web;
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
      timezoneId: "Asia/Shanghai",
    });
    page = await context.newPage();
    const errors = [],
      external = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/*", async (route) => {
      const requestUrl = route.request().url();
      if (
        !requestUrl.startsWith(origin) &&
        !requestUrl.startsWith("data:") &&
        !requestUrl.startsWith("blob:" + origin + "/")
      ) {
        external.push(requestUrl);
        await route.abort();
      } else await route.continue();
    });
    await page.goto(`${origin}?tab=record&section=health`);
    const panel = page.getByRole("region", { name: "健康与饮食复盘" });
    await panel.getByLabel("截至日期").fill(date);
    await panel.getByText("300", { exact: true }).waitFor();
    assert.match(await panel.textContent(), /1 \/ 2 项/);
    await panel.getByText(/按合起来的份量打主食/).waitFor();
    assert.match(await panel.textContent(), /未知 · 0 天/);
    await panel.getByText("逐日记录与来源（7 天）", { exact: true }).click();
    await panel.screenshot({ path: `${output}/desktop.png` });
    await panel.getByRole("button", { name: "30 天", exact: true }).click();
    await panel.getByText("逐日记录与来源（30 天）", { exact: true }).waitFor();
    let fail = true;
    await page.route("**/api/life/wellness-review?**", async (route) => {
      if (fail) {
        fail = false;
        await route.fulfill({ status: 503, body: "unavailable" });
      } else await route.continue();
    });
    await panel.getByRole("button", { name: "90 天", exact: true }).click();
    await panel.getByRole("alert").waitFor();
    assert.equal(
      await panel.getByText("逐日记录与来源（30 天）", { exact: true }).count(),
      0,
      "failed filters cannot display stale result",
    );
    await panel.getByRole("button", { name: "重试", exact: true }).click();
    await panel.getByText("逐日记录与来源（90 天）", { exact: true }).waitFor();
    await page.unroute("**/api/life/wellness-review?**");
    await page.setViewportSize({ width: 390, height: 844 });
    await panel.getByRole("button", { name: "7 天", exact: true }).click();
    await panel.getByText("逐日记录与来源（7 天）", { exact: true }).waitFor();
    await panel.getByText("逐日记录与来源（7 天）", { exact: true }).click();
    await panel.screenshot({ path: `${output}/narrow.png` });
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      "narrow layout must not overflow",
    );
    await panel.getByRole("img", { name: /近四周晨重和晚重/ }).waitFor();
    await panel.getByText("查看称重数据").click();
    await panel.getByRole("link", { name: "70 kg", exact: true }).click();
    await page.waitForURL(/domain=health.*kind=observation/);
    assert.equal((await pool.query("select count(*)::int n from operations")).rows[0].n, before);
    await page.goto(`${origin}?tab=record&section=health`);
    await panel.getByLabel("截至日期").fill(date);
    const morning = page.getByRole("region", { name: "睡眠与晨起感受" });
    await morning.getByLabel("查看截至").fill(date);
    await morning.getByLabel("精力（0–10）").fill("0");
    await morning.getByLabel("备注").fill("逐日晨评回读");
    await morning.getByRole("button", { name: /^未填晨评/ }).click();
    await morning.getByRole("button", { name: /^2026-10-22 / }).click();
    assert.equal(await morning.getByLabel("备注").inputValue(), "");
    await morning.getByRole("button", { name: "2026-10-23 草稿" }).click();
    assert.equal(await morning.getByLabel("备注").inputValue(), "逐日晨评回读");
    assert.equal(await morning.getByLabel("精力（0–10）").inputValue(), "0");
    await morning.getByRole("button", { name: /^全部 14 天/ }).click();
    const savePath = "**/api/commands/health.save_morning_checkin";
    const submitted = page.waitForRequest(savePath),
      release = Promise.withResolvers();
    await page.route(
      savePath,
      async (route) => {
        await release.promise;
        await route.continue();
      },
      { times: 1 },
    );
    await morning.getByRole("button", { name: "保存晨评" }).click();
    await submitted;
    await morning.getByLabel("备注").fill("保存期间补写的内容");
    release.resolve();
    await morning.getByText(/首次填写于/).waitFor();
    const averages = morning.getByRole("table");
    await averages.getByRole("row").filter({ hasText: "近 7 天" }).getByText("0.0 (1)").waitFor();
    await averages.getByRole("row").filter({ hasText: "前 7 天" }).waitFor();
    assert.equal(await morning.getByLabel("精力（0–10）").inputValue(), "0");
    assert.equal(await morning.getByLabel("备注").inputValue(), "保存期间补写的内容");
    await morning.getByLabel("备注").fill("保留我的更正");
    await run("health.save_morning_checkin", {
      wake_date: date,
      time_zone: "Asia/Shanghai",
      filled_at: new Date().toISOString(),
      energy_level: 2,
      sleep_quality: null,
      notes: "另一端填写",
      expected_revision: 1,
    });
    await morning.getByRole("button", { name: "保存晨评" }).click();
    await Promise.all([
      page.waitForResponse(
        (response) => response.url().includes("/api/health/morning-window") && response.ok(),
      ),
      morning.getByRole("button", { name: "重新读取" }).click(),
    ]);
    assert.equal(await morning.getByLabel("备注").inputValue(), "保留我的更正");
    await morning.getByRole("button", { name: "保存晨评" }).click();
    await morning.getByRole("alert").waitFor({ state: "detached" });

    const diary = panel.getByRole("region", { name: "饮食记录完整性" });
    await diary.getByRole("button", { name: "已吃完并记全" }).click();
    await diary.getByText(/已基本记全 · 热量/).waitFor();
    await diary.getByRole("button", { name: "还有漏记" }).click();
    await diary.getByText(/还有漏记 · 热量/).waitFor();
    const weekly = panel.getByRole("region", { name: "每周一个行动" });
    await weekly.getByLabel("下一周想做的一件事").fill("周三晚饭后散步一次");
    await weekly.getByRole("button", { name: "保存下周行动" }).click();
    await weekly.getByText("周三晚饭后散步一次 · 尚未记录执行结果").waitFor();
    await panel.getByLabel("截至日期").fill("2026-10-30");
    await weekly.getByRole("button", { name: "记为已完成" }).click();
    await weekly.getByText("周三晚饭后散步一次 · 已完成").waitFor();
    await panel.getByLabel("截至日期").fill("2026-11-05");
    await weekly.getByText("周三晚饭后散步一次 · 已完成").waitFor();
    assert.equal(
      (
        await pool.query(
          "select count(*)::int n from agent_intentions where business_key like 'wellness.week.%'",
        )
      ).rows[0].n,
      1,
    );
    const proof = await new AssetService(pool).store(
      ctx.subjectId,
      "image/png",
      Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jWZkAAAAASUVORK5CYII=",
        "base64",
      ),
    );
    const purchase = await run("life.record_purchase", {
      source: { kind: "receipt", asset_version_id: proof.asset_version_id, captured_on: date },
      scene: "online_purchase",
      occurred_on: date,
      time_zone: "Asia/Shanghai",
      items: [{ raw_name: "合成耳机" }],
    });
    const purchaseQuery = new URLSearchParams({
      tab: "record",
      section: "timeline",
      domain: "money",
      kind: "purchase",
      id: purchase.actual_values.purchase_id,
      record_id: purchase.actual_values.record_id,
    });
    await page.goto(`${origin}?${purchaseQuery}`);
    await page.getByRole("button", { name: "合成耳机", exact: true }).click();
    await page.getByRole("link", { name: "查看合成耳机并设置售后期限" }).click();
    await page.getByRole("button", { name: "编辑成本、退货与保修期限" }).click();
    await page.getByLabel("保修截止", { exact: false }).fill("2027-10-23");
    await page.getByRole("button", { name: "保存物品" }).click();
    await page.getByText("保修至 2027-10-23", { exact: true }).waitFor();
    await page.getByRole("link", { name: "查看原订单与凭证 · 合成耳机" }).click();
    await page.waitForURL((url) => url.searchParams.get("record_id") === purchase.actual_values.record_id);
    await page.getByText("关联原件 · " + date, { exact: true }).click();
    await page.getByRole("img", { name: "消费记录原件" }).waitFor();
    await page.goto(
      `${origin}?tab=record&section=timeline&domain=meals&kind=meal&id=${lunch.actual_values.meal_id}`,
    );
    await page.getByText("实吃份量与估算依据", { exact: true }).click();
    await page.getByRole("table", { name: "本餐营养覆盖" }).waitFor();
    await page.getByRole("row").filter({ hasText: "300 kcal" }).waitFor();
    await run("life.remember_merchant_dish", {
      merchant: "只有菜单的店",
      dish: "合成蒸饺",
      evidence: { kind: "note", note: "合成菜单" },
    });
    await page.goto(`${origin}?tab=record&section=food&day=${date}`);
    await page.getByRole("link", { name: "门店菜单与菜品统计" }).click();
    const dining = page.getByRole("region", { name: "门店菜单与菜品统计" });
    assert.equal(await dining.getByLabel("截至日期").inputValue(), date);
    const stats = dining.getByRole("region", { name: "实吃菜品统计" });
    await stats.getByText("2 道菜 · 1 餐").waitFor();
    await dining.getByLabel("选择门店").selectOption("只有菜单的店");
    await stats.getByText("这段时间还没有实吃记录。").waitFor();
    await dining.getByRole("button", { name: "只有菜单的店 · 1 道菜", exact: true }).click();
    await dining.getByText("合成蒸饺", { exact: true }).waitFor();
    await dining.getByLabel("按名称打开门店").fill("合成食堂");
    await dining.getByRole("button", { name: "打开门店", exact: true }).click();
    const canteen = dining.getByRole("region", { name: "门店菜品档案" });
    await canteen.getByRole("button", { name: "收录菜品" }).click();
    await canteen.getByLabel("菜名", { exact: true }).fill("家常豆腐");
    await canteen.getByLabel("档口", { exact: true }).fill("自选档");
    await canteen.getByLabel("别名", { exact: true }).fill("蒸豆腐");
    await canteen.getByLabel("数量", { exact: true }).fill("1");
    await canteen.getByLabel("单位", { exact: true }).fill("平勺");
    await canteen.getByLabel("对应克重", { exact: true }).fill("60");
    await canteen.getByLabel("份量与营养依据", { exact: true }).fill("本人称重");
    await canteen.getByLabel("这次补充的出处", { exact: true }).fill("合成食堂样例");
    await canteen.getByRole("button", { name: "保存菜品" }).click();
    await canteen.getByText("1 平勺 · 60 g", { exact: true }).waitFor();
    await canteen.getByLabel("搜索菜名或别名").fill("蒸豆腐");
    await canteen.getByRole("button", { name: "查询菜单" }).click();
    await canteen.getByText("家常豆腐", { exact: true }).waitFor();
    await canteen.screenshot({ path: `${output}/menu-narrow.png` });
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      "meal and menu details fit the narrow layout",
    );
    const foodId = (
      await pool.query("select food_id from merchant_foods where subject_id=$1 and merchant=$2 and dish=$3", [
        ctx.subjectId,
        "合成食堂",
        "家常豆腐",
      ])
    ).rows[0].food_id;
    const tofu = { name: "家常豆腐", food_ref_id: foodId },
      once = Array.from({ length: 21 }, (_, n) => ({ name: "合成时蔬" + String(n + 1).padStart(2, "0") }));
    await run("life.record_meal", {
      occurred_on: "2026-10-22",
      time_zone: "Asia/Shanghai",
      meal_type: "lunch",
      items: [tofu, tofu, { name: "没吃的菜", consumed_fraction: "0" }, ...once],
    });
    const recent = await run("life.record_meal", {
      occurred_on: date,
      time_zone: "Asia/Shanghai",
      meal_type: "dinner",
      items: [tofu],
    });
    await dining.getByRole("button", { name: "菜品统计", exact: true }).click();
    await stats.getByText("22 道菜 · 2 餐").waitFor();
    const tofuRow = stats.getByRole("listitem").filter({ hasText: "家常豆腐" });
    await tofuRow.getByText("2 餐", { exact: true }).waitFor();
    await tofuRow.getByText("合成食堂 · 自选档").waitFor();
    assert.equal(await stats.getByRole("listitem").count(), 20);
    await stats.getByRole("button", { name: "加载更多菜品统计" }).click();
    await page.waitForFunction(() => document.querySelectorAll(".dish-statistics li").length === 22);
    assert.equal(await stats.getByText("没吃的菜", { exact: true }).count(), 0);
    await stats.getByLabel("搜索吃过的菜").fill("时蔬21");
    await stats.getByRole("button", { name: "搜索", exact: true }).click();
    await stats.getByText("1 道菜 · 1 餐").waitFor();
    await stats.getByText("合成时蔬21", { exact: true }).waitFor();
    await page.reload();
    await stats.getByText("合成时蔬21", { exact: true }).waitFor();
    assert.equal(await dining.getByLabel("选择门店").inputValue(), "合成食堂");
    await stats.getByRole("button", { name: "清除搜索" }).click();
    await tofuRow.getByRole("link").click();
    await page.waitForURL((url) => url.searchParams.get("id") === recent.actual_values.meal_id);
    await page.goBack();
    await stats.getByText("22 道菜 · 2 餐").waitFor();
    await dining.getByLabel("截至日期").fill("2026-09-01");
    await stats.getByText("这段时间还没有实吃记录。").waitFor();
    let failStats = true;
    await page.route("**/api/life/merchant-menu?**", async (route) => {
      if (failStats && new URL(route.request().url()).searchParams.get("stats") === "1") {
        await route.fulfill({ status: 503, body: "unavailable" });
      } else await route.continue();
    });
    await dining.getByLabel("截至日期").fill(date);
    await stats.getByRole("alert").waitFor();
    failStats = false;
    await stats.getByRole("button", { name: "重试统计" }).click();
    await stats.getByText("22 道菜 · 2 餐").waitFor();
    await page.unroute("**/api/life/merchant-menu?**");
    await dining.evaluate((node) => node.scrollIntoView({ block: "start", behavior: "instant" }));
    await page.screenshot({ path: `${output}/dish-statistics-narrow.png` });
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      "dish statistics fit a narrow screen",
    );
    await page.setViewportSize({ width: 1440, height: 1000 });
    await dining.evaluate((node) => node.scrollIntoView({ block: "start", behavior: "instant" }));
    await page.screenshot({ path: `${output}/dish-statistics-desktop.png` });
    await page.getByRole("button", { name: "查找功能" }).click();
    const directory = page.getByRole("dialog", { name: "全部功能" });
    await directory.getByRole("searchbox").fill("常吃");
    await directory.getByRole("button", { name: /门店菜单与菜品统计/ }).click();
    await stats.getByText("22 道菜 · 2 餐").waitFor();
    assert.deepEqual(errors, []);
    assert.deepEqual(external, []);
    await writeFile(
      `${output}/result.json`,
      JSON.stringify(
        {
          passed: true,
          cases: [
            "next-meal advice from the recorded food and partial nutrition",
            "scale chart and source links",
            "diary completeness writes and reread",
            "meal evidence and calorie coverage",
            "menu profile creation and alias lookup",
            "dish statistics navigation from diary and feature directory",
            "per-store counts, unique meals, zero intake and pagination",
            "dish search, shared URL and source meal",
            "dish date range, retry and 390px layout",
            "7/30/90 periods",
            "failure clears stale result and retry",
            "390px layout",
            "read-only browsing",
            "weekly goal and reported result across weeks",
            "purchase after-sales dates and return to order",
          ],
          errors,
          external,
        },
        null,
        2,
      ),
    );
    console.log(`PASS wellness browser; artifacts: ${output}`);
  } catch (error) {
    if (page) await page.screenshot({ path: `${output}/failure.png`, fullPage: true }).catch(() => {});
    console.log(`Failure artifacts: ${output}`);
    throw error;
  } finally {
    await web?.close();
    await unitOfWork.close();
  }
});
