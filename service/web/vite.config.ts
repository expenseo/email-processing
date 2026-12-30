import preact from "@preact/preset-vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [preact()],
  build: { outDir: "../dist", emptyOutDir: true, assetsInlineLimit: 0, cssTarget: ["safari16.4", "chrome111", "firefox128"] },
  server: { proxy: { "/api": "http://localhost:8787" } },
});
