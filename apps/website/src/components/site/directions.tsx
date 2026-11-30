"use client";

import { useCopy } from "@/lib/i18n";

/*
 * The mental-model section: one app, two directions. Voice becomes text
 * wherever you work; the audio your computer plays becomes text.
 */
export function Directions() {
  const copy = useCopy();
  const d = copy.directions;

  return (
    <section id="directions" className="scroll-mt-20 border-b border-border py-24">
      <div className="mx-auto max-w-7xl px-6 md:px-[6vw]">
        <div className="mb-10 flex items-baseline justify-between gap-6 border-b border-dashed border-border pb-4">
          <p className="t-label text-muted-foreground">{d.header}</p>
          <p className="t-meta hidden text-muted-foreground sm:block">
            {d.meta}
          </p>
        </div>

        <h2 className="t-display mb-16 max-w-[24ch] text-balance text-[clamp(1.75rem,4vw,3.5rem)] text-foreground">
          {d.title}
        </h2>

        <div className="grid gap-px overflow-hidden border border-border md:grid-cols-2">
          {[d.speak, d.listen].map((dir, i) => (
            <div
              key={dir.name}
              className={`bg-card p-8 transition-colors hover:border-foreground/30 md:p-10 ${
                i > 0 ? "border-t border-border md:border-l md:border-t-0" : ""
              }`}
            >
              <p className="t-label text-primary">{dir.dir}</p>
              <h3 className="t-display mt-4 text-4xl text-foreground md:text-5xl">
                {dir.name}
              </h3>
              <p className="t-body mt-4 max-w-[40ch] text-muted-foreground">
                {dir.body}
              </p>
              <div className="mt-6 flex flex-wrap gap-2">
                {dir.tags.map((tag) => (
                  <span
                    key={tag}
                    className="t-label border border-border bg-background px-2.5 py-1 text-muted-foreground"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
