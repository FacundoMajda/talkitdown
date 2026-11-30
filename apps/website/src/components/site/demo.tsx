"use client";

import * as React from "react";
import { AudioLines, Check, Mic } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCopy } from "@/lib/i18n";

function WindowChrome({ app, hint }: { app: string; hint: string }) {
  return (
    <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
      <div className="flex items-center gap-1.5">
        <span className="size-2.5 rounded-full border border-foreground/25 bg-background" />
        <span className="size-2.5 rounded-full border border-foreground/25 bg-background" />
        <span className="size-2.5 rounded-full bg-foreground/80" />
      </div>
      <span className="t-meta truncate text-muted-foreground">{app}</span>
      <span className="t-meta hidden text-muted-foreground sm:inline">
        {hint}
      </span>
    </div>
  );
}

function DictationPane() {
  const copy = useCopy();
  const text = copy.demo.dictate.typed;
  const [count, setCount] = React.useState(0);
  const done = count >= text.length;

  React.useEffect(() => {
    if (done) {
      const t = setTimeout(() => setCount(0), 3000);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setCount((c) => c + 1), 45);
    return () => clearTimeout(t);
  }, [count, done]);

  return (
    <div>
      <WindowChrome app={copy.demo.dictate.app} hint={copy.demo.dictate.hint} />
      <div className="flex gap-3 p-4 font-mono text-sm leading-relaxed">
        <div className="select-none pt-px text-right text-muted-foreground/50" aria-hidden>
          <div>41</div>
          <div className="text-foreground">42</div>
          <div>43</div>
        </div>
        <div className="min-h-16 flex-1">
          <div className="text-muted-foreground/60">{"// shipping today"}</div>
          <div>
            {text.slice(0, count)}
            <span className="ml-0.5 inline-block h-4 w-[2px] translate-y-[3px] bg-primary animate-blink" />
          </div>
          <div>{"\u00A0"}</div>
        </div>
      </div>
      <div className="flex items-center justify-between border-t border-border px-4 py-2">
        <span className="t-meta text-muted-foreground">
          {copy.demo.dictate.status}
        </span>
        <span
          className={`t-meta flex items-center gap-1.5 text-foreground transition-opacity duration-500 ${
            done ? "opacity-100" : "opacity-0"
          }`}
        >
          <Check className="size-3.5 text-primary" />
          {copy.demo.dictate.done}
        </span>
      </div>
    </div>
  );
}

function TranscribePane() {
  const copy = useCopy();
  const lines = copy.demo.transcribe.lines;
  const [shown, setShown] = React.useState(0);
  const done = shown >= lines.length;

  React.useEffect(() => {
    if (done) {
      const t = setTimeout(() => setShown(0), 3200);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setShown((s) => s + 1), 1000);
    return () => clearTimeout(t);
  }, [shown, done]);

  return (
    <div>
      <WindowChrome
        app={copy.demo.transcribe.app}
        hint={copy.demo.transcribe.hint}
      />
      <div className="min-h-28 space-y-2 p-4 font-mono text-xs leading-relaxed sm:text-sm">
        {lines.slice(0, shown).map((line) => (
          <p key={line.time} className="text-muted-foreground">
            <span className="mr-2 text-primary">[{line.time}]</span>
            {line.text}
          </p>
        ))}
        {!done && (
          <span className="inline-block h-4 w-[2px] translate-y-[3px] bg-foreground animate-blink" />
        )}
      </div>
      <div className="flex items-center justify-between border-t border-border px-4 py-2">
        <span className="t-meta text-muted-foreground">
          {copy.demo.transcribe.status}
        </span>
        <span
          className={`t-meta flex items-center gap-1.5 text-foreground transition-opacity duration-500 ${
            done ? "opacity-100" : "opacity-0"
          }`}
        >
          <Check className="size-3.5 text-primary" />
          {copy.demo.transcribe.done}
        </span>
      </div>
    </div>
  );
}

export function Demo() {
  const copy = useCopy();
  return (
    <section id="demo" className="scroll-mt-20 py-16">
      <div className="mx-auto max-w-7xl px-6 md:px-[6vw]">
        <div className="mb-8 flex items-baseline justify-between gap-6 border-b border-dashed border-border pb-4">
          <p className="t-label text-muted-foreground">{copy.demo.header}</p>
          <p className="t-meta hidden text-muted-foreground sm:block">
            {copy.demo.meta}
          </p>
        </div>

        <div className="mx-auto max-w-3xl border border-border bg-card shadow-sm">
          <Tabs defaultValue="dictate">
            <div className="px-4 pt-4 sm:px-5">
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="dictate" className="gap-2">
                  <Mic className="size-4" />
                  {copy.demo.dictateTab}
                </TabsTrigger>
                <TabsTrigger value="transcribe" className="gap-2">
                  <AudioLines className="size-4" />
                  {copy.demo.transcribeTab}
                </TabsTrigger>
              </TabsList>
            </div>
            <TabsContent value="dictate">
              <DictationPane />
            </TabsContent>
            <TabsContent value="transcribe">
              <TranscribePane />
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </section>
  );
}
