import { useState } from "react";
import { Loader2, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { sessionKindFromId } from "@/lib/sessionDisplay";
import * as engineService from "@/services/engine";
import { useEngineStore } from "@/stores/useEngineStore";
import { createLogger } from "../../shared/logger";

const log = createLogger("ResumeSessionPill");

/** Offers to continue the just-stopped session instead of forcing every
 * next recording to start fresh -- only shown while idle and only when the
 * last-stopped session matches the mode currently selected (a stopped
 * Dictate session has no business being offered while in Transcribe). */
export function ResumeSessionPill() {
  const status = useEngineStore((s) => s.status);
  const mode = useEngineStore((s) => s.mode);
  const lastStoppedSessionId = useEngineStore((s) => s.lastStoppedSessionId);
  const [pending, setPending] = useState(false);

  const isActive = status === "Recording" || status === "Listening" || status === "Processing";
  const visible =
    !isActive && lastStoppedSessionId !== null && sessionKindFromId(lastStoppedSessionId) === mode;

  if (!visible) return null;

  async function handleResume() {
    if (pending || !lastStoppedSessionId) return;
    setPending(true);
    try {
      const args = { mic: mode === "dictate", resume_session_id: lastStoppedSessionId };
      await (mode === "dictate" ? engineService.startDictation(args) : engineService.startTranscription(args));
    } catch (err) {
      log.error("resume failed", err);
      toast.error("Couldn't resume that session");
    } finally {
      setPending(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void handleResume()}
      disabled={pending}
      className="mt-1 flex items-center gap-1.5 rounded-full px-3 py-1 text-xs text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground disabled:opacity-60"
    >
      {pending ? <Loader2 className="h-3 w-3 animate-spin" /> : <RotateCcw className="h-3 w-3" />}
      Resume last session
    </button>
  );
}
