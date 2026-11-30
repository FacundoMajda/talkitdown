"use client";

import * as React from "react";
import { Check, Search, Sparkles } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCopy } from "@/lib/i18n";

interface EditorTab {
  label: string;
  source: string;
  capture: string;
  lines: { time: string; text: string }[];
  done: string;
}

interface LibraryTab {
  label: string;
  search: string;
  match: string;
  files: string[];
}

interface AiTab {
  label: string;
  source: string;
  badge: string;
  summaryTitle: string;
  summary: string[];
  done: string;
}

function Chrome({ source, capture }: { source: string; capture: string }) {
  return (
    <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-2.5">
      <div className="flex items-center gap-1.5">
        <span className="size-2.5 rounded-full border border-foreground/25 bg-background" />
        <span className="size-2.5 rounded-full border border-foreground/25 bg-background" />
        <span className="size-2.5 rounded-full bg-foreground/80" />
      </div>
      <span className="t-meta truncate text-muted-foreground">{source}</span>
      <span className="t-meta hidden shrink-0 text-muted-foreground sm:inline">
        {capture}
      </span>
    </div>
  );
}

function Cursor() {
  return (
    <span className="inline-block h-4 w-[2px] translate-y-[3px] bg-primary animate-blink" />
  );
}

function EditorMock({ data }: { data: EditorTab }) {
  const text = data.lines[0]?.text ?? "";
  const [count, setCount] = React.useState(0);
  const done = count >= text.length;

  React.useEffect(() => {
    if (done) {
      const t = setTimeout(() => setCount(0), 2800);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setCount((c) => c + 1), 40);
    return () => clearTimeout(t);
  }, [count, done, text]);

  return (
    <div>
      <Chrome source={data.source} capture={data.capture} />
      <div className="flex gap-3 p-4 font-mono text-sm leading-relaxed">
        <div
          className="select-none pt-px text-right text-muted-foreground/50"
          aria-hidden
        >
          <div>41</div>
          <div className="text-foreground">42</div>
          <div>43</div>
        </div>
        <div className="min-h-16 flex-1">
          <div className="text-muted-foreground/60">{"// shipping today"}</div>
          <div>
            {text.slice(0, count)}
            <Cursor />
          </div>
          <div>{"\u00A0"}</div>
        </div>
      </div>
      <div className="border-t border-border px-4 py-2">
        <span
          className={`t-meta flex items-center gap-1.5 text-foreground transition-opacity duration-500 ${
            done ? "opacity-100" : "opacity-0"
          }`}
        >
          <Check className="size-3.5 text-primary" />
          {data.done}
        </span>
      </div>
    </div>
  );
}

function TranscriptMock({ data }: { data: EditorTab }) {
  const [shown, setShown] = React.useState(0);
  const total = data.lines.length;
  const done = shown >= total;

  React.useEffect(() => {
    if (done) {
      const t = setTimeout(() => setShown(0), 3000);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setShown((s) => s + 1), 950);
    return () => clearTimeout(t);
  }, [shown, done, total]);

  return (
    <div>
      <Chrome source={data.source} capture={data.capture} />
      <div className="min-h-24 space-y-2 p-4 font-mono text-xs leading-relaxed sm:text-sm">
        {data.lines.slice(0, shown).map((line) => (
          <p key={line.time} className="text-muted-foreground">
            <span className="mr-2 text-primary">[{line.time}]</span>
            {line.text}
          </p>
        ))}
        {!done && <Cursor />}
      </div>
      <div className="border-t border-border px-4 py-2">
        <span
          className={`t-meta flex items-center gap-1.5 text-foreground transition-opacity duration-500 ${
            done ? "opacity-100" : "opacity-0"
          }`}
        >
          <Check className="size-3.5 text-primary" />
          {data.done}
        </span>
      </div>
    </div>
  );
}

function LibraryMock({ data }: { data: LibraryTab }) {
  return (
    <div>
      <div className="flex items-center gap-2 border-b border-border px-4 py-2.5">
        <Search className="size-3.5 text-muted-foreground" aria-hidden />
        <span className="font-mono text-xs text-muted-foreground">
          {data.search}
        </span>
      </div>
      <div className="border-b border-border bg-secondary/50 px-4 py-2">
        <span className="font-mono text-xs text-foreground">{data.match}</span>
      </div>
      <ul className="divide-y divide-border">
        {data.files.map((file) => (
          <li
            key={file}
            className="px-4 py-2.5 font-mono text-xs text-muted-foreground"
          >
            {file}
          </li>
        ))}
      </ul>
    </div>
  );
}

function AiMock({ data }: { data: AiTab }) {
  return (
    <div>
      <Chrome source={data.source} capture={data.badge} />
      <div className="p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="t-label text-foreground">{data.summaryTitle}</span>
          <span className="t-label inline-flex items-center gap-1 text-primary">
            <Sparkles className="size-3" />
            {data.badge}
          </span>
        </div>
        <ul className="mt-2 space-y-1">
          {data.summary.map((line) => (
            <li key={line} className="t-body text-xs text-muted-foreground">
              • {line}
            </li>
          ))}
        </ul>
      </div>
      <div className="border-t border-border px-4 py-2">
        <span className="t-meta flex items-center gap-1.5 text-foreground">
          <Check className="size-3.5 text-primary" />
          {data.done}
        </span>
      </div>
    </div>
  );
}

export function Product() {
  const copy = useCopy();
  const p = copy.product;

  return (
    <section id="product" className="scroll-mt-20 border-b border-border py-24">
      <div className="mx-auto max-w-7xl px-6 md:px-[6vw]">
        <div className="mb-10 flex items-baseline justify-between gap-6 border-b border-dashed border-border pb-4">
          <p className="t-label text-muted-foreground">{p.header}</p>
          <p className="t-meta hidden text-muted-foreground sm:block">
            {p.meta}
          </p>
        </div>

        <h2 className="t-display mb-16 max-w-[24ch] text-balance text-[clamp(1.75rem,4vw,3.5rem)] text-foreground">
          {p.title}
        </h2>

        <div className="mx-auto max-w-3xl border border-border bg-card shadow-sm">
          <Tabs defaultValue="dictation">
            <div className="px-4 pt-4 sm:px-5">
              <TabsList className="grid w-full grid-cols-4">
                <TabsTrigger value="dictation">
                  {p.tabs.dictation.label}
                </TabsTrigger>
                <TabsTrigger value="transcription">
                  {p.tabs.transcription.label}
                </TabsTrigger>
                <TabsTrigger value="library">
                  {p.tabs.library.label}
                </TabsTrigger>
                <TabsTrigger value="ai">{p.tabs.ai.label}</TabsTrigger>
              </TabsList>
            </div>
            <TabsContent value="dictation">
              <EditorMock data={p.tabs.dictation} />
            </TabsContent>
            <TabsContent value="transcription">
              <TranscriptMock data={p.tabs.transcription} />
            </TabsContent>
            <TabsContent value="library">
              <LibraryMock data={p.tabs.library} />
            </TabsContent>
            <TabsContent value="ai">
              <AiMock data={p.tabs.ai} />
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </section>
  );
}
