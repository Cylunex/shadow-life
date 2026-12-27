import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../src/app.js";

function appFor(mediaType: string, bytes: Buffer = Buffer.from("asset")) {
  const dependencies = {
    unitOfWork: {
      pool: { query: async () => ({ rows: [{ bytes, media_type: mediaType, sha256: "abc123" }] }) },
    },
    executor: {},
    queries: {},
    developmentAuth: true,
  } as unknown as Parameters<typeof createApp>[0];
  return createApp(dependencies);
}

test("active originals are downloadable but never rendered with site authority", async () => {
  const response = await appFor("image/svg+xml", Buffer.from("<svg><script>alert(1)</script></svg>")).request(
    "/api/assets/version_test000",
    { headers: { authorization: "Bearer dev:subject_test" } },
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "application/octet-stream");
  assert.match(response.headers.get("content-disposition") ?? "", /^attachment;/u);
  assert.equal(response.headers.get("x-shadow-original-media-type"), "image/svg+xml");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.match(await response.text(), /<script>/u);
});

test("active media has no inline preview", async () => {
  const response = await appFor("text/html", Buffer.from("<script>alert(1)</script>")).request(
    "/api/assets/version_test000/preview",
    { headers: { authorization: "Bearer dev:subject_test" } },
  );
  assert.equal(response.status, 415);
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.match(((await response.json()) as { message: string }).message, /download/u);
});

test("passive preview keeps its exact decoder type and protected caching", async () => {
  const response = await appFor("image/png", Buffer.from([137, 80, 78, 71])).request(
    "/api/assets/version_test000/preview",
    { headers: { authorization: "Bearer dev:subject_test" } },
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "image/png");
  assert.match(response.headers.get("content-disposition") ?? "", /^inline;/u);
  assert.equal(response.headers.get("cross-origin-resource-policy"), "same-origin");
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], [137, 80, 78, 71]);
});

test("project directory is authenticated and returns server-owned safe configuration", async () => {
  const projectLinks = {
    schema_version: 1 as const,
    catalog_revision: "test-1",
    items: [
      {
        id: "shadow-garden",
        title: "博客创作",
        subtitle: "Shadow Garden · 独立应用",
        icon: "notebook-pen" as const,
        state: "configured" as const,
        target: { kind: "browser" as const, url: "https://garden.example.com" },
        auth_hint: "shadow_identity" as const,
        order: 20,
      },
    ],
  };
  const dependencies = {
    unitOfWork: { pool: { query: async () => ({ rows: [] }) } },
    executor: {},
    queries: {},
    developmentAuth: true,
    projectLinks,
  } as unknown as Parameters<typeof createApp>[0];
  const app = createApp(dependencies);
  assert.equal((await app.request("/api/project-links")).status, 401);
  const response = await app.request("/api/project-links", {
    headers: { authorization: "Bearer dev:subject_test" },
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, max-age=300");
  assert.deepEqual(await response.json(), projectLinks);
});

test("request diagnostics use static route patterns and omit unrecognized paths", async (t) => {
  const log = t.mock.method(console, "log", () => {});
  const app = appFor("image/png"),
    headers = { authorization: "Bearer dev:subject_test", "x-request-id": "mobile-sync-123" };
  const response = await app.request("/api/assets/private-version/preview", { headers });
  assert.equal(response.headers.get("x-request-id"), "mobile-sync-123");
  await app.request("/api/synthetic-private-path", { headers });
  const requests = log.mock.calls.map((call) => JSON.parse(String(call.arguments[0])));
  assert.deepEqual(
    requests.map((row) => row.route),
    ["/api/assets/:versionId/preview", "/:unmatched"],
  );
  assert.ok(!JSON.stringify(requests).includes("private-"));
});

test("change-poll logs include counts and a bounded consumer group", async (t) => {
  const log = t.mock.method(console, "log", () => {});
  const dependencies = {
    unitOfWork: { pool: {} },
    executor: {},
    queries: { foundation: async () => ({ items: [], has_more: false }) },
    developmentAuth: true,
  } as unknown as Parameters<typeof createApp>[0];
  const response = await createApp(dependencies).request("/api/agent/foundation/changes", {
    method: "POST",
    headers: { authorization: "Bearer dev:subject_test", "content-type": "application/json" },
    body: JSON.stringify({ consumer: "losna-feed:synthetic-private-entry" }),
  });
  assert.equal(response.status, 200);
  const row = JSON.parse(String(log.mock.calls.at(-1)?.arguments[0]));
  assert.equal(row.route, "/api/agent/foundation/changes");
  assert.equal(row.consumer_group, "losna_library");
  assert.equal(row.returned, 0);
  assert.equal(row.has_more, false);
  assert.ok(!JSON.stringify(row).includes("synthetic-private-entry"));
});

test("database errors log diagnostics without command values or private resource ids", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  const dependencies = {
    unitOfWork: {
      pool: {
        query: async () => {
          throw new Error("params: synthetic-private-text", {
            cause: Object.assign(new Error("synthetic-private-value"), { code: "22021" }),
          });
        },
      },
    },
    executor: {},
    queries: {},
    developmentAuth: true,
  } as unknown as Parameters<typeof createApp>[0];
  const response = await createApp(dependencies).request("/api/assets/private-version", {
    headers: { authorization: "Bearer dev:subject_test" },
  });
  assert.equal(response.status, 500);
  assert.deepEqual(
    log.mock.calls.map((call) => call.arguments),
    [
      [
        JSON.stringify({
          event: "http.error",
          method: "GET",
          route: "/api/assets/:versionId",
          sqlstate: "22021",
        }),
      ],
    ],
  );
});
