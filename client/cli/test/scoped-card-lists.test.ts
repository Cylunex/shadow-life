import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { capabilityRegistry } from "@shadow/contracts";
import { runSkill } from "../src/skill.js";

test("scoped card lists only read bounded workflow shapes and re-attest the original account", async (t) => {
  const scope = "ab".repeat(32),
    other = "cd".repeat(32),
    stamp = "2026-11-30T04:26:00.000Z";
  const health = { items: [], next_cursor: null, as_of: stamp },
    returns = { items: [], next_offset: null };
  const meals = { meal_plans: [], stock_lots: [], stock_truncated: false, shopping_lists: [], as_of: stamp },
    foods = { foods: [], recipes: [], as_of: stamp };
  const bodies = new Map([
    ["/api/health", health],
    ["/api/money/return-cases", returns],
    ["/api/life/meal-planning", meals],
    ["/api/life/foods", foods],
  ] as [string, unknown][]);
  const names = [
    "health.records",
    "money.return_cases",
    "life.meal_planning",
    "life.food_catalog",
    "money.import_history",
    "life.reviews",
    "health.episodes",
    "health.lab_results",
    "library.saved_filters",
    "life.containers",
    "money.service_cards",
    "life.dish_preferences",
  ] as const;
  const workflows = [
    [
      "money.import_history",
      "/api/money/imports",
      { items: [], as_of: stamp, next_cursor: null },
      { limit: "6", cursor: "page2" },
    ],
    ["life.reviews", "/api/life/reviews", { items: [], as_of: stamp }, { limit: "50" }],
    ["health.episodes", "/api/health/episodes", returns, { limit: "6", offset: "12" }],
    ["health.lab_results", "/api/health/lab-results", returns, { limit: "6", offset: "12" }],
    [
      "library.saved_filters",
      "/api/library/saved-filters",
      { items: [], next: null },
      { limit: "6", after: "filter_fixture" },
    ],
    [
      "life.containers",
      "/api/life/containers",
      { containers: [], items: [], more_containers: false, more_items: false },
      { limit: "6", offset: "12" },
    ],
    [
      "money.service_cards",
      "/api/money/service-cards",
      { items: [], next_after_id: null, as_of: stamp },
      { limit: "6", after_id: "service_fixture" },
    ],
    [
      "life.dish_preferences",
      "/api/life/dish-preferences",
      { items: [], next: null },
      { limit: "6", before_id: "dish_fixture", before_at: stamp },
    ],
  ] as const;
  for (const [, path, body] of workflows) bodies.set(path, body);
  const denied = { isError: true, code: "permission_denied" };
  const seen: URL[] = [];
  let identity = scope,
    switchDuringRead = false,
    oldCatalog = false;
  const server = createServer((req, res) => {
    const url = new URL(req.url!, "http://localhost");
    seen.push(url);
    assert.equal(req.headers.authorization, "Bearer synthetic-list-test");
    res.setHeader("content-type", "application/json");
    if (url.pathname === "/api/source") return res.end(JSON.stringify({ scope: identity }));
    if (url.pathname === "/api/capabilities")
      return res.end(
        JSON.stringify({
          capabilities: names.map((name) => {
            const input_schema = capabilityRegistry[name].inputSchema.toJSONSchema() as {
              properties: Record<string, unknown>;
            };
            if (oldCatalog && name === "health.records") delete input_schema.properties.id;
            if (oldCatalog && name === "money.return_cases") delete input_schema.properties.case_id;
            return { name, description: name, input_schema };
          }),
        }),
      );
    if (!bodies.has(url.pathname)) {
      res.writeHead(404);
      return res.end("{}");
    }
    if (switchDuringRead) identity = other;
    res.end(JSON.stringify(bodies.get(url.pathname)));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const dir = await mkdtemp(join(tmpdir(), "shadow-scoped-list-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const config = join(dir, "config.json");
  await writeFile(
    config,
    JSON.stringify({
      api: "http://127.0.0.1:" + (server.address() as { port: number }).port,
      profile: "authorized",
      token: "synthetic-list-test",
    }),
    { mode: 0o600 },
  );
  const catalog = async () =>
    (await runSkill(config, "catalog")) as { name: string; _meta?: Record<string, number> }[];
  for (const row of await catalog()) {
    assert.equal(row._meta?.["shadow.life/card-list"], 1);
    if (row.name === "health.records" || row.name === "money.return_cases")
      assert.equal(row._meta?.["shadow.life/workflow-cards"], 1);
  }
  oldCatalog = true;
  const legacy = await catalog();
  for (const name of names.slice(0, 2))
    assert.equal(legacy.find((row) => row.name === name)?._meta, undefined);
  for (const name of names.slice(2))
    assert.equal(legacy.find((row) => row.name === name)?._meta?.["shadow.life/card-list"], 1);
  const allowed: [
    (typeof names)[number],
    Record<string, unknown>,
    string,
    Record<string, string>,
    unknown,
  ][] = [
    [
      "health.records",
      { query: "workout_plan", limit: 6 },
      "/api/health",
      { q: "workout_plan", limit: "6" },
      health,
    ],
    [
      "health.records",
      { query: "workout_plan", limit: 6, cursor: "opaque/page+2" },
      "/api/health",
      { q: "workout_plan", limit: "6", cursor: "opaque/page+2" },
      health,
    ],
    ["money.return_cases", { limit: 6 }, "/api/money/return-cases", { limit: "6", offset: "0" }, returns],
    [
      "money.return_cases",
      { limit: 6, offset: 12 },
      "/api/money/return-cases",
      { limit: "6", offset: "12" },
      returns,
    ],
    [
      "life.meal_planning",
      { limit: 50 },
      "/api/life/meal-planning",
      { limit: "50", time_zone: "Asia/Shanghai" },
      meals,
    ],
    ["life.food_catalog", { limit: 100 }, "/api/life/foods", { limit: "100" }, foods],
  ];
  for (const [name, path, body, params] of workflows) {
    const args = Object.fromEntries(
      Object.entries(params).map(([key, value]) => [
        key,
        ["offset", "limit"].includes(key) ? Number(value) : value,
      ]),
    );
    allowed.push([name, args, path, { ...params }, body]);
  }
  for (const [name, args, path, params, body] of allowed) {
    seen.length = 0;
    assert.deepEqual(await runSkill(config, "list-scoped", name, { scope, arguments: args }), body);
    assert.deepEqual(
      seen.map((url) => url.pathname),
      ["/api/source", path, "/api/source"],
    );
    assert.deepEqual(Object.fromEntries(seen[1]!.searchParams), params);
    seen.length = 0;
    assert.deepEqual(await runSkill(config, "call-scoped", name, { scope, arguments: args }), denied);
    assert.equal(seen.length, 0);
  }
  const rejected: [string, unknown][] = [
    ["health.records", { query: "body", limit: 6 }],
    ["health.records", { query: "workout_plan", limit: 7 }],
    ["health.records", { query: "workout_plan", limit: 6, cursor: "" }],
    ["health.records", { query: "workout_plan", limit: 6, cursor: "x".repeat(1001) }],
    ["health.records", { query: "workout_plan", limit: 6, id: "plan_unrelated" }],
    ["health.records", null],
    ["money.return_cases", { limit: 6, offset: -1 }],
    ["money.return_cases", { limit: 6, offset: 0.5 }],
    ["money.return_cases", { limit: 6, offset: "6" }],
    ["money.return_cases", { limit: 6, case_id: "case_private" }],
    ["money.return_cases", { limit: 20 }],
    ["life.meal_planning", { limit: 50, plan_date: "2026-11-30" }],
    ["life.meal_planning", { limit: "50" }],
    ["life.food_catalog", { limit: 100, query: "all" }],
    ["life.food_catalog", []],
    ["life.food_catalog", { limit: 99 }],
    ["life.dish_preferences", { limit: 6, before_id: "dish_fixture" }],
    ["life.dish_preferences", { limit: 6, before_id: "dish_fixture", before_at: "bad-date" }],
    ["money.import_history", { limit: 6, platform: "private" }],
    ["money.service_cards", { limit: 6, after_id: "bad/id" }],
    ["health.lab_results", { limit: 6, report_id: "private_report" }],
    ["travel.records", { limit: 6 }],
    ["money.save_return_case", { limit: 6 }],
    ["unknown.name", { limit: 6 }],
  ];
  seen.length = 0;
  for (const [name, args] of rejected)
    assert.deepEqual(await runSkill(config, "list-scoped", name, { scope, arguments: args }), denied);
  for (const badScope of [undefined, "x".repeat(64), 123])
    assert.deepEqual(
      await runSkill(config, "list-scoped", "money.return_cases", {
        scope: badScope,
        arguments: { limit: 6 },
      }),
      denied,
    );
  assert.equal(seen.length, 0);
  assert.deepEqual(
    await runSkill(config, "list-scoped", "money.return_cases", { scope: other, arguments: { limit: 6 } }),
    denied,
  );
  assert.deepEqual(
    seen.map((r) => r.pathname),
    ["/api/source"],
  );
  seen.length = 0;
  switchDuringRead = true;
  assert.deepEqual(
    await runSkill(config, "list-scoped", "life.food_catalog", { scope, arguments: { limit: 100 } }),
    denied,
  );
  assert.deepEqual(
    seen.map((r) => r.pathname),
    ["/api/source", "/api/life/foods", "/api/source"],
  );
});
