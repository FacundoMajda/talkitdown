// Auto-update via Electron's built-in autoUpdater against update.electronjs.org,
// the official service for public GitHub repos. The Squirrel.Windows maker
// (forge.config.ts's `npm run make`) already produces RELEASES files that
// this feed understands, so no extra wiring on the publisher side.
//
// Why not update-electron-app (the convenience wrapper): it ships a fixed
// English dialog and exposes no hook between "download finished" and
// "app is about to quit to install" — exactly the window we need to copy
// user data to a backup directory AND to surface the update to the
// renderer before quit. Driving autoUpdater directly is more lines but
// gives us both a dialog we control directly, the backup, and the
// renderer-facing IPC.
import {
  app,
  autoUpdater,
  dialog,
  powerMonitor,
  type BrowserWindow,
} from "electron";
import type { EventEmitter } from "node:events";
import { createLogger } from "../shared/logger";
import { UPDATER_EVENTS } from "../shared/updaterEvents";
import { backupUserData } from "./backup";
import {
  isTransientUpdateError,
  jitterMs,
  MAX_UPDATE_RETRIES,
  RETRY_BACKOFF_MS,
  STARTUP_JITTER_MAX_MS,
  attachSuspendWakeListeners,
  isVersionAbovePin,
  readPinnedVersion,
  type PinnedVersion,
} from "./safeUpdate";

const log = createLogger("updater");

const REPO = "FacundoMajda/talkitdown";

// update.electronjs.org (the feed URL below) only serves PUBLIC GitHub
// repos -- this one is private, so every check would just fail with a
// permanent 404 and show the user a confusing "Update check failed" toast
// for something that isn't really an error, just an expected non-functional
// state. Flip this back on once the repo goes public (or the feed URL
// changes to something that supports private repos) -- everything else in
// this file is already correct and ready, this is the only thing gating it.
const UPDATE_CHECKS_ENABLED = false;

// First check happens jitterMs() after launch (gives Squirrel.Windows time
// to release its install-dir file lock AND spreads the post-launch stampede
// across a window — see electron/electron#7155). Every 4h while the app is
// open, 10min (the update-electron-app default) is too aggressive for a
// tray-resident app.
const PERIODIC_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;

// Electron's autoUpdater typings omit info payloads on update-available /
// update-downloaded and don't expose quitAndInstall(isSilent, forceLaunch).
// Narrow to a plain EventEmitter to attach the listeners with full
// payloads, and cast quitAndInstall to the documented-but-untyped overloads.
type AutoUpdaterEE = EventEmitter & {
  autoDownload?: boolean;
  quitAndInstall(isSilent?: boolean, forceLaunch?: boolean): void;
  checkForUpdates(): void;
  setFeedURL(options: { url: string }): void;
};
const au = autoUpdater as unknown as AutoUpdaterEE;

// Module-scope state (kept module-local so the test seam in safeUpdate.ts
// can drive the pause/resume hooks without re-plumbing callbacks).
let appQuitting = false;
let intervalHandle: ReturnType<typeof setInterval> | null = null;
let retryCount = 0;
let pinnedVersion: PinnedVersion | null = null;
let pendingRendererWindow: BrowserWindow | null = null;

export interface UpdaterAvailableInfo {
  version: string;
}
export interface UpdaterErrorInfo {
  transient: boolean;
  message: string;
}

function emit<T>(channel: string, payload: T): void {
  const win = pendingRendererWindow;
  if (!win || win.isDestroyed()) return;
  win.webContents.send(channel, payload);
}

function clearPeriodic(): void {
  if (intervalHandle !== null) {
    clearInterval(intervalHandle);
    intervalHandle = null;
  }
}

/** The actual "check" function, used by both the initial jittered call,
 * the periodic interval, and the wake hook. Wraps autoUpdater so the
 * retry classifier and pin guard have a single insertion point. */
function runCheck(): void {
  if (appQuitting) return;
  if (pinnedVersion && pinnedVersion.version !== null) {
    log.debug(`update check skipped (pinned to ${pinnedVersion.version})`);
    return;
  }
  log.info("update check");
  try {
    au.checkForUpdates();
  } catch (err) {
    log.warn("checkForUpdates threw synchronously", err);
  }
}

function scheduleNextResume(): void {
  clearPeriodic();
  intervalHandle = setInterval(runCheck, PERIODIC_CHECK_INTERVAL_MS);
}

