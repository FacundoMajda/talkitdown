import path from "node:path";
import { defineConfig } from "vitest/config";

// Mirrors vite.renderer.config.ts's "@" alias so renderer-side tests can use
// the same imports as the app code, plus a node environment by default
// (most of what we test here is plain logic, not DOM rendering).
export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src/renderer"),
    },
  },
  test: {
    environment: "node",
    setupFiles: ["./vitest.setup.ts"],
  },
});
