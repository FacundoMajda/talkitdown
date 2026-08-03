import type { ReactNode } from "react";
import { AudioLines, Mic } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { sessionKind, sessionTimeLabel, sessionTitle } from "@/lib/sessionDisplay";
import type { SessionSummary } from "../../shared/protocol";

interface SessionRowProps {
  session: SessionSummary;
  onOpen: () => void;
  /** Rendered only on hover (e.g. History's "..." menu). Home's teaser omits
   * this entirely -- no buttons at all on that row. */
  actions?: ReactNode;
}

/** One plain, unboxed row: a human title, a right-aligned time, nothing else
 * visible by default. Never renders session_id -- that's an internal key only. */
export function SessionRow({ session, onOpen, actions }: SessionRowProps) {
  const kind = sessionKind(session);

  return (
    <div
      role="button"
      tabIndex={0}
      className="group -mx-2 flex cursor-pointer items-center justify-between gap-4 rounded-md px-2 py-3 transition-all hover:bg-foreground/5 active:scale-[0.99] active:bg-foreground/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
        }
      }}
    >
      <div className="flex min-w-0 items-center gap-2">
        {kind && (
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="shrink-0 text-muted-foreground/60">
                {kind === "dictate" ? <Mic className="h-3.5 w-3.5" /> : <AudioLines className="h-3.5 w-3.5" />}
              </span>
            </TooltipTrigger>
            <TooltipContent side="top">{kind === "dictate" ? "Dictate" : "Transcribe"}</TooltipContent>
          </Tooltip>
        )}
        <p className="min-w-0 truncate text-sm">{sessionTitle(session)}</p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <span className="text-xs text-muted-foreground">{sessionTimeLabel(session)}</span>
        {actions && (
          <div
            className="opacity-0 transition-opacity group-hover:opacity-100"
            onClick={(e) => e.stopPropagation()}
          >
            {actions}
          </div>
        )}
      </div>
    </div>
  );
}
