import { readFileSync } from "node:fs";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

function amapConfig(file?: string) {
  if (!file?.trim()) return null;
  try {
    const fields = new Map<string, string>();
    for (const line of readFileSync(file.trim(), "utf8").split(/\r?\n/)) {
      const entry = /^\s*(\w+)\s*[:=]\s*(.*?)\s*$/.exec(line);
      if (entry) fields.set(entry[1]!.toLowerCase(), entry[2]!);
    }
    // Never mix a JS API credential with a server-side or incomplete pair.
    const explicit = fields.has("js_api_key") || fields.has("js_api_jscode") || fields.has("private_key");
    const key = fields.get(explicit ? "js_api_key" : "key");
    const securityJsCode = explicit
      ? fields.get("js_api_jscode")
      : (fields.get("jscode") ?? fields.get("securityjscode"));
    if (key && securityJsCode) return { key, securityJsCode };
  } catch {
    // Do not expose the local file name or its contents in build output.
  }
  console.warn("高德地图网页配置不可用，将尝试 Google 地图或地点预览");
  return null;
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), ["AMAP_PROPERTIES_FILE", "GOOGLE_MAPS_WEB_API_KEY"]);
  return {
    define: {
      __SHADOW_AMAP_CONFIG__: JSON.stringify(amapConfig(env.AMAP_PROPERTIES_FILE)),
      __SHADOW_GOOGLE_MAPS_KEY__: JSON.stringify(env.GOOGLE_MAPS_WEB_API_KEY?.trim() ?? ""),
    },
    plugins: [react()],
    build: { rollupOptions: { output: { manualChunks: { react: ["react", "react-dom/client"] } } } },
    server: { proxy: { "/api": "http://127.0.0.1:8787" } },
  };
});
