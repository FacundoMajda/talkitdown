"use client";

/**
 * Minimal AI Elements-style InlineCitation. Renders a small clickable
 * pill that expands inline to show source info. We keep it dependency-
 * free (no Radix Popper); the popover is a simple absolute-positioned
 * div that shows on hover/focus.
 */
import { useState, type ReactNode } from "react";
import { Link2 } from "lucide-react";
import { cn } from "@/lib/utils";

export interface InlineCitationProps {
  children?: ReactNode;
  className?: string;
}

export function InlineCitation({ children, className }: InlineCitationProps) {
  return (
    <span
      className={cn(
        "align-baseline inline-flex items-center",
        className,
      )}
    >
      {children}
    </span>
  );
}

export interface InlineCitationCardProps {
  children?: ReactNode;
}

export function InlineCitationCard({ children }: InlineCitationCardProps) {
  return <span className="inline-flex">{children}</span>;
}

export interface InlineCitationCardTriggerProps {
  sources?: string[];
  label?: string;
}

export function InlineCitationCardTrigger({
  sources = [],
  label,
}: InlineCitationCardTriggerProps) {
  const [open, setOpen] = useState(false);
  const host = (() => {
    try {
      return new URL(sources[0] ?? "").hostname.replace(/^www\./, "");
    } catch {
      return sources[0] ?? label ?? "source";
    }
  })();
  return (
    <span
      className="relative inline-flex"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        className="ml-0.5 inline-flex items-center gap-1 rounded-md border border-border/60 bg-muted/40 px-1.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <Link2 className="h-3 w-3" />
        <span className="font-medium">{label ?? host}</span>
        {sources.length > 1 && (
          <span className="text-muted-foreground/70">+{sources.length - 1}</span>
        )}
      </button>
      {open && sources.length > 0 && (
        <span className="absolute top-full left-1/2 z-50 mt-1 w-72 -translate-x-1/2 rounded-md border border-border bg-popover p-2 text-xs text-popover-foreground shadow-md">
          {sources.map((s, i) => (
            <a
              key={i}
              href={s}
              target="_blank"
              rel="noreferrer noopener"
              className="block truncate text-primary hover:underline"
            >
              {s}
            </a>
          ))}
        </span>
      )}
    </span>
  );
}
