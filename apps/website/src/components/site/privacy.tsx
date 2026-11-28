"use client";

import { useCopy } from "@/lib/i18n";

export function Privacy() {
  const copy = useCopy();
  return (
    <section id="privacy" className="scroll-mt-20 border-b border-border py-28">
      <div className="mx-auto max-w-7xl px-6 md:px-[6vw]">
        <div className="mb-10 flex items-baseline justify-between gap-6 border-b border-dashed border-border pb-4">
          <p className="t-label text-muted-foreground">{copy.privacy.header}</p>
          <p className="t-meta hidden text-muted-foreground sm:block">
            {copy.privacy.meta}
          </p>
        </div>

        <div className="space-y-3">
          {copy.privacy.lines.map(({ a, b }) => (
            <p
              key={a}
              className="t-display text-[clamp(1.75rem,5vw,4rem)] text-foreground"
            >
              {a}
              <span className="text-primary">{b}</span>
            </p>
          ))}
        </div>

        <div className="mt-16 grid gap-8 md:grid-cols-3 md:divide-x md:divide-border">
          {copy.privacy.pillars.map(({ title, body }, i) => (
            <div key={title} className={i > 0 ? "md:pl-8" : ""}>
              <h3 className="t-title text-sm text-foreground">{title}</h3>
              <p className="t-body mt-3 text-sm text-muted-foreground">
                {body}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
