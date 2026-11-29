import { useEffect, useRef, useState } from "react";
import { Mic, Square, AudioLines } from "lucide-react";
import { useEngineEvents } from "@/hooks/useEngineEvents";
import { cn } from "@/lib/utils";
import * as engineService from "@/services/engine";
import { useEngineStore } from "@/stores/useEngineStore";
import { createLogger } from "../../shared/logger";

const log = createLogger("OverlayApp");

type Phase = "idle" | "recording" | "error";

function formatElapsed(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function OverlayApp() {
  const status = useEngineStore((s) => s.status);
  const mode = useEngineStore((s) => s.mode);
  const partialTranscript = useEngineStore((s) => s.partialTranscript);

  const phase: Phase =
    status === "Error"
      ? "error"
      : status === "Recording"
        ? "recording"
        : "idle";

  const [elapsed, setElapsed] = useState(0);
  const startRef = useRef<number | null>(null);
  useEffect(() => {
    if (phase === "recording") {
      if (startRef.current === null) startRef.current = Date.now();
      const timer = setInterval(() => {
        setElapsed(Math.floor((Date.now() - (startRef.current ?? 0)) / 1000));
      }, 1000);
      return () => clearInterval(timer);
    }
    startRef.current = null;
    setElapsed(0);
  }, [phase]);

  const [busy, setBusy] = useState(false);

  async function handleStop() {
    if (busy) return;
    setBusy(true);
    try {
      await (mode === "dictate" ? engineService.stopDictation() : engineService.stopTranscription());
    } catch (err) {
      log.error("failed to stop from overlay", err);
    } finally {
      setBusy(false);
    }
  }

  async function handleStart() {
    if (busy) return;
    setBusy(true);
    try {
      const args = mode === "dictate" ? { mic: true, loopback: false } : { loopback: true, mic: false };
      await (mode === "dictate" ? engineService.startDictation(args) : engineService.startTranscription(args));
    } catch (err) {
      log.error("failed to start from overlay", err);
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleMode() {
    if (busy) return;
    setBusy(true);
    try {
      const next = mode === "dictate" ? "transcribe" : "dictate";
      await engineService.setSettings({ active_mode: next });
      useEngineStore.setState({ mode: next });
    } catch (err) {
      log.error("failed to toggle mode", err);
    } finally {
      setBusy(false);
    }
  }

  function showMainWindow() {
    window.talkitdown.showMainWindow().catch((err) => log.error("show main window", err));
  }

  const isDictation = mode === "dictate";
  const accentColor = isDictation ? "bg-red-500" : "bg-cyan-500";

  if (phase === "error") {
    return (
      <div className="fixed inset-0 flex items-center justify-center">
        <div className="flex items-center gap-2 rounded-full bg-red-950/90 px-5 py-2.5 shadow-lg backdrop-blur-sm">
          <span className="text-sm font-medium text-red-300">Engine error</span>
          <button
            type="button"
            onClick={showMainWindow}
            className="rounded-full bg-red-800/60 px-3 py-1 text-xs text-red-200 hover:bg-red-800"
          >
            Open app
          </button>
        </div>
      </div>
    );
  }

  if (phase === "recording") {
    return (
      <div className="fixed inset-0 flex items-center justify-center">
        <div
          className="flex items-center gap-3 rounded-full px-5 py-2.5 shadow-lg"
          style={{ background: "rgba(15,15,20,0.92)", backdropFilter: "blur(12px)" }}
        >
          <span
            className={cn("h-2.5 w-2.5 shrink-0 animate-pulse rounded-full", accentColor)}
            aria-hidden="true"
          />
          <span className="font-mono text-sm tabular-nums text-white/90">
            {formatElapsed(elapsed)}
          </span>
          {partialTranscript && (
            <span className="max-w-[200px] truncate text-xs text-white/50">
              {partialTranscript.text}
            </span>
          )}
          <button
            type="button"
            onClick={() => void handleStop()}
            disabled={busy}
            aria-label="Stop recording"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 transition-colors hover:bg-white/20 disabled:opacity-50"
          >
            <Square className="h-3.5 w-3.5 fill-white text-white" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 flex items-center justify-center">
      <div
        className="flex items-center gap-2.5 rounded-full px-4 py-2 shadow-lg"
        style={{ background: "rgba(15,15,20,0.88)", backdropFilter: "blur(12px)" }}
      >
        <button
          type="button"
          onClick={() => void handleStart()}
          disabled={busy}
          aria-label={isDictation ? "Start dictation" : "Start transcription"}
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors disabled:opacity-50",
            isDictation ? "bg-red-500/80 hover:bg-red-500" : "bg-cyan-500/80 hover:bg-cyan-500",
          )}
        >
          {isDictation ? (
            <Mic className="h-4 w-4 text-white" />
          ) : (
            <AudioLines className="h-4 w-4 text-white" />
          )}
        </button>
        <button
          type="button"
          onClick={() => void handleToggleMode()}
          disabled={busy}
          className="text-xs font-medium text-white/60 transition-colors hover:text-white/90"
        >
          {isDictation ? "Dictation" : "Transcribe"} — switch
        </button>
        <button
          type="button"
          onClick={showMainWindow}
          aria-label="Open main window"
          className="ml-1 text-[10px] text-white/30 hover:text-white/60"
        >
          open
        </button>
      </div>
    </div>
  );
}
