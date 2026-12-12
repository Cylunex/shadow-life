import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({mode})=>{
  const {GOOGLE_MAPS_WEB_API_KEY}=loadEnv(mode,process.cwd(),"GOOGLE_MAPS_WEB_API_KEY");
  return {
    define:{__SHADOW_GOOGLE_MAPS_KEY__:JSON.stringify(GOOGLE_MAPS_WEB_API_KEY??"")},
    plugins:[react()],
    // Keep the React runtime cacheable across changes to Life panels.
    build:{rollupOptions:{output:{manualChunks:{react:["react","react-dom/client"]}}}},
    server:{proxy:{"/api":"http://127.0.0.1:8787"}}
  };
});
