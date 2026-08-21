/**
 * Hand-written mirror of the engine <-> client wire contract.
 *
 * Source of truth: `shared/protocol/README.md` and `engine/events/event_types.py`.
 * Keep this file in sync by convention when the engine protocol changes —
 * it is intentionally NOT code-generated (see the README's own rationale).
 */

/** `cmd` values accepted by `engine/main.py`'s `build_commands()`. */
export const ENGINE_COMMANDS = {
  START_TRANSCRIPTION: "start_transcription",
  STOP_TRANSCRIPTION: "stop_transcription",
  SEARCH: "search",
  SUMMARIZE: "summarize",
  CHECK_LLM_PROVIDER: "check_llm_provider",
  GET_SETTINGS: "get_settings",
  SET_SETTINGS: "set_settings",
  LIST_DEVICES: "list_devices",
  LIST_INPUT_DEVICES: "list_input_devices",
  LIST_MODELS: "list_models",
  DOWNLOAD_MODEL: "download_model",
  START_DICTATION: "start_dictation",
  STOP_DICTATION: "stop_dictation",
  TRANSCRIBE_FILE: "transcribe_file",
  GET_TRANSCRIPT: "get_transcript",
  EXPORT_SESSION: "export_session",
  EXPORT_SESSION_SRT: "export_session_srt",
  DELETE_SESSION: "delete_session",
  RENAME_SESSION: "rename_session",
  // 0.5.4: structured summarization, template list, BYOK push, real health probe.
  SUMMARIZE_STRUCTURED: "summarize_structured",
  SUMMARIZE_STREAM: "summarize_stream",
  CANCEL_SUMMARIZE: "cancel_summarize",
  CHAT_STREAM: "chat_stream",
  LIST_TEMPLATES: "list_templates",
  LIST_LLM_MODELS: "list_llm_models",
  SET_LLM_API_KEY: "set_llm_api_key",
  CHECK_LLM_HEALTH: "check_llm_health",
} as const;

export type EngineCommand = (typeof ENGINE_COMMANDS)[keyof typeof ENGINE_COMMANDS];

/** `event` values published on `engine/events/bus.py`, exact strings from `event_types.py`. */
export const ENGINE_EVENTS = {
  AUDIO_STARTED: "AudioStarted",
  PARTIAL_TRANSCRIPT: "PartialTranscript",
  FINAL_TRANSCRIPT: "FinalTranscript",
  RECORDING_STOPPED: "RecordingStopped",
  DICTATION_TOGGLE: "DictationToggle",
  ERROR: "Error",
  MODEL_DOWNLOADING: "ModelDownloading",
  MODEL_DOWNLOADED: "ModelDownloaded",
  SETTINGS_CHANGED: "SettingsChanged",
  TITLE_UPDATED: "TitleUpdated",
  BACKEND_REPORTED: "BackendReported",
  SUMMARIZE_STREAM: "SummarizeStream",
} as const;

export type EngineEventName = (typeof ENGINE_EVENTS)[keyof typeof ENGINE_EVENTS];

/** One stdin line sent to the engine: `{"cmd", "args"?, "id"?}`.
 * `args` is `object` rather than `Record<string, unknown>` so the specific,
 * named argument interfaces below (StartCaptureArgs, etc.) are directly
 * assignable without needing their own index signature. */
export interface EngineCommandMessage {
  cmd: EngineCommand;
  args?: object;
  id?: string | number;
}

/** One stdout line from the engine: either an event or a command reply. */
export interface EngineEventMessage {
  event: EngineEventName;
  data: Record<string, unknown>;
}

export interface EngineReplyMessage {
  id: string | number;
  result?: unknown;
  error?: string;
}

export type EngineOutboundMessage = EngineEventMessage | EngineReplyMessage;

export function isEngineEventMessage(msg: EngineOutboundMessage): msg is EngineEventMessage {
  return "event" in msg;
}

/** Which audio source produced a transcript segment/line -- "system" (what
 * plays through your speakers) vs "microphone" (your own voice). null on
 * legacy rows written before this distinction existed. Matches
 * engine/transcription/pipeline.py's per-source chains exactly: never
 * blended, so a Transcribe+Mic session can always tell you and the other
 * side apart, no speaker diarization involved. */
