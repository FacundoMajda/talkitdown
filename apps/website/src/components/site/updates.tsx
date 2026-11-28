"use client";

import { ArrowUpRight } from "lucide-react";
import { useCopy } from "@/lib/i18n";

export function Updates() {
  const copy = useCopy();
  return (
    <section
      id="about"
      className="scroll-mt-20 border-b border-border bg-card py-24"
    >
      <div className="mx-auto max-w-7xl px-6 md:px-[6vw]">
        <div className="mb-10 flex items-baseline justify-between gap-6 border-b border-dashed border-border pb-4">
          <p className="t-label text-muted-foreground">{copy.updates.header}</p>
          <a
            href="https://github.com/FacundoMajda/talkitdown/releases"
            target="_blank"
            rel="noreferrer"
            className="t-label group inline-flex items-center gap-1 text-muted-foreground transition-colors hover:text-primary"
          >
            {copy.updates.all}
            <ArrowUpRight className="size-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </a>
        </div>

        <h2 className="t-display mb-16 max-w-[26ch] text-balance text-[clamp(1.75rem,4vw,3.5rem)] text-foreground">
          {copy.updates.title}
        </h2>

        <div className="border-t border-border">
          {copy.updates.items.map(({ version, date, title, summary }) => (
            <div
              key={version}
              className="grid gap-2 border-b border-border py-7 md:grid-cols-[11rem_1fr_1.6fr] md:items-baseline md:gap-6"
            >
              <div className="flex items-baseline gap-3">
                <span className="t-meta text-primary">{version}</span>
                <span className="t-meta text-muted-foreground">{date}</span>
              </div>
              <h3 className="t-title text-sm text-foreground">{title}</h3>
              <p className="t-body text-sm text-muted-foreground">{summary}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
