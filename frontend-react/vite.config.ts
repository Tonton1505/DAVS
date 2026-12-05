import { defineConfig, type ProxyOptions } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

export default defineConfig(({ mode }) => {
  const emitSourcemaps = mode === "development";
  const apiProxyTarget = process.env.VITE_API_PROXY_TARGET || "http://localhost:8080";
  const createProxyOptions = (): ProxyOptions => ({
    target: apiProxyTarget,
    changeOrigin: true,
    ...(apiProxyTarget.startsWith("https://")
      ? {
          configure: (proxy) => {
            proxy.on("proxyReq", (proxyReq) => {
              proxyReq.removeHeader("origin");
            });
          },
        }
      : {}),
  });

  return {
    base: "/",
    build: {
      sourcemap: emitSourcemaps ? "inline" : false,
      minify: !emitSourcemaps,
    },
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        "@": path.resolve(import.meta.dirname, "./src"),
      },
    },
    server: {
      host: true,
      port: parseInt(process.env.PORT || "5173"),
      proxy: {
        "/api": createProxyOptions(),
        "/actuator": createProxyOptions(),
      },
    },
    preview: {
      host: true,
      port: parseInt(process.env.PORT || "5173"),
    },
  };
});
