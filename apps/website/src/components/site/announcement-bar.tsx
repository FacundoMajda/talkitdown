"use client";

import { ArrowRight } from "lucide-react";
import { useCopy } from "@/lib/i18n";

export function AnnouncementBar() {
  const copy = useCopy();
  return (
    <div className="relative z-50 border-b border-border bg-secondary">
      <div className="mx-auto flex max-w-7xl items-center justify-center gap-3 px-6 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase font-mono">
        <span className="size-1.5 rounded-full bg-emerald-600 animate-pulse-dot" />
        <span className="text-foreground">{copy.announcement.claims}</span>
        <a
          href="#privacy"
          className="group hidden items-center gap-1 text-foreground underline decoration-orange-600 decoration-2 underline-offset-4 sm:inline-flex"
        >
          {copy.announcement.more}
          <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
        </a>
      </div>
    </div>
  );
}
