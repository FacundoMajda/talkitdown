// Electron-wired entry points for safe-update. Kept in a separate file
// so safeUpdate.ts (the pure module) loads cleanly in vitest without
// Electron mocks.
//
// All actual logic lives in safeUpdate.ts — this file just supplies the
// Electron-specific pieces (app.getPath, BrowserWindow, powerMonitor).
import { app, powerMonitor, type BrowserWindow } from "electron";
import { createLogger } from "../shared/logger";
import {
  attachSuspendWakeListeners,
  detectAndRewriteSentinel,
  readPinnedVersion,
  type SafeUpdateBootState,
} from "./safeUpdate";

const log = createLogger("safeUpdate");

/** Wired entry point called from main.ts in app.on("ready"). Calls the
 * pure detectAndRewriteSentinel, then loads the pin. The renderer's
 * "previous session crashed" banner is driven off the return value. */
export function bootSafeUpdate(): SafeUpdateBootState {
  const userData = app.getPath("userData");
  const previousSessionCrashed = detectAndRewriteSentinel(userData);
  if (previousSessionCrashed) {
    log.warn("previous session did not exit cleanly; recovery banner will show");
  }
  const pinnedVersion = readPinnedVersion(userData);
  if (pinnedVersion && pinnedVersion.version !== null) {
    log.info(`auto-update suppressed by pin to version ${pinnedVersion.version}`);
  }
  return { previousSessionCrashed, pinnedVersion };
}

/** Send a one-shot "previous launch ended uncleanly" signal to the
 * renderer. Channel literal inlined so we don't import updater.ts (which
 * would create a circular import at module load time). */
export function emitCrashDetected(mainWindow: BrowserWindow): void {
  if (mainWindow.isDestroyed()) return;
  mainWindow.webContents.send("updater:crash-detected");
}

/** Wire powerMonitor suspend/resume to pause/resume the periodic updater
 * interval. Returns a teardown function (used in tests). */
export function attachPowerMonitor(
  onPause: () => void,
  onResume: () => void,
): () => void {
  return attachSuspendWakeListeners(powerMonitor, onPause, onResume);
}
