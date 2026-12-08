import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  // The API runs on its own port in development. Proxying keeps the browser on one origin,
  // so the session cookie and the API's origin checks work as they will in production.
  server: { proxy: { "/api": "http://localhost:3000" } },
});
