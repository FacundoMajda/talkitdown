/**
 * useElectronChat — useChat hook wired to Electron IPC transport.
 *
 * This is the primary hook for chat functionality in talkitdown. It wraps
 * @ai-sdk/react's useChat with an IpcChatTransport that bridges to the
 * main process where the LLM lives.
 *
 * ARCHITECTURE:
 *   Component → useElectronChat(transcript) → useChat({ transport })
 *   transport.sendMessages() → IPC → main process → streamText → UIMessageChunk
 *   UIMessageChunk → IPC → ReadableStream → useChat → UIMessage[] → AI Elements
 *
 * Usage:
 * ```tsx
 * const { messages, sendMessage, status } = useElectronChat(transcript);
 *
 * // Render with AI Elements:
 * messages.map(m => (
 *   <Message from={m.role} key={m.id}>
 *     <MessageContent>
 *       {m.parts.map((part, i) =>
 *         part.type === "text" ? <MessageResponse key={i}>{part.text}</MessageResponse> : null
 *       )}
 *     </MessageContent>
 *   </Message>
 * ))
 * ```
 */
import { useMemo } from "react";
import { useChat } from "@ai-sdk/react";
import { IpcChatTransport } from "@/lib/aiTransport";

/**
 * useChat hook wired to Electron's IPC transport.
 *
 * @param transcript - The transcript text to provide as context for the chat.
 * @param options - Optional useChat options (id, onFinish, onError, etc.)
 * @returns The same interface as useChat: messages, sendMessage, status, etc.
 */
export function useElectronChat(
  transcript: string,
  options?: {
    id?: string;
    onFinish?: (args: { messages: Array<{ role: string; parts: unknown[] }> }) => void;
    onError?: (error: Error) => void;
  },
) {
  // Create transport once per transcript — memoize to avoid recreating on every render
  const transport = useMemo(
    () => new IpcChatTransport({ transcript }),
    [transcript],
  );

  // Build options object — only include defined values to satisfy exactOptionalPropertyTypes
  const chatOptions = useMemo(() => {
    const opts: Record<string, unknown> = { transport };
    if (options?.id !== undefined) opts.id = options.id;
    if (options?.onFinish !== undefined) opts.onFinish = options.onFinish;
    if (options?.onError !== undefined) opts.onError = options.onError;
    return opts;
  }, [transport, options?.id, options?.onFinish, options?.onError]);

  return useChat(chatOptions);
}
