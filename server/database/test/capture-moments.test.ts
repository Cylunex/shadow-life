import assert from "node:assert/strict";
import test from "node:test";
import { pgOnly, reviewFixture } from "./review-fixture.js";
import { captureMomentsResult } from "@shadow/contracts";
test(
  "moments preserve interior matches, enforce subject, revisions and assistant exclusion",
  pgOnly,
  async (t) => {
    const f = await reviewFixture(t);
    const range = { from_on: "2026-09-10", to_on_exclusive: "2026-09-11", time_zone: "UTC" };
    const lookup = async (options = {}, context = f.context) =>
      captureMomentsResult.parse(
        await f.queries.captureCompletion(context, "life.capture_moments", { ...range, ...options }),
      );
    await f.run("life.ingest_activity", {
      device_id: "device_example",
      items: Array.from({ length: 7 }, (_, i) => {
        const time = new Date(Date.parse("2026-09-10T10:00:00Z") + 1000 * i).toISOString();
        return {
          source_id: "source_" + i,
          started_at: time,
          ended_at: time,
          time_zone: "UTC",
          kind: "screen_text",
          title: "页面",
          app_package: "example.reader",
          text: i === 3 ? "合成章节 验证码 555555" : "翻阅",
          screen_session: i < 6 ? "one" : "two",
        };
      }),
    });
    const all = await lookup({ limit: 1 });
    assert.equal(all.total, 2);
    assert.equal(all.source_count, 7);
    const page = await lookup({ before_id: all.next_before_id });
    const hit = await lookup({ q: "合成章节" });
    assert.equal(hit.items[0]?.id, page.items[0]?.id);
    assert.equal(hit.items[0]?.source_count, 6);
    assert.equal(hit.items[0]?.match_count, 1);
    const source = hit.items[0]!.sources.find((s) => s.matched)!;
    assert.ok(source.label.includes("合成章节"));
    assert.ok(!source.label.includes("555555"));
    assert.equal((await lookup({ expand_id: hit.items[0]!.id })).items[0]?.sources.length, 6);
    assert.equal((await lookup({}, { ...f.context, subjectId: "different_subject" })).total, 0);
    await assert.rejects(() =>
      lookup({ focus: "payment" }, { ...f.context, effects: new Set(["library.item.read"]) }),
    );
    const id = source.id;
    const before = await f.queries.activitySource(f.context, { id });
    const hide = { id, expected_revision: before.revision, excluded: true };
    const assistant = { ...f.context, issuer: "shadow:trusted-proxy" };
    await assert.rejects(() => f.run("life.set_capture_visibility", hide, assistant));
    await f.run("life.set_capture_visibility", hide);
    await assert.rejects(() => f.run("life.set_capture_visibility", hide));
    assert.equal((await lookup({ q: "合成章节" })).total, 0);
    await assert.rejects(() => f.queries.activitySource(assistant, { id }));
    const hidden = await f.queries.activitySource(f.context, { id });
    assert.equal(hidden.assistant_excluded, true);
    await f.run("life.set_capture_visibility", { id, expected_revision: hidden.revision, excluded: false });
    assert.equal((await lookup({ q: "合成章节" })).total, 1);
  },
);
test(
  "range includes cross-midnight foreground intervals, status words are clues, buttons alone are not",
  pgOnly,
  async (t) => {
    const f = await reviewFixture(t);
    const range = { from_on: "2026-09-10", to_on_exclusive: "2026-09-11", time_zone: "UTC" };
    const day = "2026-09-10T10:00:00Z";
    await f.run("life.ingest_activity", {
      device_id: "device_example",
      items: [
        {
          source_id: "usage_previous",
          started_at: "2026-09-09T23:59:50Z",
          ended_at: "2026-09-10T00:01:00Z",
          time_zone: "UTC",
          kind: "app_usage",
          app_package: "com.tencent.weread",
          title: "合成阅读",
        },
        ...["申请退款", "退款申请已提交", "退款处理中", "退款到账"].map((text, i) => ({
          source_id: "example_" + i,
          kind: "screen_text",
          title: "订单",
          app_package: "example.shop",
          text,
          started_at: day,
          ended_at: day,
          time_zone: "UTC",
        })),
      ],
    });
    const result = captureMomentsResult.parse(
      await f.queries.captureCompletion(f.context, "life.capture_moments", { ...range, focus: "after_sale" }),
    );
    assert.deepEqual(result.usage_days, ["2026-09-10"]);
    assert.equal(result.items[0]?.match_count, 3);
    assert.deepEqual(result.items[0]?.sources.map((r) => r.after_sale_stage).sort(), [
      "processing",
      "refund_reported",
      "submitted",
    ]);
    const stats: any = await f.queries.captureCompletion(f.context, "life.capture_insights", {
      date: range.from_on,
      time_zone: "UTC",
      period: "day",
    });
    assert.equal(stats.app_usage_seconds, 60);
    assert.ok(stats.groups.some((r: any) => r.behavior === "reading" && r.seconds === 60));
    assert.equal((await f.pool.query("select count(*)::int n from money_entries")).rows[0].n, 0);
  },
);
