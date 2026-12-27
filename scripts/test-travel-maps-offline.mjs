import assert from "node:assert/strict";
import { startOfflineWeb } from "./offline-web.mjs";

const place = {
  id: "place_demo",
  name: "合成地点",
  latitude: "39.9",
  longitude: "116.4",
  address: null,
  favorite: false,
  tags: [],
  revision: 1,
};
const track = {
  id: "track_demo",
  name: "测试轨迹",
  original_sha256: "",
  points: [
    { latitude: 39.9, longitude: 116.4 },
    { latitude: 39.91, longitude: 116.41 },
  ],
};
const app = {
  fetch(request) {
    switch (new URL(request.url).pathname) {
      case "/api/write-epochs":
        return Response.json({ items: [] });
      case "/api/capabilities":
        return Response.json({
          subject_id: "subject_demo",
          client_id: "client_demo",
          issuer: "offline",
          capabilities: [{ name: "travel.workspace" }],
        });
      case "/api/travel/workspace":
        return Response.json({
          places: [place],
          maps: [],
          trips: [],
          day_plans: [],
          tracks: [track],
          segments: [],
          selected_trip_id: null,
          active_run: null,
          checklist: null,
        });
      default:
        return new Response(null, { status: 404 });
    }
  },
};

// Exercise both real SDK loaders. Only their remote scripts are replaced.
function amapScript(stalled) {
  window.AMap = {
    Map: class {
      on(event, callback) {
        if (event !== "complete") return;
        if (stalled) window.waitingForTiles = true;
        else queueMicrotask(callback);
      }
      add(overlays) {
        for (const item of overlays) if (item instanceof window.AMap.Marker) window.marker = item.position;
      }
      remove() {}
      setFitView() {}
      destroy() {
        window.amapDestroyed = true;
      }
    },
    TileLayer: { Satellite: class {}, RoadNet: class {} },
    Marker: class {
      constructor({ position }) {
        this.position = position;
      }
      show() {}
      hide() {}
    },
    Polyline: class {
      constructor({ path }) {
        window.firstPoint = path[0];
      }
    },
  };
  window.___onAPILoaded();
}

function googleScript() {
  const maps = window.google.maps;
  Object.assign(maps, {
    importLibrary: async () => maps,
    Map: class {
      setMapTypeId() {}
      setCenter() {}
      setZoom() {}
      fitBounds() {}
    },
    MapTypeId: { ROADMAP: "roadmap", SATELLITE: "satellite" },
    event: {
      addListenerOnce(map, event, callback) {
        if (event === "idle") queueMicrotask(callback);
        return { remove() {} };
      },
    },
    LatLngBounds: class {
      extend(point) {
        this.point = point;
        return this;
      }
      isEmpty() {
        return !this.point;
      }
      getNorthEast() {
        return { equals: () => true };
      }
      getSouthWest() {
        return this.point;
      }
      getCenter() {
        return this.point;
      }
    },
    Polyline: class {
      constructor({ path }) {
        window.firstPoint = path[0];
      }
      setMap() {}
    },
    Marker: class {
      constructor({ position }) {
        window.marker = position;
      }
      setMap() {}
    },
  });
  maps.__ib__();
}

async function checkProvider(page, name) {
  await page.locator(".life-map-badge").filter({ hasText: name }).waitFor();
  await page.getByLabel(name === "高德" ? "高德旅行地图" : "Google 旅行地图", { exact: true }).waitFor();
  await page.waitForFunction(
    (amap) => window.marker && Array.isArray(window.marker) === amap,
    name === "高德",
  );
  const marker = await page.evaluate(() => window.marker);
  assert.deepEqual(await page.evaluate(() => window.firstPoint), marker);
  if (name === "高德") {
    assert.ok(Math.abs(marker[0] - 116.406243) < 0.00001 && Math.abs(marker[1] - 39.901404) < 0.00001);
  } else {
    assert.deepEqual(marker, { lat: 39.9, lng: 116.4 });
  }
}

const web = await startOfflineWeb(app, "chrome", { mockMaps: true });
const localOrigin = new URL(web.origin).origin;
const providers = new Map([
  ["webapi.amap.com/maps", { name: "高德", script: amapScript }],
  ["maps.googleapis.com/maps/api/js", { name: "Google", script: googleScript }],
]);
try {
  for (const scenario of ["switch", "failure", "timeout", "offline", "backup-failure"]) {
    const page = await web.browser.newPage({ serviceWorkers: "block" });
    const requested = [],
      errors = [];
    if (scenario === "timeout") await page.clock.install();
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin === localOrigin) return route.continue();
      const sdk = providers.get(url.hostname + url.pathname);
      requested.push(sdk?.name ?? "unexpected external request");
      if (scenario === "backup-failure" && sdk?.name === "Google") return route.abort();
      if (!sdk || scenario === "offline" || (scenario === "failure" && sdk.name === "高德"))
        return route.abort();
      return route.fulfill({
        contentType: "application/javascript",
        body: `(${sdk.script})(${scenario === "timeout"});`,
      });
    });
    await page.goto(web.origin + "?tab=plan&section=travel");
    if (scenario === "timeout") {
      await page.waitForFunction(() => window.waitingForTiles);
      assert.deepEqual(requested, ["高德"]);
      await page.clock.fastForward(10_000);
    }
    if (scenario === "switch" || scenario === "backup-failure") {
      await checkProvider(page, "高德");
      assert.deepEqual(requested, ["高德"]);
      await page.getByRole("button", { name: "卫星", exact: true }).click();
      await page.getByRole("button", { name: "标准", exact: true }).click();
      await page.evaluate(() => {
        window.marker = null;
      });
      await page.getByRole("button", { name: "切换到Google" }).click();
    }
    if (scenario === "backup-failure") {
      await checkProvider(page, "高德");
    } else if (scenario === "offline") {
      await page.locator(".map-fallback").getByText(place.name).waitFor();
    } else {
      await checkProvider(page, "Google");
      if (scenario !== "failure") assert.equal(await page.evaluate(() => window.amapDestroyed), true);
      if (scenario === "switch") {
        await page.getByRole("button", { name: "切换到高德" }).click();
        await checkProvider(page, "高德");
      }
    }
    assert.deepEqual(requested, ["高德", "Google"], scenario);
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log("PASS travel maps: AMap first, manual switch, load failure, tile timeout, offline preview");
} finally {
  await web.close();
}
