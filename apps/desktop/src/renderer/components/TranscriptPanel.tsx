import { useEffect, useRef, useState } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { EditableTitle } from "@/components/EditableTitle";
import { formatSessionMoment, formatTimestamp } from "@/lib/sessionDisplay";
import { toast } from "sonner";
import * as engineService from "@/services/engine";
import { useEngineStore } from "@/stores/useEngineStore";
import { createLogger } from "../../shared/logger";

const log = createLogger("TranscriptPanel");

/** Minimal shape both live TranscriptSegment and loaded TranscriptLine rows satisfy. */
export interface DisplaySegment {
  text: string;
  start: number;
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
  const readOnly = segments !== undefined;
  const transcript = segments ?? liveTranscript;
  const isLive = !readOnly && (status === "Recording" || status === "Listening");

  // Captured once per live session (not recomputed on every render) so the
  // subtitle reads "when this recording started", not "the current time".
  const [sessionStartedAt, setSessionStartedAt] = useState<Date | null>(null);
  useEffect(() => {
    if (currentSessionId) setSessionStartedAt(new Date());
  }, [currentSessionId]);

  useEffect(() => {
    if (readOnly) return;
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [transcript, partial, readOnly]);

  const isEmpty = transcript.length === 0 && !(!readOnly && partial);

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

  return (
    <ScrollArea className="h-full">
      {isLive && currentSessionId && (
        // Status + title are one "attention group" (same question: what is
        // this and is it live) -- the eyebrow sits right above the title,
        // not off on its own line. The subtitle gets real distance below
        // (a different question: what's it about) instead of crowding the
        // title. Hierarchy comes from *scale*, not weight -- the title is
        // large but font-normal, matching Granola's own "anchor, not alert"
        // treatment; only the live dot gets color/motion, since status is
        // the one thing that's actually changing right now.
        <div className="mb-8 flex flex-col gap-2 border-b border-border/40 pb-4">
          <div className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-red-500" aria-hidden="true" />
            <span className="text-[11px] font-medium tracking-wider text-muted-foreground/70 uppercase">
              Recording
            </span>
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
          {transcript.map((segment, i) => (
            <div
              key={`${segment.start}-${i}`}
              className="flex animate-in items-baseline gap-3 fade-in slide-in-from-bottom-1 duration-300"
            >
              <span className="w-10 shrink-0 font-mono text-xs text-muted-foreground/60 tabular-nums">
                {formatTimestamp(segment.start)}
              </span>
              <p className="text-lg leading-relaxed">{segment.text}</p>
            </div>
          ))}
          {!readOnly && partial && (
            <div className="flex items-baseline gap-3">
              <span className="w-10 shrink-0 font-mono text-xs text-muted-foreground/60 tabular-nums">
                {formatTimestamp(partial.start)}
              </span>
              <p className="text-lg leading-relaxed italic text-muted-foreground">{partial.text}</p>
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      )}
    </ScrollArea>
  );
}
