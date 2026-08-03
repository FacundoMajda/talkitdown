import { useEffect, useRef } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { formatTimestamp } from "@/lib/sessionDisplay";
import { useEngineStore } from "@/stores/useEngineStore";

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
  const bottomRef = useRef<HTMLDivElement>(null);
  const readOnly = segments !== undefined;
  const transcript = segments ?? liveTranscript;

  useEffect(() => {
    if (readOnly) return;
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [transcript, partial, readOnly]);

  const isEmpty = transcript.length === 0 && !(!readOnly && partial);

  return (
    <ScrollArea className="h-full">
      {isEmpty ? (
        <div className="flex h-full min-h-[50vh] items-center justify-center">
          <p className="text-muted-foreground">Nothing transcribed yet.</p>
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
