"use client";

/**
 * Minimal AI Elements-style Message suite (lean, no Shiki/streamdown).
 *
 * Why we re-implemented this instead of using the upstream ai-elements
 * components directly: the upstream `message.tsx` pulls in `streamdown` +
 * `@streamdown/code` (Shiki) which has a hard type collision under
 * `exactOptionalPropertyTypes: true` (BundledLanguage mismatch between the
 * shiki copies) and adds a few hundred KB of highlighter to the renderer
 * bundle. For talkitdown's summary renderer we just need a styled
 * "from assistant" bubble with a markdown-ish prose body -- the
 * AI Elements visual conventions, none of the Shiki cost.
 */
import * as React from "react";
import { cn } from "@/lib/utils";

export type MessageRole = "user" | "assistant" | "system";

export interface MessageProps extends React.HTMLAttributes<HTMLDivElement> {
  from: MessageRole;
}

const ROLE_CLASSES: Record<MessageRole, string> = {
  user: "bg-muted/40 border border-border/60",
  assistant: "bg-background border border-border/60",
  system: "bg-muted/20 border border-dashed border-border/60",
};

export function Message({ from, className, ...rest }: MessageProps) {
  return (
    <div
      data-role={from}
      className={cn(
        "group flex w-full max-w-full flex-col gap-2 rounded-xl px-4 py-3 text-sm",
        ROLE_CLASSES[from],
        className,
      )}
      {...rest}
    />
  );
}

export interface MessageContentProps extends React.HTMLAttributes<HTMLDivElement> {}

export function MessageContent({ className, ...rest }: MessageContentProps) {
  return <div className={cn("flex min-w-0 flex-1 flex-col gap-1.5", className)} {...rest} />;
}

export interface MessageResponseProps extends React.HTMLAttributes<HTMLDivElement> {
  children?: React.ReactNode;
}

/** Lightweight markdown renderer for the summary stream. Supports paragraphs,
 *  ordered/unordered lists, fenced code blocks (no syntax highlighting --
 *  just a styled <pre>), inline code, bold, italic, and links. Streaming
 *  works fine: the caller re-renders as `children` grows. */
export function MessageResponse({ children, className, ...rest }: MessageResponseProps) {
  return (
    <div
      className={cn(
        "prose prose-sm dark:prose-invert max-w-none text-sm leading-relaxed",
        "[&_p]:my-1.5 [&_ul]:my-1.5 [&_ol]:my-1.5",
        "[&_li]:my-0.5 [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-2",
        "[&_strong]:font-semibold [&_em]:italic",
        "[&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:py-0.5 [&_code]:text-[0.85em]",
        "[&_pre]:rounded-md [&_pre]:bg-muted [&_pre]:p-3 [&_pre]:my-2 [&_pre]:overflow-x-auto",
        "[&_pre_code]:bg-transparent [&_pre_code]:p-0",
        "[&_h1]:mt-3 [&_h1]:text-base [&_h1]:font-semibold",
        "[&_h2]:mt-3 [&_h2]:text-sm [&_h2]:font-semibold",
        "[&_h3]:mt-2 [&_h3]:text-sm [&_h3]:font-medium",
        className,
      )}
      {...rest}
    >
      {typeof children === "string" ? <MarkdownLite source={children} /> : children}
    </div>
  );
}

/** A heading rendered above the message. Visible to screen readers, used
 *  for the "AI summary" eyebrow above the streaming message bubble. */
export interface MessageLabelProps extends React.HTMLAttributes<HTMLDivElement> {}

export function MessageLabel({ className, ...rest }: MessageLabelProps) {
  return (
    <div
      className={cn(
        "text-[10px] font-medium tracking-wider text-muted-foreground/70 uppercase",
        className,
      )}
      {...rest}
    />
  );
}

// ---------- minimal markdown ----------

/** Just enough markdown for AI summaries: handles paragraphs, lists, code
 *  blocks, inline code, bold, italic, and links. Stays tiny and streaming-
 *  friendly (re-renders cheaply as the text grows). */
function MarkdownLite({ source }: { source: string }) {
  const blocks = useMemo(() => splitBlocks(source), [source]);
  return (
    <>
      {blocks.map((block, i) => (
        <Block key={i} block={block} />
      ))}
    </>
  );
}

function useMemo<T>(fn: () => T, deps: unknown[]): T {
  return React.useMemo(fn, deps); // re-export for the helper above
}

