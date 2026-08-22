"use client";

/**
 * AI Elements PromptInput suite — simplified for talkitdown.
 * Provides a textarea + submit button that integrates with useChat's sendMessage.
 */
import { CornerDownLeftIcon } from "lucide-react";
import type { ChatStatus } from "ai";
import {
  type ComponentProps,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
} from "react";
import { cn } from "@/lib/utils";

// ── Types ───────────────────────────────────────────────────────────────────

export interface PromptInputMessage {
  text: string;
}

// ── PromptInput (form wrapper) ──────────────────────────────────────────────

export type PromptInputProps = Omit<ComponentProps<"form">, "onSubmit"> & {
  onSubmit: (message: PromptInputMessage) => void;
};

export const PromptInput = ({
  onSubmit,
  className,
  children,
  ...props
}: PromptInputProps) => {
  const [text, setText] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const handleSubmit = useCallback(
    (e?: FormEvent) => {
      e?.preventDefault();
      if (!text.trim()) return;
      onSubmit({ text: text.trim() });
      setText("");
      // Reset textarea height
      if (textareaRef.current) {
        textareaRef.current.style.height = "auto";
      }
    },
    [text, onSubmit],
  );

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLTextAreaElement>) => {
      // Submit on Enter (without Shift)
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSubmit();
      }
    },
    [handleSubmit],
  );

  const handleInput = useCallback(
    (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      setText(e.target.value);
      // Auto-resize textarea
      const el = e.target;
      el.style.height = "auto";
      el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
    },
    [],
  );

  return (
    <form
      onSubmit={handleSubmit}
      className={cn(
        "relative flex items-end gap-2 rounded-xl border bg-background p-3 shadow-sm",
        className,
      )}
      {...props}
    >
      <PromptInputContext.Provider value={{ text, setText, textareaRef }}>
        {children}
      </PromptInputContext.Provider>
    </form>
  );
};

// ── PromptInputContext ──────────────────────────────────────────────────────

interface PromptInputContextValue {
  text: string;
  setText: (v: string) => void;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
}

const PromptInputContext = createContext<PromptInputContextValue | null>(null);

export const usePromptInputContext = () => {
  const ctx = useContext(PromptInputContext);
  if (!ctx) {
    throw new Error(
      "usePromptInputContext must be used within a PromptInput",
    );
  }
  return ctx;
};

// ── PromptInputTextarea ─────────────────────────────────────────────────────

export type PromptInputTextareaProps = ComponentProps<"textarea">;

export const PromptInputTextarea = ({
  className,
  placeholder = "Type a message...",
  ...props
}: PromptInputTextareaProps) => {
  const { text, setText, textareaRef } = usePromptInputContext();

  return (
    <textarea
      ref={textareaRef}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        // Auto-resize
        const el = e.target;
        el.style.height = "auto";
        el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          // Trigger form submit
          e.currentTarget.form?.requestSubmit();
        }
      }}
      placeholder={placeholder}
      rows={1}
      className={cn(
        "min-h-[44px] flex-1 resize-none bg-transparent text-sm outline-none placeholder:text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
};

// ── PromptInputSubmit ───────────────────────────────────────────────────────

export type PromptInputSubmitProps = ComponentProps<"button"> & {
  status?: ChatStatus;
};

export const PromptInputSubmit = ({
  status,
  disabled,
  className,
  ...props
}: PromptInputSubmitProps) => {
  const { text } = usePromptInputContext();
  const isDisabled = disabled ?? !text.trim();

  return (
    <button
      type="submit"
      disabled={isDisabled}
      className={cn(
        "inline-flex size-8 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    >
      {status === "streaming" ? (
        <span className="size-3 animate-pulse rounded-full bg-current" />
      ) : (
        <CornerDownLeftIcon className="size-3.5" />
      )}
    </button>
  );
};
