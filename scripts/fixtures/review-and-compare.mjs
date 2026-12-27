import assert from "node:assert/strict";

export async function testReviewAndCompare({ page, origin, pool, run, ctx, date, time_zone }) {
  const button = (root, name) => root.getByRole("button", { name, exact: true });
  const fit = async (root) =>
    assert.ok(
      await root.evaluate(
        (el) => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().right <= innerWidth + 1,
      ),
    );
  const meal = async (occurred_on) =>
    run("life.record_meal", { time_zone, occurred_on, meal_type: "lunch", items: [{ name: "合成复盘餐" }] });
  const review = (from_on, to_on) =>
    run("life.generate_review", { time_zone, from_on, to_on, domains: ["meals"] });
  await meal("2026-12-03");
  await review("2026-11-29", "2026-12-05");
  for (let d = 1; d <= 10; d++) {
    const on = "2026-10-" + String(d).padStart(2, "0");
    await review(on, on);
  }
  await page.goto(origin + "?tab=plan&section=reviews");
  const panel = page.getByRole("region", { name: "生活复盘" });
  await button(panel, "加载更多复盘").click();
  await panel.getByText("2026-10-01 至 2026-10-01").waitFor();
  await panel.getByLabel("包含日期").fill("2026-12-03");
  await panel.getByLabel("复盘领域").selectOption("meals");
  await panel.getByText("2026-11-29 至 2026-12-05").waitFor();
  assert.equal(await panel.locator(".review-list>li").count(), 1);
  await button(panel, "对照上一期").click();
  await button(panel, "填入上一期日期和领域").click();
  assert.equal(await panel.getByLabel("开始日期").inputValue(), "2026-11-22");
  assert.equal(await panel.getByLabel("结束日期").inputValue(), "2026-11-28");
  await button(panel, "收起").click();
  async function generate() {
    await button(panel, "生成复盘").click();
    await button(panel, "近七天").click();
    for (const name of ["收支", "资料", "物品", "健康"])
      await panel.getByRole("checkbox", { name }).uncheck();
    await button(panel, "生成或打开复盘").click();
  }
  await generate();
  await panel.getByText("复盘已生成。").waitFor();
  await panel.getByText("2026-12-06 至 2026-12-12").waitFor();
  await button(panel, "对照上一期").click();
  await panel.getByText(/对照 2026-11-29 至 2026-12-05/).waitFor();
  await panel.locator(".review-metrics").first().getByText("对照 1", { exact: true }).first().waitFor();
  await fit(panel);
  await meal(date);
  await button(panel, "按当前事实重算").click();
  await button(panel, "对照修订").click();
  await panel.getByText(/对照 2026-12-06 至 2026-12-12 · 修订 1/).waitFor();
  await panel.locator(".review-evidence").last().locator("summary").click();
  await panel.getByRole("link", { name: /1. 餐食/ }).waitFor();
  await generate();
  await panel.getByText(/已有相同区间/).waitFor();
  const total = await pool.query(
    "select count(*)::int n,max(revision) revision from life_reviews where subject_id=$1",
    [ctx.subjectId],
  );
  assert.deepEqual(total.rows[0], { n: 12, revision: 2 });
  console.log(
    "PASS review generation, query, paging, previous period, archived revision, evidence and duplicate avoidance",
  );

  const term = "100%_特定片段";
  await run("library.capture", { title: "长笔记", item_type: "note", text: "较早文字".repeat(110) + term });
  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog", { name: "全部功能" });
  await dialog.getByRole("searchbox").fill(term);
  await dialog.locator(".search-hit mark").filter({ hasText: term }).first().waitFor();
  await fit(dialog.locator(".search-hit").first());
  await dialog.locator("summary").click();
  await button(dialog, "上周").click();
  assert.equal(await dialog.getByLabel("开始日期").inputValue(), "2026-11-30");
  assert.equal(await dialog.getByLabel("结束日期").inputValue(), "2026-12-06");
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  console.log("PASS keyboard search, literal match highlight, excerpt and date shortcuts");

  for (const [day, amount] of [
    ["01", "4.00"],
    ["02", "6.00"],
    ["03", "7.00"],
  ]) {
    await run("life.record_purchase", {
      occurred_on: "2026-12-" + day,
      time_zone,
      scene: "offline_purchase",
      merchant_name_raw: "合成店" + day,
      items: [{ raw_name: "合成瓶装茶", quantity: "500", unit: "ml", line_amount: amount }],
    });
  }
  await page.goto(origin);
  await button(page, "查找功能").click();
  await dialog.getByRole("searchbox").fill("比价");
  await dialog.getByRole("link", { name: /我的常购价/ }).click();
  const prices = page.locator("#purchase-prices");
  await prices.getByLabel("商品或原单名称").fill("瓶装");
  await button(prices, "查询历史行价").click();
  await button(prices, "比较同款").first().click();
  const group = prices.getByRole("region", { name: "合成瓶装茶 单价对照" });
  await group.getByText("最近价相差 +4 CNY/L").waitFor();
  await group.getByText("更早 2 单中位价").waitFor();
  await group.getByText("试算眼前价格").click();
  await group.getByLabel("合计价格（CNY）").fill("9.9");
  await group.getByLabel("每份净含量（ml）").fill("500");
  await group.getByLabel("份数").fill("2");
  await group.getByText("折合 9.9 CNY/L").waitFor();
  await group.getByText("比最近价低 4.1 CNY/L").waitFor();
  await group.getByText("比历史最低高 1.9 CNY/L").waitFor();
  await group.getByText("比更早订单中位价低 0.1 CNY/L").waitFor();
  await fit(prices);
  await button(page, "查找功能").click();
  await dialog.getByRole("searchbox").fill("月历");
  await dialog.getByRole("link", { name: /记录月历/ }).click();
  await page.getByRole("region", { name: "记录月历" }).waitFor();
  await page.goBack();
  await dialog.getByRole("link", { name: /记录月历/ }).waitFor();
  assert.equal(await dialog.getByRole("searchbox").inputValue(), "月历");
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  await prices.getByLabel("商品或原单名称").fill("瓶装");
  await button(prices, "查询历史行价").click();
  await button(prices, "比较同款").first().click();
  await group.getByRole("link", { name: /合成店01/ }).click();
  await page.getByText("购买明细", { exact: true }).first().waitFor();
  assert.equal(await page.locator(".purchase-prices").count(), 1);
  console.log("PASS price search, unit comparison, historical median and purchase drilldown");
}
