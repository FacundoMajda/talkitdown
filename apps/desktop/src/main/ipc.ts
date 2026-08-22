// ipcMain handlers relaying engine child-process stdio <-> renderer IPC.
import { app, dialog, ipcMain, safeStorage, shell, type BrowserWindow } from "electron";
import path from "node:path";
import type { EngineCommandMessage, StoragePaths } from "../shared/protocol";
import { listBackups } from "./backup";
import type { EngineProcess } from "./engine";
import {
  readPinnedVersion,
  writePinnedVersion,
  type PinnedVersion,
} from "./safeUpdate";

// TDK-006: Only allow file-system operations inside known safe directories.
// The renderer must never be able to supply an arbitrary path that opens
// system files, other apps' data, or sensitive OS locations.
function _isSafePath(filePath: string): boolean {
  try {
    const resolved = path.resolve(filePath);
    const userData = app.getPath("userData");
    // Allowed roots: app userData tree + user home (for Obsidian vaults etc.)
    const home = app.getPath("home");
    return resolved.startsWith(userData) || resolved.startsWith(home);
  } catch {
    return false;
  }
}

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
  onLlmKeyChanged?: () => void,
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
  // TDK-006: Validate path is inside a known safe directory before opening.
  ipcMain.handle(IPC_OPEN_FOLDER, (_event, folderPath: string) => {
    if (!_isSafePath(folderPath)) {
      console.warn("BLOCKED openFolder for unsafe path:", folderPath);
      return "denied";
    }
    return shell.openPath(folderPath);
  });

  // Selects a file in its parent folder (Explorer/Finder highlight) -- the
  // right call for "I just exported this, show me where it landed" toasts,
  // since openPath on a file only opens the parent without highlighting.
  // TDK-006: Validate path is inside a known safe directory.
  ipcMain.handle(IPC_REVEAL_IN_FOLDER, (_event, filePath: string) => {
    if (!_isSafePath(filePath)) {
      console.warn("BLOCKED revealInFolder for unsafe path:", filePath);
      return "";
    }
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

  // 0.5.4: BYOK with safeStorage. The plaintext API key never lives on
  // disk: the renderer sends it once via llmSetKey, we encrypt with
  // safeStorage.encryptString (DPAPI on Windows / Keychain on macOS) and
  // store the ciphertext in the app data dir. Engine IPC commands that
  // need the key ask the main process, which decrypts in memory and
  // forwards via the local subprocess channel -- plaintext never crosses
  // the IPC boundary except in the brief forward to our own engine.
  ipcMain.handle(IPC_LLM_ENCRYPTION_AVAILABLE, () => safeStorage.isEncryptionAvailable());
  ipcMain.handle(IPC_LLM_HAS_KEY, () => Boolean(readLlmKeyCiphertext()));
  ipcMain.handle(IPC_LLM_SET_KEY, (_event, plaintext: string) => {
    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error("This OS doesn't support secure key storage");
    }
    if (typeof plaintext !== "string" || plaintext.length === 0) {
      writeLlmKeyCiphertext(null);
      onLlmKeyChanged?.();
      return;
    }
    writeLlmKeyCiphertext(safeStorage.encryptString(plaintext).toString("base64"));
    onLlmKeyChanged?.();
  });
  ipcMain.handle(IPC_LLM_CLEAR_KEY, () => {
    writeLlmKeyCiphertext(null);
    onLlmKeyChanged?.();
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

/** 0.5.4: LLM API key storage (safeStorage-backed). The plaintext key
 *  is encrypted with the OS keychain (DPAPI on Windows) and persisted as
 *  base64 inside a small JSON file under the app's user-data dir. This is
 *  the only safeStorage write path; engine commands that need the key
 *  call `getLlmKeyPlaintext()` to decrypt in memory. */
const LLM_KEY_FILE = "llm-key.enc.json";

function llmKeyPath(): string {
  return path.join(app.getPath("userData"), LLM_KEY_FILE);
}

function readLlmKeyCiphertext(): string | null {
  try {
    const fs = require("node:fs") as typeof import("node:fs");
    if (!fs.existsSync(llmKeyPath())) return null;
    const obj = JSON.parse(fs.readFileSync(llmKeyPath(), "utf-8"));
    if (typeof obj?.ciphertext === "string" && obj.ciphertext.length > 0) {
      return obj.ciphertext;
    }
    return null;
  } catch {
    return null;
  }
}

function writeLlmKeyCiphertext(ciphertext: string | null): void {
  const fs = require("node:fs") as typeof import("node:fs");
  const p = llmKeyPath();
  if (ciphertext === null) {
    try {
      if (fs.existsSync(p)) fs.unlinkSync(p);
    } catch {
      // best-effort
    }
    return;
  }
  fs.writeFileSync(
    p,
    JSON.stringify({ ciphertext, version: 1 }, null, 2),
    { mode: 0o600 },
  );
}

/** Decrypt and return the plaintext LLM key, or null if not set. Used by
 *  the engine bridge right before a summarize call. */
export function getLlmKeyPlaintext(): string | null {
  if (!safeStorage?.isEncryptionAvailable()) return null;
  const ct = readLlmKeyCiphertext();
  if (!ct) return null;
  try {
    return safeStorage.decryptString(Buffer.from(ct, "base64"));
  } catch {
    return null;
  }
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
  LLM_HAS_KEY: IPC_LLM_HAS_KEY,
  LLM_SET_KEY: IPC_LLM_SET_KEY,
  LLM_CLEAR_KEY: IPC_LLM_CLEAR_KEY,
  LLM_ENCRYPTION_AVAILABLE: IPC_LLM_ENCRYPTION_AVAILABLE,
  BACKUPS_LIST: IPC_BACKUPS_LIST,
  SHOW_MAIN_WINDOW: IPC_SHOW_MAIN_WINDOW,
  UPDATER_GET_PIN: IPC_UPDATER_GET_PIN,
  UPDATER_SET_PIN: IPC_UPDATER_SET_PIN,
  UPDATER_CLEAR_PIN: IPC_UPDATER_CLEAR_PIN,
} as const;
