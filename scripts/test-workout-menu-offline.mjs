import assert from "node:assert/strict";
import { startOfflineWeb } from "./offline-web.mjs";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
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
const output = process.env.SHADOW_WEB_TEST_ARTIFACTS ?? (await mkdtemp(join(tmpdir(), "life-workout-menu-")));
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
    await page.goto(origin);
    await page
      .getByRole("region", { name: "训练计划", exact: true })
      .getByRole("button", { name: "进入训练" })
      .click();
    const menu = page.getByRole("region", { name: "自选训练动作菜单" });
    await menu.waitFor();
    const panel = page.locator(".workout-panel");
    await panel.getByRole("heading", { name: "训练执行" }).waitFor();
    const nav = menu.getByRole("navigation", { name: "训练导航" });
    await nav.getByRole("button", { name: "动作库", exact: true }).click();
    await menu.getByLabel("器械", { exact: true }).selectOption("dumbbell");
    await menu.getByLabel("难度", { exact: true }).selectOption("easy");
    assert.equal(await menu.locator(".menu-exercises article").count(), 2);
    const pressCard = menu
      .locator(".menu-exercises article")
      .filter({ has: page.getByRole("heading", { name: "哑铃地板卧推", exact: true }) });
    await pressCard.getByRole("button", { name: "加入训练" }).click();
    await menu.getByRole("button", { name: "腰腹", exact: true }).click();
    await menu.getByLabel("器械", { exact: true }).selectOption("bodyweight");
    await menu
      .locator(".menu-exercises article")
      .filter({ has: page.getByRole("heading", { name: "鸟狗式", exact: true }) })
      .getByRole("button", { name: "加入训练" })
      .click();
    await menu
      .locator(".menu-exercises article")
      .filter({ has: page.getByRole("heading", { name: "鸟狗式", exact: true }) })
      .getByRole("button", { name: "✓ 已加入", exact: true })
      .waitFor();
    assert.match(
      await menu.locator(".training-basket").innerText(),
      /2 个动作/u,
      "both choices survive changing filters",
    );
    assert.equal((await pool.query("select count(*)::int n from health_workout_sessions")).rows[0].n, 0);
    await nav.getByRole("button", { name: "我的计划", exact: true }).click();
    await menu.getByText("编辑当前菜单与每周主题", { exact: true }).click();
    const createPlan = menu.getByRole("button", { name: "保存为新计划" });
    await page.route("**/api/health?item_types=workout_plan&*", (route) => route.fulfill({ status: 503 }), {
      times: 1,
    });
    await createPlan.click();
    await menu.getByRole("alert").filter({ hasText: "训练计划读取失败" }).waitFor();
    assert.equal(
      await createPlan.count(),
      0,
      "committed plan cannot be submitted again as new after a failed refresh",
    );
    await menu.getByRole("button", { name: "重新读取计划" }).click();
    await menu.getByRole("button", { name: "使用这个计划" }).waitFor();
    await menu.getByRole("status").filter({ hasText: "动作菜单已保存" }).waitFor();
    assert.equal((await pool.query("select count(*)::int n from workout_plans")).rows[0].n, 1);
    assert.equal((await pool.query("select count(*)::int n from health_workout_sessions")).rows[0].n, 0);
    await panel.getByRole("button", { name: "＋ 记录训练" }).click();
    await panel.getByLabel("关联计划").selectOption({ label: "居家力量 · 自选动作" });
    await panel.getByRole("button", { name: "收起录入" }).click();
    await nav.getByRole("button", { name: "今日训练", exact: true }).click();
    await menu.getByRole("button", { name: "开始训练" }).click();
    assert.equal(
      await menu.locator(".training-exercise-nav button").count(),
      2,
      "saving a menu must preserve the current combination",
    );
    assert.equal(
      await menu.locator(".training-exercise").count(),
      1,
      "execution shows the selected exercise",
    );
    const press = menu.getByRole("article", { name: "哑铃地板卧推训练", exact: true });
    await press.getByRole("button", { name: "下移" }).click();
    assert.equal(await press.count(), 1, "reordering keeps the same exercise active");
    await press.getByRole("button", { name: "上移" }).click();
    await menu.getByRole("button", { name: "2. 鸟狗式" }).click();
    await menu.getByRole("button", { name: "移除", exact: true }).click();
    assert.equal(await press.count(), 1, "removing the last exercise selects the preceding one");
    await nav.getByRole("button", { name: "动作库", exact: true }).click();
    await menu
      .locator(".menu-exercises article")
      .filter({ hasText: "鸟狗式" })
      .getByRole("button", { name: "加入训练" })
      .click();
    await nav.getByRole("button", { name: "今日训练", exact: true }).click();
    assert.equal(await menu.getByRole("button", { name: "结束并保存" }).isDisabled(), true);
    await press.getByLabel("哑铃地板卧推第1组次数", { exact: true }).fill("10");
    await press.getByLabel("哑铃地板卧推第1组每只哑铃公斤", { exact: true }).fill("4.5");
    // A populated input alone is not a completed set.
    await menu.getByText(/另有 1 组已填写但未确认/).waitFor();
    assert.equal(await menu.getByRole("button", { name: "结束并保存" }).isDisabled(), true);
    await press.getByRole("button", { name: "哑铃地板卧推第1组完成", exact: true }).click();
    await menu.getByText("已确认 1 个动作 · 1 组 · 10 次").waitFor();
    await menu.getByRole("complementary", { name: "组间休息" }).waitFor();
    await press.getByRole("button", { name: "加一组" }).click();
    assert.equal(await press.getByLabel("哑铃地板卧推第2组次数", { exact: true }).inputValue(), "10");
    assert.equal(
      await press.getByLabel("哑铃地板卧推第2组每只哑铃公斤", { exact: true }).inputValue(),
      "4.5",
    );
    await press.getByLabel("哑铃地板卧推第2组次数", { exact: true }).fill("8");
    await press.getByRole("button", { name: "哑铃地板卧推第2组完成", exact: true }).click();
    await press.getByRole("button", { name: "哑铃地板卧推第2组撤销完成", exact: true }).click();
    assert.equal(await press.getByLabel("哑铃地板卧推第2组次数", { exact: true }).isEnabled(), true);
    await press.getByRole("button", { name: "哑铃地板卧推第2组完成", exact: true }).click();
    await press.getByRole("button", { name: "加一组" }).click();
    await press.getByLabel("哑铃地板卧推第3组次数", { exact: true }).fill("12");
    await page.screenshot({ path: join(output, "workout-session-desktop.png"), fullPage: true });
    await page.reload();
    await menu.waitFor();
    await menu.getByRole("button", { name: "结束并保存 · 2 组", exact: true }).waitFor();
    assert.equal(
      await press.getByLabel("哑铃地板卧推第3组次数", { exact: true }).inputValue(),
      "12",
      "unfinished set stays a draft",
    );
    await page.clock.fastForward(65_000);
    await menu.getByText("休息结束", { exact: true }).waitFor();
    await page
      .getByRole("navigation", { name: "主要导航" })
      .getByRole("button", { name: "生活", exact: true })
      .click();
    await page
      .getByRole("region", { name: "训练计划", exact: true })
      .getByRole("button", { name: "进入训练" })
      .click();
    await menu.getByRole("button", { name: "结束并保存 · 2 组", exact: true }).waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    await press.scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(output, "workout-session-mobile.png") });
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      "mobile must not overflow",
    );
    await press.getByLabel("换动作").selectOption({ label: "鸟狗式" });
    const bird = menu.getByRole("article", { name: "鸟狗式训练" });
    await bird.getByLabel("鸟狗式第1组次数", { exact: true }).fill("6");
    await bird.getByRole("button", { name: "鸟狗式第1组完成", exact: true }).click();
    const submitted = page.waitForRequest(
      (request) =>
        request.method() === "POST" && request.url().endsWith("/api/commands/health.record_workout"),
    );
    await menu.getByRole("button", { name: "结束并保存 · 3 组", exact: true }).click();
    await menu.getByRole("status").filter({ hasText: "训练已保存" }).waitFor();
    await panel.locator(".workout-history li").filter({ hasText: "力量训练" }).waitFor();
    assert.match(await panel.locator(".workout-history").innerText(), /2026-10-19/u);
    const rows = (
      await pool.query(
        "select plan_id,detail,duration_minutes,calories_kcal,occurred_on from health_workout_sessions",
      )
    ).rows;
    assert.equal(rows.length, 1);
    assert.ok(rows[0].plan_id);
    assert.equal(rows[0].detail.strength_session.exercises.length, 2);
    assert.equal(
      rows[0].detail.strength_session.focus,
      "chest",
      "browsing core does not rewrite the chosen theme",
    );
    assert.equal(rows[0].detail.strength_session.exercises[0].exercise.id, "floor_press");
    assert.deepEqual(rows[0].detail.strength_session.exercises[0].sets, [
      { reps: 10, load_kg: "4.5" },
      { reps: 8, load_kg: "4.5" },
    ]);
    assert.deepEqual(rows[0].detail.strength_session.exercises[1].sets, [{ reps: 6 }]);
    const history = await app.request(
      "/api/health/exercise-history?id=floor_press&unit=reps&equipment=dumbbell",
      { headers: { authorization: "Bearer dev:subject_example" } },
    );
    assert.equal(history.status, 200);
    const sessions = (await history.json()).sessions;
    assert.equal(sessions.length, 1);
    assert.deepEqual(sessions[0].sets, rows[0].detail.strength_session.exercises[0].sets);
    assert.equal(rows[0].duration_minutes, null);
    assert.equal(rows[0].calories_kcal, null);
    await page.reload();
    await menu.getByRole("button", { name: "去选动作", exact: true }).waitFor();
    assert.equal(await press.count(), 0, "saved draft is not replayed");
    await nav.getByRole("button", { name: "动作库", exact: true }).click();
    await menu.getByLabel("搜索动作", { exact: true }).fill("飞鸟");
    await menu.getByRole("heading", { name: "站姿俯身反向飞鸟", exact: true }).waitFor();
    await page.screenshot({ path: join(output, "workout-library-mobile.png"), fullPage: true });
    await page.clock.fastForward(86_400_000);
    await page.reload();
    await nav.getByRole("button", { name: "动作库", exact: true }).click();
    await menu.getByLabel("搜索动作", { exact: true }).fill("哑铃地板卧推");
    await pressCard.getByRole("button", { name: "加入训练" }).click();
    await nav.getByRole("button", { name: "今日训练", exact: true }).click();
    await menu.getByRole("button", { name: "开始训练" }).click();
    // Another device logs newer workouts while this browser keeps an earlier draft.
    const loggedRequest = await submitted,
      original = loggedRequest.postDataJSON();
    const epochs = await loggedRequest.headerValue("x-shadow-write-epochs");
    for (const day of [21, 22, 23]) {
      const future = structuredClone(original);
      future.command_id = `cmd_workout_future_${day}`;
      future.input.occurred_on = `2026-10-${day}`;
      future.input.detail.strength_session.exercises[0].sets = [{ reps: day, load_kg: "7" }];
      const receipt = await app.request("/api/commands/health.record_workout", {
        method: "POST",
        headers: {
          authorization: "Bearer dev:subject_example",
          "content-type": "application/json",
          "x-shadow-write-epochs": epochs,
        },
        body: JSON.stringify(future),
      });
      assert.equal((await receipt.json()).status, "committed");
    }
    await page.reload();
    const reuse = press.getByRole("button", { name: "沿用上次 2 组" });
    await reuse.waitFor();
    const firstReps = press.getByLabel("哑铃地板卧推第1组次数", { exact: true });
    await firstReps.fill("7");
    assert.equal(await reuse.count(), 0, "manual inputs stay untouched");
    await firstReps.fill("");
    await reuse.click();
    assert.equal(await firstReps.inputValue(), "10");
    assert.equal(await press.getByLabel("哑铃地板卧推第2组次数", { exact: true }).inputValue(), "8");
    assert.equal(
      await press.getByLabel("哑铃地板卧推第2组每只哑铃公斤", { exact: true }).inputValue(),
      "4.5",
    );
    assert.equal(await menu.getByRole("button", { name: "结束并保存" }).isDisabled(), true);
    await page.reload();
    await firstReps.waitFor();
    assert.equal(await firstReps.inputValue(), "10");
    await firstReps.fill("9");
    await press.getByRole("button", { name: "哑铃地板卧推第1组完成", exact: true }).click();
    await menu.getByRole("button", { name: "结束并保存 · 1 组", exact: true }).click();
    await menu.getByRole("status").filter({ hasText: "训练已保存" }).waitFor();
    const logged = (
      await pool.query("select occurred_on::text,detail from health_workout_sessions order by occurred_on")
    ).rows;
    assert.deepEqual(
      logged.map((row) => row.occurred_on),
      ["2026-10-19", "2026-10-20", "2026-10-21", "2026-10-22", "2026-10-23"],
    );
    assert.deepEqual(logged[1].detail.strength_session.exercises[0].sets, [{ reps: 9, load_kg: "4.5" }]);

    await page
      .getByRole("navigation", { name: "主要导航" })
      .getByRole("button", { name: "生活", exact: true })
      .click();
    await page.getByRole("region", { name: "训练计划", exact: true }).waitFor();
    await page.screenshot({ path: join(output, "workout-home-mobile.png") });
    assert.deepEqual(errors, []);
    await writeFile(
      join(output, "result.json"),
      JSON.stringify(
        {
          passed: true,
          cases: [
            "home direct entry",
            "filters and search",
            "choice is not execution",
            "menu save has no facts",
            "per-set completion and undo",
            "partial actual sets only",
            "per-set load snapshot",
            "refresh and navigation draft recovery",
            "rest deadline after background",
            "saved draft cleared",
            "mobile no overflow",
            "add repeats completed set as draft",
            "restored draft pages past three newer sessions and reuses exercise history",
            "only performed sets submitted on new date",
          ],
          pageErrors: errors,
        },
        null,
        2,
      ),
    );
    console.log(`PASS workout menu browser checks. Artifacts: ${output}`);
  } finally {
    await web?.close();
    await unitOfWork.close();
  }
});
