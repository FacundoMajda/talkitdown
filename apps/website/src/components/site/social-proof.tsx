"use client";

import { AudioLines } from "lucide-react";
import { StatsRow } from "@/components/site/stats-row";
import { useCopy } from "@/lib/i18n";

export function StatsStrip() {
  const copy = useCopy();
  return (
    <section className="border-b border-border bg-card">
      <div className="mx-auto max-w-7xl px-6 md:px-[6vw]">
        <StatsRow items={copy.stats} />
      </div>
    </section>
  );
}

function MarqueeRow({
  items,
  reverse,
}: {
  items: { name: string; icon?: string; lucide?: boolean; color?: boolean }[];
  reverse?: boolean;
}) {
  return (
    <div
      className="overflow-hidden"
      style={{
        maskImage:
          "linear-gradient(to right, transparent, black 5%, black 95%, transparent)",
        WebkitMaskImage:
          "linear-gradient(to right, transparent, black 5%, black 95%, transparent)",
      }}
    >
      <div
        className="flex w-max items-center gap-3 animate-marquee"
        style={reverse ? { animationDirection: "reverse" } : undefined}
      >
        {[...items, ...items].map((item, i) => (
          <span
            key={`${item.name}-${i}`}
            className="t-label inline-flex items-center gap-2 border border-border bg-card px-4 py-2 text-muted-foreground"
          >
            {item.icon ? (
              // Brand marks are static local assets; next/image adds nothing here.
              // Monochrome marks (Simple Icons) need inversion on dark backgrounds.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={item.icon}
                alt=""
                aria-hidden
                className={`size-4 ${item.color ? "" : "dark:invert"}`}
              />
            ) : (
              <AudioLines className="size-4" aria-hidden />
            )}
            {item.name}
          </span>
        ))}
      </div>
    </div>
  );
}

export function WorksMarquee() {
  const copy = useCopy();
  return (
    <section className="py-20">
      <div className="mx-auto max-w-7xl space-y-10 px-6 md:px-[6vw]">
        <div className="mb-2 flex items-baseline justify-between gap-6 border-b border-dashed border-border pb-4">
          <p className="t-label text-muted-foreground">{copy.works.header}</p>
          <p className="t-meta hidden text-muted-foreground sm:block">
            {copy.works.meta}
          </p>
        </div>

        <div>
          <p className="t-label mb-4 text-foreground">{copy.works.appsLabel}</p>
          <MarqueeRow items={copy.works.apps} />
        </div>

        <div>
          <p className="t-label mb-4 text-foreground">
            {copy.works.sourcesLabel}
          </p>
          <MarqueeRow items={copy.works.sources} reverse />
        </div>
      </div>
    </section>
  );
}
