import { create } from "zustand";
import type {
  EngineSettings,
  LoopbackDevice,
  ModelInfo,
  SessionSummary,
  TranscriptSegment,
} from "../../shared/protocol";

export type EngineStatus = "Idle" | "Listening" | "Recording" | "Processing" | "Error";

interface EngineState {
  status: EngineStatus;
  transcript: TranscriptSegment[];
  partialTranscript: TranscriptSegment | null;
  history: SessionSummary[];
  settings: EngineSettings | null;
  devices: LoopbackDevice[];
  /** null = auto-detect (the engine's own default when no `device` is passed). */
  selectedDeviceIndex: number | null;
  models: ModelInfo[];
  errorMessage: string | null;

  setStatus: (status: EngineStatus) => void;
  appendFinal: (segment: TranscriptSegment) => void;
  setPartial: (segment: TranscriptSegment | null) => void;
  setHistory: (history: SessionSummary[]) => void;
  setSettings: (settings: EngineSettings) => void;
  setDevices: (devices: LoopbackDevice[]) => void;
  setSelectedDeviceIndex: (index: number | null) => void;
  setModels: (models: ModelInfo[]) => void;
  setError: (message: string) => void;
  clearError: () => void;
}

export const useEngineStore = create<EngineState>((set) => ({
  status: "Idle",
  transcript: [],
  partialTranscript: null,
  history: [],
  settings: null,
  devices: [],
  selectedDeviceIndex: null,
  models: [],
  errorMessage: null,

  setStatus: (status) => set({ status }),
  appendFinal: (segment) =>
    set((state) => ({ transcript: [...state.transcript, segment], partialTranscript: null })),
  setPartial: (segment) => set({ partialTranscript: segment }),
  setHistory: (history) => set({ history }),
  setSettings: (settings) => set({ settings }),
  setDevices: (devices) => set({ devices }),
  setSelectedDeviceIndex: (index) => set({ selectedDeviceIndex: index }),
  setModels: (models) => set({ models }),
  setError: (message) => set({ status: "Error", errorMessage: message }),
  clearError: () => set({ errorMessage: null }),
}));
