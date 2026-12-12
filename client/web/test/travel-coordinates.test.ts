import assert from "node:assert/strict";
import test from "node:test";
import {sampleTrack} from "../src/travel-coordinates.js";

test("short GPS tracks keep the original coordinates and order",()=>{
  const points=[{latitude:39.908823,longitude:116.39747},{latitude:35.681236,longitude:139.767125}];
  const original=structuredClone(points);
  assert.equal(sampleTrack(points),points);
  assert.deepEqual(points,original);
});

test("long GPX tracks keep both endpoints while bounding map overlays",()=>{
  const points=Array.from({length:10_000},(_,index)=>index),sampled=sampleTrack(points);
  assert.equal(sampled.length,1_200);assert.equal(sampled[0],0);assert.equal(sampled.at(-1),9_999);
});
