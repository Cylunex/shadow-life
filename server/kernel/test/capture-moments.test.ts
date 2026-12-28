import assert from "node:assert/strict";
import test from "node:test";
import { captureMomentsInput } from "@shadow/contracts";
import { captureMoments, type MomentFact, summarizeCaptureIntervals } from "../src/index.js";
const query = (options = {}) =>
  captureMomentsInput.parse({
    from_on: "2026-10-10",
    to_on_exclusive: "2026-10-11",
    time_zone: "UTC",
    ...options,
  });
const row = (index: number, overrides: Partial<MomentFact> = {}): MomentFact => ({
  id: "source_" + index,
  device: "phone",
  session: null,
  localDay: "2026-10-10",
  bucket: "bucket",
  kind: "screen_text",
  at: new Date(Date.parse("2026-10-10T10:00:00Z") + index * 1000).toISOString(),
  app_package: "example.shop",
  label: "合成材料",
  payment: false,
  after_sale: false,
  after_sale_stage: null,
  order_id: null,
  record_id: null,
  related_record_id: null,
  conflict: false,
  automatic: false,
  numbered: false,
  matched: true,
  ...overrides,
});
test("preview distinct receipts, expand beyond 100 without duplicate or missing evidence", () => {
  const rows = Array.from({ length: 137 }, (_, i) =>
    row(i, i > 40 && i <= 48 ? { payment: true, record_id: "record_" + Math.floor((i - 41) / 2) } : {}),
  );
  const result = captureMoments(rows, query({ view: "review" })).items[0]!;
  assert.equal(result.hidden_payments, 5);
  assert.equal(new Set(result.sources.map((r) => r.record_id)).size, 3);
  const ids: string[] = [];
  let after_source_id: string | undefined;
  do {
    const page = captureMoments(rows, query({ expand_id: result.id, after_source_id })).items[0]!;
    ids.push(...page.sources.map((s) => s.id));
    after_source_id = page.next_source_id ?? undefined;
  } while (after_source_id);
  assert.deepEqual(
    ids,
    rows.map((r) => r.id),
  );
});
test("split on device, session, observed app switch, day, gap and duration", () => {
  const data = [
    row(0),
    row(2, { device: "pad" }),
    row(120),
    row(240),
    row(300),
    row(421),
    row(422, { session: "fresh" }),
    row(423, { app_package: "other" }),
    row(424),
    row(425, { localDay: "2026-10-11" }),
  ];
  assert.deepEqual(
    captureMoments(data, query()).items.map((i) => i.source_count),
    [1, 1, 1, 1, 1, 1, 1, 3],
  );
  assert.throws(() => query({ to_on_exclusive: "2026-12-01" }));
});
test("historical app suggestion preserves manual corrections and never estimates from a screen", () => {
  const r = {
    id: "example",
    kind: "app_usage",
    title: "合成",
    app_package: "com.tencent.weread",
    started_at: row(1).at,
    ended_at: row(61).at,
    classification_origin: "unknown",
    behavior: "unknown",
    life_domain: "unknown",
    project_id: null,
  };
  const result = summarizeCaptureIntervals([
    r,
    { ...r, classification_origin: "manual", behavior: "work" },
    { ...r, kind: "screen_text", ended_at: r.started_at },
  ]);
  assert.equal(result.app_usage_seconds, 60);
  assert.deepEqual(
    result.groups.map((x) => x.behavior),
    ["reading", "work"],
  );
});
