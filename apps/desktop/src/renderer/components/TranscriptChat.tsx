/**
 * TranscriptChat — Granola-style chat with a transcript. The user asks
 * questions and the LLM answers based on the transcript content. Responses
 * stream in via the same SUMMARIZE_STREAM plumbing as summaries.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Message, MessageContent, MessageResponse } from "@/components/ui/ai-elements/message";
import { Reasoning } from "@/components/ui/ai-elements/reasoning";
import { Shimmer } from "@/components/ui/ai-elements/shimmer";
import { Sources } from "@/components/ui/ai-elements/sources";
import * as engineService from "@/services/engine";
import { useEngineStore } from "@/stores/useEngineStore";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  reasoning?: string;
  sources?: Array<{ href: string; title: string }>;
  streaming?: boolean;
}

interface TranscriptChatProps {
  /** The transcript text to chat about. */
  transcript: string;
  /** Session ID for binding artifacts. */
  sessionId?: string | null;
  className?: string;
}

export function TranscriptChat({ transcript, sessionId, className }: TranscriptChatProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const summaryStream = useEngineStore((s) => s.summaryStream);
  const beginSummaryStream = useEngineStore((s) => s.beginSummaryStream);
  const appendSummaryDelta = useEngineStore((s) => s.appendSummaryDelta);
  const finishSummaryStream = useEngineStore((s) => s.finishSummaryStream);

  // Auto-scroll to bottom when messages change
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  // Watch for stream completion
  useEffect(() => {
    if (summaryStream && summaryStream.error !== null) {
      // Stream finished (with or without error)
      setMessages((prev) =>
        prev.map((msg) =>
          msg.streaming
            ? { ...msg, streaming: false, content: summaryStream.text || msg.content }
            : msg,
        ),
      );
      setIsStreaming(false);
    }
  }, [summaryStream]);

  const handleSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const question = input.trim();
      if (!question || isStreaming) return;

      // Add user message
      const userMsg: ChatMessage = {
        id: `user-${Date.now()}`,
        role: "user",
        content: question,
      };

      // Add placeholder assistant message
      const assistantMsg: ChatMessage = {
        id: `assistant-${Date.now()}`,
        role: "assistant",
        content: "",
        streaming: true,
      };

      setMessages((prev) => [...prev, userMsg, assistantMsg]);
      setInput("");
      setIsStreaming(true);

      // Build history from previous messages
      const history = messages
        .filter((m) => !m.streaming)
        .map((m) => ({ role: m.role, content: m.content }));

      // Start the stream
      const streamId = `chat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      beginSummaryStream(streamId, "chat");
      void engineService.chatStream(streamId, transcript, question, history);
    },
    [input, isStreaming, messages, transcript, beginSummaryStream],
  );

  return (
    <div className={cn("flex flex-col h-full", className)}>
      {/* Chat messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-2 py-2 space-y-3">
        {messages.length === 0 && (
          <div className="flex h-full items-center justify-center">
            <p className="text-sm text-muted-foreground text-center">
              Ask a question about this transcript.
            </p>
          </div>
        )}
        {messages.map((msg) => (
          <Message key={msg.id} from={msg.role}>
            <MessageContent>
              {msg.role === "assistant" && msg.streaming && msg.content.length === 0 ? (
                <Shimmer className="h-8 w-full">Thinking...</Shimmer>
              ) : (
                <>
                  {msg.reasoning && (
                    <Reasoning duration={2}>{msg.reasoning}</Reasoning>
                  )}
                  <MessageResponse>{msg.content}</MessageResponse>
                  {msg.sources && msg.sources.length > 0 && (
                    <Sources sources={msg.sources} />
                  )}
                </>
              )}
            </MessageContent>
          </Message>
        ))}
      </div>

      {/* Input */}
      <form onSubmit={handleSubmit} className="flex gap-2 border-t border-border/40 px-2 py-2">
        <Input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about this transcript..."
          disabled={isStreaming}
          className="flex-1"
        />
        <Button type="submit" size="icon" disabled={!input.trim() || isStreaming}>
          <Send className="h-4 w-4" />
        </Button>
      </form>
    </div>
  );
}

function cn(...classes: (string | boolean | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}
