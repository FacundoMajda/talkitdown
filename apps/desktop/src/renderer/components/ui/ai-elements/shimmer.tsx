"use client";

/**
 * Minimal AI Elements-style Shimmer (CSS-only, no motion dep).
 * The upstream uses framer-motion which has its own
 * exactOptionalPropertyTypes friction; for "shimmering text while the
 * model thinks" we don't need JS animation -- a pure CSS gradient mask
 * is lighter, zero-JS, and looks the same.
 */
import * as React from "react";
import { cn } from "@/lib/utils";

export interface ShimmerProps extends React.HTMLAttributes<HTMLSpanElement> {
  /** Optional duration in seconds. Default 2s. */
  duration?: number;
  /** Spreads wider than the content (useful for placeholder lines). */
  spread?: number;
}

export function Shimmer({
  children,
  className,
  duration = 2,
  spread = 2,
  style,
  ...rest
}: ShimmerProps) {
  return (
    <span
      data-slot="shimmer"
      className={cn(
        "relative inline-block bg-clip-text text-transparent",
        "[background-image:linear-gradient(90deg,var(--muted-foreground)/0%,var(--muted-foreground)/30%,var(--muted-foreground)/60%,var(--muted-foreground)/30%,var(--muted-foreground)/0%)]",
        "[background-size:200%_100%]",
        "[animation-name:talkitdown-shimmer]",
        className,
      )}
      style={
        {
          ...(style ?? {}),
          // CSS vars scoped to this element so the animation duration
          // can be set per-instance.
          ["--shimmer-duration" as string]: `${duration}s`,
          ["--shimmer-spread" as string]: `${spread}`,
        } as React.CSSProperties
      }
      {...rest}
    >
      {children ?? "Thinking…"}
    </span>
  );
}

// Inject the keyframes once per process. React renders the style block
// the first time a Shimmer mounts, then the document-level rule sticks.
if (typeof document !== "undefined" && !document.getElementById("talkitdown-shimmer-keyframes")) {
  const style = document.createElement("style");
  style.id = "talkitdown-shimmer-keyframes";
  style.textContent = `@keyframes talkitdown-shimmer {
    from { background-position: 0% 0; }
    to { background-position: 200% 0; }
  }
  [data-slot="shimmer"] {
    animation-duration: var(--shimmer-duration, 2s);
    animation-iteration-count: infinite;
    animation-timing-function: linear;
  }`;
  document.head.appendChild(style);
}
