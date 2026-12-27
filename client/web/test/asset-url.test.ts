import assert from "node:assert/strict";
import { resolveObjectURL } from "node:buffer";
import test from "node:test";
import { loadAssetUrl } from "../src/asset-url.js";

test("leaving a clip during a delayed body read aborts and never allocates a blob URL", async (t) => {
  let finish!: (body: Blob) => void, started!: () => void;
  const body = new Promise<Blob>((resolve) => {
    finish = resolve;
  });
  const reading = new Promise<void>((resolve) => {
    started = resolve;
  });
  const response = new Response();
  t.mock.method(response, "blob", () => {
    started();
    return body;
  });
  let signal: AbortSignal | undefined;
  t.mock.method(globalThis, "fetch", async (_: string, options: RequestInit) => {
    signal = options.signal!;
    return response;
  });
  const create = t.mock.method(URL, "createObjectURL"),
    publish = t.mock.fn();
  const close = loadAssetUrl("/api/assets/clip_example", {}, publish, publish);
  await reading;
  close();
  finish(new Blob(["audio"]));
  await body;
  assert.ok(signal?.aborted);
  assert.equal(create.mock.callCount(), 0);
  assert.equal(publish.mock.callCount(), 0);
});

test("an asset URL stays valid while in use and is revoked on close", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response(new Blob(["example"], { type: "image/png" })));
  let close!: () => void;
  const url = await new Promise<string>((resolve, reject) => {
    close = loadAssetUrl("/api/assets/image_example/preview", {}, resolve, reject);
  });
  assert.equal(resolveObjectURL(url)?.type, "image/png");
  close();
  assert.equal(resolveObjectURL(url), undefined);
});