export function checkForUpdates(mainWindow: BrowserWindow): void {
  if (!app.isPackaged) {
    log.debug("dev mode — skipping update check");
    return;
  }
  if (!UPDATE_CHECKS_ENABLED) {
    log.debug("update checks disabled — see UPDATE_CHECKS_ENABLED's comment");
    return;
  }
  if (process.argv.includes("--squirrel-firstrun")) {
    log.info("skipping update check on --squirrel-firstrun (Squirrel lock)");
    return;
  }

  pendingRendererWindow = mainWindow;

  // Load the pin on every check (cheap file read; lets the renderer
  // unpin via IPC and have the next check respect it).
  pinnedVersion = readPinnedVersion(app.getPath("userData"));
  if (pinnedVersion && pinnedVersion.version !== null) {
    log.info(`auto-update suppressed by pin to version ${pinnedVersion.version}`);
  }

  au.setFeedURL({
    url: `https://update.electronjs.org/${REPO}/${process.platform}/${app.getVersion()}`,
  });

  au.on("checking-for-update", () => {
    log.info("checking for update");
  });
  au.on("update-available", (info: { version: string }) => {
    // Pin guard at the moment the remote is announced: if the user has
    // pinned a version and the remote is something else, refuse quietly.
    if (pinnedVersion && isVersionAbovePin(info.version, pinnedVersion)) {
      log.info(
        `update ${info.version} available but suppressed by pin to ${pinnedVersion.version}`,
      );
      return;
    }
    log.info(`update available: ${info.version}`);
    emit<UpdaterAvailableInfo>(UPDATER_EVENTS.AVAILABLE, { version: info.version });
  });
  au.on("update-not-available", () => {
    log.debug("no update available");
    emit(UPDATER_EVENTS.NOT_AVAILABLE, {});
  });
  au.on("download-progress", (progress: { percent: number }) => {
    log.debug(`download ${Math.round(progress.percent)}%`);
  });
  au.on("error", (err: Error) => {
    const transient = isTransientUpdateError(err);
    if (transient && retryCount < MAX_UPDATE_RETRIES) {
      retryCount += 1;
      log.warn(
        `updater error (transient, retry ${retryCount}/${MAX_UPDATE_RETRIES})`,
        err,
      );
      // Backoff before the next attempt — same interval regardless of
      // generation, so a flapping network doesn't burn the full retry
      // budget in seconds.
      setTimeout(runCheck, RETRY_BACKOFF_MS);
    } else if (transient) {
      log.warn(`updater error (transient, retries exhausted)`, err);
    } else {
      // Permanent: log loudly, do NOT retry. The renderer wants to
      // know so it can show a one-shot diagnostic.
      log.error(`updater error (permanent)`, err);
      retryCount = 0;
    }
    emit<UpdaterErrorInfo>(UPDATER_EVENTS.ERROR, {
      transient,
      message: err.message,
    });
  });

  au.on("before-quit-for-update", () => {
    log.info("preparing for update — backing up user data");
    try {
      backupUserData();
    } catch (err) {
      log.error("backup before update failed", err);
    }
  });

  au.on("update-downloaded", (info: { version: string }) => {
    // Note: a "stale download" guard would normally cancel this event if a
    // newer checkForUpdates() was kicked off while this download was in
    // flight. Squirrel.Windows tolerates concurrent checks (it cancels the
    // in-flight download when a new one starts), so the simpler approach
    // here is to just process the latest event.
    retryCount = 0;
    log.info(`update downloaded: ${info.version}`);
    emit<UpdaterAvailableInfo>(UPDATER_EVENTS.DOWNLOADED, { version: info.version });
    void promptRestart(mainWindow, info.version);
  });

  // Initial check (jittered), then periodic.
  setTimeout(runCheck, jitterMs(STARTUP_JITTER_MAX_MS));
  scheduleNextResume();

  // Suspend / wake: don't poll while the laptop is asleep.
  attachSuspendWakeListeners(
    powerMonitor,
    () => {
      log.debug("system suspended — pausing update checks");
      clearPeriodic();
    },
    () => {
      log.debug("system resumed — resuming update checks");
      // One check immediately (so a release published while the laptop
      // was asleep is picked up quickly), then resume the periodic.
      void runCheck();
      scheduleNextResume();
    },
  );
}

export function clearUpdaterInterval(): void {
  clearPeriodic();
}

async function promptRestart(mainWindow: BrowserWindow, version: string): Promise<void> {
  const choice = await dialog.showMessageBox(mainWindow, {
    type: "info",
    buttons: ["Restart now", "Later"],
    defaultId: 0,
    cancelId: 1,
    title: "Update ready",
    message: `A new version of talkitdown (${version}) is available.`,
    detail:
      "Your sessions and settings have been backed up. " +
      "The update will be applied when the application restarts.",
  });
  if (choice.response === 0) {
    au.quitAndInstall(false, true);
  }
}

/** Called from main.ts on app.on("before-quit"). Mirrors the
 * markCleanExit pattern in dyad-sh: the sentinel is the only reliable
 * "clean exit" signal in Electron, since even WM_ENDSESSION shutdown
 * on Windows goes through before-quit. */
export function markCleanExit(): void {
  appQuitting = true;
}
