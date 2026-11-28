import { useEffect, useMemo, useRef, useState } from "react";
import { FolderOpen, MoreHorizontal, Subtitles } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { EditableTitle } from "@/components/EditableTitle";
import { useTypewriter } from "@/hooks/useTypewriter";
import { formatSessionMoment, formatTimestamp } from "@/lib/sessionDisplay";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import * as engineService from "@/services/engine";
import { useEngineStore } from "@/stores/useEngineStore";
import { createLogger } from "../../shared/logger";
import type { TranscriptSource } from "../../shared/protocol";

const log = createLogger("TranscriptPanel");

const VIRTUALIZATION_THRESHOLD = 10;
const RENDERED_TAIL = 60;

/** Minimal shape both live TranscriptSegment and loaded TranscriptLine rows satisfy. */
export interface DisplaySegment {
  text: string;
  start: number | null;
  source?: TranscriptSource;
}

interface TranscriptPanelProps {
  /** When provided, renders this fixed list read-only instead of the live store's
   * transcript/partial (used by SessionHistory to display a loaded session). */
  segments?: DisplaySegment[];
}

export function TranscriptPanel({ segments }: TranscriptPanelProps = {}) {
  const liveTranscript = useEngineStore((s) => s.transcript);
  const partial = useEngineStore((s) => s.partialTranscript);
  const mode = useEngineStore((s) => s.mode);
  const status = useEngineStore((s) => s.status);
  const currentSessionId = useEngineStore((s) => s.currentSessionId);
  const currentSessionTitle = useEngineStore((s) => s.currentSessionTitle);
  const setCurrentSessionTitle = useEngineStore((s) => s.setCurrentSessionTitle);
  const bottomRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = useRef(true);
  const readOnly = segments !== undefined;
  const transcript = segments ?? liveTranscript;
  const isLive = !readOnly && (status === "Recording" || status === "Listening");
  const partialText = useTypewriter(readOnly ? "" : (partial?.text ?? ""), isLive);
  const displayedPartial = partialText ? { ...partial, text: partialText } : null;

  const virtualized = !readOnly && transcript.length > VIRTUALIZATION_THRESHOLD;
  const hiddenCount = virtualized ? transcript.length - RENDERED_TAIL : 0;
  const visibleTranscript = useMemo(
    () => (virtualized ? transcript.slice(-RENDERED_TAIL) : transcript),
    [virtualized, transcript],
  );

  useEffect(() => {
    if (readOnly) return;
    const viewport = viewportRef.current?.querySelector<HTMLElement>("[data-radix-scroll-area-viewport]") ?? null;
    if (viewport) {
      const distance = viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight;
      stickToBottomRef.current = distance < 120;
    }
    if (stickToBottomRef.current) {
      bottomRef.current?.scrollIntoView({ block: "end" });
    }
  }, [transcript, displayedPartial, readOnly]);

  const [sessionStartedAt, setSessionStartedAt] = useState<Date | null>(null);
  useEffect(() => {
    if (currentSessionId) setSessionStartedAt(new Date());
  }, [currentSessionId]);

  const isEmpty = transcript.length === 0 && !(!readOnly && partial);
  // Only a Transcribe+Mic session ever has both sources -- everything else
  // (pure Dictate, pure Transcribe) keeps today's single-column look
  // exactly as-is, no alignment/color noise for the common case.
  const mixedSources = new Set(transcript.map((s) => s.source).filter(Boolean)).size > 1;

  async function commitTitle(title: string): Promise<void> {
    if (!currentSessionId) return;
    try {
      await engineService.renameSession(currentSessionId, title);
      setCurrentSessionTitle(title);
    } catch (err) {
      log.error("rename failed", err);
      toast.error("Couldn't rename this session");
    }
  }

  async function exportLiveSrt(): Promise<void> {
    if (!currentSessionId) return;
    try {
      const path = await engineService.exportSessionSrt(currentSessionId);
      toast.success("Subtitles exported", {
        description: path,
        action: {
          label: "Open folder",
          onClick: () => {
            void engineService.revealInFolder(path);
          },
        },
      });
    } catch (err) {
      log.error("live srt export failed", err);
      toast.error("Couldn't export subtitles", {
        description: err instanceof Error ? err.message : "This session has no timestamps yet",
      });
    }
  }

  async function openExportsFolder(): Promise<void> {
    try {
      const paths = await engineService.getPaths();
      await engineService.openFolder(paths.sessionsDir);
    } catch (err) {
      log.error("open exports folder failed", err);
      toast.error("Couldn't open the sessions folder");
    }
  }

  return (
    <ScrollArea className="h-full" ref={viewportRef}>
      {isLive && currentSessionId && (
        // Status + title are one "attention group" (same question: what is
        // this and is it live) -- the eyebrow sits right above the title,
        // not off on its own line. The subtitle gets real distance below
        // (a different question: what's it about) instead of crowding the
        // title. Hierarchy comes from *scale*, not weight -- the title is
        // large but font-normal, an anchor rather than an alert; only the
        // live dot gets color/motion, since status is
        // the one thing that's actually changing right now.
        <div className="mb-8 flex flex-col gap-2 border-b border-border/40 pb-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-red-500" aria-hidden="true" />
              <span className="text-[11px] font-medium tracking-wider text-muted-foreground/70 uppercase">
                Recording
              </span>
            </div>
            {/* Primary action: export subtitles from the live view. Labeled
             * (not icon-only) because the next-to-it "..." menu is icon-only
             * -- visual asymmetry = clear hierarchy. Secondary actions
             * (open the sessions folder, etc.) hide behind the dropdown so
             * the live header never grows a wall of equal-weight buttons. */}
            {mode === "transcribe" && (
              <div className="flex items-center gap-0.5">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void exportLiveSrt()}
                      aria-label="Export subtitles (SRT)"
                      className="gap-1.5 px-2 text-xs"
                    >
                      <Subtitles className="h-3.5 w-3.5" />
                      Subtitles
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">Export subtitles (SRT)</TooltipContent>
                </Tooltip>
                <DropdownMenu>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          aria-label="More actions"
                          className="text-muted-foreground"
                        >
                          <MoreHorizontal className="h-3.5 w-3.5" />
                        </Button>
                      </DropdownMenuTrigger>
                    </TooltipTrigger>
                    <TooltipContent side="bottom">More actions</TooltipContent>
                  </Tooltip>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => void openExportsFolder()}>
                      <FolderOpen className="h-3.5 w-3.5" />
                      Open sessions folder
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            )}
          </div>
          {mode === "transcribe" ? (
            <EditableTitle
              value={currentSessionTitle ?? ""}
              placeholder="Untitled session"
              className="text-2xl font-normal tracking-tight"
              onSave={commitTitle}
            />
          ) : (
            <p className="text-2xl font-normal tracking-tight text-muted-foreground">Dictating</p>
          )}
          <p className="text-sm text-muted-foreground/70">
            {mode === "transcribe"
              ? sessionStartedAt && formatSessionMoment(sessionStartedAt)
              : "Text is being typed at your cursor"}
          </p>
        </div>
      )}
      {isEmpty ? (
        <div className="flex h-full min-h-[50vh] items-center justify-center">
          <p className="text-muted-foreground">
            {mode === "dictate"
              ? "Speak — your words appear where your cursor is."
              : "Nothing transcribed yet."}
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-5 px-2">
          {hiddenCount > 0 && (
            <div className="text-center text-[11px] text-muted-foreground/50">
              ▲ {hiddenCount} earlier segments
            </div>
          )}
          {mixedSources && (
            <div className="mb-2 flex items-center justify-between text-[11px] text-muted-foreground/60">
              <span>◂ What you heard</span>
              <span>What you said ▸</span>
            </div>
          )}
          {visibleTranscript.map((segment, i) => {
            const isMic = mixedSources && segment.source === "microphone";
            return (
              <div
                key={`${segment.start ?? 0}-${i}`}
                className={cn(
                  "flex animate-in items-baseline gap-3 fade-in slide-in-from-bottom-1 duration-300",
                  mixedSources && "max-w-[82%]",
                  mixedSources && (isMic ? "flex-row-reverse self-end text-right" : "self-start"),
                )}
              >
                <span className="w-10 shrink-0 font-mono text-xs text-muted-foreground/60 tabular-nums">
                  {formatTimestamp(segment.start ?? 0)}
                </span>
                <p className={cn("text-lg leading-relaxed", isMic && "text-cyan-600 dark:text-cyan-400")}>
                  {segment.text}
                </p>
              </div>
            );
          })}
          {!readOnly && displayedPartial && (
            <div
              className={cn(
                "flex items-baseline gap-3",
                mixedSources && "max-w-[82%]",
                mixedSources && (displayedPartial.source === "microphone" ? "flex-row-reverse self-end text-right" : "self-start"),
              )}
            >
              <span className="w-10 shrink-0 font-mono text-xs text-muted-foreground/60 tabular-nums">
                {formatTimestamp(displayedPartial.start ?? 0)}
              </span>
              <p className="text-lg leading-relaxed italic text-muted-foreground">
                {displayedPartial.text}
                <span className="ml-0.5 inline-block h-4 w-[2px] animate-pulse bg-muted-foreground/40 align-middle" aria-hidden="true" />
              </p>
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      )}
    </ScrollArea>
  );
}
