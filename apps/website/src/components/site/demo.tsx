"use client";

import * as React from "react";
import { AudioLines, Check, Sparkles } from "lucide-react";
import { useCopy } from "@/lib/i18n";

function WindowChrome({ source, capture }: { source: string; capture: string }) {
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

function EqBars() {
  const bars = [10, 22, 14, 26, 12, 20, 9];
  return (
    <span className="flex h-5 items-end gap-[3px]" aria-hidden>
      {bars.map((h, i) => (
        <span
          key={i}
          className="w-[3px] rounded-full bg-primary/70 animate-pulse"
          style={{ height: `${h}px`, animationDelay: `${i * 120}ms` }}
        />
      ))}
    </span>
  );
}

function useLineReveal(total: number, resetDelay: number, stepDelay: number) {
  const [shown, setShown] = React.useState(0);
  const done = shown >= total;

  React.useEffect(() => {
    if (done) {
      const t = setTimeout(() => setShown(0), resetDelay);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setShown((s) => s + 1), stepDelay);
    return () => clearTimeout(t);
  }, [shown, done, total, resetDelay, stepDelay]);

  return { shown, done };
}

function Cursor() {
  return (
    <span className="inline-block h-4 w-[2px] translate-y-[3px] bg-primary animate-blink" />
  );
}

function DoneMark({ label, visible }: { label: string; visible: boolean }) {
  return (
    <span
      className={`t-meta flex items-center gap-1.5 text-foreground transition-opacity duration-500 ${
        visible ? "opacity-100" : "opacity-0"
      }`}
    >
      <Check className="size-3.5 text-primary" />
      {label}
    </span>
  );
}

interface ListenData {
  source: string;
  capture: string;
  lines: { time: string; text: string }[];
  done: string;
}

interface SpeakData {
  source: string;
  capture: string;
  lines: { time: string; text: string }[];
  done: string;
}

interface StayData {
  source: string;
  capture: string;
  lines: { time: string; text: string }[];
  summaryTitle: string;
  summary: string[];
  done: string;
}

function ListenMock({ data }: { data: ListenData }) {
  const { shown, done } = useLineReveal(data.lines.length, 3000, 950);
  return (
    <div className="border border-border bg-card shadow-sm">
      <WindowChrome source={data.source} capture={data.capture} />
      <div className="flex items-center justify-between px-4 pt-3">
        <EqBars />
        <span className="t-meta text-primary">{data.capture}</span>
      </div>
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
        <DoneMark label={data.done} visible={done} />
      </div>
    </div>
  );
}

function SpeakMock({ data }: { data: SpeakData }) {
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
    <div className="border border-border bg-card shadow-sm">
      <WindowChrome source={data.source} capture={data.capture} />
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
        <DoneMark label={data.done} visible={done} />
      </div>
    </div>
  );
}

