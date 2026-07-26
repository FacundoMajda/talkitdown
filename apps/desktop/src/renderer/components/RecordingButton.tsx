import { useState } from "react";
import { Mic, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import * as engineService from "@/services/engine";
import { useEngineStore } from "@/stores/useEngineStore";
import { createLogger } from "../../shared/logger";

const log = createLogger("RecordingButton");

/** The real headline flow: speak, text is injected at the OS cursor, auto-saved. */
export function RecordingButton() {
  const status = useEngineStore((s) => s.status);
  const selectedDeviceIndex = useEngineStore((s) => s.selectedDeviceIndex);
  const [pending, setPending] = useState(false);
  const isActive = status === "Recording" || status === "Listening";
  const isRecording = status === "Recording";

  async function handleClick() {
    setPending(true);
    try {
      if (isActive) {
        await engineService.stopDictation();
      } else {
        await engineService.startDictation(
          selectedDeviceIndex !== null ? { device: selectedDeviceIndex } : undefined,
        );
      }
    } catch (err) {
      log.error("dictation toggle failed", err);
    } finally {
      setPending(false);
    }
  }

  return (
    <Button
      onClick={() => void handleClick()}
      disabled={pending}
      variant={isActive ? "destructive" : "default"}
      size="lg"
      className={cn("gap-2 self-start", isRecording && "animate-pulse")}
    >
      {isActive ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
      {isActive ? "Stop dictation" : "Start dictation"}
    </Button>
  );
}
