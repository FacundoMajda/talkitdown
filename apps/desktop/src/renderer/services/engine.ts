// Thin wrappers ONLY — one function per engine command, calling the preload
// bridge and correlating the reply by `id`. No product logic here.
import { ENGINE_COMMANDS } from "../../shared/protocol";
import type {
  EngineCommand,
  EngineCommandMessage,
  EngineSettings,
  InputDevice,
  LlmProviderStatus,
  LoopbackDevice,
  ModelInfo,
  SessionSummary,
  StoragePaths,
  TranscriptLine,
} from "../../shared/protocol";

function call<T>(cmd: EngineCommand, args?: object): Promise<T> {
  // crypto.randomUUID(), not a per-module counter -- main window and the
  // overlay are separate renderer processes, EACH with their own instance
  // of this module (Vite builds them as distinct bundles), so two counters
  // both starting at 1 collide constantly. main.ts broadcasts every engine
  // reply to every window, so a same-numbered id from the OTHER window
  // resolves this window's promise with the wrong payload -- e.g. history
  // getting set to a settings object, or a boolean, instead of an array.
  // A real ~5s-long silent-corruption bug found this way: no code path
  // ever threw *here*, only much later when something finally iterated the
  // wrong-shaped value.
  const id = crypto.randomUUID();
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
  mic_device?: number;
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

export function exportSessionSrt(sessionId: string): Promise<string> {
  return call(ENGINE_COMMANDS.EXPORT_SESSION_SRT, { session_id: sessionId });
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

export function checkLlmProvider(): Promise<LlmProviderStatus> {
  return call(ENGINE_COMMANDS.CHECK_LLM_PROVIDER);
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

export function listInputDevices(): Promise<InputDevice[]> {
  return call(ENGINE_COMMANDS.LIST_INPUT_DEVICES);
}

/** Storage locations (app data, sessions, models, config, logs) computed by
 * the main process. Goes straight through the preload bridge -- not an
 * engine command, so no `id` correlation needed. */
export function getPaths(): Promise<StoragePaths> {
  return window.talkitdown.getPaths();
}

/** Reveals a path in Explorer (folders open in-place, files reveal in
 * their parent folder via shell.openPath). */
export function openFolder(folderPath: string): Promise<string> {
  return window.talkitdown.openFolder(folderPath);
}

/** Selects a file in its parent folder (Explorer highlight) -- what every
 * "Exported" / "Subtitles exported" toast should offer as its action so the
 * user can land on the just-written file with one click. */
export function revealInFolder(filePath: string): Promise<string> {
  return window.talkitdown.revealInFolder(filePath);
}
