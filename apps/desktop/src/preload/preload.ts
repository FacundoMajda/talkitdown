// Preload script: exposes a minimal, typed, raw bridge from the renderer to
// the engine child process. contextIsolation is on and nodeIntegration is
// off (see src/main/window.ts) — the renderer never touches Node/Electron
// APIs directly, only this bridge.
import { contextBridge, ipcRenderer } from "electron";
import type { EngineCommandMessage, EngineOutboundMessage } from "../shared/protocol";

const IPC_COMMAND_CHANNEL = "engine:command";
const IPC_EVENT_CHANNEL = "engine:message";
const IPC_GET_LOGIN_ITEM = "app:getLoginItemSettings";
const IPC_SET_LOGIN_ITEM = "app:setLoginItemSettings";
const IPC_PICK_FOLDER = "app:pickFolder";
const IPC_OPEN_FOLDER = "app:openFolder";

export interface TalkitdownBridge {
  /** Send one command line to the engine's stdin. Fire-and-forget unless `id` is set. */
  send: (message: EngineCommandMessage) => void;
  /** Subscribe to every parsed stdout line (events and command replies alike).
   * Returns an unsubscribe function. */
  onMessage: (callback: (message: EngineOutboundMessage) => void) => () => void;
  /** "Launch talkitdown when Windows starts" -- plain OS-level setting, not
   * an engine command (see src/main/ipc.ts). */
  getLaunchAtLogin: () => Promise<boolean>;
  setLaunchAtLogin: (enabled: boolean) => Promise<void>;
  /** Native folder picker -- returns null if the user cancelled. */
  pickFolder: () => Promise<string | null>;
  /** Reveals a folder in Explorer; returns an error string on failure, empty on success. */
  openFolder: (folderPath: string) => Promise<string>;
}

const bridge: TalkitdownBridge = {
  send: (message) => ipcRenderer.send(IPC_COMMAND_CHANNEL, message),
  onMessage: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, message: EngineOutboundMessage) => {
      callback(message);
    };
    ipcRenderer.on(IPC_EVENT_CHANNEL, listener);
    return () => ipcRenderer.removeListener(IPC_EVENT_CHANNEL, listener);
  },
  getLaunchAtLogin: () => ipcRenderer.invoke(IPC_GET_LOGIN_ITEM),
  setLaunchAtLogin: (enabled) => ipcRenderer.invoke(IPC_SET_LOGIN_ITEM, enabled),
  pickFolder: () => ipcRenderer.invoke(IPC_PICK_FOLDER),
  openFolder: (folderPath) => ipcRenderer.invoke(IPC_OPEN_FOLDER, folderPath),
};

contextBridge.exposeInMainWorld("talkitdown", bridge);
