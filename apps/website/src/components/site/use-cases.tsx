"use client";

import { useCopy } from "@/lib/i18n";

export function UseCases() {
  const copy = useCopy();
  return (
    <section
      id="use-cases"
      className="scroll-mt-20 border-b border-border py-24"
    >
      <div className="mx-auto max-w-7xl px-6 md:px-[6vw]">
        <div className="mb-10 flex items-baseline justify-between gap-6 border-b border-dashed border-border pb-4">
          <p className="t-label text-muted-foreground">
            {copy.useCases.header}
          </p>
          <p className="t-meta hidden text-muted-foreground sm:block">
            {copy.useCases.meta}
          </p>
        </div>

        <h2 className="t-display mb-16 max-w-[26ch] text-balance text-[clamp(1.75rem,4vw,3.5rem)] text-foreground">
          {copy.useCases.title}
        </h2>

        <div className="border-t border-border">
          {copy.useCases.items.map(({ title, body }, i) => (
            <div
              key={title}
              className="group grid gap-3 border-b border-border py-8 md:grid-cols-[3rem_1fr_1.4fr] md:items-baseline"
            >
              <span className="font-mono text-sm text-primary transition-transform group-hover:translate-x-1">
                {String(i + 1).padStart(2, "0")}
              </span>
              <h3 className="t-title text-sm text-foreground">{title}</h3>
              <p className="t-body text-sm text-muted-foreground">{body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
