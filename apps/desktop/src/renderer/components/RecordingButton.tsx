import { useEffect, useState } from "react";
import { AudioLines, Loader2, Mic, Square } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import * as engineService from "@/services/engine";
import { useEngineStore, type DictationMode } from "@/stores/useEngineStore";
import { createLogger } from "../../shared/logger";

const log = createLogger("RecordingButton");

interface StartArgsInput {
  mode: DictationMode;
  transcribeIncludeMic: boolean;
  selectedDeviceIndex: number | null;
  selectedMicDeviceIndex: number | null;
}

/** Pure: the args a Start click sends to startDictation/startTranscription.
 * Separated from the click handler so this decision -- Dictate is always
 * mic-only, Transcribe opens a mic stream only when the session's "Also
 * capture my mic" toggle is on -- is testable without rendering the button. */
export function buildStartArgs({
  mode,
  transcribeIncludeMic,
  selectedDeviceIndex,
  selectedMicDeviceIndex,
}: StartArgsInput) {
  const micEnabled = mode === "dictate" || transcribeIncludeMic;
  return {
    mic: micEnabled,
    // device (loopback selector) is meaningless for Dictate, which never
    // opens a loopback stream.
    ...(mode === "transcribe" && selectedDeviceIndex !== null ? { device: selectedDeviceIndex } : {}),
    ...(micEnabled && selectedMicDeviceIndex !== null ? { mic_device: selectedMicDeviceIndex } : {}),
  };
}

interface RecordingButtonProps {
  /** Idle renders this large and centered; once dictation is active the
   * parent surface shrinks it into a small pill so the transcript owns the
   * screen. Status is communicated only through this control's own shape,
   * color, and pulse -- never through a separate text label. */
  compact: boolean;
}

export function RecordingButton({ compact }: RecordingButtonProps) {
  const status = useEngineStore((s) => s.status);
  const mode = useEngineStore((s) => s.mode);
  const selectedDeviceIndex = useEngineStore((s) => s.selectedDeviceIndex);
  const selectedMicDeviceIndex = useEngineStore((s) => s.selectedMicDeviceIndex);
  const transcribeIncludeMic = useEngineStore((s) => s.transcribeIncludeMic);
  const [pending, setPending] = useState(false);
  // Covers the gap between the start command's promise resolving and the
  // AudioStarted event actually flipping `status` -- both happen, but not
  // atomically (AudioStarted fires from inside the pipeline thread, slightly
  // after start_transcription's own call already returned). Without this,
  // the button flashed back to its idle, clickable state during that gap,
  // and a second real click there started a second, separate session while
  // the first was still spinning up -- every stray click fragmented one
  // recording into several "Untitled session" rows instead of one.
  const [starting, setStarting] = useState(false);
  const isActive = status === "Recording" || status === "Listening" || status === "Processing";
  const isRecording = status === "Recording";
  const busy = pending || (starting && !isActive);

  useEffect(() => {
    // Clears on reaching Recording (the normal path) *and* on falling back
    // to Idle/Error -- a pipeline that fails before ever confirming
    // capture goes straight from Starting to Idle, never passing through
    // isActive=true, so watching only "did we become active" left the
    // button showing its spinner forever after that particular failure.
    if (isActive || status === "Idle" || status === "Error") setStarting(false);
  }, [isActive, status]);

  async function handleClick() {
    if (busy) return;
    setPending(true);
    try {
      if (isActive) {
        await (mode === "dictate" ? engineService.stopDictation() : engineService.stopTranscription());
      } else {
        setStarting(true);
        const args = buildStartArgs({ mode, transcribeIncludeMic, selectedDeviceIndex, selectedMicDeviceIndex });
        const ok = await (mode === "dictate" ? engineService.startDictation(args) : engineService.startTranscription(args));
        if (!ok) setStarting(false);
      }
    } catch (err) {
      log.error("dictation toggle failed", err);
      toast.error(isActive ? "Couldn't stop recording" : "Couldn't start recording");
      setStarting(false);
    } finally {
      setPending(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void handleClick()}
      disabled={busy}
      aria-label={
        isActive
          ? mode === "dictate"
            ? "Stop dictation"
            : "Stop transcription"
          : mode === "dictate"
            ? "Start dictation"
            : "Start transcription"
      }
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full transition-all duration-300 ease-out disabled:opacity-60",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        "active:scale-90",
        compact
          ? "h-11 w-11 shadow-[0_6px_16px_-6px_rgba(0,0,0,0.3)]"
          : "h-28 w-28 shadow-[0_20px_45px_-8px_rgba(0,0,0,0.45)] hover:-translate-y-1 hover:shadow-[0_26px_55px_-8px_rgba(0,0,0,0.5)]",
        isActive
          ? isRecording
            // Dictate = mic -> red; Transcribe = speakers -> cyan. Same
            // pulse, different hue, so the user can tell at a glance which
            // mode the recording is in without reading anything.
            ? mode === "transcribe"
              ? "animate-pulse bg-cyan-500 text-white shadow-[0_20px_45px_-8px_rgba(6,182,212,0.55)]"
              : "animate-pulse bg-red-500 text-white shadow-[0_20px_45px_-8px_rgba(239,68,68,0.55)]"
            : "bg-foreground text-background"
          : "bg-[linear-gradient(155deg,var(--color-foreground)_0%,color-mix(in_oklch,var(--color-foreground)_78%,transparent)_100%)] text-background ring-1 ring-black/10 hover:brightness-110",
      )}
    >
      {busy && !isActive ? (
        <Loader2 className={cn("animate-spin", compact ? "h-3.5 w-3.5" : "h-7 w-7")} />
      ) : isActive ? (
        <Square className={compact ? "h-3.5 w-3.5" : "h-7 w-7"} fill="currentColor" />
      ) : mode === "dictate" ? (
        <Mic className={compact ? "h-4 w-4" : "h-8 w-8"} />
      ) : (
        <AudioLines className={compact ? "h-4 w-4" : "h-8 w-8"} />
      )}
    </button>
  );
}
