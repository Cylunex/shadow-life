import { sampleTrack, wgs84ToGcj02, type MapCoordinate } from "./travel-coordinates.js";
import {
  hasPlaceCoordinates,
  routeForDay,
  type TravelDayPlan,
  type TravelPlace,
  type TravelWorkspace,
} from "./travel-workspace.js";

export type MapInput = {
  places: readonly TravelPlace[];
  tracks: readonly TravelWorkspace["tracks"][number][];
  dayPlan?: TravelDayPlan | undefined;
  allPlans?: readonly TravelDayPlan[] | undefined;
};

export function mapScene({ places, tracks, dayPlan, allPlans }: MapInput) {
  const labels = new Map<string, string[]>(),
    routes: MapCoordinate[][] = [];
  const byId = new Map(places.map((place) => [place.id, place]));
  for (const [index, plan] of (allPlans ?? (dayPlan ? [dayPlan] : [])).entries()) {
    const { stopNumbers, lines } = routeForDay(byId, plan);
    routes.push(...lines);
    for (const [id, numbers] of stopNumbers) {
      const label = labels.get(id) ?? [];
      for (const n of numbers) label.push(allPlans ? `${index + 1}-${n}` : String(n));
      labels.set(id, label);
    }
  }
  const markers = places.filter(hasPlaceCoordinates).map((place) => {
    const label = labels.get(place.id)?.join("/") ?? "";
    const title = [label, place.name, place.address].filter(Boolean).join(" · ");
    return {
      latitude: Number(place.latitude),
      longitude: Number(place.longitude),
      name: place.name,
      title,
      label,
    };
  });
  const paths = tracks.flatMap((track) => {
    const segments: MapCoordinate[][] = [];
    for (const point of track.points) {
      if (!segments.length || point.segment_start) segments.push([]);
      const { latitude, longitude } = point;
      if (
        Number.isFinite(latitude) &&
        Number.isFinite(longitude) &&
        Math.abs(latitude) <= 90 &&
        Math.abs(longitude) <= 180
      )
        segments.at(-1)!.push(point);
    }
    return segments.filter((path) => path.length > 1).map((path) => sampleTrack(path));
  });
  return { markers, paths, routes, labels };
}

export type MapScene = ReturnType<typeof mapScene>;
export type TravelMapView = {
  draw(scene: MapScene): void;
  focus(): void;
  satellite(visible: boolean): void;
  markers(visible: boolean): void;
  routes(lines: MapScene["routes"], status: (message: string) => void): () => void;
};

export function amapDirectionsUrl(from: MapCoordinate, to: MapCoordinate) {
  const url = new URL("https://uri.amap.com/navigation");
  const position = (p: MapCoordinate) => `${p.longitude},${p.latitude}`;
  url.search = new URLSearchParams({
    from: position(wgs84ToGcj02(from)),
    to: position(wgs84ToGcj02(to)),
    mode: "car",
  }).toString();
  return url.toString();
}