type Block =
  | { kind: "p"; lines: string[] }
  | { kind: "ul"; items: string[] }
  | { kind: "ol"; items: string[] }
  | { kind: "code"; lines: string[] }
  | { kind: "h"; level: 1 | 2 | 3; text: string }
  | { kind: "blank" };

function splitBlocks(src: string): Block[] {
  const lines = src.split("\n");
  const out: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? "";
    if (line.startsWith("```")) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !(lines[i] ?? "").startsWith("```")) {
        code.push(lines[i] ?? "");
        i++;
      }
      i++;
      out.push({ kind: "code", lines: code });
      continue;
    }
    if (/^#{1,3}\s+/.test(line)) {
      const m = /^(#{1,3})\s+(.*)$/.exec(line);
      if (m) {
        const len = m[1]?.length ?? 1;
        out.push({ kind: "h", level: Math.min(3, len) as 1 | 2 | 3, text: m[2] ?? "" });
        i++;
        continue;
      }
    }
    if (/^[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i] ?? "")) {
        items.push((lines[i] ?? "").replace(/^[-*]\s+/, ""));
        i++;
      }
      out.push({ kind: "ul", items });
      continue;
    }
    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i] ?? "")) {
        items.push((lines[i] ?? "").replace(/^\d+\.\s+/, ""));
        i++;
      }
      out.push({ kind: "ol", items });
      continue;
    }
    if (line.trim() === "") {
      out.push({ kind: "blank" });
      i++;
      continue;
    }
    const para: string[] = [line];
    i++;
    while (i < lines.length) {
      const cur = lines[i] ?? "";
      if (cur.trim() === "" || /^(#{1,3}\s+|[-*]\s+|\d+\.\s+|```)/.test(cur)) break;
      para.push(cur);
      i++;
    }
    out.push({ kind: "p", lines: para });
  }
  return out;
}

function Block({ block }: { block: Block }) {
  if (block.kind === "blank") return null;
  if (block.kind === "p") {
    return <p>{renderInline(block.lines.join(" "))}</p>;
  }
  if (block.kind === "ul") {
    return (
      <ul>
        {block.items.map((it, i) => (
          <li key={i}>{renderInline(it)}</li>
        ))}
      </ul>
    );
  }
  if (block.kind === "ol") {
    return (
      <ol>
        {block.items.map((it, i) => (
          <li key={i}>{renderInline(it)}</li>
        ))}
      </ol>
    );
  }
  if (block.kind === "code") {
    return (
      <pre>
        <code>{block.lines.join("\n")}</code>
      </pre>
    );
  }
  if (block.kind === "h") {
    if (block.level === 1) return <h1>{renderInline(block.text)}</h1>;
    if (block.level === 2) return <h2>{renderInline(block.text)}</h2>;
    return <h3>{renderInline(block.text)}</h3>;
  }
  return null;
}

/** Renders inline markdown (bold/italic/code/link) by splitting on regex
 *  matches so streaming updates don't re-parse the whole string. */
function renderInline(text: string): React.ReactNode {
  const tokens: React.ReactNode[] = [];
  let i = 0;
  let key = 0;
  const patterns: { re: RegExp; cls?: string; href?: (m: string) => string }[] = [
    { re: /`([^`]+)`/, cls: "font-mono" },
    { re: /\*\*([^*]+)\*\*/, cls: "font-semibold" },
    { re: /\*([^*]+)\*/, cls: "italic" },
    { re: /\[([^\]]+)\]\(([^)]+)\)/, href: (m) => m.match(/\[([^\]]+)\]\(([^)]+)\)/)?.[2] ?? "#" },
  ];
  while (i < text.length) {
    let matched = false;
    for (const p of patterns) {
      const m = p.re.exec(text.slice(i));
      if (m && m.index === 0) {
        if (p.href) {
          tokens.push(
            <a key={key++} href={p.href(m[0])} target="_blank" rel="noreferrer noopener">
              {m[1]}
            </a>,
          );
        } else {
          tokens.push(<span key={key++} className={p.cls}>{m[1]}</span>);
        }
        i += m[0].length;
        matched = true;
        break;
      }
    }
    if (!matched) {
      // Consume up to the next special char.
      const rest = text.slice(i);
      const next = rest.search(/[`*[]/);
      const chunk = next === -1 ? rest : rest.slice(0, next);
      if (chunk) tokens.push(<span key={key++}>{chunk}</span>);
      i += chunk.length || 1;
    }
  }
  return tokens;
}
