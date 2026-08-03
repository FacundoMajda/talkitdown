// ipcMain handlers relaying engine child-process stdio <-> renderer IPC.
import { app, dialog, ipcMain, shell, type BrowserWindow } from "electron";
import type { EngineCommandMessage } from "../shared/protocol";
import type { EngineProcess } from "./engine";

const IPC_COMMAND_CHANNEL = "engine:command";
const IPC_EVENT_CHANNEL = "engine:message";
const IPC_GET_LOGIN_ITEM = "app:getLoginItemSettings";
const IPC_SET_LOGIN_ITEM = "app:setLoginItemSettings";
const IPC_PICK_FOLDER = "app:pickFolder";
const IPC_OPEN_FOLDER = "app:openFolder";

/** Wire renderer -> engine commands. Call once per app lifetime. */
export function registerIpcHandlers(engine: EngineProcess): void {
  ipcMain.on(IPC_COMMAND_CHANNEL, (_event, message: EngineCommandMessage) => {
    engine.send(message);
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
}

/** Forward one parsed engine stdout line to the renderer. */
export function forwardEngineMessage(window: BrowserWindow, message: unknown): void {
  if (window.isDestroyed()) return;
  window.webContents.send(IPC_EVENT_CHANNEL, message);
}
