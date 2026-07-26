// Thin wrappers ONLY — one function per engine command, calling the preload
// bridge and correlating the reply by `id`. No product logic here.
import { ENGINE_COMMANDS } from "../../shared/protocol";
import type {
  EngineCommand,
  EngineCommandMessage,
  EngineSettings,
  ModelInfo,
  SessionSummary,
  TranscriptLine,
} from "../../shared/protocol";

let nextId = 1;

function call<T>(cmd: EngineCommand, args?: Record<string, unknown>): Promise<T> {
  const id = nextId++;
  const message: EngineCommandMessage =
    args !== undefined ? { cmd, args, id } : { cmd, id };

  return new Promise((resolve, reject) => {
    const unsubscribe = window.talkitdown.onMessage((reply) => {
      if (!("id" in reply) || reply.id !== id) return;
      unsubscribe();
      if (reply.error) {
        reject(new Error(reply.error));
      } else {
        resolve(reply.result as T);
      }
    });
    window.talkitdown.send(message);
  });
}

export function startTranscription(args?: {
  device?: string;
  mic?: boolean;
  modelDir?: string;
}): Promise<boolean> {
  return call(ENGINE_COMMANDS.START_TRANSCRIPTION, args);
}

export function stopTranscription(): Promise<void> {
  return call(ENGINE_COMMANDS.STOP_TRANSCRIPTION);
}

export function startDictation(args?: {
  device?: string;
  mic?: boolean;
  modelDir?: string;
}): Promise<boolean> {
  return call(ENGINE_COMMANDS.START_DICTATION, args);
}

export function stopDictation(): Promise<void> {
  return call(ENGINE_COMMANDS.STOP_DICTATION);
}

export function search(query: string, limit = 50): Promise<SessionSummary[]> {
  return call(ENGINE_COMMANDS.SEARCH, { query, limit });
}

export function getTranscript(sessionId: string): Promise<TranscriptLine[]> {
  return call(ENGINE_COMMANDS.GET_TRANSCRIPT, { session_id: sessionId });
}

export function exportSession(sessionId: string): Promise<string> {
  return call(ENGINE_COMMANDS.EXPORT_SESSION, { session_id: sessionId });
}

export function summarize(transcript: string, notes = ""): Promise<string> {
  return call(ENGINE_COMMANDS.SUMMARIZE, { transcript, notes });
}

export function getSettings(): Promise<EngineSettings> {
  return call(ENGINE_COMMANDS.GET_SETTINGS);
}

export function setSettings(settings: Partial<EngineSettings>): Promise<EngineSettings> {
  return call(ENGINE_COMMANDS.SET_SETTINGS, settings);
}

export function listModels(): Promise<ModelInfo[]> {
  return call(ENGINE_COMMANDS.LIST_MODELS);
}

export function downloadModel(name?: string): Promise<void> {
  return call(ENGINE_COMMANDS.DOWNLOAD_MODEL, name !== undefined ? { name } : undefined);
}

/**
 * GAP: EngineAPI has no "list audio devices" command wired into the stdio
 * protocol today — only engine/audio/capture.py:list_loopback_devices()
 * exists internally. Returns an empty list rather than inventing a fake
 * backend; swap this body for a real `call(ENGINE_COMMANDS.LIST_DEVICES)`
 * once that command exists on the engine side.
 */
export function listDevices(): Promise<string[]> {
  return Promise.resolve([]);
}
