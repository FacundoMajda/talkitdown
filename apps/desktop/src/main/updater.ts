import { app, autoUpdater, dialog, powerMonitor, type BrowserWindow } from "electron";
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

const UPDATE_CHECKS_ENABLED = true;

const PERIODIC_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;

type AutoUpdaterEE = EventEmitter & {
  autoDownload?: boolean;
  quitAndInstall(isSilent?: boolean, forceLaunch?: boolean): void;
  checkForUpdates(): void;
  setFeedURL(options: { url: string }): void;
};
const au = autoUpdater as unknown as AutoUpdaterEE;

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
    log.debug("update checks disabled");
    return;
  }
  if (process.argv.includes("--squirrel-firstrun")) {
    log.info("skipping update check on --squirrel-firstrun (Squirrel lock)");
    return;
  }

  pendingRendererWindow = mainWindow;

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
      setTimeout(runCheck, RETRY_BACKOFF_MS);
    } else if (transient) {
      log.warn(`updater error (transient, retries exhausted)`, err);
    } else {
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
    retryCount = 0;
    log.info(`update downloaded: ${info.version}`);
    emit<UpdaterAvailableInfo>(UPDATER_EVENTS.DOWNLOADED, { version: info.version });
    void promptRestart(mainWindow, info.version);
  });

  setTimeout(runCheck, jitterMs(STARTUP_JITTER_MAX_MS));
  scheduleNextResume();

  attachSuspendWakeListeners(
    powerMonitor,
    () => {
      log.debug("system suspended — pausing update checks");
      clearPeriodic();
    },
    () => {
      log.debug("system resumed — resuming update checks");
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

export function markCleanExit(): void {
  appQuitting = true;
}
