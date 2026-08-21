"use client";

/**
 * Minimal AI Elements-style Sources: a collapsible list of source links
 * the AI cited in its response. Used when the response includes a
 * `sources` array (e.g. from a future Perplexity-style template).
 */
import { ChevronDown, ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";

export interface SourceItem {
  href: string;
  title?: string;
}

export interface SourcesProps {
  sources: SourceItem[];
  className?: string;
}

export function Sources({ sources, className }: SourcesProps) {
  if (sources.length === 0) return null;
  return (
    <details
      className={cn(
        "group mt-2 overflow-hidden rounded-md border border-border/60 bg-muted/20 text-xs",
        className,
      )}
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-1.5 [&::-webkit-details-marker]:hidden">
        <span className="text-muted-foreground">Sources</span>
        <span className="flex items-center gap-1.5 text-muted-foreground">
          <span className="rounded-full bg-background px-1.5 text-[10px] tabular-nums">
            {sources.length}
          </span>
          <ChevronDown className="h-3 w-3 transition-transform group-open:rotate-180" />
        </span>
      </summary>
      <ul className="divide-y divide-border/40 border-t border-border/40">
        {sources.map((s, i) => (
          <li key={i} className="px-3 py-1.5">
            <a
              href={s.href}
              target="_blank"
              rel="noreferrer noopener"
              className="flex items-center justify-between gap-2 hover:text-primary"
            >
              <span className="truncate">{s.title ?? s.href}</span>
              <ExternalLink className="h-3 w-3 shrink-0 text-muted-foreground" />
            </a>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function Source({ href, title }: { href: string; title?: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer noopener" className="block truncate hover:text-primary">
      {title ?? href}
    </a>
  );
}
