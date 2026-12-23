import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  // Development tooling only; API_PROXY_TARGET is never included in the bundle.
  const env = loadEnv(mode, import.meta.dirname, "API_PROXY_");
  const proxy = { "/api": { target: env.API_PROXY_TARGET || "http://localhost:3001", changeOrigin: true } };
  return {
    plugins: [react()],
    server: { port: 5173, strictPort: true, allowedHosts: [".trycloudflare.com"], proxy },
    preview: { proxy },
  };
});
