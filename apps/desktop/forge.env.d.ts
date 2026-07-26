/// <reference types="@electron-forge/plugin-vite/forge-vite-env" />

export {};

declare global {
  // Forge's Vite plugin auto-generates one dev-server-URL/name constant pair
  // per named `renderer` entry in forge.config.ts; the plugin's own ambient
  // types only declare the default `main_window` pair, so `overlay_window`'s
  // pair (added alongside it) is declared here by the same convention.
  const OVERLAY_WINDOW_VITE_DEV_SERVER_URL: string;
  const OVERLAY_WINDOW_VITE_NAME: string;
}
