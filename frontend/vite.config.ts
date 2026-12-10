import react from "@vitejs/plugin-react";
import { createLogger, loadEnv } from "vite";
import { defineConfig } from "vitest/config";

/** One line when the backend is off, nothing when a page merely closes its connection, and every other error in full. */
function logger() {
  const log = createLogger(), error = log.error;
  let told = 0;
  log.error = (message, options) => {
    const code = (options?.error as NodeJS.ErrnoException | undefined)?.code ?? "";
    if (message.includes("proxy")) {
      if (message.includes("ws proxy") && ["ECONNABORTED", "ECONNRESET", "EPIPE"].includes(code)) return;
      if (code === "ECONNREFUSED") {
        if (Date.now() - told > 30_000) log.warn("The backend is not running. Start it with: npm run dev (in the backend folder). The page reconnects by itself.", { timestamp: true });
        told = Date.now();
        return;
      }
    }
    error(message, options);
  };
  return log;
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, import.meta.dirname, "VITE_");
  const target = env.VITE_BACKEND_URL || "http://127.0.0.1:8000";
  return {
    plugins: [react()],
    customLogger: logger(),
    server: {
      port: Number(env.VITE_DEV_PORT) || 5173,
      strictPort: true,
      proxy: { "/api": { target }, "/socket.io": { target, ws: true } },
    },
    test: { include: ["src/**/*.test.ts"], css: true },
  };
});
