"use client";

import { Bot } from "lucide-react";
import { useCopy } from "@/lib/i18n";

export function HowItWorks() {
  const copy = useCopy();
  return (
    <section id="how" className="scroll-mt-20 border-b border-border py-24">
      <div className="mx-auto max-w-7xl px-6 md:px-[6vw]">
        <div className="mb-10 flex items-baseline justify-between gap-6 border-b border-dashed border-border pb-4">
          <p className="t-label text-muted-foreground">{copy.how.header}</p>
          <p className="t-meta hidden text-muted-foreground sm:block">
            {copy.how.meta}
          </p>
        </div>

        <h2 className="t-display mb-16 max-w-[26ch] text-balance text-[clamp(1.75rem,4vw,3.5rem)] text-foreground">
          {copy.how.title}
        </h2>

        <div className="grid gap-8 md:grid-cols-3 md:divide-x md:divide-border">
          {copy.how.steps.map(({ title, body }, i) => (
            <div key={title} className={i > 0 ? "md:pl-8" : ""}>
              <span className="font-mono text-sm text-primary">
                {String(i + 1).padStart(2, "0")}
              </span>
              <h3 className="t-title mt-3 text-sm text-foreground">{title}</h3>
              <p className="t-body mt-3 text-sm text-muted-foreground">
                {body}
              </p>
            </div>
          ))}
        </div>

        <div className="mt-10 flex items-center gap-3 border border-border bg-card px-5 py-4">
          <Bot className="size-5 shrink-0 text-primary" />
          <p className="t-body text-sm text-muted-foreground">
            <span className="font-semibold text-foreground">
              {copy.how.noBot}
            </span>
            {copy.how.noBotBody}
          </p>
        </div>
      </div>
    </section>
  );
}
