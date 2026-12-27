import { formatMoneyAmount } from "./money-display.js";
import { DestinationCard } from "./DestinationCard.js";
import { fetchDestinations } from "./travel-destination.js";
import { fetchConnections } from "./travel-connections.js";
import { TravelConnections } from "./TravelConnections.js";
import {
  itineraryDayLabel,
  itineraryDates,
  selectedItineraryDate,
  placesForDay,
  placesForTrip,
  tripDayPlans,
  nextTravelStop,
  type TravelMap,
  type TravelWorkspace,
} from "./travel-workspace.js";
import { formatInTimeZone } from "./travel-time.js";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { Execute } from "./command-controller.js";
import { TravelReservations } from "./TravelReservations.js";
import { reservationDates } from "./travel-reservations.js";
import { TravelBasicsPanel } from "./TravelBasicsPanel.js";
import { TravelPlanningPanel } from "./TravelPlanningPanel.js";
import { TravelMapSurface } from "./TravelMapSurface.js";
import { TravelMapItinerary } from "./TravelMapItinerary.js";
import { TravelChecklist } from "./TravelChecklist.js";
import { renderOfflineItinerary, type OfflineTripDetail } from "./travel-offline.js";

const noTracks: TravelWorkspace["tracks"] = [];
const statusLabel = { candidate: "候选", anchor: "锚点", planned: "已排入", visited: "标记去过" } as const;
async function readJson<T>(response: Response): Promise<T> {
  const value = (await response.json()) as T & { message?: string };
  if (!response.ok) throw new Error(value.message ?? `HTTP ${response.status}`);
  return value;
}
function base64Utf8(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 16_384)
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 16_384));
  return btoa(binary);
}
function saveExport(value: { content: string; mime_type: string; filename: string }) {
  const host = window.ShadowLifeHost;
  if (host?.saveExport) {
    host.saveExport(value.filename, value.mime_type, base64Utf8(value.content));
    return;
  }
  const url = URL.createObjectURL(new Blob([value.content], { type: value.mime_type })),
    anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = value.filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function TravelPanel({
  headers,
  capabilities,
  execute,
}: {
  headers: HeadersInit;
  capabilities: ReadonlySet<string>;
  execute: Execute;
}) {
  const [workspace, setWorkspace] = useState<TravelWorkspace>(),
    [selectedTrip, setSelectedTrip] = useState(() => new URLSearchParams(location.search).get("trip") ?? ""),
    [selectedMap, setSelectedMap] = useState<TravelMap>(),
    [title, setTitle] = useState(""),
    [description, setDescription] = useState(""),
    [chosen, setChosen] = useState<Record<string, keyof typeof statusLabel>>({}),
    [gpx, setGpx] = useState(""),
    [trackName, setTrackName] = useState(""),
    [bundle, setBundle] = useState(""),
    [bundlePreview, setBundlePreview] = useState<{
      sha256: string;
      trip: { title: string; starts_on: string; ends_on: string };
      counts: Record<string, number>;
    }>(),
    [showTools, setShowTools] = useState(false),
    [pending, setPending] = useState(false),
    [error, setError] = useState<string>();
  const [daySelection, setDaySelection] = useState<string>(),
    [mapScope, setMapScope] = useState<"day" | "all">("day"),
    [mapExpanded, setMapExpanded] = useState(false);
  const [detailState, setDetailState] = useState<{
    tripId: string;
    loading: boolean;
    detail?: OfflineTripDetail;
    error?: string;
  }>({ tripId: "", loading: false });
  const [detailRetry, setDetailRetry] = useState(0);
  const request = useRef<AbortController | null>(null),
    initialized = useRef(false);
  async function load(tripId = selectedTrip, allowDefault = false) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    try {
      const query = tripId ? `?trip_id=${encodeURIComponent(tripId)}` : "";
      const value = await readJson<TravelWorkspace>(
        await fetch(`/api/travel/workspace${query}`, { headers, signal: controller.signal }),
      );
      if (controller.signal.aborted) return;
      setError(undefined);
      setWorkspace(value);
      if (allowDefault) initialized.current = true;
      if (allowDefault && !tripId && value.trips[0]) setSelectedTrip(value.trips[0].id);
    } catch (caught) {
      if (!controller.signal.aborted)
        setError(caught instanceof Error ? caught.message : "旅行工作台读取失败");
    }
  }
  useEffect(() => {
    void load(selectedTrip, !initialized.current);
    return () => request.current?.abort();
  }, [selectedTrip]);
  const workspaceVersion = workspace?.selected_trip_id === selectedTrip ? workspace.as_of : undefined;
  useEffect(() => {
    if (!selectedTrip) {
      setDetailState({ tripId: "", loading: false });
      return;
    }
    if (!workspaceVersion) return;
    const controller = new AbortController();
    setDetailState({ tripId: selectedTrip, loading: true });
    void fetch(`/api/travel/trips/${encodeURIComponent(selectedTrip)}`, {
      headers,
      signal: controller.signal,
    })
      .then(readJson<OfflineTripDetail>)
      .then((detail) => {
        if (!controller.signal.aborted) setDetailState({ tripId: selectedTrip, loading: false, detail });
      })
      .catch((caught) => {
        if (!controller.signal.aborted)
          setDetailState({
            tripId: selectedTrip,
            loading: false,
            error: caught instanceof Error ? caught.message : "预订读取失败",
          });
      });
    return () => controller.abort();
  }, [selectedTrip, workspaceVersion, detailRetry, headers]);
  useEffect(() => {
    if (!mapExpanded) return;
    const prior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMapExpanded(false);
    };
    window.addEventListener("keydown", close);
    return () => {
      document.body.style.overflow = prior;
      window.removeEventListener("keydown", close);
    };
  }, [mapExpanded]);
  useEffect(() => {
    const query = new URLSearchParams(location.search);
    if (selectedTrip) query.set("trip", selectedTrip);
    else query.delete("trip");
    const suffix = query.toString();
    history.replaceState(null, "", `${location.pathname}${suffix ? `?${suffix}` : ""}${location.hash}`);
  }, [selectedTrip]);
  function editMap(map?: TravelMap) {
    setShowTools(Boolean(map));
    setSelectedMap(map);
    setTitle(map?.title ?? "");
    setDescription(map?.description ?? "");
    setChosen(Object.fromEntries((map?.items ?? []).map((item) => [item.place_id, item.status])));
  }
  async function saveMap(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(undefined);
    try {
      await execute(
        "travel.save_map",
        {
          ...(selectedMap
            ? { map_id: selectedMap.id, expected_revision: selectedMap.revision, reason: "网页工作台更新" }
            : {}),
          title,
          description: description.trim() || undefined,
          state: selectedMap?.state ?? "active",
          items: Object.entries(chosen).map(([place_id, status]) => ({ place_id, status })),
        },
        `travel:map:${selectedMap?.id ?? "new"}`,
      );
      editMap();
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "地图保存失败");
    } finally {
      setPending(false);
    }
  }
  async function importTrack(event: FormEvent) {
    event.preventDefault();
    if (!selectedTrip) return;
    setPending(true);
    setError(undefined);
    try {
      await execute(
        "travel.import_track",
        { trip_id: selectedTrip, name: trackName.trim() || undefined, gpx },
        `travel:track:${selectedTrip}`,
      );
      setGpx("");
      setTrackName("");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "轨迹导入失败");
    } finally {
      setPending(false);
    }
  }
  async function startRun() {
    const trip = workspace?.trips.find((item) => item.id === selectedTrip);
    if (!trip?.latest_plan_version_id) return;
    setPending(true);
    try {
      await execute(
        "travel.start_run",
        { trip_id: trip.id, plan_version_id: trip.latest_plan_version_id },
        `travel:run:${trip.id}`,
      );
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "开始行程失败");
    } finally {
      setPending(false);
    }
  }
  async function finishStop(state: "arrived" | "skipped") {
    const stop = next;
    if (!run || !stop) return;
    setPending(true);
    try {
      await execute(
        "travel.set_stop_outcome",
        { run_id: run.id, stop_id: stop.stop_id, state },
        `travel:stop:${run.id}:${stop.stop_id}`,
      );
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "停留点更新失败");
    } finally {
      setPending(false);
    }
  }
  async function exportTrip(format: "bundle" | "gpx" | "ics") {
    if (!selectedTrip) return;
    try {
      saveExport(
        await readJson<{ content: string; mime_type: string; filename: string }>(
          await fetch(`/api/travel/trips/${encodeURIComponent(selectedTrip)}/export?format=${format}`, {
            headers,
          }),
        ),
      );
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "导出失败");
    }
  }
  async function saveOfflineItinerary() {
    if (!selectedTrip) return;
    try {
      const [detail, selectedWorkspace, connections, destinations] = await Promise.all([
        readJson<OfflineTripDetail>(
          await fetch(`/api/travel/trips/${encodeURIComponent(selectedTrip)}`, { headers }),
        ),
        readJson<TravelWorkspace>(
          await fetch(`/api/travel/workspace?trip_id=${encodeURIComponent(selectedTrip)}`, { headers }),
        ),
        fetchConnections(selectedTrip, headers),
        fetchDestinations(selectedTrip, headers),
      ]);
      saveExport({
        content: renderOfflineItinerary(detail, selectedWorkspace.checklist, connections, destinations),
        mime_type: "text/html;charset=utf-8",
        filename: `${detail.trip.starts_on}-${detail.trip.title.replace(/[^\p{L}\p{N}_-]+/gu, "-").slice(0, 80)}-行程单.html`,
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "离线行程单生成失败");
    }
  }
  async function previewBundle() {
    setPending(true);
    setError(undefined);
    try {
      setBundlePreview(
        await readJson(
          await fetch("/api/travel/portable/preview", {
            method: "POST",
            headers: { "content-type": "application/json", ...(headers as Record<string, string>) },
            body: JSON.stringify({ format: "bundle", content: bundle }),
          }),
        ),
      );
    } catch (caught) {
      setBundlePreview(undefined);
      setError(caught instanceof Error ? caught.message : "Bundle 预检失败");
    } finally {
      setPending(false);
    }
  }
  async function restoreBundle() {
    if (!bundlePreview) return;
    setPending(true);
    setError(undefined);
    try {
      const result = await execute(
          "travel.restore_bundle",
          { bundle },
          `travel:restore:${bundlePreview.sha256}`,
        ),
        tripId = String(result.actual_values.trip_id);
      setBundle("");
      setBundlePreview(undefined);
      setSelectedTrip(tripId);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Bundle 恢复失败");
    } finally {
      setPending(false);
    }
  }
  const selectedPlaces = useMemo(() => {
    const places = workspace?.places ?? [];
    return Object.keys(chosen).length ? places.filter((place) => place.id in chosen) : places;
  }, [workspace, chosen]);
  const run = workspaceVersion ? workspace?.active_run : null,
    next = nextTravelStop(run ?? null);
  const trip = workspace?.trips.find((item) => item.id === selectedTrip);
  const tripPlans = useMemo(
    () => tripDayPlans(workspace?.day_plans ?? [], selectedTrip),
    [workspace, selectedTrip],
  );
  const plansByDate = useMemo(() => new Map(tripPlans.map((plan) => [plan.plan_date, plan])), [tripPlans]);
  const detail = detailState.tripId === selectedTrip ? detailState.detail : undefined;
  const extraDates = reservationDates(detail?.reservations ?? [], trip?.time_zone ?? "UTC");
  const tripDates = trip ? itineraryDates(trip, tripPlans) : [];
  const dates = trip ? [...new Set([...tripDates, ...extraDates])].sort() : [];
  const today = formatInTimeZone(new Date(), trip?.time_zone ?? "UTC").slice(0, 10);
  const selectedDate = selectedItineraryDate(
    dates,
    daySelection ?? selectedItineraryDate(tripDates, undefined, today),
    today,
  );
  const showItinerary = !!trip && !showTools;
  const dayPlan =
    showItinerary && mapScope === "day" && selectedDate ? plansByDate.get(selectedDate) : undefined;
  const mapPlaces = useMemo(() => {
    if (!showItinerary) return selectedPlaces;
    const places = workspace?.places ?? [];
    return mapScope === "day" ? placesForDay(places, dayPlan) : placesForTrip(places, tripPlans);
  }, [showItinerary, selectedPlaces, workspace, mapScope, dayPlan, tripPlans]);
  return (
    <section className={`travel-panel ${showTools ? "show-tools" : ""}`}>
      <div className="panel-heading">
        <div>
          <span className="eyebrow">TRAVEL</span>
          <h2>我的旅行</h2>
        </div>
        <div className="panel-actions">
          <label>
            当前旅程
            <select
              value={selectedTrip}
              onChange={(event) => {
                setSelectedTrip(event.target.value);
                setDaySelection(undefined);
                setMapScope("day");
                setMapExpanded(false);
              }}
            >
              <option value="">仅看地点收集</option>
              {workspace?.trips.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title} · {item.starts_on}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="text-button"
            onClick={() => {
              if (showTools) editMap();
              else setShowTools(true);
            }}
          >
            {showTools ? "收起工具" : "地图与导入工具"}
          </button>
        </div>
      </div>
      {error && <p className="inline-error">{error}</p>}
      <TravelBasicsPanel
        key={`basics:${selectedTrip}`}
        workspace={workspace}
        selectedTrip={selectedTrip}
        capabilities={capabilities}
        execute={execute}
        onChanged={() => load(selectedTrip)}
      />
      {trip && workspace?.selected_trip_id === trip.id && (
        <div className="plan-grid">
          {workspace.trip_spending && (
            <article className="plan-card">
              <h3>我的旅程支出</h3>
              {workspace.trip_spending.map((row) => (
                <p key={row.currency}>
                  <b>
                    {formatMoneyAmount(row.amount, row.currency)} {row.currency}
                  </b>{" "}
                  · {row.entries} 笔
                </p>
              ))}
              <small>
                {workspace.trip_spending.length
                  ? "关联付款和票价按支出原额去重，未抵扣退款。"
                  : "还没有关联的已确认支出。"}
              </small>
            </article>
          )}
          {!!workspace.tracks.length && (
            <article className="plan-card">
              <h3>导入轨迹</h3>
              {workspace.tracks.map((track) => (
                <p key={track.id}>
                  {track.name} · {track.points.length} 个点
                  {track.distance_m !== undefined &&
                    ` · 约 ${track.distance_m < 1000 ? track.distance_m + " 米" : (track.distance_m / 1000).toFixed(2) + " 公里"}`}
                </p>
              ))}
              <small>按轨迹点估算地表距离，不会生成到访。</small>
            </article>
          )}
        </div>
      )}
      {trip && workspace?.selected_trip_id === trip.id && (
        <TravelChecklist
          key={trip.id}
          tripId={trip.id}
          headers={headers}
          trips={workspace?.trips ?? []}
          checklist={workspace?.checklist?.trip_id === trip.id ? workspace.checklist : null}
          canWrite={capabilities.has("travel.set_checklist") && (trip.is_owner || trip.role === "editor")}
          execute={execute}
          onChanged={() => load(selectedTrip)}
        />
      )}
      {trip && detail && selectedDate && capabilities.has("travel.destinations") && (
        <DestinationCard
          key={trip.id + selectedDate}
          trip={trip.id}
          on={selectedDate}
          zone={trip.time_zone}
          places={workspace?.places ?? []}
          bookings={detail.reservations}
          headers={headers}
          execute={execute}
          canWrite={capabilities.has("travel.save_destination")}
          download={saveExport}
        />
      )}
      {trip &&
        detail &&
        tripPlans
          .filter((day) => day.plan_date === selectedDate)
          .map((day) => (
            <TravelConnections
              key={day.id}
              headers={headers}
              tripId={trip.id}
              zone={trip.time_zone}
              day={day}
              bookings={detail.reservations}
              canWrite={
                capabilities.has("travel.save_connection") && (trip.is_owner || trip.role === "editor")
              }
              execute={execute}
            />
          ))}
      <div className="travel-itinerary-workspace">
        <div>
          <TravelPlanningPanel
            extraDates={extraDates}
            key={selectedTrip}
            selectedDate={selectedDate}
            onSelectDate={setDaySelection}
            workspace={workspace}
            selectedTrip={selectedTrip}
            capabilities={capabilities}
            execute={execute}
            onChanged={() => load(selectedTrip)}
          />
          {trip && (
            <TravelReservations
              key={`reservations:${trip.id}`}
              reservations={detail?.reservations ?? []}
              date={selectedDate}
              zone={trip.time_zone}
              loading={detailState.tripId !== selectedTrip || detailState.loading}
              error={detailState.tripId === selectedTrip ? detailState.error : undefined}
              onRetry={() => setDetailRetry((value) => value + 1)}
              {...(capabilities.has("travel.void_reservation")
                ? {
                    onVoid: async (id: string, revision: number, reason: string) => {
                      await execute(
                        "travel.void_reservation",
                        { reservation_id: id, expected_revision: revision, reason },
                        `reservation:void:${id}:${revision}`,
                      );
                      setDetailRetry((value) => value + 1);
                    },
                  }
                : {})}
            />
          )}
        </div>
        <div className="travel-grid">
          <section className={`map-board ${mapExpanded ? "expanded" : ""}`}>
            <div className="panel-heading">
              <h3>
                {selectedMap?.title ?? (mapScope === "day" && trip ? `${selectedDate} 地图` : "旅行地图")}
              </h3>
              {trip && (
                <button
                  type="button"
                  className="secondary map-expand-button"
                  onClick={() => setMapExpanded((value) => !value)}
                >
                  {mapExpanded ? "返回旅程" : "展开地图"}
                </button>
              )}
            </div>
            {trip && !showTools && (
              <nav className="travel-map-day-tabs" aria-label="地图日期">
                <button
                  type="button"
                  className={mapScope === "all" ? "active" : ""}
                  aria-current={mapScope === "all" ? "page" : undefined}
                  onClick={() => setMapScope("all")}
                >
                  全部
                </button>
                {dates.map((day) => (
                  <button
                    key={day}
                    type="button"
                    className={mapScope === "day" && selectedDate === day ? "active" : ""}
                    aria-current={mapScope === "day" && selectedDate === day ? "page" : undefined}
                    onClick={() => {
                      setDaySelection(day);
                      setMapScope("day");
                    }}
                  >
                    {itineraryDayLabel(trip, day)}{" "}
                    <small>
                      {day.slice(5)} · {plansByDate.get(day)?.items.length ?? 0} 站
                    </small>
                  </button>
                ))}
              </nav>
            )}
            <TravelMapSurface
              places={mapPlaces}
              tracks={showItinerary ? noTracks : (workspace?.tracks ?? noTracks)}
              dayPlan={dayPlan}
              allPlans={showItinerary && mapScope === "all" ? tripPlans : undefined}
            />
            {showItinerary && (
              <TravelMapItinerary
                key={`${mapExpanded ? "fullscreen" : "inline"}:${mapScope}:${selectedDate}`}
                places={workspace?.places ?? []}
                plans={tripPlans}
                selectedDate={selectedDate}
                scope={mapScope}
                initiallyOpen={!mapExpanded && mapScope === "day"}
              />
            )}
            {showItinerary && mapScope === "day" && !mapPlaces.length && (
              <p>当天没有已关联的地点。可为行程停留点关联已保存地点。</p>
            )}
            {showItinerary ? (
              <small>
                编号对应日程顺序。高德橙色虚线示意地点顺序，Google
                橙线表示预计驾车路线。备选点、位置不明的停留点和不同日期之间不连线。
              </small>
            ) : (
              <small>蓝线显示导入的 GPX 轨迹。收藏地点不会自动记为到访。</small>
            )}
          </section>
          <section className="transit-card">
            <h3>在途模式</h3>
            {!trip ? (
              <p>选择一个旅程查看已发布版本。</p>
            ) : run ? (
              <>
                {next ? (
                  <>
                    <b>{next.plan_date} · 下一站</b>
                    <h4>{next.title}</h4>
                    {next.starts_at && (
                      <p>{formatInTimeZone(next.starts_at, trip.time_zone).replace("T", " ")}</p>
                    )}
                    <div className="actions">
                      <button disabled={pending} onClick={() => void finishStop("arrived")}>
                        已到达
                      </button>
                      <button
                        className="secondary"
                        disabled={pending}
                        onClick={() => void finishStop("skipped")}
                      >
                        跳过
                      </button>
                    </div>
                  </>
                ) : (
                  <p>这个运行的停留点都已处理。</p>
                )}
              </>
            ) : trip.latest_plan_version_id ? (
              <button
                disabled={pending || !capabilities.has("travel.start_run")}
                onClick={() => void startRun()}
              >
                按最新发布版开始
              </button>
            ) : (
              <p>尚无已发布计划，先发布日程再开始。</p>
            )}
            <div className="export-actions">
              <button type="button" onClick={() => void exportTrip("bundle")}>
                Bundle
              </button>
              <button type="button" onClick={() => void exportTrip("gpx")}>
                GPX
              </button>
              <button type="button" onClick={() => void exportTrip("ics")}>
                ICS
              </button>
              {trip && (
                <button type="button" onClick={() => void saveOfflineItinerary()}>
                  下载离线行程单
                </button>
              )}
            </div>
          </section>
        </div>
      </div>
      <div className="travel-grid">
        <form className="travel-form" onSubmit={saveMap}>
          <h3>{selectedMap ? "编辑主题地图" : "新建主题地图"}</h3>
          <label>
            名称
            <input required value={title} onChange={(event) => setTitle(event.target.value)} />
          </label>
          <label>
            说明
            <textarea value={description} onChange={(event) => setDescription(event.target.value)} />
          </label>
          <fieldset>
            <legend>地点与收集状态</legend>
            {workspace?.places.map((place) => (
              <div className="place-choice" key={place.id}>
                <label>
                  <input
                    type="checkbox"
                    checked={place.id in chosen}
                    onChange={(event) =>
                      setChosen((current) => {
                        const next = { ...current };
                        if (event.target.checked) next[place.id] = "candidate";
                        else delete next[place.id];
                        return next;
                      })
                    }
                  />
                  <span>
                    {place.favorite ? "★ " : ""}
                    {place.name}
                  </span>
                </label>
                {place.id in chosen && (
                  <select
                    aria-label={`${place.name}状态`}
                    value={chosen[place.id]}
                    onChange={(event) =>
                      setChosen((current) => ({
                        ...current,
                        [place.id]: event.target.value as keyof typeof statusLabel,
                      }))
                    }
                  >
                    {Object.entries(statusLabel).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            ))}
          </fieldset>
          <small>这里的“标记去过”只属于个人地图整理，不会写入 Visit；实际到访必须单独记录。</small>
          <div className="actions">
            <button disabled={pending}>{pending ? "保存中…" : "保存地图"}</button>
            {selectedMap && (
              <button type="button" className="secondary" onClick={() => editMap()}>
                取消编辑
              </button>
            )}
          </div>
        </form>
        <section className="map-list">
          <h3>主题地图</h3>
          {!workspace?.maps.length ? (
            <p>还没有主题地图。</p>
          ) : (
            <ul>
              {workspace.maps.map((map) => (
                <li key={map.id}>
                  <button type="button" onClick={() => editMap(map)}>
                    <b>{map.title}</b>
                    <span>
                      {map.items.length} 个地点 · 修订 {map.revision}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <form className="track-form" onSubmit={importTrack}>
            <h3>导入 GPX 轨迹</h3>
            <label>
              轨迹名称（可选）
              <input value={trackName} onChange={(event) => setTrackName(event.target.value)} />
            </label>
            <label>
              GPX 内容
              <textarea
                required
                value={gpx}
                onChange={(event) => setGpx(event.target.value)}
                placeholder="粘贴不超过 900 KB 的 GPX"
              />
            </label>
            <button disabled={pending || !selectedTrip || !capabilities.has("travel.import_track")}>
              导入但不生成到访
            </button>
            {workspace?.tracks.map((track) => (
              <small key={track.id}>
                {track.name} · {track.points.length} 点 · {track.original_sha256.slice(0, 12)}
              </small>
            ))}
          </form>
          <section className="bundle-restore">
            <h3>恢复 Travel Bundle</h3>
            <label>
              Bundle JSON
              <textarea
                value={bundle}
                onChange={(event) => {
                  setBundle(event.target.value);
                  setBundlePreview(undefined);
                }}
                placeholder="先粘贴并预检，再恢复为新副本"
              />
            </label>
            {bundlePreview && (
              <div className="import-summary">
                <b>{bundlePreview.trip.title}</b>
                <span>
                  {bundlePreview.trip.starts_on} 至 {bundlePreview.trip.ends_on}
                </span>
                <code>{bundlePreview.sha256.slice(0, 16)}</code>
                <small>
                  {Object.entries(bundlePreview.counts)
                    .map(([key, value]) => `${key} ${value}`)
                    .join(" · ")}
                </small>
              </div>
            )}
            <div className="actions">
              <button
                type="button"
                disabled={pending || !bundle || !capabilities.has("travel.preview_portable")}
                onClick={() => void previewBundle()}
              >
                只读预检
              </button>
              <button
                type="button"
                disabled={pending || !bundlePreview || !capabilities.has("travel.restore_bundle")}
                onClick={() => void restoreBundle()}
              >
                恢复新副本
              </button>
            </div>
            <small>恢复不覆盖原旅程；成员、运行、来源和票价关联不会被臆造。</small>
          </section>
        </section>
      </div>
    </section>
  );
}
