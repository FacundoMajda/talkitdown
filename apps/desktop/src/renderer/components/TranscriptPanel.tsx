import { useEffect, useRef } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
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

  return (
    <ScrollArea className="h-full rounded-md border p-4">
      <div className="flex flex-col gap-2 text-sm">
        {transcript.map((segment, i) => (
          <p key={`${segment.start}-${i}`}>{segment.text}</p>
        ))}
        {!readOnly && partial && <p className="italic text-muted-foreground">{partial.text}</p>}
        {transcript.length === 0 && !(!readOnly && partial) && (
          <p className="text-muted-foreground">Nothing transcribed yet.</p>
        )}
        <div ref={bottomRef} />
      </div>
    </ScrollArea>
  );
}
