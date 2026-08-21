"use client";

/**
 * Minimal AI Elements-style Reasoning (collapsible, used for models that
 * expose chain-of-thought tokens). Since talkitdown's templates don't
 * currently request reasoning_content, this stays in the renderer as a
 * ready-to-use component for future use (e.g. when Groq or MiniMax expose
 * reasoning_content in 0.5.5+).
 */
import { useState } from "react";
import { Brain, ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface ReasoningProps {
  /** The reasoning text (chain-of-thought). */
  children?: string;
  /** Open by default. Default false (collapsed). */
  defaultOpen?: boolean;
  /** Duration of the loading shimmer, in seconds. */
  duration?: number;
  className?: string;
}

export function Reasoning({
  children,
  defaultOpen = false,
  duration = 2,
  className,
}: ReasoningProps) {
  const [open, setOpen] = useState(defaultOpen);
  const hasContent = Boolean(children && children.trim().length > 0);
  return (
    <div className={cn("rounded-md border border-border/60 bg-muted/30", className)}>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => setOpen((o) => !o)}
        className="w-full justify-between gap-2 rounded-md px-3 py-2 text-xs"
        aria-expanded={open}
      >
        <span className="flex items-center gap-2">
          <Brain className="h-3.5 w-3.5 text-muted-foreground" />
          <span className="font-medium">Reasoning</span>
          {!hasContent && (
            <span className="text-muted-foreground/70 text-[11px]">
              (loading…)
            </span>
          )}
        </span>
        {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
      </Button>
      {open && (
        <div className="border-t border-border/40 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
          {hasContent ? (
            <p className="whitespace-pre-wrap">{children}</p>
          ) : (
            <p
              className="inline-block bg-clip-text text-transparent"
              style={{
                backgroundImage:
                  "linear-gradient(90deg, var(--muted-foreground)/0%, var(--muted-foreground)/30%, var(--muted-foreground)/60%, var(--muted-foreground)/30%, var(--muted-foreground)/0%)",
                backgroundSize: "200% 100%",
                animation: `talkitdown-shimmer ${duration}s linear infinite`,
              }}
            >
              Thinking…
            </p>
          )}
        </div>
      )}
    </div>
  );
}
