import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../src/app.js";
import { supportedLifeEffects } from "../src/auth.js";

test("replayed payment receipts and capture tool results respect current read access on every run route", async (t) => {
  const payment = { record_id: "record_private", amount: "32.90" };
  const receipt = {
    capability: "life.ingest_activity",
    resources: [{ type: "activity_capture", id: "capture_one" }],
    actual_values: { payment_results: JSON.stringify([payment]) },
  };
  const committed = {
    type: "operation.committed",
    authority: "executor",
    subject_id: "subject_owner",
    command_id: "command_capture",
    execution_id: "execution_capture",
    capability: receipt.capability,
    result: receipt,
  };
  const returned = (capability: string, result: unknown) => ({
    type: "tool.result",
    authority: "host",
    capability,
    outcome: "returned",
    result,
  });
  const restricted = [
    committed,
    returned("operations.find", { ...receipt, capability: "life.record_captured_expenses" }),
    returned("operations.get", { ...receipt, capability: "life.restore_activities" }),
    returned("operations.get", {
      ...receipt,
      actual_values: {},
      resources: [{ type: "money_entry", id: "money_private" }],
    }),
    returned("life.activity_source", { payment_result: payment }),
    returned("life.activity_order", { payment_result: payment }),
    returned("life.capture_workspace", { orders: [{ payment_result: payment }] }),
    returned("life.capture_workspace", { orders: [], ungrouped_payments: [payment] }),
    returned("life.capture_record", { kind: "capture_order", record: { payment_result: payment } }),
    returned("life.capture_search", { items: [{ linked_ledger: payment }] }),
  ];
  const run = {
    id: "run_capture",
    thread_id: "thread_capture",
    status: "completed",
    error: null,
    started_at: "2026-12-07T04:00:00Z",
    finished_at: "2026-12-07T04:00:01Z",
    last_sequence: restricted.length + 2,
  };
  const events = [
    ...restricted,
    { ...committed, result: { ...receipt, actual_values: { inserted: 1, duplicates: 0 } } },
    returned("operations.get", { capability: "health.ingest_raw", actual_values: { changed: false } }),
  ].map((row, i) => ({
    sequence: i + 1,
    event_type: row.type,
    created_at: run.finished_at,
    payload: { ...row, id: "event_" + i, run_id: run.id, tool_call_id: "tool_" + i },
  }));
  const repository = { run: async () => run, events: async () => events };
  const app = createApp({
    unitOfWork: { pool: {} },
    developmentAuth: true,
    agent: { repository },
  } as unknown as Parameters<typeof createApp>[0]);
  const headers = { authorization: "Bearer dev:subject_owner" };
  const hidden = new Set<string>();
  t.mock.method(
    supportedLifeEffects,
    "has",
    (effect: string) => !hidden.has(effect) && Set.prototype.has.call(supportedLifeEffects, effect),
  );
  const request = async (suffix = "") => {
    const response = await app.request("/api/runs/" + run.id + suffix, { headers });
    assert.equal(response.status, 200);
    const raw = await response.text();
    const body = JSON.parse(
      suffix === "/stream"
        ? raw
            .split("\n")
            .find((line) => line.startsWith("data: "))!
            .slice(6)
        : raw,
    );
    assert.equal(body.next_after, events.length);
    return (body.events ?? body.items) as typeof events;
  };
  for (const effect of ["money.entry.read", "library.item.read"]) {
    hidden.add(effect);
    for (const suffix of ["", "/events", "/stream"]) {
      const page = await request(suffix);
      for (const event of page.slice(0, restricted.length)) {
        assert.deepEqual(event.payload, {
          type: "event.redacted",
          id: "event_" + (event.sequence - 1),
          run_id: run.id,
        });
      }
      assert.deepEqual(page.slice(restricted.length), events.slice(restricted.length));
    }
    hidden.clear();
    assert.deepEqual(await request(), events);
  }
});

