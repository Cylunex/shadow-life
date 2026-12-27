import assert from "node:assert/strict";
import { startOfflineWeb } from "./offline-web.mjs";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { withOfflinePostgres } from "./offline-postgres.mjs";
const root = resolve(import.meta.dirname, "..");
const { PostgresUnitOfWork, migrate } = await import(`${root}/server/database/src/index.ts`);
const { CommandExecutor, QueryService, sha256Fingerprinter, systemClock, uuidIds } = await import(
  `${root}/server/kernel/src/index.ts`
);
const { capabilityRegistry } = await import(`${root}/shared/contracts/src/index.ts`);
const { createApp } = await import(`${root}/server/api/src/app.ts`);
const output =
  process.env.SHADOW_WEB_TEST_ARTIFACTS ?? (await mkdtemp(join(tmpdir(), "life-travel-reservations-")));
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
      clientId: "client_travel_fixture",
      traceId: "trace_travel_fixture",
      effects: new Set(Object.values(capabilityRegistry).flatMap((value) => value.possibleEffects)),
    };
    const run = (capability, input) =>
      executor.execute(ctx, {
        protocol: "shadow.command",
        capability,
        command_id: `cmd_${randomUUID()}`,
        input,
      });
    const a = await run("travel.create_trip", {
      title: "江南双城行",
      starts_on: "2026-10-27",
      ends_on: "2026-10-29",
      time_zone: "Asia/Shanghai",
    });
    const b = await run("travel.create_trip", {
      title: "下一次旅行",
      starts_on: "2026-11-01",
      ends_on: "2026-11-02",
      time_zone: "Asia/Shanghai",
    });
    const tripId = String(a.actual_values.trip_id),
      otherId = String(b.actual_values.trip_id);
    const reserve = (title, fields = {}) =>
      run("travel.add_reservation", {
        trip_id: tripId,
        title,
        reservation_type: "hotel",
        state: "confirmed",
        visibility: "private",
        starts_at: "2026-10-27T07:00:00Z",
        ends_at: "2026-10-29T03:00:00Z",
        ...fields,
      });
    await reserve("湖畔两晚住宿", { confirmation_code: "SYNTHETIC-BOOKING" });
    await reserve("候补住宿", { state: "waitlisted" });
    await reserve("取消的酒店", { state: "cancelled" });
    await reserve("夜间列车", {
      reservation_type: "rail",
      starts_at: "2026-10-27T15:00:00Z",
      ends_at: "2026-10-28T00:30:00Z",
      origin: "上海",
      destination: "杭州",
      service_number: "T100",
      seat: "05A",
    });
    await reserve("早间入场", {
      reservation_type: "activity",
      starts_at: "2026-10-28T00:00:00Z",
      ends_at: "2026-10-28T01:00:00Z",
    });
    await reserve("出发前一晚", { starts_at: "2026-10-26T07:00:00Z", ends_at: "2026-10-27T03:00:00Z" });
    await reserve("待定活动", {
      reservation_type: "activity",
      starts_at: undefined,
      ends_at: undefined,
      state: "pending",
    });
    const wrong = await reserve("不应显示的误录");
    await run("travel.void_reservation", {
      reservation_id: wrong.actual_values.reservation_id,
      expected_revision: 1,
      reason: "合成回归作废",
    });
    await run("travel.add_reservation", {
      trip_id: otherId,
      title: "另一旅程专属预订",
      reservation_type: "activity",
      state: "pending",
      visibility: "private",
    });
    await run("travel.set_day_plan", {
      trip_id: tripId,
      plan_date: "2026-10-28",
      items: [
        { title: "西湖散步", starts_at: "2026-10-28T01:00:00Z" },
        { title: "杭州东站", starts_at: "2026-10-28T10:00:00Z" },
      ],
    });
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
    page.setDefaultTimeout(15000);
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (/same key|unique.*key|React error/i.test(message.text())) errors.push(message.text());
    });
    await page.route("**/*", async (route) => {
      const requestUrl = route.request().url();
      if (!requestUrl.startsWith(origin) && !requestUrl.startsWith("data:")) {
        external.push(requestUrl);
        await route.abort();
      } else await route.continue();
    });
    const screenshot = async (name) => {
      await page.screenshot({ path: `${output}/${name}.png`, fullPage: true });
      const overflow = await page.evaluate(() =>
        [...document.querySelectorAll("body *")]
          .filter((el) => el.getBoundingClientRect().right > innerWidth + 1)
          .map((el) => ({ tag: el.tagName, cls: el.className, width: el.getBoundingClientRect().width }))
          .slice(0, 15),
      );
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        `${name} must fit viewport: ${JSON.stringify(overflow)}`,
      );
    };
    await page.goto(`${origin}?tab=plan&section=travel&trip=${tripId}`);
    const panel = page.getByRole("region", { name: "旅行预订" });
    await panel.getByText("湖畔两晚住宿", { exact: true }).waitFor();
    await page.getByLabel("行程日期").selectOption("2026-10-28");
    await panel.getByText("夜间列车", { exact: true }).waitFor();
    await panel.getByText("与「早间入场」时间重叠 30 分钟", { exact: true }).waitFor();
    await panel.getByText("与「夜间列车」时间重叠 30 分钟", { exact: true }).waitFor();
    const destination = page.getByRole("region", { name: "目的地卡" });
    await destination.getByRole("button", { name: "编辑目的地卡" }).click();
    await destination.getByLabel("当地名称").fill("Lake Inn");
    await destination.getByLabel("街道地址").fill("湖畔路8号");
    await destination.getByLabel("入口说明").fill("从北门入");
    await destination.getByRole("button", { name: "保存目的地", exact: true }).click();
    await destination.getByText(/湖畔路8号/).waitFor();
    await destination.getByRole("button", { name: "给司机看" }).click();
    const driver = page.getByRole("dialog", { name: "给司机看的目的地" });
    await driver.getByText("Lake Inn").waitFor();
    assert.ok(!(await driver.textContent()).includes("SYNTHETIC-BOOKING"));
    await driver.getByRole("button", { name: "关闭大字卡" }).click();
    const cardDownload = page.waitForEvent("download");
    await destination.getByRole("button", { name: "保存离线目的地卡" }).click();
    await (await cardDownload).saveAs(output + "/driver.html");
    const { readFile: readCard } = await import("node:fs/promises");
    const savedCard = await readCard(output + "/driver.html", "utf8");
    assert.ok(savedCard.includes("从北门入"));
    assert.ok(!savedCard.includes("SYNTHETIC-BOOKING"));
    assert.ok(!savedCard.includes("夜间列车"));
    const connections = page.getByRole("region", { name: "行程衔接" });
    await connections.getByRole("button", { name: "添加衔接" }).click();
    await connections.getByLabel("要赶到哪里").selectOption({ label: "杭州东站" });
    const departure = connections.getByLabel("预计离开");
    await departure.fill("2026-10-28T16:30");
    await connections.getByLabel("交通方式").selectOption("metro");
    await connections.getByLabel("交通分钟").fill("45");
    await connections.getByLabel("提前到达分钟").fill("25");
    await connections.getByRole("button", { name: "保存衔接" }).click();
    await connections.getByText("可机动 20 分钟", { exact: true }).waitFor();
    await connections.getByRole("button", { name: "调整估时" }).click();
    await departure.fill("2026-10-28T17:00");
    await connections.getByRole("button", { name: "保存衔接" }).click();
    await connections.getByText("来不及，差 10 分钟", { exact: true }).waitFor();
    assert.equal(await panel.locator(".reservation-night").count(), 1);
    assert.equal(await panel.getByText("取消的酒店", { exact: true }).count(), 0);
    assert.match(await panel.textContent(), /候补/);
    await panel.getByText("未定时间 · 1 项", { exact: true }).click();
    await panel.getByText("待定活动", { exact: true }).waitFor();
    const hotel = panel.locator("li").filter({ hasText: "湖畔两晚住宿" });
    await hotel.getByText("查看确认号与座位", { exact: true }).click();
    await hotel.getByText("SYNTHETIC-BOOKING", { exact: true }).waitFor();
    await screenshot("reservations-desktop");
    await panel.screenshot({ path: `${output}/reservation-panel-desktop.png` });
    await page.getByLabel("行程日期").selectOption("2026-10-29");
    await panel.getByText("湖畔两晚住宿", { exact: true }).waitFor();
    assert.equal(await panel.locator(".reservation-night").count(), 0);
    assert.match(await panel.textContent(), /退房日/);
    await page.getByLabel("行程日期").selectOption("2026-10-26");
    await panel.getByText("出发前一晚", { exact: true }).waitFor();
    assert.equal(await page.getByRole("button", { name: "安排当天", exact: true }).count(), 0);
    await panel.getByLabel("预订范围").selectOption("all");
    await panel.getByText("取消的酒店", { exact: true }).waitFor();
    assert.equal(await panel.getByText("不应显示的误录", { exact: true }).count(), 0);
    console.log(
      "PASS per-day hotel continuity, checkout, overnight arrival, cancelled state, unknown time, private detail and outside-trip dates",
    );

    await page.getByText("新建、预订与到访", { exact: true }).click();
    await page.getByRole("button", { name: "＋ 预订", exact: true }).click();
    await page.getByLabel("预订名称", { exact: true }).fill("新候补车票");
    await page.getByLabel("类型").selectOption("rail");
    await page.getByLabel("预订状态").selectOption("waitlisted");
    await page.getByLabel("出发地（可选）", { exact: true }).fill("上海");
    await page.getByLabel("目的地（可选）", { exact: true }).fill("杭州");
    await page.getByLabel("班次（可选）", { exact: true }).fill("G200");
    await page.getByLabel("座位（可选）", { exact: true }).fill("待分配");
    await page.setViewportSize({ width: 390, height: 844 });
    await screenshot("reservation-form-narrow");
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.getByRole("button", { name: "直接保存", exact: true }).click();
    await panel.getByText("新候补车票", { exact: true }).waitFor();
    const saved = (
      await pool.query(
        "select state,origin,destination,service_number,seat from reservations where title='新候补车票'",
      )
    ).rows;
    assert.deepEqual(saved, [
      { state: "waitlisted", origin: "上海", destination: "杭州", service_number: "G200", seat: "待分配" },
    ]);
    assert.equal((await pool.query("select count(*)::int n from money_entries")).rows[0].n, 0);
    assert.equal((await pool.query("select count(*)::int n from visits")).rows[0].n, 0);
    console.log(
      "PASS reservation creation uses the command receipt and preserves waitlist without inventing payments or visits",
    );

    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByLabel("行程日期").selectOption("2026-10-28");
    await panel.getByLabel("预订范围").selectOption("day");
    await panel.getByText("夜间列车", { exact: true }).waitFor();
    await screenshot("reservations-narrow");
    await panel.screenshot({ path: `${output}/reservation-panel-narrow.png` });
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "下载离线行程单", exact: true }).click();
    const download = await downloadPromise;
    await download.saveAs(`${output}/trip.html`);
    const { readFile } = await import("node:fs/promises");
    const offline = await readFile(`${output}/trip.html`, "utf8");
    assert.ok(!offline.includes("不应显示的误录"));
    assert.ok(offline.includes("退房日"));
    assert.ok(offline.includes("与「夜间列车」时间重叠 30 分钟"));
    assert.ok(offline.includes("新候补车票"));
    assert.ok(offline.includes("来不及，差 10 分钟"));
    const offlinePage = await context.newPage();
    await offlinePage.setContent(offline);
    await context.setOffline(true);
    await offlinePage.getByRole("heading", { name: "江南双城行", exact: true }).waitFor();
    assert.ok(await offlinePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await offlinePage.screenshot({ path: `${output}/offline-narrow.png`, fullPage: true });
    await context.setOffline(false);
    await offlinePage.close();
    console.log("PASS desktop/390px layout and real download usable offline");

    let fail = true;
    await page.route(`**/api/travel/trips/${otherId}`, async (route) => {
      if (fail)
        await route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({ message: "合成临时读取失败" }),
        });
      else await route.continue();
    });
    await page.getByLabel("当前旅程").selectOption(otherId);
    await panel.getByRole("button", { name: "重试读取预订" }).waitFor();
    assert.equal(await panel.getByText("湖畔两晚住宿", { exact: true }).count(), 0);
    fail = false;
    await panel.getByRole("button", { name: "重试读取预订" }).click();
    await panel.getByText("未定时间 · 1 项", { exact: true }).waitFor();
    await panel.getByText("未定时间 · 1 项", { exact: true }).click();
    await panel.getByText("另一旅程专属预订", { exact: true }).waitFor();
    await page.unroute(`**/api/travel/trips/${otherId}`);
    let release, started;
    const gate = new Promise((resolve) => (release = resolve)),
      requested = new Promise((resolve) => (started = resolve));
    await page.route(`**/api/travel/trips/${tripId}`, async (route) => {
      const response = await route.fetch();
      started();
      await gate;
      await route.fulfill({ response }).catch(() => {});
    });
    await page.getByLabel("当前旅程").selectOption(tripId);
    await requested;
    await page.getByLabel("当前旅程").selectOption(otherId);
    await panel.getByText("未定时间 · 1 项", { exact: true }).waitFor();
    release();
    await page.unroute(`**/api/travel/trips/${tripId}`, { behavior: "wait" });
    await panel.getByText("未定时间 · 1 项", { exact: true }).click();
    await panel.getByText("另一旅程专属预订", { exact: true }).waitFor();
    assert.equal(await panel.getByText("湖畔两晚住宿", { exact: true }).count(), 0);
    console.log("PASS detail load failure/retry and delayed response cannot cross trip selection");
    const booking = panel.locator(".reservation-cards li").filter({ hasText: "另一旅程专属预订" });
    await booking.getByText("作废预订", { exact: true }).click();
    const voidForm = booking.getByRole("form", { name: "作废预订" });
    await voidForm.getByLabel("作废原因").fill("误录的合成预订");
    await voidForm.getByRole("button", { name: "确认作废" }).click();
    await booking.waitFor({ state: "detached" });
    assert.equal(
      (
        await pool.query(
          "select voided_at is not null as voided from reservations where title='另一旅程专属预订'",
        )
      ).rows[0].voided,
      true,
    );
    console.log("PASS reservation void updates the original revision and refreshes the trip");
    assert.deepEqual(errors, []);
    assert.deepEqual(external, []);
    await writeFile(
      `${output}/result.json`,
      JSON.stringify({ passed: true, pageErrors: errors, externalRequests: external }, null, 2),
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