export type TranscriptSource = "system" | "microphone" | null;

/** `PartialTranscript`/`FinalTranscript` event `data` shape. */
export interface TranscriptSegment {
  text: string;
  start: number;
  end: number;
  level: number;
  source: TranscriptSource;
}

/** `engine/storage/sqlite.py`'s `SessionRow` dataclass -- one `sessions` table
 * row, nested under `SessionSummary.row` by `to_jsonable()` (dataclasses.asdict
 * does NOT flatten). `started_at`/`ended_at` are epoch seconds (time.time()). */
export interface SessionRow {
  id: string;
  started_at: number;
  ended_at: number | null;
  model: string | null;
  device: string | null;
  word_count: number;
  duration_sec: number;
  title: string | null;
  md_path: string | null;
  notes: string | null;
  enhanced: string | null;
  elapsed_sec: number;
  capture_active: boolean;
  is_auto_title: boolean;
}

/** `search()`/`list_sessions()`'s per-session return shape, as serialized by
 * `to_jsonable()` (dataclasses.asdict on SessionSummary -- nested, not flat:
 * the session id/title/timestamps live under `.row`, never at the top level). */
export interface SessionSummary {
  row: SessionRow;
  preview: string;
  line_count: number;
}

/** "auto": try typing directly, fall back to clipboard if Windows blocks it
 * (e.g. UIPI + an elevated window). "clipboard_only": skip the typing
 * attempt entirely and always copy -- for anyone who dictates into
 * elevated windows/terminals often enough that the auto attempt is pure
 * wasted latency every time. */
export type DictationPasteMode = "auto" | "clipboard_only";

/** "toggle" (default): the global hotkey (see ToggleHotkeyCombo) starts/stops.
 * "push_to_talk": hold Right Ctrl to record, release to stop -- the toggle
 * hotkey still works in either mode, this only adds a second way to
 * start/stop. */
export type DictationActivationMode = "toggle" | "push_to_talk";

/** "dictate": mic input, typed at the cursor. "transcribe": system/speaker
 * audio (meetings, videos, calls), saved as a transcript, never injected.
 * Also the shape of the active_mode setting -- the single source of truth
 * for what the global toggle hotkey and push-to-talk hold currently start,
 * kept in sync with the main window's own Dictate/Transcribe toggle and the
 * overlay's click-to-switch. */
export type DictationMode = "dictate" | "transcribe";

/** "auto" (default, resolves to "es" -- see engine/settings/config.py's
 * resolve_effective_language): parakeet-tdt-0.6b-v3 is a multilingual model
 * with no language-conditioning input, so this can't literally steer what
 * the model transcribes -- what it DOES control is which convention
 * engine/transcription/number_normalizer.py applies to the transcript
 * afterward (Spanish digit grouping vs. left untouched for "en"). */
export type TranscriptionLanguage = "auto" | "es" | "en";

/** A recorded global hotkey combo: "mod+mod+...+key", lowercase,
 * `+`-joined, e.g. "ctrl+shift+space" or "alt+f9" -- see
 * engine/dictation/shortcuts.py's parse_hotkey() for the matching parser
 * and SettingsSheet.tsx's HotkeyRecorder for how it's captured. */
export type ToggleHotkeyCombo = string;

/** The single physical key push-to-talk holds -- not a modifier+key combo
 * like ToggleHotkeyCombo, since PTT's whole point is holding a modifier
 * itself. Matches engine/settings/config.py's _PUSH_TO_TALK_KEYS exactly. */
export type PushToTalkKey = "rctrl" | "lctrl" | "ralt" | "lalt" | "rshift" | "lshift" | "capslock";

/** A summarization template — built-in or user-defined. Matches the engine's
 *  `CustomTemplate` / `BuiltinTemplate` shape. */
export interface LlmTemplate {
  id: string;
  label: string;
  description?: string;
  output_format: "markdown" | "json";
  system_prompt: string;
  user_instructions?: string;
  max_output_tokens?: number;
  built_in?: boolean;
}

