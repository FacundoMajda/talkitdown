"use client";

/**
 * Minimal AI Elements-style OpenInChat: a dropdown menu with deep-links
 * to ChatGPT, Claude, T3 Chat, v0, and Cursor, each pre-loaded with the
 * supplied query. We use cmdk-style trigger + a native popover via
 * our existing DropdownMenu.
 */
import { Bot, ChevronDown, Sparkles } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";

export interface OpenInChatProps {
  query: string;
  /** Optional trigger label override. Default "Open in chat". */
  label?: string;
  className?: string;
}

const PLATFORMS = [
  {
    key: "chatgpt",
    label: "ChatGPT",
    build: (q: string) =>
      `https://chatgpt.com/?q=${encodeURIComponent(q)}&hints=search`,
    icon: Bot,
  },
  {
    key: "claude",
    label: "Claude",
    build: (q: string) => `https://claude.ai/new?q=${encodeURIComponent(q)}`,
    icon: Sparkles,
  },
  {
    key: "t3",
    label: "T3 Chat",
    build: (q: string) => `https://t3.chat/?q=${encodeURIComponent(q)}`,
    icon: Bot,
  },
  {
    key: "scira",
    label: "Scira AI",
    build: (q: string) => `https://scira.ai/?q=${encodeURIComponent(q)}`,
    icon: Sparkles,
  },
  {
    key: "v0",
    label: "v0",
    build: (q: string) => `https://v0.dev/?q=${encodeURIComponent(q)}`,
    icon: Sparkles,
  },
  {
    key: "cursor",
    label: "Cursor",
    build: (q: string) => `cursor://anysphere.cursor-deeplink/?q=${encodeURIComponent(q)}`,
    icon: Bot,
  },
] as const;

export function OpenInChat({ query, label = "Open in chat", className }: OpenInChatProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" size="sm" className={className}>
          {label}
          <ChevronDown className="h-3 w-3" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuLabel>Open query in…</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {PLATFORMS.map((p) => {
          const Icon = p.icon;
          return (
            <DropdownMenuItem
              key={p.key}
              onSelect={() => {
                window.open(p.build(query), "_blank", "noopener,noreferrer");
              }}
            >
              <Icon className="h-3.5 w-3.5" />
              {p.label}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
