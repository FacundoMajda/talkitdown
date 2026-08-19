// Subscribes once to the raw preload bridge and derives store state from the
// real engine events (see shared/protocol.README.md's event table). Command
// replies (the `id`-keyed messages) are ignored here — services/engine.ts's
// callers correlate those directly.
import { useEffect } from "react";
import { playRecordingStartedCue, playRecordingStoppedCue } from "@/lib/audioFeedback";
import { refreshHistory } from "@/lib/history";
import { ENGINE_EVENTS, isEngineEventMessage } from "../../shared/protocol";
import type { EngineEventMessage, EngineSettings, TranscriptSegment } from "../../shared/protocol";
import { useEngineStore } from "../stores/useEngineStore";
import * as engineService from "@/services/engine";
import { createLogger } from "../../shared/logger";

const log = createLogger("useEngineEvents");

/** The subset of store actions applyEngineEvent needs -- kept as a plain
 * interface (rather than depending on useEngineStore directly) so the event
 * -> state derivation logic is testable without a real Zustand store. */
export interface EngineEventActions {
  setStatus: (status: "Idle" | "Listening" | "Recording" | "Processing" | "Error") => void;
  setPartial: (segment: TranscriptSegment | null) => void;
  appendFinal: (segment: TranscriptSegment) => void;
  setError: (message: string, sessionId?: string | null) => void;
  setCurrentSessionId: (id: string | null) => void;
  setLastStoppedSessionId: (id: string | null) => void;
  setModelDownloading: (downloading: boolean) => void;
  setSettings: (settings: EngineSettings) => void;
  setMode: (mode: EngineSettings["active_mode"]) => void;
  /** B5 fix: the just-stopped session is persisted on the engine side and
   * doesn't appear in the renderer's session list until something fetches.
   * HistorySheet refetches when the user opens the Sheet, but Home's
   * recent teaser (DictationSurface) does too, and the user expected the
   * new row to land without opening History first. */
  refreshHistory: () => Promise<void>;
  /** Replaces the live transcript with the session's persisted lines -- fired
   * on AUDIO_STARTED so a fresh recording starts empty (getTranscript returns
   * nothing yet) while a resumed session shows what was already there. The
   * engine never re-emits existing lines on resume, so this is the only way
   * the UI recovers them. Kept as a wiring action (not a raw store setter) so
   * applyEngineEvent stays free of engine I/O. */
  loadSessionTranscript: (sessionId: string) => Promise<void>;
  /** Always invoked on AUDIO_STARTED/RECORDING_STOPPED -- whether a cue
   * actually plays (the dictation_audio_feedback setting) is decided inside
   * the real implementation, not here, so this stays a pure event->action
   * mapping testable without touching real audio. */
  onRecordingStarted: () => void;
  onRecordingStopped: () => void;
}

/** Pure: one engine event -> the store actions it should trigger. This is
 * the actual integration logic (real engine events in, real UI state out) --
 * separated from the useEffect subscription plumbing so it's testable on
 * its own, without React or a DOM. */
