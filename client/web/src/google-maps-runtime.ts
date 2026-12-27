import { importLibrary, setOptions } from "@googlemaps/js-api-loader";
import type { MapCoordinate } from "./travel-coordinates.js";
import type { TravelMapView } from "./travel-map.js";

const padding = { top: 56, right: 100, bottom: 72, left: 52 };
const position = (point: MapCoordinate) => ({ lat: point.latitude, lng: point.longitude });
let configured = false;

async function drivingRoute(line: MapCoordinate[]) {
  const { Route } = await importLibrary("routes");
  const { routes } = await Route.computeRoutes({
    origin: position(line[0]!),
    destination: position(line.at(-1)!),
    intermediates: line.slice(1, -1).map((point) => ({ location: position(point) })),
    travelMode: "DRIVING",
    fields: ["path", "distanceMeters", "durationMillis"],
  });
  const route = routes?.[0];
  if (!route?.path || route.path.length < 2) return null;
  return {
    path: route.path.map(({ lat, lng }) => ({ lat, lng })),
    meters: route.distanceMeters ?? 0,
    millis: route.durationMillis ?? 0,
  };
}

export async function openMap(container: HTMLDivElement, signal: AbortSignal): Promise<TravelMapView> {
  signal.throwIfAborted();
  if (!configured) {
    setOptions({
      key: __SHADOW_GOOGLE_MAPS_KEY__,
      v: "weekly",
      language: "zh-CN",
      authReferrerPolicy: "origin",
    });
    configured = true;
  }
  await Promise.all([importLibrary("maps"), importLibrary("marker")]);
  signal.throwIfAborted();
  const map = new google.maps.Map(container, {
    center: { lat: 35.86, lng: 104.19 },
    zoom: 4,
    mapTypeControl: false,
    streetViewControl: false,
    fullscreenControl: false,
    gestureHandling: "greedy",
  });
  let markers: google.maps.Marker[] = [],
    tracks: google.maps.Polyline[] = [];
  let bounds = new google.maps.LatLngBounds(),
    zoomListener: google.maps.MapsEventListener | undefined;
  const cache = new Map<string, ReturnType<typeof drivingRoute>>();
  const clear = () => {
    markers.forEach((marker) => marker.setMap(null));
    tracks.forEach((line) => line.setMap(null));
    zoomListener?.remove();
  };
  await new Promise<void>((resolve) => {
    const listener = google.maps.event.addListenerOnce(map, "idle", () => resolve());
    signal.addEventListener(
      "abort",
      () => {
        listener.remove();
        clear();
        resolve();
      },
      { once: true },
    );
  });
  signal.throwIfAborted();
  function focus() {
    zoomListener?.remove();
    if (bounds.isEmpty()) return;
    if (bounds.getNorthEast().equals(bounds.getSouthWest())) {
      map.setCenter(bounds.getCenter());
      map.setZoom(15);
    } else {
      map.fitBounds(bounds, padding);
      zoomListener = google.maps.event.addListenerOnce(map, "idle", () => {
        if ((map.getZoom() ?? 0) > 15) map.setZoom(15);
      });
    }
  }
  function locate(point: MapCoordinate) {
    const location = position(point);
    bounds.extend(location);
    return location;
  }
  return {
    focus,
    draw(scene) {
      clear();
      bounds = new google.maps.LatLngBounds();
      markers = scene.markers.map(
        (place) =>
          new google.maps.Marker({
            map,
            position: locate(place),
            title: place.title,
            ...(place.label ? { label: place.label.slice(0, 8) } : {}),
          }),
      );
      tracks = scene.paths.map(
        (path) =>
          new google.maps.Polyline({
            map,
            path: path.map(locate),
            strokeColor: "#1677d2",
            strokeWeight: 5,
            strokeOpacity: 0.82,
          }),
      );
      focus();
    },
    satellite(visible) {
      map.setMapTypeId(visible ? google.maps.MapTypeId.SATELLITE : google.maps.MapTypeId.ROADMAP);
    },
    markers(visible) {
      for (const marker of markers) marker.setMap(visible ? map : null);
    },
    routes(lines, status) {
      let disposed = false;
      const overlays: google.maps.Polyline[] = [];
      status("正在计算驾车道路路线…");
      void Promise.all(
        lines.map((line) => {
          const key = line.map((p) => `${p.latitude},${p.longitude}`).join(";");
          const cached = cache.get(key);
          if (cached) return cached;
          const pending = drivingRoute(line).catch(() => {
            cache.delete(key);
            return null;
          });
          if (cache.size >= 96) cache.delete(cache.keys().next().value!);
          cache.set(key, pending);
          return pending;
        }),
      )
        .then((routes) => {
          if (disposed || signal.aborted) return;
          let meters = 0,
            millis = 0;
          for (const route of routes) {
            if (!route) continue;
            overlays.push(
              new google.maps.Polyline({
                map,
                path: route.path,
                strokeColor: "#e68c3f",
                strokeWeight: 5,
                strokeOpacity: 0.92,
              }),
            );
            meters += route.meters;
            millis += route.millis;
          }
          const missing = routes.length - overlays.length;
          status(
            overlays.length
              ? `驾车 · ${(meters / 1000).toFixed(1)} 公里 · 约 ${Math.round(millis / 60000)} 分钟${missing ? ` · ${missing} 段无可用道路` : ""}`
              : "没有可用的驾车道路路线",
          );
        })
        .catch(() => {
          if (!disposed && !signal.aborted) status("道路路线暂时无法连接");
        });
      return () => {
        disposed = true;
        overlays.forEach((line) => line.setMap(null));
      };
    },
  };
}
