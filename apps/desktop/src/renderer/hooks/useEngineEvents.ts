// Subscribes once to the raw preload bridge and derives store state from the
// real engine events (see shared/protocol.README.md's event table). Command
// replies (the `id`-keyed messages) are ignored here — services/engine.ts's
// callers correlate those directly.
import { useEffect } from "react";
import { ENGINE_EVENTS, isEngineEventMessage } from "../../shared/protocol";
import type { EngineEventMessage, TranscriptSegment } from "../../shared/protocol";
import { useEngineStore } from "../stores/useEngineStore";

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
      break;
    }
    case ENGINE_EVENTS.RECORDING_STOPPED: {
      actions.setStatus("Idle");
      actions.setCurrentSessionId(null);
      const stoppedId = message.data.session_id;
      actions.setLastStoppedSessionId(typeof stoppedId === "string" ? stoppedId : null);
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
    default:
      break;
  }
}

export function useEngineEvents(): void {
  useEffect(() => {
    return window.talkitdown.onMessage((message) => {
      if (!isEngineEventMessage(message)) return;
      applyEngineEvent(message, useEngineStore.getState());
    });
  }, []);
}
