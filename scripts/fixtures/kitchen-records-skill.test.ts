import assert from "node:assert/strict";
import test from "node:test";
import { once } from "node:events";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { createApp } from "../../server/api/src/app.js";
import { reviewFixture, pgOnly } from "../../server/database/test/review-fixture.js";
import { runSkill } from "../../client/cli/src/skill.js";

const { serve } = createRequire(new URL("../../server/api/package.json", import.meta.url))(
  "@hono/node-server",
);

test(
  "authenticated kitchen record reads go through the real catalog and account-bound Life skill",
  pgOnly,
  async (t) => {
    const f = await reviewFixture(t);
    const lot = await f.run("life.set_food_stock", { name: "牛奶", unit: "瓶", quantity: "2" });
    const secret = "kitchen-record-fixture-trusted-proxy-secret";
    const api = createApp({
      ...f,
      developmentAuth: false,
      auth: {
        issuer: "https://identity.example.com/life",
        proxyAuth: { secret, subjectId: f.context.subjectId },
      },
    });
    const server = serve({ fetch: api.fetch, port: 0, hostname: "127.0.0.1" });
    if (!server.listening) await once(server, "listening");
    t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
    const dir = await mkdtemp(join(tmpdir(), "life-kitchen-cli-"));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const config = join(dir, "config.json"),
      address = server.address();
    assert.ok(address && typeof address === "object");
    await writeFile(
      config,
      JSON.stringify({ api: "http://127.0.0.1:" + address.port, proxySecret: secret }),
      { mode: 0o600 },
    );
    const catalog = (await runSkill(config, "catalog")) as Array<{
      name: string;
      _meta?: Record<string, number>;
    }>;
    assert.equal(
      catalog.find((tool) => tool.name === "life.kitchen_record")?._meta?.["shadow.life/source"],
      1,
    );
    const { scope } = (await runSkill(config, "source")) as { scope: string };
    const args = { kind: "food_stock_lot", id: lot.actual_values.lot_id };
    const result = (await runSkill(config, "call-scoped", "life.kitchen_record", {
      scope,
      arguments: args,
    })) as { kind: string; record: { id: string; name: string } };
    assert.equal(result.kind, args.kind);
    assert.equal(result.record.id, args.id);
    assert.equal(result.record.name, "牛奶");
    assert.deepEqual(
      await runSkill(config, "call-scoped", "life.kitchen_record", {
        scope: "cd".repeat(32),
        arguments: args,
      }),
      { isError: true, code: "permission_denied" },
    );

    const trip = await f.run("travel.create_trip", {
      title: "山间行程",
      starts_on: "2026-12-01",
      ends_on: "2026-12-01",
      time_zone: "Asia/Shanghai",
    });
    const trip_id = trip.actual_values.trip_id,
      check = await f.run("travel.set_checklist", {
        trip_id,
        items: [{ title: "水", state: "packed" }],
        reason: "出发",
      });
    const travel = { kind: "checklist", id: check.resources[0]!.id, trip_id };
    assert.equal(
      catalog.find((tool) => tool.name === "travel.get_record")?._meta?.["shadow.life/workflow-cards"],
      1,
    );
    const card = (await runSkill(config, "call-scoped", "travel.get_record", {
      scope,
      arguments: travel,
    })) as { trip_id: string; record: { id: string; items: { state: string }[] } };
    assert.equal(card.trip_id, trip_id);
    assert.equal(card.record.id, travel.id);
    assert.equal(card.record.items[0]?.state, "packed");
    for (const bad of [
      { scope: "ff".repeat(32), arguments: travel },
      { scope, arguments: { kind: "checklist", id: travel.id } },
      { scope, arguments: { ...travel, trip_id: "trip_other_fixture" } },
    ]) {
      assert.equal(
        ((await runSkill(config, "call-scoped", "travel.get_record", bad)) as { isError: boolean }).isError,
        true,
      );
    }
    await f.run("life.set_order_capture", {
      app_package: "example.shop",
      platform: "taobao",
      source_account: "test",
      enabled: true,
      auto_accounting: false,
      expected_revision: 0,
    });
    const capture = await f.run("life.ingest_activity", {
      device_id: "device_exact_cli",
      items: [
        {
          kind: "screen_text",
          source_id: "source_exact_cli",
          title: "测试付款材料",
          app_package: "example.shop",
          text: "订单号：ORDER-CLI-01\n待付款",
          started_at: "2026-11-29T10:00:00Z",
          ended_at: "2026-11-29T10:00:00Z",
          time_zone: "UTC",
        },
      ],
    });
    const source = capture.resources.find((r) => r.type === "activity_capture")!.id;
    const order = (await f.queries.captureWorkspace(f.context, { date: "2026-11-29", time_zone: "UTC" }))
      .orders[0]!;
    const captured = { kind: "capture_order", id: order.id };
    const exactCapture = (await runSkill(config, "call-scoped", "life.capture_record", {
      scope,
      arguments: captured,
    })) as { record: { id: string; source_ids: string[] } };
    assert.equal(exactCapture.record.id, order.id);
    assert.deepEqual(exactCapture.record.source_ids, [source]);
    assert.equal(
      (
        (await runSkill(config, "call-scoped", "life.capture_record", {
          scope: "ff".repeat(32),
          arguments: captured,
        })) as { isError: boolean }
      ).isError,
      true,
    );
    const captureRead = await api.request(`/api/life/capture-records/capture_order/${order.id}`, {
      headers: { "x-shadow-proxy-secret": secret },
    });
    assert.equal(captureRead.headers.get("cache-control"), "no-store");
    await f.run("life.delete_activity", { id: source });
    assert.equal(
      (
        (await runSkill(config, "call-scoped", "life.capture_record", { scope, arguments: captured })) as {
          isError: boolean;
        }
      ).isError,
      true,
    );
    const doc = await f.run("library.capture", {
      title: "批注示例",
      item_type: "note",
      tags: [],
      text: "正文",
    });
    const item = String(doc.actual_values.library_item_id);
    await f.run("library.annotate", {
      item_id: item,
      note: "正文开头",
      anchor: { kind: "text_offset", encoding: "utf16", item_revision: 1, offset: 0, end: 2 },
    });
    const original = await f.queries.libraryItem(f.context, item);
    const annotationRef = { kind: "library_annotation", parent_id: item, id: original.annotations[0]!.id };
    const note = (await runSkill(config, "call-scoped", "life.record_part", {
      scope,
      arguments: annotationRef,
    })) as { record: { id: string; note: string } };
    assert.equal(note.record.id, annotationRef.id);
    assert.equal(note.record.note, "正文开头");
    for (const input of [
      { scope, arguments: { ...annotationRef, parent_id: "wrong_parent" } },
      { scope: "ff".repeat(32), arguments: annotationRef },
    ])
      assert.equal(
        ((await runSkill(config, "call-scoped", "life.record_part", input)) as { isError: boolean }).isError,
        true,
      );
    const response = await api.request(`/api/travel/records/checklist/${travel.id}?trip_id=${trip_id}`, {
      headers: { "x-shadow-proxy-secret": secret },
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
  },
);
