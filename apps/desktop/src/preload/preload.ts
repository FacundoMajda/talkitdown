// Preload script: exposes a minimal, typed, raw bridge from the renderer to
// the engine child process. contextIsolation is on and nodeIntegration is
// off (see src/main/window.ts) — the renderer never touches Node/Electron
// APIs directly, only this bridge.
import { contextBridge, ipcRenderer } from "electron";
import type { EngineCommandMessage, EngineOutboundMessage, StoragePaths } from "../shared/protocol";
import { UPDATER_EVENTS } from "../shared/updaterEvents";
import type { PinnedVersion } from "../main/safeUpdate";
import type { BackupSummary } from "../main/backup";

const IPC_COMMAND_CHANNEL = "engine:command";
const IPC_EVENT_CHANNEL = "engine:message";
const IPC_GET_LOGIN_ITEM = "app:getLoginItemSettings";
const IPC_SET_LOGIN_ITEM = "app:setLoginItemSettings";
const IPC_PICK_FOLDER = "app:pickFolder";
const IPC_OPEN_FOLDER = "app:openFolder";
const IPC_REVEAL_IN_FOLDER = "app:revealInFolder";
const IPC_GET_PATHS = "app:getPaths";
const IPC_LLM_HAS_KEY = "app:llmHasKey";
const IPC_LLM_SET_KEY = "app:llmSetKey";
const IPC_LLM_CLEAR_KEY = "app:llmClearKey";
const IPC_LLM_ENCRYPTION_AVAILABLE = "app:llmEncryptionAvailable";
const IPC_BACKUPS_LIST = "app:backups:list";
const IPC_SHOW_MAIN_WINDOW = "app:showMainWindow";
const IPC_UPDATER_GET_PIN = "updater:getPin";
const IPC_UPDATER_SET_PIN = "updater:setPin";
const IPC_UPDATER_CLEAR_PIN = "updater:clearPin";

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
  /** Selects a file in its parent folder (Explorer highlight) -- the right
   * call for post-export toasts, where the user wants to see exactly which
   * file was just written. */
  revealInFolder: (filePath: string) => Promise<string>;
  /** Storage locations (app data, sessions, models, config, logs) computed
   * by the main process -- used by Settings' Storage section so the
   * "Open" buttons jump to where the engine actually wrote things. */
  getPaths: () => Promise<StoragePaths>;
  /** True when this OS supports safeStorage (DPAPI/Keychain). */
  llmEncryptionAvailable: () => Promise<boolean>;
  /** True if an encrypted LLM API key is currently saved. */
  llmHasKey: () => Promise<boolean>;
  /** Encrypts the plaintext with safeStorage and persists it. Empty string
   * clears the key. */
  llmSetKey: (plaintext: string) => Promise<void>;
  /** Forgets the saved key (the file is deleted, not just zeroed). */
  llmClearKey: () => Promise<void>;
  /** List available user-data backups newest-first. */
  listBackups: () => Promise<BackupSummary[]>;
  /** Bring the main window to front -- the overlay's own "back to the app"
   * command, since it's the only thing visible while the window is hidden. */
  showMainWindow: () => Promise<void>;
  /** Read the current version pin (auto-rollback primitive). */
  getUpdaterPin: () => Promise<PinnedVersion | null>;
  /** Set a version pin — auto-updates will refuse remote != pinned. */
  setUpdaterPin: (version: string) => Promise<PinnedVersion>;
  /** Clear the version pin — resume normal auto-updates. */
  clearUpdaterPin: () => Promise<PinnedVersion>;
  /** Subscribe to updater lifecycle events from the main process.
   * Returns an unsubscribe function. */
  onUpdaterEvent: (callback: (event: UpdaterEvent) => void) => () => void;
}

export type UpdaterEvent =
  | { type: "available"; version: string }
  | { type: "downloaded"; version: string }
  | { type: "not-available" }
  | { type: "error"; transient: boolean; message: string }
  | { type: "crash-detected" };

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
  revealInFolder: (filePath) => ipcRenderer.invoke(IPC_REVEAL_IN_FOLDER, filePath),
  getPaths: () => ipcRenderer.invoke(IPC_GET_PATHS),
  llmEncryptionAvailable: () => ipcRenderer.invoke(IPC_LLM_ENCRYPTION_AVAILABLE),
  llmHasKey: () => ipcRenderer.invoke(IPC_LLM_HAS_KEY),
  llmSetKey: (plaintext) => ipcRenderer.invoke(IPC_LLM_SET_KEY, plaintext),
  llmClearKey: () => ipcRenderer.invoke(IPC_LLM_CLEAR_KEY),
  listBackups: () => ipcRenderer.invoke(IPC_BACKUPS_LIST),
  showMainWindow: () => ipcRenderer.invoke(IPC_SHOW_MAIN_WINDOW),
  getUpdaterPin: () => ipcRenderer.invoke(IPC_UPDATER_GET_PIN),
  setUpdaterPin: (version) => ipcRenderer.invoke(IPC_UPDATER_SET_PIN, version),
  clearUpdaterPin: () => ipcRenderer.invoke(IPC_UPDATER_CLEAR_PIN),
  onUpdaterEvent: (callback) => {
    // Per-channel typed adapters: ipcRenderer.on() can't express the
    // discriminant on the payload, so each handler wraps its own payload
    // shape into the tagged union. The cast site is narrow (the
    // discriminant is correct), and the renderer-side reducer sees one
    // exhaustive switch over the union.
    type Sub = { channel: string; listener: (e: unknown, p: unknown) => void };
    const subs: Sub[] = [];
    const add = (channel: string, listener: Sub["listener"]): void => {
      ipcRenderer.on(channel, listener as Parameters<typeof ipcRenderer.on>[1]);
      subs.push({ channel, listener });
    };
    add(UPDATER_EVENTS.AVAILABLE, (_e, p) =>
      callback({ type: "available", version: (p as { version: string }).version }),
    );
    add(UPDATER_EVENTS.DOWNLOADED, (_e, p) =>
      callback({ type: "downloaded", version: (p as { version: string }).version }),
    );
    add(UPDATER_EVENTS.NOT_AVAILABLE, () => callback({ type: "not-available" }));
    add(UPDATER_EVENTS.CRASH_DETECTED, () => callback({ type: "crash-detected" }));
    add(UPDATER_EVENTS.ERROR, (_e, p) => {
      const payload = p as { transient: boolean; message: string };
      callback({
        type: "error",
        transient: payload.transient,
        message: payload.message,
      });
    });
    return () => {
      for (const sub of subs) {
        ipcRenderer.removeListener(sub.channel, sub.listener as Parameters<typeof ipcRenderer.removeListener>[1]);
      }
    };
  },
};

contextBridge.exposeInMainWorld("talkitdown", bridge);
