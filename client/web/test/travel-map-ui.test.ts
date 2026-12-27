import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TravelItinerary } from "../src/TravelItinerary.js";
import { TravelMapItinerary } from "../src/TravelMapItinerary.js";
import {
  itineraryDates,
  placesForDay,
  routeForDay,
  tripDayPlans,
  type TravelDayPlan,
  type TravelPlace,
} from "../src/travel-workspace.js";

test("seven travel date tabs keep two trip versions and their map stops separate", () => {
  const place = (id: string): TravelPlace => ({
    id,
    name: id,
    address: null,
    latitude: "13",
    longitude: id === "original" ? "100" : "101",
    favorite: false,
    tags: [],
    revision: 1,
  });
  const places = [place("original"), place("optimized")];
  const plans: TravelDayPlan[] = [
    {
      id: "original-day",
      trip_id: "original-trip",
      plan_date: "2026-09-25",
      revision: 1,
      items: [{ stop_id: "original-stop", title: "原版停留点", place_id: "original" }],
    },
    {
      id: "optimized-day",
      trip_id: "optimized-trip",
      plan_date: "2026-09-25",
      revision: 1,
      items: [{ stop_id: "optimized-stop", title: "优化版停留点", place_id: "optimized" }],
    },
    {
      id: "optimized-last",
      trip_id: "optimized-trip",
      plan_date: "2026-10-01",
      revision: 1,
      items: [{ stop_id: "last-stop", title: "末日停留点", place_id: "optimized" }],
    },
  ];
  const trip = { starts_on: "2026-09-25", ends_on: "2026-10-01", time_zone: "Asia/Bangkok" };
  const original = tripDayPlans(plans, "original-trip"),
    optimized = tripDayPlans(plans, "optimized-trip");
  assert.equal(itineraryDates(trip, original).length, 7);
  assert.equal(itineraryDates(trip, optimized).length, 7);
  assert.deepEqual(
    placesForDay(places, original[0]).map((item) => item.id),
    ["original"],
  );
  assert.deepEqual(routeForDay(places, original[0]).stopNumbers.get("original"), [1]);
  const day = renderToStaticMarkup(
    React.createElement(TravelItinerary, {
      trip,
      plans: original,
      places,
      date: "2026-09-25",
      onDate: () => {},
    }),
  );
  assert.equal((day.match(/<option/g) ?? []).length, 7);
  assert.match(day, /原版停留点/);
  assert.doesNotMatch(day, /优化版停留点/);
  const mapDay = renderToStaticMarkup(
    React.createElement(TravelMapItinerary, {
      places,
      plans: original,
      selectedDate: "2026-09-25",
      scope: "day",
    }),
  );
  assert.match(mapDay, /原版停留点/);
  assert.doesNotMatch(mapDay, /优化版停留点/);
  const mapAll = renderToStaticMarkup(
    React.createElement(TravelMapItinerary, {
      places,
      plans: optimized,
      selectedDate: "2026-09-25",
      scope: "all",
    }),
  );
  assert.match(mapAll, /优化版停留点/);
  assert.match(mapAll, /末日停留点/);
  assert.doesNotMatch(mapAll, /原版停留点/);
});

test("AMap links come first, and providers use their own coordinates for the same leg", async () => {
  const { amapDirectionsUrl } = await import("../src/travel-map.js");
  const a = { latitude: 39.908823, longitude: 116.39747 },
    b = { latitude: 39.91, longitude: 116.4 };
  const url = new URL(amapDirectionsUrl(a, b));
  assert.equal(url.origin, "https://uri.amap.com");
  const from = url.searchParams.get("from")!.split(",").map(Number);
  assert.ok(Math.abs(from[0]! - 116.403714) < 0.00001 && Math.abs(from[1]! - 39.910226) < 0.00001);
  const places = [a, b].map((p, i) => ({
    id: String(i),
    name: String(i),
    address: null,
    latitude: String(p.latitude),
    longitude: String(p.longitude),
    tags: [],
    favorite: false,
    revision: 1,
  }));
  const day = {
    id: "day",
    plan_date: "2026-09-25",
    trip_id: "trip",
    revision: 1,
    items: places.map((x) => ({ title: x.name, place_id: x.id, stop_id: x.id })),
  };
  const html = renderToStaticMarkup(
    React.createElement(TravelMapItinerary, {
      places,
      plans: [day],
      selectedDate: day.plan_date,
      scope: "day",
    }),
  );
  assert.match(html, /uri\.amap\.com\/navigation.*google\.com\/maps\/dir.*origin=39.908823%2C116.39747/);
});

test("all-day maps keep routes separate and share one sampled, unmodified track between providers", async () => {
  const { mapScene } = await import("../src/travel-map.js");
  const places = ["a", "b"].map((id, i) => ({
    id,
    name: id,
    latitude: "30",
    longitude: String(120 + i),
    address: null,
    favorite: false,
    tags: [],
    revision: 1,
  }));
  const allPlans = ["01", "02"].map((day) => ({
    id: day,
    plan_date: "2026-11-" + day,
    trip_id: "trip",
    revision: 1,
    items: places.map((p) => ({ stop_id: p.id + day, place_id: p.id, title: p.name })),
  }));
  const points = Array.from({ length: 2000 }, (_, i) => ({ latitude: 30 + i / 1e4, longitude: 120 }));
  const scene = mapScene({
    places,
    allPlans,
    tracks: [{ id: "track", name: "walk", original_sha256: "", points }],
  });
  assert.equal(scene.markers[0]!.label, "1-1/2-1");
  assert.deepEqual(
    scene.routes.map((line) => line.length),
    [2, 2],
  );
  assert.equal(scene.paths[0]!.length, 1200);
  assert.deepEqual(scene.paths[0]!.at(-1), points.at(-1));
  assert.equal(points.length, 2000);
});
