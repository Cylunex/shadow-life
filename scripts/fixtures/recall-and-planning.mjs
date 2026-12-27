import assert from "node:assert/strict";

export async function testRecallAndPlanning({ page, origin, pool, run, ctx, date, time_zone }) {
  const button = (root, name) => root.getByRole("button", { name, exact: true });
  const fit = async (locator) =>
    assert.ok(
      await locator.evaluate(
        (el) => el.getBoundingClientRect().right <= innerWidth + 1 && el.scrollWidth <= el.clientWidth + 1,
      ),
    );
  await pool.query(
    `insert into meals(id,subject_id,occurred_on,time_zone,meal_type,note)
    select 'meal_recall_'||n,$1,'2025-12-12','Asia/Shanghai','lunch','去年午饭'||n from generate_series(1,31) n`,
    [ctx.subjectId],
  );
  await pool.query(
    `insert into notifications(id,subject_id,source_type,source_id,kind,redacted_title,redacted_body,scheduled_at)
    select 'notice_recall_'||n,$1,'manual','manual_recall_'||n,'reminder','合成提醒'||n,'合成内容',now()-interval '1 day'
    from generate_series(1,21) n`,
    [ctx.subjectId],
  );
  await page.goto(origin);
  await button(page, "记录月历").click();
  const history = page.locator(".day-memory"),
    calendar = history.getByRole("region", { name: "记录月历" });
  await history.getByLabel("月历领域").selectOption("meals");
  await button(history, "查看当天全部 31 条").click();
  await button(calendar, "2025-12-12，31 条记录").waitFor();
  await fit(calendar);
  await button(history, "加载更多当日记录").click();
  await history.locator(".recall-day .record-list>li").nth(30).waitFor();
  await page.reload();
  await button(calendar, "2025-12-12，31 条记录").waitFor();
  assert.equal(await history.getByLabel("月历领域").inputValue(), "meals");
  await button(history, "前一天").click();
  await history.getByText("这一天没有符合条件的记录。").waitFor();
  await button(calendar, "2025-12-12，31 条记录").click();
  await history.getByText("2025-12-12 · 31 条记录").waitFor();
  await button(history, "回到今天").click();
  await history.getByRole("heading", { name: /2026-12-12 ·/ }).waitFor();
  console.log("PASS calendar paging, annual totals, URL restoration and mobile layout");

  await page.goto(origin);
  const inbox = page.getByRole("region", { name: "提醒与静默" });
  await button(inbox, "加载更多提醒").click();
  await inbox.locator("li").nth(20).waitFor();
  await inbox.locator("summary").click();
  const quiet = inbox.getByLabel("启用静默时段");
  assert.equal(await quiet.isChecked(), false);
  await quiet.check();
  await inbox.getByLabel("静默开始").fill("21:45");
  const mark = inbox.locator("li").first();
  await button(mark, "标为已读").click();
  await button(mark, "标为未读").waitFor();
  await inbox.getByLabel("阅读筛选").selectOption("read");
  await button(inbox, "标为未读").waitFor();
  assert.equal(await inbox.locator("li").count(), 1);
  assert.equal(await inbox.getByLabel("静默开始").inputValue(), "21:45");
  await button(inbox, "保存设置").click();
  await inbox.getByText("提醒设置已保存。").waitFor();
  await button(inbox, "延后").click();
  await inbox.getByLabel("下次提醒时间").fill("2099-01-01T09:30");
  await button(inbox, "按此时间提醒").click();
  await inbox.getByText(/提醒已延后至 2099-01-01 09:30/).waitFor();
  await inbox.getByRole("combobox", { name: "提醒时间" }).selectOption("later");
  await button(inbox, "标为未读").waitFor();
  await fit(inbox);
  await button(inbox, "标为未读").click();
  await inbox.getByText("没有符合条件的提醒。").waitFor();
  await quiet.uncheck();
  await button(inbox, "保存设置").click();
  await inbox.getByText("提醒设置已保存。").waitFor();
  assert.equal(
    (
      await pool.query("select quiet_start from notification_preferences where subject_id=$1", [
        ctx.subjectId,
      ])
    ).rows[0].quiet_start,
    null,
  );
  console.log(
    "PASS notification pagination, read state, local snooze, independent edits and disabling quiet hours",
  );

  await pool.query(
    `insert into life_projects(id,subject_id,title,goal,state)
    select 'project_recall_'||n,$1,'其他项目'||n,'核对进度','active' from generate_series(1,20) n`,
    [ctx.subjectId],
  );
  await page.goto(origin + "?tab=plan&section=projects");
  const projects = page.locator(".life-projects");
  await button(projects, "加载更多项目").click();
  await projects.getByText("合成行前准备", { exact: true }).first().waitFor();
  await projects.getByLabel("行动期限").selectOption("overdue");
  await projects.getByLabel("搜索项目").fill("合成欠办");
  await projects.locator(".project-list").getByText("合成欠办", { exact: true }).waitFor();
  assert.equal(await projects.locator(".project-list>li").count(), 1);
  await button(projects.locator(".action-list li").filter({ hasText: "合成欠办" }), "标记完成").click();
  await projects.getByText("没有符合条件的项目。").waitFor();
  console.log("PASS project paging, action title and overdue filter, completion");

  const trip = async (title) =>
    (await run("travel.create_trip", { title, starts_on: date, ends_on: date, time_zone })).actual_values
      .trip_id;
  const original = await trip("合成出差"),
    destination = await trip("合成周末");
  await run("travel.set_checklist", {
    trip_id: original,
    reason: "行前准备",
    items: [
      { title: "证件", note: "不带入的合成备注", state: "packed" },
      { title: "充电器", state: "needed" },
      { title: "雨具", state: "skipped" },
    ],
  });
  await page.goto(origin + "?tab=plan&section=travel&trip=" + destination);
  const checklist = page.getByRole("region", { name: "旅程清单" });
  await checklist.getByLabel("复用旅程清单").selectOption(original);
  await button(checklist, "填入事项").click();
  const draft = checklist.getByLabel("准备事项");
  await page.waitForFunction(
    () => document.querySelector(".trip-checklist textarea")?.value === "证件\n充电器",
  );
  await draft.fill("- [x] 证件\n- [ ] 充电器\n证件\n• 外套");
  await checklist.getByText("将加入 3 项，略过 1 项重复名称。").waitFor();
  await button(checklist, "加入清单").click();
  await checklist.getByText(/已备好 0 \/ 3/).waitFor();
  const documents = checklist.getByLabel("证件", { exact: true });
  await page.route(
    "**/api/commands/travel.set_checklist",
    (route) =>
      route.fulfill({
        status: 409,
        json: { message: "合成清单版本冲突" },
      }),
    { times: 1 },
  );
  await documents.click();
  await checklist.getByRole("alert").filter({ hasText: "合成清单版本冲突" }).waitFor();
  assert.equal(await documents.isChecked(), false);
  assert.equal(await documents.isEnabled(), true);
  await documents.check();
  await checklist.getByText(/已备好 1 \/ 3/).waitFor();
  const coat = checklist.locator("li").filter({ hasText: "外套" });
  await button(coat, "无需准备").click();
  await checklist.getByText(/已备好 1 \/ 2/).waitFor();
  await button(coat, "恢复待准备").click();
  await button(coat, "编辑事项").click();
  await checklist.getByLabel("清单备注").fill("随身");
  await button(checklist, "保存事项").click();
  await checklist.getByText(/待准备 · 随身/).waitFor();
  assert.ok(!(await checklist.innerText()).includes("不带入的合成备注"));
  const rows = (await pool.query("select items from trip_checklists where trip_id=$1", [destination])).rows[0]
    .items;
  assert.deepEqual(
    rows.map((row) => row.note),
    [null, null, "随身"],
  );
  const search = checklist.getByLabel("查找行李");
  await search.fill("随身");
  assert.equal(await checklist.locator("li").count(), 1);
  await page.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true }),
  );
  await checklist.getByRole("button", { name: /复制待准备名称/ }).click();
  assert.equal(await checklist.getByLabel("请手动复制").inputValue(), "外套");
  await search.fill("");
  await fit(checklist);
  console.log(
    "PASS packing reuse, deduplication, conflict recovery, omission, progress, notes and mobile layout",
  );
}
