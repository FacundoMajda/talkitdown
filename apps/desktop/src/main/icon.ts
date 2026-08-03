// Resolves the app icon file at runtime -- used by BrowserWindow's `icon`
// option and the tray, both of which need an actual file path, not just the
// icon baked into the packaged .exe by packagerConfig.icon (that only
// covers Explorer/taskbar, not window/tray icons at runtime).
import path from "node:path";
import { app } from "electron";

// Same 4-levels-up convention as engine.ts's REPO_ROOT (this file lives at
// apps/desktop/src/main/icon.ts in source, but __dirname at runtime is the
// Vite-built .vite/build/ output, which sits at the same depth).
const REPO_ROOT = path.join(__dirname, "..", "..", "..", "..");

/** build/icon.ico, shipped as an extraResource (see forge.config.ts) so it's
 * available at the same relative depth in both dev and packaged builds. */
export function resolveIconPath(): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, "icon.ico")
    : path.join(REPO_ROOT, "build", "icon.ico");
}
