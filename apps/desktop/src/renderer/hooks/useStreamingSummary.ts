import { useCallback, useEffect, useRef } from "react";
import { useEngineStore } from "../stores/useEngineStore";
import { cancelSummarize, summarizeStream } from "../services/engine";

/** Manages a streaming summary lifecycle: starts the stream, accumulates
 *  text via the engine store, and cancels on unmount or when the caller
 *  explicitly requests cancellation.
 *
 *  Usage:
 *    const { start, cancel, isStreaming } = useStreamingSummary();
 *    start(transcript, templateId);  // kicks off the stream
 *    // ... component renders the live text from useEngineStore().summaryStream
 *    cancel();  // or it auto-cancels on unmount
 */
export function useStreamingSummary() {
  const currentStreamId = useRef<string | null>(null);
  const summaryStream = useEngineStore((s) => s.summaryStream);
  const isStreaming = summaryStream !== null && summaryStream.error !== "cancelled";

  const start = useCallback(
    (transcript: string, templateId: string, customTemplate?: unknown | null, notes?: string) => {
      // Cancel any existing stream first
      if (currentStreamId.current) {
        void cancelSummarize(currentStreamId.current);
      }

      const streamId = `stream-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      currentStreamId.current = streamId;

      // Fire and forget — the actual text arrives via SUMMARIZE_STREAM events
      // handled by useEngineEvents. We just need to kick off the stream.
      void summarizeStream(streamId, transcript, templateId, customTemplate ?? null, notes ?? "");
    },
    [],
  );

  const cancel = useCallback(() => {
    if (currentStreamId.current) {
      void cancelSummarize(currentStreamId.current);
      currentStreamId.current = null;
    }
  }, []);

  // Auto-cancel on unmount
  useEffect(() => {
    return () => {
      if (currentStreamId.current) {
        void cancelSummarize(currentStreamId.current);
        currentStreamId.current = null;
      }
    };
  }, []);

  return { start, cancel, isStreaming, stream: summaryStream };
}