/** `get_settings()`/`set_settings()` shape. */
export interface EngineSettings {
  llm_provider: string;
  llm_model: string;
  llm_base_url: string;
  llm_api_key: string;
  llm_timeout: number;
  /** User-defined (or built-in) summarization templates. Each has an id,
   * label, system_prompt, output_format, etc. Empty = default built-in set. */
  llm_templates: LlmTemplate[];
  /** Whether the engine auto-suggests a title after finishing a recording.
   * Defaults to true; the renderer exposes it as a toggle. */
  llm_suggest_titles: boolean;
  /** Whether to stream LLM responses token-by-token (true) or wait for the
   * full response before showing it (false/batch). Defaults to true. */
  llm_stream: boolean;
  obsidian_enabled: boolean;
  obsidian_vault_path: string;
  obsidian_output_folder: string;
  dictation_paste_mode: DictationPasteMode;
  dictation_audio_feedback: boolean;
  dictation_activation_mode: DictationActivationMode;
  active_mode: DictationMode;
  toggle_hotkey: ToggleHotkeyCombo;
  push_to_talk_key: PushToTalkKey;
  /** RMS energy threshold (0.0001-0.05) below which audio counts as silence
   * for VAD gating -- lower picks up quieter speech, higher ignores more
   * background noise. */
  vad_energy_threshold: number;
  /** WASAPI loopback device index for Transcribe's system-audio capture, or
   * null for auto-detect. Never used by Dictate (always mic-only). */
  transcribe_device_index: number | null;
  /** The preferred microphone device index, or null for whatever Windows'
   * own default recording device currently is. Used by Dictate always, and
   * by Transcribe when transcribe_include_microphone is on -- one setting
   * for "which mic", not a separate one per feature that happens to use it. */
  mic_device_index: number | null;
  /** The real default for whether Transcribe also opens a mic stream --
   * off unless the user explicitly turns it on, globally here or per
   * session via the Transcribe screen's own toggle (see DictationSurface). */
  transcribe_include_microphone: boolean;
  /** See TranscriptionLanguage -- read fresh at the start of every
   * recording (no engine restart needed), same as every other setting here. */
  language: TranscriptionLanguage;
}

/** `list_devices()` entry shape — pass `index` as `device` to start_transcription/start_dictation. */
export interface LoopbackDevice {
  index: number;
  name: string;
  channels: number;
  sample_rate: number;
}

/** `list_input_devices()` entry shape — same fields as LoopbackDevice, pass
 * `index` as `mic_device` to start_dictation/start_transcription. A
 * distinct name, not a distinct shape, since these are two different device
 * lists (microphones vs. WASAPI loopback endpoints), not two encodings of
 * the same concept. */
export type InputDevice = LoopbackDevice;

/** `list_models()` entry shape. */
export interface ModelInfo {
  name: string;
  provider: string;
  cached: boolean;
}

/** `get_transcript()`'s per-line shape. */
export interface TranscriptLine {
  id: number;
  start_sec: number | null;
  end_sec: number | null;
  text: string;
  type: string;
  source: TranscriptSource;
}

/** `check_llm_provider()`'s reply shape -- a fast reachability probe (raw
 * TCP connect, not a real request), meant to run before summarize() so the
 * UI can warn immediately instead of waiting through summarize()'s own
 * full retry budget. */
export interface LlmProviderStatus {
  available: boolean;
  provider: string;
  /** Whether the endpoint accepted a connection (TCP or HTTP). */
  reachable?: boolean;
  /** HTTP status code if a probe was attempted. */
  status_code?: number;
  /** Human-readable hint (e.g. "API key rejected", "rate limited"). */
  hint?: string;
  /** The model that was tested, if any. */
  model_tested?: string;
}

/** Filesystem locations the main process knows about — surfaced in Settings'
 * Storage section so the user can jump straight to any of them in Explorer
 * without the renderer having to resolve platform paths itself. */
export interface StoragePaths {
  appDataDir: string;
  sessionsDir: string;
  modelsDir: string;
  configFile: string;
  logsDir: string;
}