export function applyEngineEvent(message: EngineEventMessage, actions: EngineEventActions): void {
  switch (message.event) {
    case ENGINE_EVENTS.AUDIO_STARTED: {
      actions.setStatus("Recording");
      const sessionId = message.data.session_id;
      actions.setCurrentSessionId(typeof sessionId === "string" ? sessionId : null);
      // Reset the live transcript: a brand-new session has no persisted lines
      // yet (loads empty -> starts at 0), a resumed session loads its existing
      // lines so the UI continues from where it left off instead of stacking
      // the previous recording's text on top. Without this the transcript array
      // accumulated forever across recordings.
      if (typeof sessionId === "string") void actions.loadSessionTranscript(sessionId);
      // Real-time history: the session row was just INSERTed by the engine, so
      // refresh now so Home's recent teaser (and the History sheet if open) shows
      // the in-progress session immediately -- and after stop, the list already
      // has the row, so there's no "tarda en aparecer" gap while the post-stop
      // refresh fetches and renders.
      void actions.refreshHistory();
      actions.onRecordingStarted();
      break;
    }
    case ENGINE_EVENTS.RECORDING_STOPPED: {
      actions.setStatus("Idle");
      actions.setCurrentSessionId(null);
      const stoppedId = message.data.session_id;
      actions.setLastStoppedSessionId(typeof stoppedId === "string" ? stoppedId : null);
      // B5: the just-persisted session needs to land in `history` so Home's
      // recent teaser and the next HistorySheet open both see it without a
      // manual reload.
      void actions.refreshHistory();
      actions.onRecordingStopped();
      break;
    }
    case ENGINE_EVENTS.PARTIAL_TRANSCRIPT:
      actions.setPartial(message.data as unknown as TranscriptSegment);
      actions.setStatus("Recording");
      break;
    case ENGINE_EVENTS.FINAL_TRANSCRIPT:
      actions.appendFinal(message.data as unknown as TranscriptSegment);
      actions.setStatus("Recording");
      break;
    case ENGINE_EVENTS.ERROR: {
      const errMsg = typeof message.data.message === "string" ? message.data.message : "Unknown engine error";
      const errSessionId = message.data.session_id;
      actions.setError(errMsg, typeof errSessionId === "string" ? errSessionId : null);
      // A model-download failure fires an Error while modelDownloading is
      // still true (nothing else clears it) -- without this, the overlay's
      // render precedence keeps showing "Preparing" forever and the real
      // error never becomes visible in that always-on-top window.
      actions.setModelDownloading(false);
      break;
    }
    case ENGINE_EVENTS.DICTATION_TOGGLE:
      // Hotkey pressed engine-side; no dedicated UI state to derive yet.
      break;
    case ENGINE_EVENTS.MODEL_DOWNLOADING:
      actions.setModelDownloading(true);
      break;
    case ENGINE_EVENTS.MODEL_DOWNLOADED:
      actions.setModelDownloading(false);
      break;
    case ENGINE_EVENTS.SETTINGS_CHANGED: {
      // The payload IS the fresh get_settings() dict (see
      // engine_api.py's set_settings) -- whichever window changed it,
      // every other window's store (main + overlay each have their own)
      // converges here instead of only ever reading it fresh on mount.
      const settings = message.data as unknown as EngineSettings;
      actions.setSettings(settings);
      actions.setMode(settings.active_mode);
      break;
    }
    default:
      break;
  }
}

/** Exported for direct testing against the real Zustand store -- whether
 * settings have loaded yet, and what dictation_audio_feedback resolves to. */
export function audioFeedbackEnabled(): boolean {
  // Defaults to on (matches Handy) if settings haven't loaded yet -- the
  // store only populates `settings` once the Settings dialog has been opened at
  // least once, but the cue should work from the very first recording.
  return useEngineStore.getState().settings?.dictation_audio_feedback ?? true;
}

export function useEngineEvents(): void {
  useEffect(() => {
    return window.talkitdown.onMessage((message) => {
      if (!isEngineEventMessage(message)) return;
      applyEngineEvent(message, {
        ...useEngineStore.getState(),
        refreshHistory,
        loadSessionTranscript: async (sessionId) => {
          try {
            const lines = await engineService.getTranscript(sessionId);
            const segments: TranscriptSegment[] = lines.map((l) => ({
              text: l.text,
              start: l.start_sec ?? 0,
              end: l.end_sec ?? 0,
              level: 0,
              source: l.source,
            }));
            useEngineStore.getState().setTranscript(segments);
          } catch (err) {
            log.error("failed to load session transcript", err);
          }
        },
        onRecordingStarted: () => {
          if (audioFeedbackEnabled()) playRecordingStartedCue();
        },
        onRecordingStopped: () => {
          if (audioFeedbackEnabled()) playRecordingStoppedCue();
        },
      });
    });
  }, []);
}
