import { useEffect, useState } from "react";
import { AudioLines, Mic, MicOff } from "lucide-react";
import { RecordingButton } from "@/components/RecordingButton";
import { ResumeSessionPill } from "@/components/ResumeSessionPill";
import { SessionRow } from "@/components/SessionRow";
import { SessionViewer } from "@/components/SessionViewer";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Separator } from "@/components/ui/separator";
import { Toggle } from "@/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { TranscriptPanel } from "@/components/TranscriptPanel";
import { refreshHistory } from "@/lib/history";
import { groupByDay } from "@/lib/sessionDisplay";
import { cn } from "@/lib/utils";
import * as engineService from "@/services/engine";
import { useEngineStore, type DictationMode } from "@/stores/useEngineStore";
import type { SessionSummary } from "../../shared/protocol";

/** The one screen. Idle: a quiet record control with real recent sessions
 * sitting right below it, not an empty canvas with a single floating
 * button and nothing to suggest there's an actual product here. Active:
 * the transcript fades in and takes over nearly the whole window, full-bleed with no card/border,
 * while the same control shrinks and slides down to a small pill so the
 * words -- not the control -- hold attention. */
export function DictationSurface() {
  const status = useEngineStore((s) => s.status);
  const history = useEngineStore((s) => s.history);
  const mode = useEngineStore((s) => s.mode);
  const setMode = useEngineStore((s) => s.setMode);
  const transcribeIncludeMic = useEngineStore((s) => s.transcribeIncludeMic);
  const setTranscribeIncludeMic = useEngineStore((s) => s.setTranscribeIncludeMic);
  const isActive = status === "Recording" || status === "Listening" || status === "Processing";
  const [openedSession, setOpenedSession] = useState<SessionSummary | null>(null);

  useEffect(() => {
    void refreshHistory();
  }, []);

  const recent = groupByDay(history.slice(0, 5));

  return (
    <div className="relative min-h-0 flex-1 overflow-hidden">
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute top-[8%] left-1/2 h-[520px] w-[520px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,var(--color-foreground)/0.05,transparent)] transition-opacity duration-300",
          isActive ? "opacity-0" : "opacity-100",
        )}
      />
      <div
        className={cn(
          "absolute inset-x-0 top-[34%] flex flex-col items-center transition-opacity duration-300",
          isActive ? "pointer-events-none opacity-0" : "opacity-100",
        )}
      >
        <div className="flex items-center gap-1.5">
          <ToggleGroup
            type="single"
            value={mode}
            onValueChange={(value) => {
              if (!value) return;
              const next = value as DictationMode;
              setMode(next);
              // Persisted so the global hotkey, push-to-talk, and the overlay's
              // own mode switch all agree on the same "what starts next" --
              // fire-and-forget, this is a preference save, not a user action
              // that needs a loading/error state.
              void engineService.setSettings({ active_mode: next });
            }}
            spacing={0}
            className="rounded-full border border-border/60 bg-muted/60 p-1 shadow-inner"
          >
            <ToggleGroupItem
              value="dictate"
              className="rounded-full! px-4 text-xs font-medium text-muted-foreground transition-all active:scale-95 hover:text-foreground! data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-[0_1px_3px_rgba(0,0,0,0.15)] data-[state=on]:ring-1 data-[state=on]:ring-border"
            >
              Dictate
            </ToggleGroupItem>
            <ToggleGroupItem
              value="transcribe"
              className="rounded-full! px-4 text-xs font-medium text-muted-foreground transition-all active:scale-95 hover:text-foreground! data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-[0_1px_3px_rgba(0,0,0,0.15)] data-[state=on]:ring-1 data-[state=on]:ring-border"
            >
              Transcribe
            </ToggleGroupItem>
          </ToggleGroup>

          {/* Icon-only, no label -- glued to the mode pill instead of its own
           * row, so opting a mic into Transcribe costs zero extra vertical
           * space. Tooltip carries the label that would otherwise need a
           * visible row of text. */}
          {mode === "transcribe" && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Toggle
                  aria-label="Also capture my mic"
                  pressed={transcribeIncludeMic}
                  onPressedChange={setTranscribeIncludeMic}
                  size="sm"
                  className={cn(
                    "h-8 w-8 rounded-full border border-border/60 bg-muted/60 p-0 text-muted-foreground shadow-inner",
                    "transition-all duration-200 ease-out hover:scale-110 hover:border-foreground/30 active:scale-90",
                    "data-[state=on]:scale-105 data-[state=on]:border-transparent data-[state=on]:bg-cyan-500",
                    "data-[state=on]:text-white data-[state=on]:shadow-[0_0_0_4px_rgba(6,182,212,0.22)]",
                  )}
                >
                  {transcribeIncludeMic ? (
                    <Mic className="h-3.5 w-3.5 animate-[bounce_0.5s_ease-out_1]" />
                  ) : (
                    <MicOff className="h-3.5 w-3.5" />
                  )}
                </Toggle>
              </TooltipTrigger>
              <TooltipContent side="bottom">
                {transcribeIncludeMic ? "Also capturing your mic" : "Also capture my mic"}
              </TooltipContent>
            </Tooltip>
          )}
        </div>

        <p className="mt-3 mb-5 text-xs text-muted-foreground/80">
          {mode === "dictate"
            ? "Speak — it's typed at your cursor, live."
            : transcribeIncludeMic
              ? "Captures your speakers and your mic, mixed into one transcript."
              : "Captures what your speakers play (a call, video) — not your mic."}
        </p>

        <div className="mb-7">
          <ResumeSessionPill />
        </div>

        {recent.length === 0 && (
          <Empty className="px-6 py-8">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <AudioLines />
              </EmptyMedia>
              <EmptyTitle>Nothing recorded yet</EmptyTitle>
              <EmptyDescription>
                Press the button below to {mode === "dictate" ? "start dictating" : "start transcribing"} --
                it'll show up here once you do.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}

        {recent.length > 0 && (
          <div className="w-full max-w-md px-6 pb-10">
            {recent.map((group, i) => (
              <div key={group.label}>
                {i > 0 && <Separator className="my-4" />}
                <div className="flex flex-col">
                  <h3 className="pb-2 text-xs font-semibold tracking-wide text-muted-foreground/70 uppercase">
                    {group.label}
                  </h3>
                  <div className="flex flex-col divide-y divide-border/60">
                    {group.sessions.map((session) => (
                      <SessionRow
                        key={session.row.id}
                        session={session}
                        onOpen={() => setOpenedSession(session)}
                      />
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div
        className={cn(
          "absolute inset-0 transition-opacity duration-300",
          isActive ? "opacity-100" : "pointer-events-none opacity-0",
        )}
      >
        <div className="mx-auto h-full max-w-2xl px-10 py-14 pb-28">
          <TranscriptPanel />
        </div>
      </div>

      <div
        className={cn(
          "absolute left-1/2 -translate-x-1/2 transition-all duration-500 ease-out",
          isActive ? "top-[calc(100%-5.5rem)]" : "top-[34%] -translate-y-[calc(100%+2.5rem)]",
        )}
      >
        <RecordingButton compact={isActive} />
      </div>

      <SessionViewer session={openedSession} onClose={() => setOpenedSession(null)} />
    </div>
  );
}
