import type { episodesResultSchema } from "@shadow/contracts";
import { editableTime, parseEditableTime } from "./travel-time.js";

export type Episode = ReturnType<typeof episodesResultSchema.parse>["items"][number];
export type PointDraft = { time: string; score: string; note: string; original?: string };

export function pointDrafts(row: Episode): PointDraft[] {
  return row.points.map((point) => ({
    time: editableTime(point.at, row.time_zone),
    original: point.at,
    score: String(point.severity ?? ""),
    note: point.note ?? "",
  }));
}

export function episodePoints(rows: PointDraft[], zone: string): Episode["points"] {
  return rows.map(({ time, score, note, original }, i) => {
    if (!time) throw Error(`请填写第 ${i + 1} 条进展的时间。`);
    if (!score && !note.trim()) throw Error(`第 ${i + 1} 条进展需要填写程度或说明。`);
    const at = parseEditableTime(time, zone, original);
    return {
      at,
      ...(score ? { severity: Number(score) } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
    };
  });
}

export function episodeReview(row: Episode) {
  const points = row.points.slice().sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const scores = points.flatMap((p) => (p.severity == null ? [] : [p.severity]));
  const summary = [row.ended_on ? "已结束" : "进行中"];
  if (row.duration_minutes != null) {
    summary.push(
      row.duration_minutes > 0 && row.duration_minutes < 1
        ? "不足 1 分钟"
        : `${Math.floor(row.duration_minutes)} 分钟`,
    );
  } else if (row.ended_on) {
    summary.push(`涉及 ${1 + (Date.parse(row.ended_on) - Date.parse(row.started_on)) / 86400000} 个日期`);
  }
  summary.push(`${points.length} 条进展`);
  if (scores.length) summary.push(`最近评分 ${scores.at(-1)}/10`, `最高 ${Math.max(...scores)}/10`);
  return { points, summary: summary.join(" · ") };
}
