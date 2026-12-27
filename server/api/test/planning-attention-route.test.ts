import assert from "node:assert/strict";
import test from "node:test";
import { buildCapabilityHttpRequest } from "@shadow/contracts";
import { createApp } from "../src/app.js";

test("deadline assessment date and time zone survive the shared CLI/MCP HTTP transport", async () => {
  const inputs: unknown[] = [];
  const dependencies = {
    unitOfWork: { ensurePrincipal: async () => undefined, pool: { query: async () => ({ rows: [] }) } },
    executor: { execute: async () => ({}), getOperation: async () => ({}) },
    queries: {
      ownedItems: async (_context: unknown, input: unknown) => {
        inputs.push(input);
        return {};
      },
      mealPlanning: async (_context: unknown, input: unknown) => {
        inputs.push(input);
        return {};
      },
    },
    developmentAuth: true,
  } as unknown as Parameters<typeof createApp>[0];
  const app = createApp(dependencies),
    headers = { authorization: "Bearer dev:subject_test" };
  for (const capability of ["life.owned_items", "life.meal_planning"] as const) {
    const request = buildCapabilityHttpRequest("http://localhost", capability, {
      on: "2026-10-22",
      time_zone: "America/Los_Angeles",
      limit: 3,
    });
    assert.equal(request.method, "GET");
    const response = await app.request(request.url, { headers });
    assert.equal(response.status, 200);
  }
  assert.deepEqual(inputs, [
    { on: "2026-10-22", time_zone: "America/Los_Angeles", limit: 3 },
    { on: "2026-10-22", time_zone: "America/Los_Angeles", limit: 3 },
  ]);
  assert.throws(() =>
    buildCapabilityHttpRequest("http://localhost", "life.meal_planning", { on: "2026-02-30" }),
  );
  assert.throws(() =>
    buildCapabilityHttpRequest("http://localhost", "life.owned_items", { time_zone: "Invalid/Zone" }),
  );
});

test("CLI search, paging and reading filters reach the query service intact", async () => {
  const inputs: unknown[] = [];
  const read = async (_ctx: unknown, input: unknown) => {
    inputs.push(input);
    return {};
  };
  const app = createApp({
    unitOfWork: { ensurePrincipal: async () => undefined, pool: { query: async () => ({ rows: [] }) } },
    executor: {},
    queries: {
      ownedItems: read,
      mealPlanning: read,
      planningAgenda: read,
      lifeReviews: read,
      purchasePrices: read,
      lifeProjects: read,
      lifeDay: read,
      lifeMemories: read,
      lifeSearch: read,
      notifications: read,
      listDomain: (_ctx: unknown, _domain: unknown, input: unknown) => read(_ctx, input),
    },
    developmentAuth: true,
  } as unknown as Parameters<typeof createApp>[0]);
  const filters = {
    "life.day": {
      date: "2026-12-12",
      time_zone: "Asia/Shanghai",
      domain: "meals",
      view: "events",
      include_month: true,
      limit: 30,
    },
    "life.memories": { date: "2026-12-12", time_zone: "Asia/Shanghai", domain: "health", view: "facts" },
    "life.search": { q: "运动", view: "events", limit: 30 },
    "life.reviews": {
      domain: "meals",
      on: "2026-12-05",
      from_on: "2026-12-01",
      to_on: "2026-12-07",
      time_zone: "Asia/Shanghai",
      domains: ["meals", "money"],
      offset: 10,
      limit: 10,
    },
    "life.projects": {
      query: "打包",
      action_due: "overdue",
      on: "2026-12-12",
      state: "active",
      offset: 20,
      limit: 20,
    },
    "notifications.list": { read_state: "unread", timing: "due", limit: 20 },
    "life.owned_items": {
      query: "书房 & 100%",
      deadline: "warranty",
      offset: 100,
      time_zone: "Asia/Shanghai",
      limit: 5,
    },
    "life.meal_planning": {
      stock_offset: 200,
      stock_q: "牛奶 & 50%",
      stock_state: "soon",
      time_zone: "Asia/Shanghai",
      limit: 1,
    },
    "life.planning_agenda": {
      from_on: "2026-12-12",
      to_on_exclusive: "2026-12-19",
      time_zone: "Asia/Shanghai",
      view: "open",
      offset: 20,
      limit: 20,
    },
    "health.records": { item_types: ["workout_session", "workout_plan"], limit: 8 },
    "library.records": {
      query: "片段",
      reading_status: "active",
      item_types: ["note", "document"],
      limit: 50,
    },
  } as const;
  for (const capability of Object.keys(filters) as Array<keyof typeof filters>) {
    const request = buildCapabilityHttpRequest("http://localhost", capability, filters[capability]);
    const response = await app.request(request.url, {
      headers: { authorization: "Bearer dev:subject_test" },
    });
    assert.equal(response.status, 200);
    assert.deepEqual(inputs.at(-1), filters[capability]);
  }
});
