import { episodeReview, type Episode, type PointDraft } from "./episodes.js";
import { editableTime } from "./travel-time.js";

export function EpisodeProgress({
  rows,
  change,
  disabled,
}: {
  rows: PointDraft[];
  change: (rows: PointDraft[]) => void;
  disabled: boolean;
}) {
  function patch(index: number, value: Partial<PointDraft>) {
    change(rows.map((row, i) => (i === index ? { ...row, ...value } : row)));
  }
  return (
    <fieldset disabled={disabled} className="full">
      <legend>发作过程 · {rows.length}/100</legend>
      <p>按记录时区填写时间，程度和说明至少填一项。0 表示评分为零。</p>
      {rows.map((point, i) => (
        <div className="compact-form" key={i}>
          <label>
            进展时间 {i + 1}
            <input
              type="datetime-local"
              step="any"
              value={point.time}
              onChange={(e) => patch(i, { time: e.target.value })}
            />
          </label>
          <label>
            程度 {i + 1}
            <select
              aria-label={`程度 ${i + 1}`}
              value={point.score}
              onChange={(e) => patch(i, { score: e.target.value })}
            >
              <option value="">未评分</option>
              {Array.from({ length: 11 }, (_, v) => (
                <option key={v} value={v}>
                  {v}/10
                </option>
              ))}
            </select>
          </label>
          <label>
            进展说明 {i + 1}
            <textarea
              value={point.note}
              maxLength={200}
              onChange={(e) => patch(i, { note: e.target.value })}
            />
          </label>
          <button type="button" className="secondary" onClick={() => change(rows.filter((_, j) => j !== i))}>
            移除进展 {i + 1}
          </button>
        </div>
      ))}
      <button
        type="button"
        disabled={rows.length >= 100}
        className="secondary"
        onClick={() => change([...rows, { time: "", score: "", note: "" }])}
      >
        添加进展
      </button>
    </fieldset>
  );
}

export function EpisodeSummary({ row }: { row: Episode }) {
  const { summary, points } = episodeReview(row);
  const local = (at: string) => editableTime(at, row.time_zone).replace("T", " ");
  return (
    <div className="episode-summary">
      <h3>{row.title}</h3>
      <strong>{summary}</strong>
      <p>
        {row.started_at ? local(row.started_at) : row.started_on} 至{" "}
        {row.ended_at ? local(row.ended_at) : (row.ended_on ?? "尚未结束")} · {row.time_zone}
      </p>
      {row.note && <p>{row.note}</p>}
      {!!points.length && (
        <details>
          <summary>按时间查看进展</summary>
          <ol>
            {points.map((p, i) => (
              <li key={i}>
                <time dateTime={p.at}>{local(p.at)}</time>
                {p.severity != null && ` · 程度 ${p.severity}/10`}
                {p.note && " · " + p.note}
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}
