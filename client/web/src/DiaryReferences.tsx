import { useEffect, useState } from "react";
import type { captureWorkspaceResultSchema, travelTripResultSchema } from "@shadow/contracts";
import { ObjectPicker } from "./ObjectPicker.js";

export type DiaryReference = { kind: "visit" | "photo" | "audio"; id: string; title: string };
const labels = { visit: "到访", photo: "照片", audio: "录音" };
type Choices = { items: DiaryReference[]; next?: string | undefined };

export function DiaryReferences({
  headers,
  trip,
  day,
  libraryRead,
  value,
  onChange,
}: {
  headers: HeadersInit;
  trip: string;
  day: string;
  libraryRead: boolean;
  value: DiaryReference[];
  onChange: (value: DiaryReference[]) => void;
}) {
  const [kind, setKind] = useState<DiaryReference["kind"]>("visit");
  const [audioDay, setAudioDay] = useState<string>();
  const [choices, setChoices] = useState<Choices>();
  const [error, setError] = useState<string>();
  const [cursor, setCursor] = useState<string>();
  const recordingDay = audioDay ?? day;
  const needsVisit = kind === "visit" && Boolean(trip && day);
  const needsAudio = kind === "audio" && libraryRead && Boolean(recordingDay);
  const requestKey = needsVisit
    ? `visit:${trip}:${day}`
    : needsAudio
      ? `audio:${recordingDay}:${cursor ?? ""}`
      : "";
  const [loadedKey, setLoadedKey] = useState("");

  useEffect(() => {
    if (!requestKey) return;
    const request = new AbortController();
    setError(undefined);
    async function load(): Promise<Choices> {
      if (needsVisit) {
        const response = await fetch(`/api/travel/trips/${encodeURIComponent(trip)}`, {
          headers,
          signal: request.signal,
        });
        if (!response.ok) throw new Error(`读取到访失败（HTTP ${response.status}）`);
        const data = (await response.json()) as ReturnType<typeof travelTripResultSchema.parse>;
        const localDate = new Intl.DateTimeFormat("sv-SE", { timeZone: data.trip.time_zone });
        return {
          items: data.visits
            .filter(
              (visit) =>
                (visit.occurred_at ? localDate.format(new Date(visit.occurred_at)) : visit.occurred_on) ===
                day,
            )
            .map((visit) => ({ kind: "visit", id: visit.id, title: visit.place_name })),
        };
      }
      const params = new URLSearchParams({
        date: recordingDay,
        time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      if (cursor) params.set("recordings_before_id", cursor);
      const response = await fetch(`/api/life/capture-workspace?${params}`, {
        headers,
        signal: request.signal,
      });
      if (!response.ok) throw new Error(`读取录音失败（HTTP ${response.status}）`);
      const data = (await response.json()) as ReturnType<typeof captureWorkspaceResultSchema.parse>;
      return {
        items: data.recordings
          .filter((row) => row.audio_available)
          .map((row) => ({ kind: "audio", id: row.id, title: row.title })),
        next: data.recordings_next_before_id ?? undefined,
      };
    }
    void load()
      .then((result) => {
        if (!request.signal.aborted) {
          setChoices(result);
          setLoadedKey(requestKey);
        }
      })
      .catch((caught) => {
        if (!request.signal.aborted) {
          setLoadedKey(requestKey);
          setChoices(undefined);
          setError(caught instanceof Error ? caught.message : "读取关联材料失败");
        }
      });
    return () => request.abort();
  }, [requestKey]);

  function add(ref: DiaryReference) {
    if (value.length < 30 && !value.some((item) => item.kind === ref.kind && item.id === ref.id))
      onChange([...value, ref]);
  }

  return (
    <fieldset className="full">
      <legend>关联到访、照片或录音</legend>
      {value.map((ref) => (
        <p key={`${ref.kind}:${ref.id}`}>
          {labels[ref.kind]} · {ref.title}{" "}
          <button
            type="button"
            className="secondary"
            aria-label={`移除 ${ref.title}`}
            onClick={() => onChange(value.filter((item) => item !== ref))}
          >
            移除
          </button>
        </p>
      ))}
      {value.length < 30 && (
        <>
          <label>
            关联类型
            <select
              value={kind}
              onChange={(event) => {
                setKind(event.target.value as DiaryReference["kind"]);
                setCursor(undefined);
              }}
            >
              <option value="visit">当天实际到访</option>
              {libraryRead && (
                <>
                  <option value="photo">照片</option>
                  <option value="audio">录音</option>
                </>
              )}
            </select>
          </label>
          {kind === "visit" && !needsVisit && <p>请先选择旅程和小记日期。</p>}
          {kind === "photo" && libraryRead && (
            <ObjectPicker
              kind="photo"
              headers={headers}
              label="查找照片"
              optional={false}
              value=""
              onChange={(option) => {
                if (option) add({ kind: "photo", id: option.id, title: option.title });
              }}
            />
          )}
          {kind === "audio" && (
            <label>
              录音日期
              <input
                type="date"
                value={recordingDay}
                onChange={(event) => {
                  setAudioDay(event.target.value);
                  setCursor(undefined);
                }}
              />
            </label>
          )}
          {requestKey && requestKey !== loadedKey && <p role="status">正在读取{labels[kind]}…</p>}
          {requestKey &&
            requestKey === loadedKey &&
            (error ? (
              <p role="alert">{error}</p>
            ) : (
              <>
                {choices?.items.length ? (
                  <label>
                    选择{labels[kind]}
                    <select
                      value=""
                      onChange={(event) => {
                        const ref = choices.items.find((item) => item.id === event.target.value);
                        if (ref) add(ref);
                      }}
                    >
                      <option value="">选择后添加</option>
                      {choices.items.map((ref) => (
                        <option
                          key={ref.id}
                          value={ref.id}
                          disabled={value.some((item) => item.kind === ref.kind && item.id === ref.id)}
                        >
                          {ref.title}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <p>当天没有可选{labels[kind]}。</p>
                )}
                {choices?.next && (
                  <button type="button" className="secondary" onClick={() => setCursor(choices.next)}>
                    查看更早录音
                  </button>
                )}
              </>
            ))}
        </>
      )}
    </fieldset>
  );
}
