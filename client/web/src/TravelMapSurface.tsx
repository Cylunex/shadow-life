import { useEffect, useMemo, useRef, useState } from "react";
import { mapScene, type MapInput, type TravelMapView } from "./travel-map.js";
import { placePlot } from "./travel-workspace.js";

const providers = [
  {
    name: "高德",
    enabled: typeof __SHADOW_AMAP_CONFIG__ !== "undefined" && !!__SHADOW_AMAP_CONFIG__,
    load: () => import("./amap-runtime.js"),
  },
  {
    name: "Google",
    enabled: typeof __SHADOW_GOOGLE_MAPS_KEY__ !== "undefined" && !!__SHADOW_GOOGLE_MAPS_KEY__,
    load: () => import("./google-maps-runtime.js"),
  },
].filter((provider) => provider.enabled);

export function TravelMapSurface({ places, tracks, dayPlan, allPlans }: MapInput) {
  const container = useRef<HTMLDivElement>(null);
  const [candidates, setCandidates] = useState(providers),
    [view, setView] = useState<TravelMapView>();
  const [satellite, setSatellite] = useState(false),
    [markers, setMarkers] = useState(true),
    [routes, setRoutes] = useState(true);
  const [roadStatus, setRoadStatus] = useState("");
  const [provider] = candidates,
    other = providers.find((item) => item !== provider);
  const scene = useMemo(
    () => mapScene({ places, tracks, dayPlan, allPlans }),
    [places, tracks, dayPlan, allPlans],
  );
  const fallback = useMemo(() => (provider ? [] : placePlot(places)), [provider, places]);

  function switchMap(next: typeof providers) {
    setView(undefined);
    setRoadStatus("");
    setCandidates(next);
  }

  useEffect(() => {
    if (!provider || !container.current) return;
    const target = container.current,
      controller = new AbortController();
    const { signal } = controller;
    function failed() {
      if (signal.aborted) return;
      controller.abort();
      switchMap(candidates.slice(1));
    }
    // The SDK can finish downloading without ever drawing a usable map.
    const timer = window.setTimeout(failed, 10_000);
    const priorAuthHandler = window.gm_authFailure;
    if (provider.name === "Google") window.gm_authFailure = failed;
    void provider
      .load()
      .then((module) => module.openMap(target, signal))
      .then((map) => {
        window.clearTimeout(timer);
        if (!signal.aborted) setView(map);
      })
      .catch(failed);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
      if (window.gm_authFailure === failed) {
        if (priorAuthHandler) window.gm_authFailure = priorAuthHandler;
        else delete window.gm_authFailure;
      }
    };
  }, [candidates, provider]);

  useEffect(() => {
    view?.draw(scene);
  }, [scene, view]);
  useEffect(() => {
    view?.satellite(satellite);
  }, [view, satellite]);
  useEffect(() => {
    view?.markers(markers);
  }, [view, scene, markers]);
  useEffect(() => {
    setRoadStatus("");
    if (view && routes && scene.routes.length) return view.routes(scene.routes, setRoadStatus);
  }, [scene, view, routes]);
  useEffect(() => {
    if (!view || !container.current) return;
    const observer = new ResizeObserver(() => view.focus());
    observer.observe(container.current);
    return () => observer.disconnect();
  }, [view]);

  return (
    <div className="travel-map-shell">
      {provider && (
        <div
          key={provider.name}
          ref={container}
          className="life-map-container"
          aria-label={provider.name === "高德" ? "高德旅行地图" : "Google 旅行地图"}
        />
      )}
      {view && provider && (
        <div className="life-map-controls">
          {other && (
            <button type="button" onClick={() => switchMap([other, provider])}>
              切换到{other.name}
            </button>
          )}
          <button type="button" onClick={() => setSatellite((value) => !value)} aria-pressed={satellite}>
            {satellite ? "标准" : "卫星"}
          </button>
          <button type="button" onClick={view.focus} disabled={!scene.markers.length && !scene.paths.length}>
            聚焦
          </button>
          <button type="button" onClick={() => setMarkers((value) => !value)} aria-pressed={markers}>
            标记{markers ? "开" : "关"}
          </button>
          <button type="button" onClick={() => setRoutes((value) => !value)} aria-pressed={routes}>
            路线{routes ? "开" : "关"}
          </button>
        </div>
      )}
      {!view && (
        <div role="status" className={`life-map-state ${provider ? "loading" : "unavailable"}`}>
          <b>
            {provider
              ? `正在加载${provider.name}地图…`
              : providers.length
                ? "在线地图暂时无法连接"
                : "在线地图尚未配置"}
          </b>
          {!provider && (
            <>
              <span>仍可浏览日程和已保存地点。</span>
              {providers.length > 0 && (
                <button type="button" onClick={() => switchMap(providers)}>
                  重新加载
                </button>
              )}
            </>
          )}
        </div>
      )}
      {fallback.length > 0 && (
        <div className="map-fallback" aria-label="地图不可用时的地点坐标预览">
          {fallback.map((point) => (
            <span
              key={point.id}
              style={{ left: `${point.x}%`, top: `${point.y}%` }}
              title={point.address ?? point.name}
            >
              <i />
              {scene.labels.get(point.id)?.join("/")} {point.name}
            </span>
          ))}
        </div>
      )}
      <span className="life-map-badge">
        {provider ? `${provider.name}地图${roadStatus ? " · " + roadStatus : ""}` : "地点预览"}
      </span>
    </div>
  );
}
