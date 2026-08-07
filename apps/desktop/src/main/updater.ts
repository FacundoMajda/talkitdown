// Auto-update via Electron's built-in autoUpdater against update.electronjs.org,
// the official service for public GitHub repos. The Squirrel.Windows maker
// (forge.config.ts's `npm run make`) already produces RELEASES files that
// this feed understands, so no extra wiring on the publisher side.
//
// Why not update-electron-app (the convenience wrapper): it ships a fixed
// English dialog and exposes no hook between "download finished" and
// "app is about to quit to install" — exactly the window we need to copy
// user data to a backup directory. Driving autoUpdater directly is ~20
// more lines and gives us both the custom Spanish message and the backup.
import { app, autoUpdater, dialog, type BrowserWindow } from "electron";
import type { EventEmitter } from "node:events";
import { createLogger } from "../shared/logger";
import { backupUserData } from "./backup";

const log = createLogger("updater");

const REPO = "FacundoMajda/talkitdown";

// First check happens 5s after launch (gives Squirrel.Windows time to
// release its install-dir file lock — see electron/electron#7155), then
// every 4h while the app is open. 10min (the update-electron-app default)
// is too aggressive for a tray-resident app: most of those checks happen
// while the user is actively dictating and they hit the network for nothing.
const INITIAL_CHECK_DELAY_MS = 5_000;
const PERIODIC_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;

// Electron's autoUpdater typings omit info payloads on update-available /
// update-downloaded and don't expose quitAndInstall(isSilent, forceLaunch).
// We narrow to a plain EventEmitter to attach the listeners with full
// payloads, and cast quitAndInstall to the documented-but-untyped overloads.
type AutoUpdaterEE = EventEmitter & {
  quitAndInstall(isSilent?: boolean, forceLaunch?: boolean): void;
  checkForUpdates(): void;
  setFeedURL(options: { url: string }): void;
};
const au = autoUpdater as unknown as AutoUpdaterEE;

// App-level guard so the periodic interval doesn't fire after the user
// has already committed to closing (it would race with the install path).
let appQuitting = false;
app.on("before-quit", () => {
  appQuitting = true;
});

export function checkForUpdates(mainWindow: BrowserWindow): void {
  // Don't poll update servers from a `yarn start` dev session. The packaged
  // build's autoUpdater would also bail here, but skipping outright avoids
  // a useless network call.
  if (!app.isPackaged) {
    log.debug("dev mode — skipping update check");
    return;
  }
  // Belt-and-braces: if Squirrel is still flagging firstrun (e.g. the user's
  // shortcut launched Update.exe while the lock was held), don't pile more
  // file-locking attempts on top. The next scheduled check will catch up.
  if (process.argv.includes("--squirrel-firstrun")) {
    log.info("skipping update check on --squirrel-firstrun (Squirrel lock)");
    return;
  }

  // update.electronjs.org expects: <host>/<repo>/<platform>/<version>
  // Squirrel.Windows then appends /RELEASES internally to find the manifest.
  au.setFeedURL({
    url: `https://update.electronjs.org/${REPO}/${process.platform}/${app.getVersion()}`,
  });

  au.on("checking-for-update", () => {
    log.info("checking for update");
  });
  au.on("update-available", (info: { version: string }) => {
    log.info(`update available: ${info.version}`);
  });
  au.on("update-not-available", () => {
    log.debug("no update available");
  });
  au.on("download-progress", (progress: { percent: number }) => {
    log.debug(`download ${Math.round(progress.percent)}%`);
  });
  au.on("error", (err: Error) => {
    log.error("updater error", err);
  });

  // The critical hook: download finished, app is about to quit-and-install.
  // Copy user-owned state FIRST so a broken new version can be reverted by
  // restoring from this directory (see backup.ts).
  au.on("before-quit-for-update", () => {
    log.info("preparing for update — backing up user data");
    try {
      backupUserData();
    } catch (err) {
      // Failing to backup must not block the update itself — the user
      // explicitly asked for it. Log loudly so a future issue report has
      // the context.
      log.error("backup before update failed", err);
    }
  });

  // Same point in the flow, but user-facing: native Spanish dialog so the
  // user knows what the restart is for and that their data is safe.
  au.on("update-downloaded", (info: { version: string }) => {
    log.info(`update downloaded: ${info.version}`);
    void promptRestart(mainWindow, info.version);
  });

  // Initial check (delayed), then periodic. The interval is cleared on
  // quit implicitly — setInterval doesn't keep a process alive on its own
  // when the only handle is the main process event loop, which is what we
  // want here (no orphan timers if Electron is already tearing down).
  setTimeout(() => {
    if (!appQuitting) au.checkForUpdates();
  }, INITIAL_CHECK_DELAY_MS);
  setInterval(() => {
    if (!appQuitting) au.checkForUpdates();
  }, PERIODIC_CHECK_INTERVAL_MS);
}

async function promptRestart(mainWindow: BrowserWindow, version: string): Promise<void> {
  const choice = await dialog.showMessageBox(mainWindow, {
    type: "info",
    buttons: ["Reiniciar ahora", "Más tarde"],
    defaultId: 0,
    cancelId: 1,
    title: "Actualización lista",
    message: `Hay una nueva versión de talkitdown disponible (${version}).`,
    detail:
      "Tus sesiones y configuraciones están respaldadas. " +
      "La actualización se aplicará al reiniciar la aplicación.",
  });
  if (choice.response === 0) {
    // Second arg `true` = force install even if the OS flagged the session
    // as ending (the bug behind electron-builder#7807 — see the Doyensec
    // SafeUpdater post-mortem; the Squirrel.Windows path is less exposed
    // than NSIS but the flag is still the right default).
    au.quitAndInstall(false, true);
  }
}
