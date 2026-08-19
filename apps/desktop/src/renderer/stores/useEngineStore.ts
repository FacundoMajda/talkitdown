import { create } from "zustand";
import type {
  DictationMode,
  EngineSettings,
  InputDevice,
  LoopbackDevice,
  ModelInfo,
  SessionSummary,
  TranscriptSegment,
} from "../../shared/protocol";

export type { DictationMode };
export type EngineStatus = "Idle" | "Listening" | "Recording" | "Processing" | "Error";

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
  /** Dictate's microphone list -- a separate device list from `devices`
   * (loopback/system-audio endpoints), not two views of the same list. */
  inputDevices: InputDevice[];
  /** null = whatever Windows' own default recording device currently is. */
  selectedMicDeviceIndex: number | null;
  /** Session-scoped override of transcribe_include_microphone -- seeded
   * from that setting on startup (see App.tsx), changed via the small
   * toggle in Transcribe's own screen. Deliberately NOT auto-persisted:
   * turning the mic on for one meeting shouldn't silently become the new
   * global default for every Transcribe session after it. */
  transcribeIncludeMic: boolean;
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
  /** Replaces the entire live transcript (and clears the partial) -- used on
   * AUDIO_STARTED so a fresh recording starts empty instead of stacking onto
   * the previous one, and a resumed session shows its already-persisted lines. */
  setTranscript: (segments: TranscriptSegment[]) => void;
  setHistory: (history: SessionSummary[]) => void;
  setSettings: (settings: EngineSettings) => void;
  setDevices: (devices: LoopbackDevice[]) => void;
  setSelectedDeviceIndex: (index: number | null) => void;
  setInputDevices: (devices: InputDevice[]) => void;
  setSelectedMicDeviceIndex: (index: number | null) => void;
  setTranscribeIncludeMic: (include: boolean) => void;
  setModels: (models: ModelInfo[]) => void;
  setError: (message: string, sessionId?: string | null) => void;
  clearError: () => void;
  setModelDownloading: (downloading: boolean) => void;
}

export const useEngineStore = create<EngineState>((set) => ({
  status: "Idle",
  mode: "transcribe",
  transcript: [],
  partialTranscript: null,
  history: [],
  currentSessionId: null,
  currentSessionTitle: null,
  lastStoppedSessionId: null,
  settings: null,
  devices: [],
  selectedDeviceIndex: null,
  inputDevices: [],
  selectedMicDeviceIndex: null,
  transcribeIncludeMic: false,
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
  setTranscript: (segments) => set({ transcript: segments, partialTranscript: null }),
  setHistory: (history) => set({ history }),
  setSettings: (settings) => set({ settings }),
  setDevices: (devices) => set({ devices }),
  setSelectedDeviceIndex: (index) => set({ selectedDeviceIndex: index }),
  setInputDevices: (devices) => set({ inputDevices: devices }),
  setSelectedMicDeviceIndex: (index) => set({ selectedMicDeviceIndex: index }),
  setTranscribeIncludeMic: (include) => set({ transcribeIncludeMic: include }),
  setModels: (models) => set({ models }),
  setError: (message, sessionId = null) => set({ status: "Error", errorMessage: message, errorSessionId: sessionId }),
  clearError: () => set({ errorMessage: null, errorSessionId: null }),
  setModelDownloading: (downloading) => set({ modelDownloading: downloading }),
}));
