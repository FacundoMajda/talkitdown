import { useEffect, useRef } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { EditableTitle } from "@/components/EditableTitle";
import { formatTimestamp } from "@/lib/sessionDisplay";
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
        // Live-edit title for the recording in progress. We only show this
        // for transcribe mode where the transcript is the *product* — in
        // dictate mode the typed text goes to the user's cursor and a
        // session title would be misleading (the user doesn't see the
        // transcript in this app, they see it wherever they were typing).
        <div className="mb-5 flex items-baseline gap-2 border-b border-border/40 pb-3">
          <span className="text-[10px] font-medium tracking-wider text-muted-foreground/60 uppercase">
            Recording
          </span>
          {mode === "transcribe" ? (
            <EditableTitle
              value={currentSessionTitle ?? ""}
              placeholder="Untitled session"
              className="text-base font-semibold"
              onSave={commitTitle}
            />
          ) : (
            <span className="text-sm text-muted-foreground/80 italic">
              Text is being typed at your cursor
            </span>
          )}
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
