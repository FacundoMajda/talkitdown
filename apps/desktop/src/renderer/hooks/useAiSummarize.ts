/**
 * useAiSummarize — streaming summary hook using Vercel AI SDK IPC layer.
 *
 * Consumes UIMessageChunk objects from the main process via `ai:stream`
 * IPC events. Works with AI Elements' MessageResponse for progressive
 * markdown rendering.
 *
 * ARCHITECTURE:
 *   Component → useAiSummarize().start() → IPC → main process
 *   main process → streamText → toUIMessageStream → UIMessageChunk via IPC
 *   UIMessageChunk → useAiSummarize state → MessageResponse
 */
import { useCallback, useEffect, useRef, useState } from "react";

export interface SummarizeState {
  text: string;
  done: boolean;
  error: string | null;
  format: "markdown" | "json" | null;
  templateId: string | null;
  durationMs: number | null;
  isStreaming: boolean;
}

export function useAiSummarize() {
  const [state, setState] = useState<SummarizeState>({
    text: "",
    done: false,
    error: null,
    format: null,
    templateId: null,
    durationMs: null,
    isStreaming: false,
  });

  const streamIdRef = useRef<string | null>(null);

  // Subscribe to AI stream events on mount
  useEffect(() => {
    const unsub = window.talkitdown.onAiStream((event) => {
      if (event.kind !== "summarize") return;
      if (event.streamId !== streamIdRef.current) return;

      const chunk = event.chunk;

      // Terminal chunk types (v7 UIMessageChunk contract)
      if (chunk.type === "finish" || chunk.type === "error" || chunk.type === "abort") {
        setState((prev) => ({
          ...prev,
          done: true,
          isStreaming: false,
          error: chunk.type === "error" ? (chunk.errorText ?? "Unknown error") : null,
          format: (event.format as "markdown" | "json" | null) ?? prev.format,
          templateId: event.templateId ?? prev.templateId,
          durationMs: event.durationMs ?? prev.durationMs,
        }));
      } else if (chunk.type === "text-delta" && chunk.delta) {
        // Text delta — append to accumulated text
        setState((prev) => ({
          ...prev,
          text: prev.text + chunk.delta,
        }));
      }
    });

    return unsub;
  }, []);

  const start = useCallback(
    async (
      transcript: string,
      templateId: string,
      customTemplate?: unknown | null,
      notes?: string | null,
    ) => {
      const streamId = crypto.randomUUID();
      streamIdRef.current = streamId;

      setState({
        text: "",
        done: false,
        error: null,
        format: null,
        templateId,
        durationMs: null,
        isStreaming: true,
      });

      await window.talkitdown.aiSummarize({
        streamId,
        transcript,
        templateId,
        customTemplate: customTemplate ?? null,
        ...(notes ? { notes } : {}),
      });
    },
    [],
  );

  const cancel = useCallback(async () => {
    if (streamIdRef.current) {
      await window.talkitdown.aiCancel({ streamId: streamIdRef.current });
      setState((prev) => ({
        ...prev,
        done: true,
        isStreaming: false,
        error: "Cancelled",
      }));
    }
  }, []);

  const reset = useCallback(() => {
    streamIdRef.current = null;
    setState({
      text: "",
      done: false,
      error: null,
      format: null,
      templateId: null,
      durationMs: null,
      isStreaming: false,
    });
  }, []);

  return { ...state, start, cancel, reset };
}
