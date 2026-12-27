import AMapLoader from "@amap/amap-jsapi-loader";
import { wgs84ToGcj02, type MapCoordinate } from "./travel-coordinates.js";
import type { TravelMapView } from "./travel-map.js";

function position(point: MapCoordinate): [number, number] {
  const { longitude, latitude } = wgs84ToGcj02(point);
  return [longitude, latitude];
}

let loading: Promise<typeof AMap> | undefined;
function loadAMap() {
  if (!__SHADOW_AMAP_CONFIG__) throw new Error("高德地图尚未配置");
  if (!loading) {
    const { key, securityJsCode } = __SHADOW_AMAP_CONFIG__;
    window._AMapSecurityConfig = { securityJsCode };
    window.forbidenWebGL = true;
    loading = AMapLoader.load({ key, version: "2.0" }).catch((error) => {
      loading = undefined;
      // The loader retains failed requests until reset, even after the map was unmounted.
      (AMapLoader as { reset?: () => void }).reset?.();
      throw error;
    });
  }
  return loading;
}

export async function openMap(container: HTMLDivElement, signal: AbortSignal): Promise<TravelMapView> {
  signal.throwIfAborted();
  const api = await loadAMap();
  signal.throwIfAborted();
  const map = new api.Map(container, { viewMode: "2D", zoom: 4, center: [104.1954, 35.8617] });
  signal.addEventListener("abort", () => map.destroy(), { once: true });
  await new Promise<void>((resolve) => {
    map.on("complete", () => resolve(), undefined, true);
    signal.addEventListener("abort", () => resolve(), { once: true });
  });
  signal.throwIfAborted();
  let markers: AMap.Marker[] = [],
    tracks: AMap.Polyline[] = [];
  let satellite: AMap.TileLayer[] | undefined;
  function focus() {
    const overlays = [...markers, ...tracks];
    if (overlays.length) map.setFitView(overlays, true, [56, 72, 52, 100], 15);
  }
  return {
    focus,
    draw(scene) {
      if (markers.length || tracks.length) map.remove([...markers, ...tracks]);
      markers = scene.markers.map((place) => {
        const content = document.createElement("span");
        content.className = "life-map-marker";
        content.textContent = place.label || place.name;
        content.title = place.title;
        return new api.Marker({
          position: position(place),
          anchor: "bottom-center",
          content,
          title: place.title,
        });
      });
      tracks = scene.paths.map(
        (path) =>
          new api.Polyline({
            path: path.map(position),
            strokeColor: "#1677d2",
            strokeWeight: 5,
            strokeOpacity: 0.82,
          }),
      );
      if (markers.length || tracks.length) map.add([...markers, ...tracks]);
      focus();
    },
    satellite(visible) {
      if (visible) {
        satellite ??= [new api.TileLayer.Satellite(), new api.TileLayer.RoadNet()];
        map.add(satellite);
      } else if (satellite) map.remove(satellite);
    },
    markers(visible) {
      for (const marker of markers) visible ? marker.show() : marker.hide();
    },
    routes(lines, status) {
      const paths = lines.map(
        (line) =>
          new api.Polyline({
            path: line.map(position),
            strokeColor: "#dc7826",
            strokeWeight: 4,
            strokeStyle: "dashed",
            strokeOpacity: 0.9,
          }),
      );
      map.add(paths);
      status("日程顺序示意");
      return () => {
        if (!signal.aborted) map.remove(paths);
      };
    },
  };
}
