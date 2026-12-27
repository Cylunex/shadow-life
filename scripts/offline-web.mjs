import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";

const root = join(import.meta.dirname, "../client/web");
const webRequire = createRequire(join(root, "package.json"));
const { serve } = createRequire(new URL("../server/api/package.json", import.meta.url))("@hono/node-server");
const { createServer } = await import(webRequire.resolve("vite"));
const { default: react } = await import(webRequire.resolve("@vitejs/plugin-react"));

export async function startOfflineWeb(app, channel, { mockMaps = false } = {}) {
  const resources = new AsyncDisposableStack();
  try {
    const server = serve({ fetch: app.fetch, hostname: "127.0.0.1", port: 0 });
    resources.defer(() => new Promise((resolve) => server.close(resolve)));
    if (!server.listening) await once(server, "listening");

    // Keep concurrent suites independent, including their Vite dependency caches.
    const cacheDir = await mkdtemp(join(tmpdir(), "life-vite-"));
    resources.defer(() => rm(cacheDir, { recursive: true, force: true }));
    const web = await createServer({
      root,
      cacheDir,
      configFile: false,
      envFile: false,
      plugins: [react()],
      define: {
        __SHADOW_AMAP_CONFIG__: mockMaps
          ? JSON.stringify({ key: "REPLACE_AMAP", securityJsCode: "REPLACE_JSCODE" })
          : "null",
        __SHADOW_GOOGLE_MAPS_KEY__: mockMaps ? '"REPLACE_GOOGLE"' : '""',
      },
      server: {
        host: "127.0.0.1",
        port: 0,
        proxy: { "/api": { target: `http://127.0.0.1:${server.address().port}` } },
      },
    });
    resources.defer(() => web.close());
    await web.listen();

    const executablePath = process.env.SHADOW_TEST_BROWSER_EXECUTABLE;
    const browser = await chromium.launch({
      headless: true,
      args: ["--disable-background-networking"],
      ...(executablePath ? { executablePath } : { channel }),
    });
    resources.defer(() => browser.close());
    return { browser, origin: web.resolvedUrls.local[0], close: () => resources.disposeAsync() };
  } catch (error) {
    await resources.disposeAsync();
    throw error;
  }
}
