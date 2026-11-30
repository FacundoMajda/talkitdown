"use client";

import { useCopy } from "@/lib/i18n";
import { StatsRow } from "@/components/site/stats-row";

export function Privacy() {
  const copy = useCopy();
  return (
    <section id="privacy" className="scroll-mt-20 border-b border-border py-24">
      <div className="mx-auto max-w-7xl px-6 md:px-[6vw]">
        <div className="mb-10 flex items-baseline justify-between gap-6 border-b border-dashed border-border pb-4">
          <p className="t-label text-primary">{copy.privacy.kicker}</p>
        </div>

        <h2 className="t-display max-w-[24ch] text-balance text-[clamp(1.75rem,4vw,3.5rem)] text-foreground">
          {copy.privacy.title}
        </h2>
        <p className="t-body mt-4 max-w-[58ch] text-lg text-muted-foreground">
          {copy.privacy.body}
        </p>

        <div className="mt-12">
          <StatsRow items={copy.privacy.figures} />
        </div>

        <p className="t-body mt-12 max-w-[75ch] border-l-2 border-primary/60 pl-5 text-sm leading-relaxed text-muted-foreground">
          {copy.privacy.byok}
        </p>
      </div>
    </section>
  );
}
