"use client";

import * as React from "react";
import { AudioLines, Check, FileText, Mic } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const DICTATION_TEXT =
  "hey marcus, checking in on the Q3 numbers — the beta ships friday";

const TRANSCRIPT_LINES = [
  { time: "00:03", text: "Okay, so the plan for Friday: demo the beta, then pricing." },
  { time: "00:11", text: "The transcript stays on my machine, right?" },
  { time: "00:14", text: "Right — nothing leaves this laptop." },
];

function EqBars() {
  const bars = [10, 22, 14, 26, 12, 20, 9];
  return (
    <span className="flex h-6 items-end gap-[3px]" aria-hidden>
      {bars.map((h, i) => (
        <span
          key={i}
          className="w-[3px] rounded-full bg-primary animate-pulse"
          style={{ height: `${h}px`, animationDelay: `${i * 120}ms` }}
        />
      ))}
    </span>
  );
}

function DictatePane() {
  const [count, setCount] = React.useState(0);
  const done = count >= DICTATION_TEXT.length;

  React.useEffect(() => {
    if (done) {
      const t = setTimeout(() => setCount(0), 3200);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setCount((c) => c + 1), 42);
    return () => clearTimeout(t);
  }, [count, done]);

  return (
    <div className="flex flex-col gap-4 p-5 sm:p-6">
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-2 rounded-full border border-rose-500/30 bg-rose-500/10 px-3 py-1 text-xs font-medium text-rose-300">
          <span className="size-1.5 rounded-full bg-rose-400 animate-pulse-dot" />
          Listening…
        </span>
        <EqBars />
      </div>
      <div className="min-h-20 rounded-lg border border-border/60 bg-background/60 p-4 font-mono text-sm leading-relaxed sm:text-base">
        {DICTATION_TEXT.slice(0, count)}
        <span className="ml-0.5 inline-block h-4 w-[2px] translate-y-[3px] bg-primary animate-blink" />
      </div>
      <div
        className={`flex items-center gap-1.5 text-xs font-medium text-emerald-400 transition-opacity duration-500 ${
          done ? "opacity-100" : "opacity-0"
        }`}
      >
        <Check className="size-3.5" />
        Written at your cursor — into whatever app you were using
      </div>
    </div>
  );
}

function TranscribePane() {
  const [shown, setShown] = React.useState(0);
  const done = shown >= TRANSCRIPT_LINES.length;

  React.useEffect(() => {
    if (done) {
      const t = setTimeout(() => setShown(0), 3400);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setShown((s) => s + 1), 950);
    return () => clearTimeout(t);
  }, [shown, done]);

  return (
    <div className="flex flex-col gap-4 p-5 sm:p-6">
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-2 rounded-full border border-sky-500/30 bg-sky-500/10 px-3 py-1 text-xs font-medium text-sky-300">
          <AudioLines className="size-3.5" />
          Capturing system audio
        </span>
        <EqBars />
      </div>
      <div className="min-h-20 space-y-2 rounded-lg border border-border/60 bg-background/60 p-4 font-mono text-xs leading-relaxed sm:text-sm">
        {TRANSCRIPT_LINES.slice(0, shown).map((line) => (
          <p key={line.time} className="text-muted-foreground">
            <span className="mr-2 text-primary">[{line.time}]</span>
            {line.text}
          </p>
        ))}
        {!done && (
          <span className="inline-block h-4 w-[2px] translate-y-[3px] bg-primary animate-blink" />
        )}
      </div>
      <div
        className={`flex items-center gap-1.5 text-xs font-medium text-emerald-400 transition-opacity duration-500 ${
          done ? "opacity-100" : "opacity-0"
        }`}
      >
        <FileText className="size-3.5" />
        Saved locally as markdown — searchable, exportable, yours
      </div>
    </div>
  );
}

export function DictationDemo() {
  return (
    <div className="relative rounded-2xl border border-border/70 bg-card/80 shadow-2xl shadow-primary/10 backdrop-blur card-glow">
      <div className="flex items-center justify-between border-b border-border/60 px-5 py-3">
        <div className="flex items-center gap-1.5">
          <span className="size-3 rounded-full bg-rose-500/70" />
          <span className="size-3 rounded-full bg-amber-500/70" />
          <span className="size-3 rounded-full bg-emerald-500/70" />
        </div>
        <span className="font-mono text-xs text-muted-foreground">
          any text field · any app
        </span>
        <Badge variant="secondary" className="font-mono text-[10px]">
          0 bytes uploaded
        </Badge>
      </div>

      <Tabs defaultValue="dictate">
        <div className="px-5 pt-4 sm:px-6">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="dictate" className="gap-2">
              <Mic className="size-4" />
              Dictate
            </TabsTrigger>
            <TabsTrigger value="transcribe" className="gap-2">
              <AudioLines className="size-4" />
              Transcribe
            </TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="dictate">
          <DictatePane />
        </TabsContent>
        <TabsContent value="transcribe">
          <TranscribePane />
        </TabsContent>
      </Tabs>
    </div>
  );
}
