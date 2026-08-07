import { create } from "zustand";
import type {
  EngineSettings,
  LoopbackDevice,
  ModelInfo,
  SessionSummary,
  TranscriptSegment,
} from "../../shared/protocol";

export type EngineStatus = "Idle" | "Listening" | "Recording" | "Processing" | "Error";
export type DictationMode = "dictate" | "transcribe";

interface EngineState {
  status: EngineStatus;
  /** "dictate": mic input, typed at the cursor. "transcribe": system/speaker
   * audio (meetings, videos, calls), saved as a transcript, never injected. */
  mode: DictationMode;
  transcript: TranscriptSegment[];
  partialTranscript: TranscriptSegment | null;
  history: SessionSummary[];
  /** The session backing the current live recording, if any -- carried in
   * on the AudioStarted event. Lets the active view offer a quick rename
   * for the *live* session, not just past ones opened from history. */
  currentSessionId: string | null;
  /** Live-editable title for the recording session. null = auto-title
   * (the engine assigns one based on first transcript line via LLM). */
  currentSessionTitle: string | null;
  /** The just-stopped session's id, offered back as "Resume last session"
   * until a new (non-resume) recording starts or the mode is switched away
   * from it -- set from RecordingStopped's own session_id. */
  lastStoppedSessionId: string | null;
  settings: EngineSettings | null;
  devices: LoopbackDevice[];
  /** null = auto-detect (the engine's own default when no `device` is passed). */
  selectedDeviceIndex: number | null;
  models: ModelInfo[];
  errorMessage: string | null;
  /** The session_id an Error event was reported against, if any -- shown
   * alongside the message so a failure can be found in engine.log (see
   * engine/logging_config.py's log_file_path()) instead of only existing
   * as a string in the UI. */
  errorSessionId: string | null;
  /** True between ModelDownloading and ModelDownloaded -- the first-run
   * ~670MB model fetch, which otherwise looks like a frozen "Starting..."
   * with no explanation. */
  modelDownloading: boolean;

  setStatus: (status: EngineStatus) => void;
  setMode: (mode: DictationMode) => void;
  setCurrentSessionId: (id: string | null) => void;
  setCurrentSessionTitle: (title: string | null) => void;
  setLastStoppedSessionId: (id: string | null) => void;
  appendFinal: (segment: TranscriptSegment) => void;
  setPartial: (segment: TranscriptSegment | null) => void;
  setHistory: (history: SessionSummary[]) => void;
  setSettings: (settings: EngineSettings) => void;
  setDevices: (devices: LoopbackDevice[]) => void;
  setSelectedDeviceIndex: (index: number | null) => void;
  setModels: (models: ModelInfo[]) => void;
  setError: (message: string, sessionId?: string | null) => void;
  clearError: () => void;
  setModelDownloading: (downloading: boolean) => void;
}

export const useEngineStore = create<EngineState>((set) => ({
  status: "Idle",
  mode: "dictate",
  transcript: [],
  partialTranscript: null,
  history: [],
  currentSessionId: null,
  currentSessionTitle: null,
  lastStoppedSessionId: null,
  settings: null,
  devices: [],
  selectedDeviceIndex: null,
  models: [],
  errorMessage: null,
  errorSessionId: null,
  modelDownloading: false,

  setStatus: (status) => set({ status }),
  setMode: (mode) => set({ mode }),
  setCurrentSessionId: (id) => set({ currentSessionId: id, currentSessionTitle: null }),
  setCurrentSessionTitle: (title) => set({ currentSessionTitle: title }),
  setLastStoppedSessionId: (id) => set({ lastStoppedSessionId: id }),
  appendFinal: (segment) =>
    set((state) => ({ transcript: [...state.transcript, segment], partialTranscript: null })),
  setPartial: (segment) => set({ partialTranscript: segment }),
  setHistory: (history) => set({ history }),
  setSettings: (settings) => set({ settings }),
  setDevices: (devices) => set({ devices }),
  setSelectedDeviceIndex: (index) => set({ selectedDeviceIndex: index }),
  setModels: (models) => set({ models }),
  setError: (message, sessionId = null) => set({ status: "Error", errorMessage: message, errorSessionId: sessionId }),
  clearError: () => set({ errorMessage: null, errorSessionId: null }),
  setModelDownloading: (downloading) => set({ modelDownloading: downloading }),
}));
