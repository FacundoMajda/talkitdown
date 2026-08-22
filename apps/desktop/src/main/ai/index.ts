/**
 * AI module — wires Vercel AI SDK into Electron's IPC layer.
 *
 * This is the single entry point for all LLM operations in the main process.
 * It registers IPC handlers that the renderer calls via the preload bridge,
 * and streams responses back via `ai:stream` events as UIMessageChunk objects.
 *
 * ARCHITECTURE (v0.5.4):
 *   Renderer → IPC → Main process → streamText → toUIMessageStream → IPC → Renderer
 *   The renderer's ChatTransport creates a ReadableStream<UIMessageChunk>
 *   from these IPC events, feeding useChat which manages UIMessage[] state.
 *
 * Replaces: engine commands SUMMARIZE, SUMMARIZE_STRUCTURED, SUMMARIZE_STREAM,
 * CHAT_STREAM, CHECK_LLM_HEALTH, CHECK_LLM_PROVIDER, LIST_LLM_MODELS.
 */
import { ipcMain, type BrowserWindow } from "electron";
import type { UIMessage } from "ai";
import { getLlmKeyPlaintext } from "../ipc";
import { createModel, checkHealth, listModels, type ProviderSettings } from "./providers";
import { streamChat } from "./chat";
import { streamSummarize, BUILT_IN_TEMPLATES, type LlmTemplate } from "./summarize";

// ---------------------------------------------------------------------------
// IPC channel names (renderer → main)
// ---------------------------------------------------------------------------
const IPC_AI_CHECK_HEALTH = "ai:checkHealth";
const IPC_AI_LIST_MODELS = "ai:listModels";
const IPC_AI_CHAT = "ai:chat";
const IPC_AI_SUMMARIZE = "ai:summarize";
const IPC_AI_CANCEL = "ai:cancel";
const IPC_AI_LIST_TEMPLATES = "ai:listTemplates";

// Track active streams for cancellation
const activeStreams = new Map<string, AbortController>();

// ---------------------------------------------------------------------------
// Settings resolver — reads current LLM settings from the engine's
// settings.json. The main process doesn't own settings; the Python engine
// does. But for LLM operations we need the provider/model/baseUrl, and
// those live in settings.json which we can read directly.
// ---------------------------------------------------------------------------
import { app } from "electron";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

interface EngineSettings {
  llm_provider?: string;
  llm_model?: string;
  llm_base_url?: string;
  llm_timeout?: number;
}

function readSettings(): EngineSettings {
  try {
    const settingsPath = path.join(app.getPath("userData"), "settings.json");
    if (!existsSync(settingsPath)) return {};
    return JSON.parse(readFileSync(settingsPath, "utf-8"));
  } catch {
    return {};
  }
}

function getProviderSettings(): ProviderSettings {
  const settings = readSettings();
  const apiKey = getLlmKeyPlaintext() ?? "";
  return {
    provider: settings.llm_provider || "openai",
    model: settings.llm_model || "gpt-4o-mini",
    baseUrl: settings.llm_base_url || undefined,
    apiKey,
    timeout: settings.llm_timeout || undefined,
  };
}

// ---------------------------------------------------------------------------
// IPC handlers
// ---------------------------------------------------------------------------

/**
 * Register all AI IPC handlers. Call once from main.ts after window creation.
 *
 * @param getWindow - function that returns the current main BrowserWindow
 *   (we need a live reference because the window can be recreated)
 */
export function registerAiHandlers(getWindow: () => BrowserWindow | null): void {
  // Health check — fast probe, no streaming
  ipcMain.handle(IPC_AI_CHECK_HEALTH, async () => {
    const settings = getProviderSettings();
    if (!settings.apiKey) {
      return { available: false, status_code: null, hint: "No API key configured" };
    }
    return checkHealth(settings);
  });

  // List models from provider's /models endpoint
  ipcMain.handle(IPC_AI_LIST_MODELS, async () => {
    const settings = getProviderSettings();
    if (!settings.apiKey) return [];
    return listModels(settings);
  });

  // List built-in + custom templates
  ipcMain.handle(IPC_AI_LIST_TEMPLATES, async () => {
    const settings = readSettings();
    const customTemplates = (settings as Record<string, unknown>).llm_templates;
    const custom = Array.isArray(customTemplates)
      ? (customTemplates as LlmTemplate[])
      : [];
    return [...BUILT_IN_TEMPLATES, ...custom];
  });

  // Chat — streams UIMessageChunk via ai:stream events
  ipcMain.handle(
    IPC_AI_CHAT,
    async (
      _event,
      args: {
        streamId: string;
        transcript: string;
        messages: UIMessage[];
        trigger?: "submit-message" | "regenerate-message";
        messageId?: string;
      },
    ) => {
      const win = getWindow();
      if (!win) return { error: "No window" };

      const settings = getProviderSettings();
      if (!settings.apiKey) return { error: "No API key configured" };

      const controller = new AbortController();
      activeStreams.set(args.streamId, controller);

      try {
        const model = createModel(settings);
        const result = await streamChat(
          { streamId: args.streamId, transcript: args.transcript, messages: args.messages, model },
          win,
        );
        return { ok: true, ...result };
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        if (!win.isDestroyed()) {
          // Send error as a UIMessageChunk (v7 contract)
          win.webContents.send("ai:stream", {
            streamId: args.streamId,
            chunk: { type: "error", errorText: message },
          });
        }
        return { error: message };
      } finally {
        activeStreams.delete(args.streamId);
      }
    },
  );

  // Summarize — streams UIMessageChunk via ai:stream events
  ipcMain.handle(
    IPC_AI_SUMMARIZE,
    async (
      _event,
      args: {
        streamId: string;
        transcript: string;
        templateId: string;
        customTemplate?: LlmTemplate | null;
        notes?: string;
      },
    ) => {
      const win = getWindow();
      if (!win) return { error: "No window" };

      const settings = getProviderSettings();
      if (!settings.apiKey) return { error: "No API key configured" };

      const controller = new AbortController();
      activeStreams.set(args.streamId, controller);

      try {
        const model = createModel(settings);
        const result = await streamSummarize(
          { ...args, model },
          win,
        );
        return { ok: true, ...result };
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        if (!win.isDestroyed()) {
          // Send error as a UIMessageChunk (v7 contract)
          win.webContents.send("ai:stream", {
            streamId: args.streamId,
            chunk: { type: "error", errorText: message },
            kind: "summarize",
          });
        }
        return { error: message };
      } finally {
        activeStreams.delete(args.streamId);
      }
    },
  );

  // Cancel an active stream
  ipcMain.handle(IPC_AI_CANCEL, async (_event, args: { streamId: string }) => {
    const controller = activeStreams.get(args.streamId);
    if (controller) {
      controller.abort();
      activeStreams.delete(args.streamId);
      return { cancelled: true };
    }
    return { cancelled: false, hint: "Stream not found" };
  });
}

/** Channel names exported for the preload bridge. */
export const AI_CHANNELS = {
  CHECK_HEALTH: IPC_AI_CHECK_HEALTH,
  LIST_MODELS: IPC_AI_LIST_MODELS,
  CHAT: IPC_AI_CHAT,
  SUMMARIZE: IPC_AI_SUMMARIZE,
  CANCEL: IPC_AI_CANCEL,
  LIST_TEMPLATES: IPC_AI_LIST_TEMPLATES,
  STREAM: "ai:stream",
} as const;
