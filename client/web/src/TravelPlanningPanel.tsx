import { useEffect, useState, type FormEvent } from "react";
import type { Execute } from "./command-controller.js";
import { tripDayPlans, type TravelDayPlan, type TravelWorkspace } from "./travel-workspace.js";
import { TravelItinerary } from "./TravelItinerary.js";
import { formatInTimeZone, parseInTimeZone } from "./travel-time.js";
import { nearbyDraftOrder, stopFromPlace, type DraftTravelStop } from "./travel-plan-assist.js";

const localDate = () => new Intl.DateTimeFormat("en-CA").format(new Date());
const emptyStop = (): DraftTravelStop => ({ title: "", starts_at: "", place_id: "", note: "" });

export function TravelPlanningPanel({
  extraDates = [],
  workspace,
  selectedTrip,
  capabilities,
  execute,
  onChanged,
  selectedDate,
  onSelectDate,
}: {
  extraDates?: readonly string[];
  selectedDate: string | undefined;
  onSelectDate: (date: string) => void;
  workspace: TravelWorkspace | undefined;
  selectedTrip: string;
  capabilities: ReadonlySet<string>;
  execute: Execute;
  onChanged: () => Promise<void>;
}) {
  const [day, setDay] = useState(localDate),
    [editing, setEditing] = useState<TravelDayPlan>(),
    [stops, setStops] = useState<DraftTravelStop[]>([emptyStop()]),
    [placeToAdd, setPlaceToAdd] = useState(""),
    [assistMessage, setAssistMessage] = useState<string>(),
    [label, setLabel] = useState(""),
    [publishNote, setPublishNote] = useState(""),
    [mode, setMode] = useState("rail"),
    [origin, setOrigin] = useState(""),
    [destination, setDestination] = useState(""),
    [startsAt, setStartsAt] = useState(""),
    [endsAt, setEndsAt] = useState(""),
    [distance, setDistance] = useState(""),
    [segmentNote, setSegmentNote] = useState(""),
    [editor, setEditor] = useState<"day" | "publish" | "segment">(),
    [pending, setPending] = useState(false),
    [error, setError] = useState<string>();
  const trip = workspace?.trips.find((item) => item.id === selectedTrip);
  const tripPlans = tripDayPlans(workspace?.day_plans ?? [], selectedTrip);
  useEffect(() => {
    if (trip)
      setDay((current) => (current < trip.starts_on || current > trip.ends_on ? trip.starts_on : current));
  }, [selectedTrip, workspace?.as_of]);
  function editDay(plan?: TravelDayPlan) {
    setEditor("day");
    setAssistMessage(undefined);
    setEditing(plan);
    setDay(plan?.plan_date ?? selectedDate ?? trip?.starts_on ?? localDate());
    setStops(
      plan?.items.map((item) => ({
        ...(item.stop_id ? { stop_id: item.stop_id } : {}),
        title: item.title,
        starts_at: formatInTimeZone(
          item.starts_at,
          trip?.time_zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
        ),
        place_id: item.place_id ?? "",
        note: item.note ?? "",
      })) ?? [],
    );
  }
  function addSavedPlace() {
    const place = workspace?.places.find((item) => item.id === placeToAdd);
    if (!place || stops.length >= 100) return;
    setStops((current) => [...current, stopFromPlace(place)]);
    setPlaceToAdd("");
    setAssistMessage(undefined);
  }
  function suggestNearbyOrder() {
    const fixed = new Set(workspace?.active_run?.outcomes.map((item) => item.stop_id) ?? []);
    const anchors = new Set(
      workspace?.maps.flatMap((map) =>
        map.items.filter((item) => item.status === "anchor").map((item) => item.place_id),
      ) ?? [],
    );
    const proposed = nearbyDraftOrder(stops, workspace?.places ?? [], fixed, anchors);
    const changed = proposed.some((item, index) => item !== stops[index]);
    setStops(proposed);
    setAssistMessage(
      changed
        ? "已在草稿中调整无时间约束的相邻地点；请核对实际交通后保存。"
        : "没有可调整的相邻地点；有时间、锚点、已执行或缺少坐标的站点会保留原位。",
    );
  }
  async function saveDay(event: FormEvent) {
    event.preventDefault();
    if (!selectedTrip || !trip) return;
    setPending(true);
    setError(undefined);
    try {
      await execute(
        "travel.set_day_plan",
        {
          trip_id: selectedTrip,
          plan_date: day,
          ...(editing ? { expected_revision: editing.revision } : {}),
          items: stops.map((item) => ({
            ...(item.stop_id ? { stop_id: item.stop_id } : {}),
            title: item.title.trim(),
            ...(item.starts_at ? { starts_at: parseInTimeZone(item.starts_at, trip.time_zone) } : {}),
            ...(item.place_id ? { place_id: item.place_id } : {}),
            ...(item.note.trim() ? { note: item.note.trim() } : {}),
          })),
        },
        `travel:day-plan:${selectedTrip}:${day}`,
      );
      setEditor(undefined);
      onSelectDate(day);
      await onChanged();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "日程保存失败");
    } finally {
      setPending(false);
    }
  }
  async function publish() {
    if (!selectedTrip) return;
    setPending(true);
    setError(undefined);
    try {
      await execute(
        "travel.publish_plan",
        {
          trip_id: selectedTrip,
          ...(label.trim() ? { label: label.trim() } : {}),
          ...(publishNote.trim() ? { note: publishNote.trim() } : {}),
        },
        `travel:publish:${selectedTrip}`,
      );
      setLabel("");
      setPublishNote("");
      setEditor(undefined);
      await onChanged();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "日程发布失败");
    } finally {
      setPending(false);
    }
  }
  async function saveSegment(event: FormEvent) {
    event.preventDefault();
    if (!selectedTrip || !trip) return;
    setPending(true);
    setError(undefined);
    try {
      await execute(
        "travel.record_segment",
        {
          trip_id: selectedTrip,
          mode,
          origin: origin.trim(),
          destination: destination.trim(),
          ...(startsAt ? { starts_at: parseInTimeZone(startsAt, trip.time_zone) } : {}),
          ...(endsAt ? { ends_at: parseInTimeZone(endsAt, trip.time_zone) } : {}),
          ...(distance.trim() ? { distance_km: distance.trim() } : {}),
          ...(segmentNote.trim() ? { note: segmentNote.trim() } : {}),
          visibility: "private",
        },
        `travel:segment:${selectedTrip}`,
      );
      setOrigin("");
      setDestination("");
      setStartsAt("");
      setEndsAt("");
      setDistance("");
      setSegmentNote("");
      setEditor(undefined);
      await onChanged();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "行程段保存失败");
    } finally {
      setPending(false);
    }
  }
  if (!trip)
    return (
      <section className="travel-planning">
        <h3>日程与交通</h3>
        <p>先选择一个旅程，再编排每日停留点和实际交通段。</p>
      </section>
    );
  return (
    <section className={`travel-planning editor-${editor ?? "none"}`}>
      <div className="panel-heading">
        <h3>每日行程</h3>
        <details className="travel-more-actions">
          <summary>更多行程操作</summary>
          <div className="editor-launchers">
            <button
              type="button"
              className="secondary"
              onClick={() => setEditor((value) => (value === "publish" ? undefined : "publish"))}
            >
              发布日程
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => setEditor((value) => (value === "segment" ? undefined : "segment"))}
            >
              记录实际交通
            </button>
            {editor && editor !== "day" && (
              <button type="button" className="text-button" onClick={() => setEditor(undefined)}>
                返回当天行程
              </button>
            )}
          </div>
        </details>
      </div>
      {!editor && (
        <TravelItinerary
          extraDates={extraDates}
          trip={trip}
          plans={tripPlans}
          places={workspace?.places ?? []}
          date={selectedDate}
          onDate={(date) => {
            onSelectDate(date);
            setEditor(undefined);
          }}
          onEdit={
            capabilities.has("travel.set_day_plan")
              ? () => editDay(tripPlans.find((plan) => plan.plan_date === selectedDate))
              : undefined
          }
        />
      )}
      {error && <p className="inline-error">{error}</p>}
      <div className="travel-grid">
        <form className="travel-form" onSubmit={saveDay}>
          <div className="panel-heading">
            <h3>
              {day} · {editing ? "调整当天" : "安排当天"}
            </h3>
            <button
              type="button"
              className="text-button"
              disabled={pending}
              onClick={() => setEditor(undefined)}
            >
              返回当天行程
            </button>
          </div>
          <p className="form-context">所有时间按旅程时区 {trip.time_zone} 保存。</p>
          <label>
            日期
            <input
              type="date"
              min={trip.starts_on}
              max={trip.ends_on}
              required
              value={day}
              disabled
              onChange={(event) => setDay(event.target.value)}
            />
          </label>
          <div className="travel-plan-assist">
            <label>
              从收藏地点加入
              <select
                value={placeToAdd}
                disabled={pending}
                onChange={(event) => setPlaceToAdd(event.target.value)}
              >
                <option value="">选择地点</option>
                {workspace?.places.map((place) => (
                  <option key={place.id} value={place.id}>
                    {place.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="secondary"
              disabled={pending || !placeToAdd || stops.length >= 100}
              onClick={addSavedPlace}
            >
              加入当天
            </button>
            <button
              type="button"
              className="secondary"
              disabled={pending || stops.length < 3}
              onClick={suggestNearbyOrder}
            >
              就近排序草稿
            </button>
          </div>
          <small>
            仅按已有坐标估算相邻地点；不推断道路、交通时间或到访。时间、锚点和已执行站点保持原位。
          </small>
          {assistMessage && <p role="status">{assistMessage}</p>}
          <ol className="meal-entry-list">
            {stops.map((stop, index) => (
              <li key={stop.stop_id ?? index}>
                <div>
                  <label>
                    停留点标题
                    <input
                      required
                      maxLength={200}
                      disabled={pending}
                      value={stop.title}
                      onChange={(event) =>
                        setStops((current) =>
                          current.map((item, position) =>
                            position === index ? { ...item, title: event.target.value } : item,
                          ),
                        )
                      }
                    />
                  </label>
                  <label>
                    开始时间（{trip.time_zone}，可选）
                    <input
                      type="datetime-local"
                      disabled={pending}
                      value={stop.starts_at}
                      onChange={(event) =>
                        setStops((current) =>
                          current.map((item, position) =>
                            position === index ? { ...item, starts_at: event.target.value } : item,
                          ),
                        )
                      }
                    />
                  </label>
                  <label>
                    地点（可选）
                    <select
                      disabled={pending}
                      value={stop.place_id}
                      onChange={(event) =>
                        setStops((current) =>
                          current.map((item, position) =>
                            position === index ? { ...item, place_id: event.target.value } : item,
                          ),
                        )
                      }
                    >
                      <option value="">不关联地点</option>
                      {workspace?.places.map((place) => (
                        <option key={place.id} value={place.id}>
                          {place.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    备注（可选）
                    <input
                      maxLength={1000}
                      disabled={pending}
                      value={stop.note}
                      onChange={(event) =>
                        setStops((current) =>
                          current.map((item, position) =>
                            position === index ? { ...item, note: event.target.value } : item,
                          ),
                        )
                      }
                    />
                  </label>
                </div>
                <div className="stop-editor-actions">
                  <button
                    type="button"
                    className="text-button"
                    disabled={pending || index === 0}
                    onClick={() =>
                      setStops((current) => {
                        const copy = [...current];
                        [copy[index - 1], copy[index]] = [copy[index]!, copy[index - 1]!];
                        return copy;
                      })
                    }
                  >
                    上移
                  </button>
                  <button
                    type="button"
                    className="text-button"
                    disabled={pending || index === stops.length - 1}
                    onClick={() =>
                      setStops((current) => {
                        const copy = [...current];
                        [copy[index + 1], copy[index]] = [copy[index]!, copy[index + 1]!];
                        return copy;
                      })
                    }
                  >
                    下移
                  </button>
                  <button
                    type="button"
                    className="text-button"
                    disabled={pending}
                    onClick={() => setStops((current) => current.filter((_, position) => position !== index))}
                  >
                    移除
                  </button>
                </div>
              </li>
            ))}
          </ol>
          <div className="actions">
            <button
              type="button"
              className="secondary"
              disabled={pending || stops.length >= 100}
              onClick={() => setStops((current) => [...current, emptyStop()])}
            >
              添加停留点
            </button>
            <button disabled={pending || !capabilities.has("travel.set_day_plan")}>
              {pending ? "保存中…" : stops.length ? "保存安排" : "清空当天安排"}
            </button>
          </div>
        </form>
        <section>
          <form
            className="travel-form"
            onSubmit={(event) => {
              event.preventDefault();
              void publish();
            }}
          >
            <h3>保存出发版本</h3>
            <label>
              版本名称（可选）
              <input value={label} onChange={(event) => setLabel(event.target.value)} />
            </label>
            <label>
              说明（可选）
              <textarea value={publishNote} onChange={(event) => setPublishNote(event.target.value)} />
            </label>
            <button
              disabled={
                pending ||
                !workspace?.day_plans.some((plan) => plan.items.length > 0) ||
                !capabilities.has("travel.publish_plan")
              }
            >
              保存全部日程为出发版本
            </button>
            <small>在途模式使用这个版本。出发后仍可调整计划，当前行程会保留原来的安排。</small>
          </form>
          <form className="travel-form" onSubmit={saveSegment}>
            <h3>记录实际交通段</h3>
            <label>
              方式
              <select value={mode} onChange={(event) => setMode(event.target.value)}>
                {Object.entries({
                  walk: "步行",
                  bike: "骑行",
                  taxi: "出租车",
                  car: "驾车",
                  bus: "公交",
                  metro: "地铁",
                  rail: "铁路",
                  flight: "航班",
                  ferry: "轮渡",
                  other: "其他",
                }).map(([value, text]) => (
                  <option key={value} value={value}>
                    {text}
                  </option>
                ))}
              </select>
            </label>
            <label>
              出发地
              <input required value={origin} onChange={(event) => setOrigin(event.target.value)} />
            </label>
            <label>
              目的地
              <input required value={destination} onChange={(event) => setDestination(event.target.value)} />
            </label>
            <label>
              开始时间
              <input
                type="datetime-local"
                value={startsAt}
                onChange={(event) => setStartsAt(event.target.value)}
              />
            </label>
            <label>
              结束时间
              <input
                type="datetime-local"
                value={endsAt}
                onChange={(event) => setEndsAt(event.target.value)}
              />
            </label>
            <label>
              距离 km（可选）
              <input
                inputMode="decimal"
                value={distance}
                onChange={(event) => setDistance(event.target.value)}
              />
            </label>
            <label>
              备注（可选）
              <textarea value={segmentNote} onChange={(event) => setSegmentNote(event.target.value)} />
            </label>
            <button disabled={pending || !capabilities.has("travel.record_segment")}>保存交通事实</button>
          </form>
        </section>
      </div>
      {workspace?.segments.length ? (
        <ul className="foreign-list">
          {workspace.segments.map((segment) => (
            <li key={segment.id}>
              <b>
                {segment.origin} → {segment.destination}
              </b>
              <span>
                {(
                  {
                    walk: "步行",
                    bike: "骑行",
                    taxi: "出租车",
                    car: "驾车",
                    bus: "公交",
                    metro: "地铁",
                    rail: "铁路",
                    flight: "航班",
                    ferry: "轮渡",
                    other: "其他",
                  } as Record<string, string>
                )[segment.mode] ?? segment.mode}
                {segment.distance_km ? ` · ${segment.distance_km} km` : ""}
              </span>
              <small>
                {segment.starts_at
                  ? formatInTimeZone(segment.starts_at, trip.time_zone).replace("T", " ")
                  : "未填写时间"}{" "}
                · v{segment.revision}
              </small>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
