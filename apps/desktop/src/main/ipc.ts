// ipcMain handlers relaying engine child-process stdio <-> renderer IPC.
import { app, dialog, ipcMain, shell, type BrowserWindow } from "electron";
import path from "node:path";
import type { EngineCommandMessage, StoragePaths } from "../shared/protocol";
import { listBackups } from "./backup";
import type { EngineProcess } from "./engine";
import {
  readPinnedVersion,
  writePinnedVersion,
  type PinnedVersion,
} from "./safeUpdate";

const IPC_COMMAND_CHANNEL = "engine:command";
const IPC_EVENT_CHANNEL = "engine:message";
const IPC_GET_LOGIN_ITEM = "app:getLoginItemSettings";
const IPC_SET_LOGIN_ITEM = "app:setLoginItemSettings";
const IPC_PICK_FOLDER = "app:pickFolder";
const IPC_OPEN_FOLDER = "app:openFolder";
const IPC_REVEAL_IN_FOLDER = "app:revealInFolder";
const IPC_GET_PATHS = "app:getPaths";
const IPC_BACKUPS_LIST = "app:backups:list";
const IPC_SHOW_MAIN_WINDOW = "app:showMainWindow";
const IPC_UPDATER_GET_PIN = "updater:getPin";
const IPC_UPDATER_SET_PIN = "updater:setPin";
const IPC_UPDATER_CLEAR_PIN = "updater:clearPin";

/** Wire renderer -> engine commands. Call once per app lifetime.
 *
 * `onCommand`, if given, observes every renderer -> engine command before
 * it's sent -- used by dictationPause.ts to learn which mic_device the
 * current Dictate session started with, without a second source of truth
 * for that renderer-owned state. */
export function registerIpcHandlers(
  engine: EngineProcess,
  mainWindow: BrowserWindow,
  onCommand?: (message: EngineCommandMessage) => void,
): void {
  ipcMain.on(IPC_COMMAND_CHANNEL, (_event, message: EngineCommandMessage) => {
    onCommand?.(message);
    engine.send(message);
  });

  // The overlay is the only thing visible once the main window is hidden --
  // right-clicking its capsule needs some way back, same as the tray's own
  // "Show" item (see tray.ts) and the second-instance handler in main.ts.
  ipcMain.handle(IPC_SHOW_MAIN_WINDOW, () => {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });

  // "Launch talkitdown when Windows starts" -- a real OS-level setting, not
  // something the Python engine has any business knowing about, so this
  // stays a plain Electron IPC round-trip rather than another engine
  // command. Never enabled silently -- reflects app.getLoginItemSettings()'s
  // actual current state, only changes when the user flips the toggle.
  ipcMain.handle(IPC_GET_LOGIN_ITEM, () => app.getLoginItemSettings().openAtLogin);
  ipcMain.handle(IPC_SET_LOGIN_ITEM, (_event, enabled: boolean) => {
    app.setLoginItemSettings({ openAtLogin: enabled, openAsHidden: true });
  });

  // Native folder picker (Obsidian vault selection) -- the renderer has no
  // filesystem access of its own (contextIsolation), so this has to go
  // through the main process either way.
  ipcMain.handle(IPC_PICK_FOLDER, async () => {
    const result = await dialog.showOpenDialog({ properties: ["openDirectory"] });
    return result.canceled ? null : result.filePaths[0];
  });
  // "Open vault folder" -- reveals it in Explorer rather than trying to
  // launch Obsidian itself (talkitdown has no business assuming Obsidian
  // is installed or knowing its executable path).
  ipcMain.handle(IPC_OPEN_FOLDER, (_event, folderPath: string) => shell.openPath(folderPath));

  // Selects a file in its parent folder (Explorer/Finder highlight) -- the
  // right call for "I just exported this, show me where it landed" toasts,
  // since openPath on a file only opens the parent without highlighting.
  ipcMain.handle(IPC_REVEAL_IN_FOLDER, (_event, filePath: string) => {
    shell.showItemInFolder(filePath);
    return "";
  });

  // Storage locations for Settings' "Storage" section. Computed in the main
  // process (app.getPath('userData') + a few well-known subdirs) so the
  // renderer never has to resolve platform-specific paths itself and the
  // Settings buttons always match where the engine actually reads/writes.
  ipcMain.handle(IPC_GET_PATHS, (): StoragePaths => {
    const appDataDir = app.getPath("userData");
    return {
      appDataDir,
      sessionsDir: path.join(appDataDir, "sessions"),
      modelsDir: path.join(appDataDir, "models", "parakeet-v3"),
      configFile: path.join(appDataDir, "config.yaml"),
      logsDir: path.join(appDataDir, "logs"),
    };
  });

  // Backup metadata for the renderer's restore UI. The actual file copy
  // is a higher-stakes op that needs an explicit confirm dialog in the
  // main process; for now we expose the list only.
  ipcMain.handle(IPC_BACKUPS_LIST, () => listBackups());

  // Pinned-version controls (auto-rollback primitive). Renderer can:
  //   - read current pin on startup
  //   - set a pin (e.g. "rollback to 0.3.4 and stay there")
  //   - clear a pin (resume normal auto-updates)
  // The setter does NOT trigger an update check — the next periodic tick
  // will pick up the new pin. That keeps the IPC round-trip cheap.
  ipcMain.handle(IPC_UPDATER_GET_PIN, (): PinnedVersion | null =>
    readPinnedVersion(app.getPath("userData")),
  );
  ipcMain.handle(IPC_UPDATER_SET_PIN, (_event, version: string) => {
    if (typeof version !== "string" || version.length === 0) {
      throw new Error("pinned version must be a non-empty string");
    }
    return writePinnedVersion(app.getPath("userData"), version);
  });
  ipcMain.handle(IPC_UPDATER_CLEAR_PIN, () =>
    writePinnedVersion(app.getPath("userData"), null),
  );
}

/** Forward one parsed engine stdout line to the renderer. */
export function forwardEngineMessage(window: BrowserWindow, message: unknown): void {
  if (window.isDestroyed()) return;
  window.webContents.send(IPC_EVENT_CHANNEL, message);
}

/** Channel constants exported for the preload bridge (so the renderer
 * gets the same string literals the main process uses). */
export const IPC_CHANNELS = {
  COMMAND: IPC_COMMAND_CHANNEL,
  EVENT: IPC_EVENT_CHANNEL,
  GET_LOGIN_ITEM: IPC_GET_LOGIN_ITEM,
  SET_LOGIN_ITEM: IPC_SET_LOGIN_ITEM,
  PICK_FOLDER: IPC_PICK_FOLDER,
  OPEN_FOLDER: IPC_OPEN_FOLDER,
  REVEAL_IN_FOLDER: IPC_REVEAL_IN_FOLDER,
  GET_PATHS: IPC_GET_PATHS,
  BACKUPS_LIST: IPC_BACKUPS_LIST,
  SHOW_MAIN_WINDOW: IPC_SHOW_MAIN_WINDOW,
  UPDATER_GET_PIN: IPC_UPDATER_GET_PIN,
  UPDATER_SET_PIN: IPC_UPDATER_SET_PIN,
  UPDATER_CLEAR_PIN: IPC_UPDATER_CLEAR_PIN,
} as const;
