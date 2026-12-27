import assert from "node:assert/strict";
import test from "node:test";
import { sampleTrack, wgs84ToGcj02 } from "../src/travel-coordinates.js";

test("short GPS tracks keep the original coordinates and order", () => {
  const points = [
    { latitude: 39.908823, longitude: 116.39747 },
    { latitude: 35.681236, longitude: 139.767125 },
  ];
  const original = structuredClone(points);
  assert.equal(sampleTrack(points), points);
  assert.deepEqual(points, original);
});

test("long GPX tracks keep both endpoints while bounding map overlays", () => {
  const points = Array.from({ length: 10_000 }, (_, index) => index),
    sampled = sampleTrack(points);
  assert.equal(sampled.length, 1_200);
  assert.equal(sampled[0], 0);
  assert.equal(sampled.at(-1), 9_999);
});

test("AMap projects saved GPS points on display only, including coastal cities and Hainan", () => {
  const original = Object.freeze({ latitude: 39.908823, longitude: 116.39747 });
  const projected = wgs84ToGcj02(original);
  assert.ok(Math.abs(projected.latitude - 39.910226) < 0.00001);
  assert.ok(Math.abs(projected.longitude - 116.403714) < 0.00001);
  for (const [longitude, latitude] of [
    [114.058, 22.54],
    [118.08, 24.48],
    [109.5, 18.25],
    [121.4737, 31.23],
  ] as const) {
    const gps = { latitude, longitude };
    assert.notDeepEqual(wgs84ToGcj02(gps), gps);
  }
});

test("international trips inside the old rectangle and destinations outside GCJ coverage keep GPS coordinates", () => {
  for (const [longitude, latitude] of [
    [100.5, 13.75],
    [126.98, 37.56],
    [105.83, 21.03],
    [139.767125, 35.681236],
    [114.17, 22.32],
    [113.54, 22.19],
    [121.565, 25.03],
    [-0.1278, 51.5074],
  ] as const) {
    const gps = { latitude, longitude };
    assert.deepEqual(wgs84ToGcj02(gps), gps);
  }
});
