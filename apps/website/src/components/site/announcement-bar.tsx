import { ArrowRight } from "lucide-react";

export function AnnouncementBar() {
  return (
    <div className="relative z-50 border-b border-border/60 bg-primary/8">
      <div className="mx-auto flex max-w-7xl items-center justify-center gap-3 px-6 py-2 text-sm">
        <span className="size-2 rounded-full bg-emerald-400 animate-pulse-dot" />
        <span className="font-medium tracking-tight text-foreground/90">
          100% offline · CPU-only · Zero data collected
        </span>
        <a
          href="#privacy"
          className="group hidden items-center gap-1 font-medium text-primary sm:inline-flex"
        >
          Why it matters
          <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
        </a>
      </div>
    </div>
  );
}
