// Subscribes once to the raw preload bridge and derives store state from the
// real engine events (see shared/protocol.README.md's event table). Command
// replies (the `id`-keyed messages) are ignored here — services/engine.ts's
// callers correlate those directly.
import { useEffect } from "react";
import { ENGINE_EVENTS, isEngineEventMessage } from "../../shared/protocol";
import type { TranscriptSegment } from "../../shared/protocol";
import { useEngineStore } from "../stores/useEngineStore";

export function useEngineEvents(): void {
  useEffect(() => {
    return window.talkitdown.onMessage((message) => {
      if (!isEngineEventMessage(message)) return;

      const store = useEngineStore.getState();
      switch (message.event) {
        case ENGINE_EVENTS.AUDIO_STARTED:
          store.setStatus("Recording");
          break;
        case ENGINE_EVENTS.RECORDING_STOPPED:
          store.setStatus("Idle");
          break;
        case ENGINE_EVENTS.PARTIAL_TRANSCRIPT:
          // engine sends untyped JSON over stdio; cast at this boundary.
          store.setPartial(message.data as unknown as TranscriptSegment);
          store.setStatus("Recording");
          break;
        case ENGINE_EVENTS.FINAL_TRANSCRIPT:
          store.appendFinal(message.data as unknown as TranscriptSegment);
          store.setStatus("Recording");
          break;
        case ENGINE_EVENTS.ERROR:
          store.setError(typeof message.data.message === "string" ? message.data.message : "Unknown engine error");
          break;
        case ENGINE_EVENTS.DICTATION_TOGGLE:
          // Hotkey pressed engine-side; no dedicated UI state to derive yet.
          break;
        default:
          break;
      }
    });
  }, []);
}
