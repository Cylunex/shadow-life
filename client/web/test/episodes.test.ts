import test from "node:test";
import assert from "node:assert/strict";
import { episodePoints, episodeReview, pointDrafts, type Episode } from "../src/episodes.js";

const row: Episode = {
  id: "episode_progress",
  revision: 1,
  title: "记录",
  time_zone: "Asia/Shanghai",
  started_on: "2026-11-13",
  started_at: null,
  ended_on: null,
  ended_at: null,
  duration_minutes: null,
  note: null,
  points: [
    { at: "2026-11-13T01:15:29.125Z", note: "8 点后  观察" },
    { at: "2026-11-13T01:00:00Z", severity: 0 },
    { at: "2026-11-13T00:30:00Z", severity: 6 },
  ],
};

test("review uses chronological scores without mutating the edit order or treating a missing score as zero", () => {
  const { points, summary } = episodeReview(row);
  assert.equal(points[0]?.severity, 6);
  assert.equal(summary, "进行中 · 3 条进展 · 最近评分 0/10 · 最高 6/10");
  assert.equal(row.points[0]?.severity, undefined);
  assert.equal(
    episodeReview({ ...row, points: row.points.slice(0, 1), ended_on: "2026-11-14" }).summary,
    "已结束 · 涉及 2 个日期 · 1 条进展",
  );
  assert.match(
    episodeReview({ ...row, ended_on: row.started_on, duration_minutes: 0.5 }).summary,
    /不足 1 分钟/u,
  );
});

test("editing keeps original instants, note-only entries, and the second occurrence of an ambiguous time", () => {
  const draft = pointDrafts(row);
  assert.equal(draft[0]?.time, "2026-11-13T09:15:29.125");
  assert.deepEqual(episodePoints(draft, row.time_zone), row.points);
  const repeated = {
    ...row,
    time_zone: "America/Los_Angeles",
    points: [{ at: "2026-11-01T09:30:00Z", note: "记录" }],
  };
  assert.deepEqual(episodePoints(pointDrafts(repeated), repeated.time_zone), repeated.points);
  assert.throws(
    () => episodePoints([{ time: "2026-11-13T08:30", score: "", note: " " }], row.time_zone),
    /程度或说明/u,
  );
});
