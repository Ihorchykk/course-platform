// Vite: під час розробки віддає ES-модулі і проксіює /api до сервера Node.js
import { defineConfig } from "vite";

export default defineConfig({
  root: import.meta.dirname,
  server: {
    port: 5173,
    // одне джерело для клієнта і API: CORS не потрібен
    proxy: { "/api": process.env.API_URL ?? "http://127.0.0.1:3000" },
  },
  build: { outDir: "dist", emptyOutDir: true },
});
