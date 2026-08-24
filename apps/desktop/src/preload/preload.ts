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

// Vercel AI SDK — LLM operations via IPC
const IPC_AI_CHECK_HEALTH = "ai:checkHealth";
const IPC_AI_LIST_MODELS = "ai:listModels";
const IPC_AI_CHAT = "ai:chat";
const IPC_AI_SUMMARIZE = "ai:summarize";
const IPC_AI_CANCEL = "ai:cancel";
const IPC_AI_LIST_TEMPLATES = "ai:listTemplates";
const IPC_AI_STREAM = "ai:stream";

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

  // Vercel AI SDK — LLM operations
  /** Check if the configured LLM provider is reachable. */
  aiCheckHealth: () => Promise<{ available: boolean; status_code: number | null; hint: string }>;
  /** List available models from the provider's /models endpoint. */
  aiListModels: () => Promise<Array<{ id: string; name: string }>>;
  /** Stream a chat response about a transcript. Returns immediately;
   *  chunks arrive via onAiStream(). */
  aiChat: (args: {
    streamId: string;
    transcript: string;
    messages: Array<{ id: string; role: string; parts: unknown[] }>;
    trigger?: "submit-message" | "regenerate-message";
    messageId?: string;
  }) => Promise<{ ok?: boolean; error?: string }>;
  /** Stream a template-aware summary. Returns immediately;
   *  chunks arrive via onAiStream(). */
  aiSummarize: (args: {
    streamId: string;
    transcript: string;
    templateId: string;
    customTemplate?: unknown;
    notes?: string;
  }) => Promise<{ ok?: boolean; error?: string }>;
  /** Cancel an active stream. */
  aiCancel: (args: { streamId: string }) => Promise<{ cancelled: boolean }>;
  /** List built-in and custom templates. */
  aiListTemplates: () => Promise<unknown[]>;
  /** Subscribe to AI stream events (chat/summarize chunks).
   *  Returns an unsubscribe function. */
  onAiStream: (callback: (event: AiStreamEvent) => void) => () => void;
}

export type AiStreamEvent = {
  streamId: string;
  /** UIMessageChunk from the AI SDK (v7 contract). */
  chunk: {
    type: string;
    id?: string;
    delta?: string;
    errorText?: string;
    [key: string]: unknown;
  };
  /** Extra metadata for summarize streams. */
  kind?: "chat" | "summarize";
  format?: string;
  templateId?: string;
  durationMs?: number;
};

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
  // Vercel AI SDK — LLM operations
  aiCheckHealth: () => ipcRenderer.invoke(IPC_AI_CHECK_HEALTH),
  aiListModels: () => ipcRenderer.invoke(IPC_AI_LIST_MODELS),
  aiChat: (args) => ipcRenderer.invoke(IPC_AI_CHAT, {
    streamId: args.streamId,
    transcript: args.transcript,
    messages: args.messages,
    ...(args.trigger ? { trigger: args.trigger } : {}),
    ...(args.messageId ? { messageId: args.messageId } : {}),
  }),
  aiSummarize: (args) => ipcRenderer.invoke(IPC_AI_SUMMARIZE, args),
  aiCancel: (args) => ipcRenderer.invoke(IPC_AI_CANCEL, args),
  aiListTemplates: () => ipcRenderer.invoke(IPC_AI_LIST_TEMPLATES),
  onAiStream: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, data: AiStreamEvent) => {
      callback(data);
    };
    ipcRenderer.on(IPC_AI_STREAM, listener);
    return () => ipcRenderer.removeListener(IPC_AI_STREAM, listener);
  },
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
