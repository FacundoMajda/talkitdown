/**
 * TranscriptChat — Granola-style chat about a transcript using Vercel AI SDK.
 *
 * Uses useElectronChat (useChat + IpcChatTransport) for state management
 * and AI Elements components (Conversation, Message, PromptInput) for UI.
 *
 * ARCHITECTURE:
 *   useElectronChat(transcript) → useChat({ transport: IpcChatTransport })
 *   User types → sendMessage({ text }) → IPC → main process → streamText
 *   → UIMessageChunk → IPC → ReadableStream → useChat → UIMessage[]
 *   → AI Elements render message.parts[]
 */
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from "@/components/ui/ai-elements/conversation";
import {
  Message,
  MessageContent,
  MessageResponse,
} from "@/components/ui/ai-elements/message";
import {
  PromptInput,
  PromptInputTextarea,
  PromptInputSubmit,
} from "@/components/ui/ai-elements/prompt-input";
import { Reasoning } from "@/components/ui/ai-elements/reasoning";
import { useElectronChat } from "@/hooks/useElectronChat";
import { MessageSquare } from "lucide-react";

interface TranscriptChatProps {
  /** The transcript text to chat about. */
  transcript: string;
  /** Session ID for binding artifacts. */
  sessionId?: string | null;
  className?: string;
}

export function TranscriptChat({ transcript, sessionId, className }: TranscriptChatProps) {
  const chatOptions = sessionId ? { id: sessionId } : undefined;
  const { messages, sendMessage, status } = useElectronChat(transcript, chatOptions);

  const handleSubmit = (message: { text: string }) => {
    if (message.text.trim()) {
      sendMessage({ text: message.text });
    }
  };

  return (
    <div className={cn("flex flex-col h-full", className)}>
      <Conversation>
        <ConversationContent>
          {messages.length === 0 ? (
            <ConversationEmptyState
              icon={<MessageSquare className="size-12" />}
              title="Ask about this transcript"
              description="Type a question below to start chatting"
            />
          ) : (
            messages.map((message) => (
              <Message from={message.role} key={message.id}>
                <MessageContent>
                  {message.parts.map((part, i) => {
                    switch (part.type) {
                      case "text":
                        return (
                          <MessageResponse key={`${message.id}-${i}`}>
                            {part.text}
                          </MessageResponse>
                        );
                      case "reasoning":
                        return (
                          <Reasoning key={`${message.id}-${i}`}>
                            {part.text}
                          </Reasoning>
                        );
                      default:
                        return null;
                    }
                  })}
                </MessageContent>
              </Message>
            ))
          )}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>

      <PromptInput onSubmit={handleSubmit} className="mx-2 mb-2">
        <PromptInputTextarea
          placeholder="Ask about this transcript..."
          disabled={status === "streaming" || status === "submitted"}
        />
        <PromptInputSubmit
          status={status === "streaming" ? "streaming" : "ready"}
          disabled={status === "streaming" || status === "submitted"}
        />
      </PromptInput>
    </div>
  );
}

function cn(...classes: (string | boolean | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}