test("a run subscription resumes from the committed sequence and is scoped to its owner", async () => {
  const run = {
    id: "run_fixture",
    thread_id: "thread_fixture",
    status: "completed",
    error: null,
    started_at: "2026-12-07T04:00:00Z",
    finished_at: "2026-12-07T04:00:01Z",
    last_sequence: 2,
  };
  const called: unknown[] = [];
  let ready = false;
  const repository = {
    async run(subject: string, id: string) {
      return subject === "subject_owner" && id === run.id ? run : undefined;
    },
    async events(subject: string, id: string, after: number, limit: number, through: number) {
      assert.ok(ready);
      called.push([subject, id, after, limit, through]);
      return [
        {
          sequence: 2,
          event_type: "message.delta",
          payload: {
            id: "event_two",
            run_id: id,
            type: "message.delta",
            text: "第二段",
            runtime_event_id: "runtime_two",
          },
          created_at: run.finished_at,
        },
      ];
    },
  };
  const app = createApp({
    unitOfWork: { pool: {} },
    developmentAuth: true,
    agent: { repository },
  } as unknown as Parameters<typeof createApp>[0]);
  const path = "/api/runs/run_fixture/stream";
  const owner = { authorization: "Bearer dev:subject_owner" };
  assert.equal((await app.request(path)).status, 401);
  assert.equal(
    (await app.request(path, { headers: { authorization: "Bearer dev:subject_other" } })).status,
    404,
  );
  assert.equal((await app.request(path + "?after=3", { headers: owner })).status, 422);
  ready = true;
  const result = await app.request(path + "?after=1&limit=10", { headers: owner });
  assert.equal(result.status, 200);
  assert.match(result.headers.get("content-type") ?? "", /text\/event-stream/u);
  assert.equal(result.headers.get("cache-control"), "no-store");
  const stream = await result.text();
  assert.match(stream, /event: run\.page/u);
  assert.match(stream, /id: 2/u);
  const page = JSON.parse(
    stream
      .split("\n")
      .find((line) => line.startsWith("data: "))!
      .slice(6),
  );
  assert.equal(page.run.status, "completed");
  assert.equal(page.next_after, 2);
  assert.equal(page.has_more, false);
  assert.deepEqual(
    page.events.map((item: { sequence: number }) => item.sequence),
    [2],
  );
  assert.deepEqual(called, [["subject_owner", "run_fixture", 1, 10, 2]]);
});

test("a running subscription sends new persisted events on the same connection", async () => {
  const run = {
    id: "run_fixture",
    thread_id: "thread_fixture",
    status: "running",
    error: null,
    started_at: "2026-12-07T04:00:00Z",
    finished_at: null as string | null,
    last_sequence: 0,
  };
  const repository = {
    async run() {
      return { ...run };
    },
    async events() {
      return [
        {
          sequence: 1,
          event_type: "message.delta",
          payload: {
            id: "event_live",
            run_id: run.id,
            type: "message.delta",
            text: "运行完成",
            runtime_event_id: "runtime_live",
          },
          created_at: run.finished_at,
        },
      ];
    },
  };
  const app = createApp({
    unitOfWork: { pool: {} },
    developmentAuth: true,
    agent: { repository },
  } as unknown as Parameters<typeof createApp>[0]);
  const result = await app.request("/api/runs/run_fixture/stream", {
    headers: { authorization: "Bearer dev:subject_owner" },
  });
  const reader = result.body!.getReader();
  const decoder = new TextDecoder();
  const initial = await reader.read();
  assert.match(decoder.decode(initial.value), /"status":"running"/u);
  run.status = "completed";
  run.finished_at = "2026-12-07T04:00:01Z";
  run.last_sequence = 1;
  let received = "";
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    received += decoder.decode(chunk.value, { stream: true });
  }
  received += decoder.decode();
  assert.match(received, /"status":"completed"/u);
  assert.match(received, /运行完成/u);
});
