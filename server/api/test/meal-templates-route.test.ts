import assert from "node:assert/strict";
import test from "node:test";
import { QueryService, type UnitOfWork } from "@shadow/kernel";
import { createApp } from "../src/app.js";

test("meal template route is authenticated and only returns the caller's meal snapshots", async () => {
  const calls: unknown[] = [];
  const template = {
    id: "template_fixture",
    name: "常吃燕麦",
    revision: 2,
    items: [{ name: "燕麦", estimate: false }],
  };
  const readStore = {
    async agentPersonalContext(subject: string, aliasKinds: readonly string[], templates: boolean) {
      calls.push([subject, aliasKinds, templates]);
      return {
        aliases: [{ alias: "unrelated" }],
        mealTemplates: subject === "subject_owner" ? [template] : [],
      };
    },
  };
  const unitOfWork = { read: async (read: (store: typeof readStore) => unknown) => read(readStore) };
  const app = createApp({
    unitOfWork: { pool: {} },
    queries: new QueryService(unitOfWork as unknown as UnitOfWork),
    developmentAuth: true,
  } as unknown as Parameters<typeof createApp>[0]);
  const path = "/api/life/meal-templates";
  assert.equal((await app.request(path)).status, 401);
  const response = await app.request(path, { headers: { authorization: "Bearer dev:subject_owner" } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), { items: [template] });
  assert.deepEqual(
    await (await app.request(path, { headers: { authorization: "Bearer dev:subject_other" } })).json(),
    { items: [] },
  );
  assert.deepEqual(calls, [
    ["subject_owner", [], true],
    ["subject_other", [], true],
  ]);
});
