import { updateElectronApp } from "update-electron-app";
import { app } from "electron";
import { createLogger } from "../shared/logger";

const log = createLogger("updater");

export function initUpdater(): void {
  if (process.platform !== "win32") {
    log.info("auto-update not wired for this platform yet");
    return;
  }
  if (app.isPackaged !== true) {
    log.info("dev build: auto-update disabled");
    return;
  }
  try {
    updateElectronApp({
      logger: {
        log: (message: string) => log.info(String(message)),
      },
    });
    log.info("auto-update enabled via update.electronjs.org");
  } catch (error) {
    log.warn("auto-update init failed", error);
  }
}
