import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Second renderer entry (see forge.config.ts's `renderer` array) for the
// floating status overlay window. Same root/alias as vite.renderer.config.ts;
// only the HTML entry point differs, since Forge's Vite plugin defaults to
// `<root>/index.html` unless rollupOptions.input says otherwise.
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src/renderer"),
    },
  },
  build: {
    rollupOptions: {
      input: path.resolve(__dirname, "overlay.html"),
    },
  },
});