function StayMock({
  data,
  aiBadge,
}: {
  data: StayData;
  aiBadge: string;
}) {
  const { shown, done } = useLineReveal(data.lines.length, 3200, 900);
  const notesIn = shown >= data.lines.length;
  return (
    <div className="border border-border bg-card shadow-sm">
      <WindowChrome source={data.source} capture={data.capture} />
      <div className="min-h-20 space-y-2 p-4 font-mono text-xs leading-relaxed sm:text-sm">
        {data.lines.slice(0, shown).map((line) => (
          <p key={line.time} className="text-muted-foreground">
            <span className="mr-2 text-primary">[{line.time}]</span>
            {line.text}
          </p>
        ))}
        {!done && <Cursor />}
      </div>
      <div
        className={`mx-4 mb-4 border border-border bg-background p-3 transition-opacity duration-700 ${
          notesIn ? "opacity-100" : "opacity-0"
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="t-label text-foreground">{data.summaryTitle}</span>
          <span className="t-label inline-flex items-center gap-1 text-primary">
            <Sparkles className="size-3" />
            {aiBadge}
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
        <DoneMark label={data.done} visible={done} />
      </div>
    </div>
  );
}

function DemoVideo({
  src,
  fallback,
}: {
  src: string;
  fallback: React.ReactNode;
}) {
  const [failed, setFailed] = React.useState(false);
  if (failed) return <>{fallback}</>;
  return (
    <video
      src={src}
      muted
      loop
      playsInline
      controls
      preload="none"
      onError={() => setFailed(true)}
      className="w-full border border-border bg-background"
    />
  );
}

function DemoBlock({
  index,
  cap,
  title,
  sub,
  tags,
  video,
  mock,
  aiBadge,
  flip,
}: {
  index: string;
  cap: string;
  title: string;
  sub: string;
  tags: string[];
  video: string;
  mock: React.ReactNode;
  aiBadge?: string;
  flip?: boolean;
}) {
  return (
    <div className="grid items-center gap-8 py-12 lg:grid-cols-2 lg:gap-12">
      <div className={flip ? "lg:order-2" : ""}>
        <span className="font-mono text-sm text-primary">{index}</span>
        <span className="t-label ml-3 text-muted-foreground">{cap}</span>
        <h3 className="t-display mt-4 text-2xl text-foreground sm:text-3xl">
          {title}
        </h3>
        <p className="t-body mt-3 text-muted-foreground">{sub}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {tags.map((tag) => (
            <span
              key={tag}
              className="t-label border border-border bg-card px-2.5 py-1 text-muted-foreground"
            >
              {tag}
            </span>
          ))}
          {aiBadge && (
            <span className="t-label inline-flex items-center gap-1 border border-primary/40 bg-primary/10 px-2.5 py-1 text-primary">
              <Sparkles className="size-3" />
              {aiBadge}
            </span>
          )}
        </div>
      </div>
      <div className={flip ? "lg:order-1" : ""}>
        <DemoVideo src={video} fallback={mock} />
      </div>
    </div>
  );
}

export function Demo() {
  const copy = useCopy();
  const d = copy.demo;

  return (
    <section id="experiences" className="scroll-mt-20 border-b border-border py-24">
      <div className="mx-auto max-w-7xl px-6 md:px-[6vw]">
        <div className="mb-10 flex items-baseline justify-between gap-6 border-b border-dashed border-border pb-4">
          <p className="t-label text-muted-foreground">{d.header}</p>
          <span className="t-meta hidden text-muted-foreground sm:block">
            {d.privacyStrip}
          </span>
        </div>

        <h2 className="t-display max-w-[24ch] text-balance text-[clamp(1.75rem,4vw,3.5rem)] text-foreground">
          {d.title}
        </h2>
        <p className="t-body mt-4 max-w-[60ch] text-lg text-muted-foreground">
          {d.subtitle}
        </p>

        <div className="mt-6 divide-y divide-border border-t border-border">
          <DemoBlock
            index="01"
            cap={d.listen.cap}
            title={d.listen.title}
            sub={d.listen.sub}
            tags={d.listen.tags}
            video={d.listen.video}
            mock={<ListenMock data={d.listen.mock} />}
          />
          <DemoBlock
            index="02"
            cap={d.speak.cap}
            title={d.speak.title}
            sub={d.speak.sub}
            tags={d.speak.tags}
            video={d.speak.video}
            mock={<SpeakMock data={d.speak.mock} />}
            flip
          />
          <DemoBlock
            index="03"
            cap={d.stay.cap}
            title={d.stay.title}
            sub={d.stay.sub}
            tags={d.stay.tags}
            aiBadge={d.stay.aiBadge}
            video={d.stay.video}
            mock={<StayMock data={d.stay.mock} aiBadge={d.stay.aiBadge} />}
          />
        </div>

        <div className="mt-8 flex justify-center">
          <span className="t-meta inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-muted-foreground">
            <AudioLines className="size-3.5 text-primary" />
            {d.privacyStrip}
          </span>
        </div>
      </div>
    </section>
  );
}
