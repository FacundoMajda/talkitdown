// Thin wrappers ONLY — one function per engine command, calling the preload
// bridge and correlating the reply by `id`. No product logic here.
import { ENGINE_COMMANDS } from "../../shared/protocol";
import type {
  EngineCommand,
  EngineCommandMessage,
  EngineSettings,
  LoopbackDevice,
  ModelInfo,
  SessionSummary,
  TranscriptLine,
} from "../../shared/protocol";

let nextId = 1;

function call<T>(cmd: EngineCommand, args?: object): Promise<T> {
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

/** Keys here must match EngineAPI.start_transcription/start_dictation's
 * Python parameter names exactly (model_dir, not modelDir) -- args are
 * splatted as **kwargs on the other side, there is no name-translation
 * layer, and a mismatch here previously would have raised a TypeError
 * the moment anyone actually passed model_dir (nothing did yet). */
interface StartCaptureArgs {
  device?: number;
  mic?: boolean;
  model_dir?: string;
  /** Continue an existing session (see EngineAPI.start_transcription's
   * docstring) instead of starting a brand-new one. */
  resume_session_id?: string;
}

export function startTranscription(args?: StartCaptureArgs): Promise<boolean> {
  return call(ENGINE_COMMANDS.START_TRANSCRIPTION, args);
}

export function stopTranscription(): Promise<void> {
  return call(ENGINE_COMMANDS.STOP_TRANSCRIPTION);
}

export function startDictation(args?: StartCaptureArgs): Promise<boolean> {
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

export function deleteSession(sessionId: string): Promise<void> {
  return call(ENGINE_COMMANDS.DELETE_SESSION, { session_id: sessionId });
}

export function renameSession(sessionId: string, title: string): Promise<void> {
  return call(ENGINE_COMMANDS.RENAME_SESSION, { session_id: sessionId, title });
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

export function listDevices(): Promise<LoopbackDevice[]> {
  return call(ENGINE_COMMANDS.LIST_DEVICES);
}
