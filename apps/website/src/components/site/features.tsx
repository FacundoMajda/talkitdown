"use client";

import { Badge } from "@/components/ui/badge";
import { useCopy } from "@/lib/i18n";

export function Features() {
  const copy = useCopy();
  return (
    <section
      id="features"
      className="scroll-mt-20 border-b border-border bg-card py-24"
    >
      <div className="mx-auto max-w-7xl px-6 md:px-[6vw]">
        <div className="mb-10 flex items-baseline justify-between gap-6 border-b border-dashed border-border pb-4">
          <p className="t-label text-muted-foreground">{copy.features.header}</p>
          <p className="t-meta hidden text-muted-foreground sm:block">
            {copy.features.meta}
          </p>
        </div>

        <h2 className="t-display mb-16 max-w-[26ch] text-balance text-[clamp(1.75rem,4vw,3.5rem)] text-foreground">
          {copy.features.title}
        </h2>

        <div className="systems-grid grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {copy.features.items.map(({ title, body, badge }) => (
            <div key={title}>
              <div className="flex items-start justify-between gap-3">
                <h3 className="t-title mb-3 text-sm text-foreground">
                  {title}
                </h3>
                <Badge
                  variant="outline"
                  className="shrink-0 rounded-none border-border font-mono text-[10px] uppercase tracking-widest text-muted-foreground"
                >
                  {badge}
                </Badge>
              </div>
              <p className="t-body text-sm text-muted-foreground">{body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
