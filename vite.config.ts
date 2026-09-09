import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    watch: {
      usePolling:
        process.platform === "linux" && process.cwd().startsWith("/mnt/"),
      interval: 500,
    },
  },
  test: { include: ["src/**/*.test.ts"] },
});
