"use client";

import * as React from "react";
import { Check, Copy } from "lucide-react";

export function InstallLine({ command }: { command: string }) {
  const [copied, setCopied] = React.useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      return;
    }
  };

  return (
    <code className="t-meta inline-flex max-w-full items-center gap-2 overflow-x-auto rounded-lg border border-border bg-card px-3 py-2 text-foreground">
      <span className="whitespace-nowrap">{command}</span>
      <button
        type="button"
        onClick={copy}
        aria-label="Copy install command"
        className="shrink-0 text-muted-foreground transition-colors hover:text-primary"
      >
        {copied ? (
          <Check className="size-3.5 text-emerald-600" />
        ) : (
          <Copy className="size-3.5" />
        )}
      </button>
    </code>
  );
}
