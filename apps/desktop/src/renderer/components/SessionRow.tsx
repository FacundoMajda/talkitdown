import type { ReactNode } from "react";
import { AudioLines, Mic } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { sessionKind, sessionTimeLabel, sessionTitle } from "@/lib/sessionDisplay";
import type { SessionSummary } from "../../shared/protocol";

interface SessionRowProps {
  session: SessionSummary;
  onOpen: () => void;
  /** Rendered only on hover (e.g. History's "..." menu). Home's teaser omits
   * this entirely -- no buttons at all on that row. */
  actions?: ReactNode;
  /** Bulk-select checkbox (History's multi-delete). Omitted entirely -- not
   * just unchecked -- means this row doesn't participate in selection at
   * all, e.g. Home's teaser. */
  selection?: {
    checked: boolean;
    onToggle: () => void;
    /** True once ANY row in the list is selected, so every row's checkbox
     * appears together instead of only whichever one is hovered. */
    active: boolean;
  };
  /** True when this row is a search result -- renders a 2-line preview
   * clipped to the surrounding match context and a small "title/content"
   * badge so the user can see at a glance why each result matched. */
  searchResult?:
    | {
        /** Pre-computed preview snippet (already centered on the match).
         * Rendered as-is so callers can highlight the matched terms. */
        preview: ReactNode;
        /** How the search query matched this session. */
        matchKind: "title" | "content";
      }
    | undefined;
}

/** One plain, unboxed row: a human title, a right-aligned time, nothing else
 * visible by default. Never renders session_id -- that's an internal key only. */
export function SessionRow({ session, onOpen, actions, selection, searchResult }: SessionRowProps) {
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
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex min-w-0 items-center gap-3">
          {selection && (
            <Checkbox
              checked={selection.checked}
              onCheckedChange={selection.onToggle}
              onClick={(e) => e.stopPropagation()}
              aria-label={selection.checked ? "Deselect session" : "Select session"}
              className={cn("transition-opacity", !selection.active && "opacity-0 group-hover:opacity-100")}
            />
          )}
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
          <p className="min-w-0 truncate text-sm font-medium">{sessionTitle(session)}</p>
          {searchResult && (
            <Badge
              variant={searchResult.matchKind === "title" ? "default" : "secondary"}
              className="shrink-0 text-[10px]"
            >
              {searchResult.matchKind === "title" ? "Title match" : "Content match"}
            </Badge>
          )}
        </div>
        {searchResult && (
          <p
            className="text-muted-foreground/80 line-clamp-2 pl-7 text-xs leading-relaxed"
            // 2 lines is the whole point: enough to confirm "yes, this is the
            // session I was looking for" without spilling the full transcript
            // into a search-result list.
            style={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}
          >
            {searchResult.preview}
          </p>
        )}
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
