// ipcMain handlers relaying engine child-process stdio <-> renderer IPC.
import { ipcMain, type BrowserWindow } from "electron";
import type { EngineCommandMessage } from "../shared/protocol";
import type { EngineProcess } from "./engine";

const IPC_COMMAND_CHANNEL = "engine:command";
const IPC_EVENT_CHANNEL = "engine:message";

/** Wire renderer -> engine commands. Call once per app lifetime. */
export function registerIpcHandlers(engine: EngineProcess): void {
  ipcMain.on(IPC_COMMAND_CHANNEL, (_event, message: EngineCommandMessage) => {
    engine.send(message);
  });
}

/** Forward one parsed engine stdout line to the renderer. */
export function forwardEngineMessage(window: BrowserWindow, message: unknown): void {
  if (window.isDestroyed()) return;
  window.webContents.send(IPC_EVENT_CHANNEL, message);
}
