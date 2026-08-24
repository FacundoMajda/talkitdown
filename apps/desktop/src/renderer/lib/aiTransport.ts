/**
 * IPC ChatTransport for Vercel AI SDK's useChat hook.
 *
 * Implements ChatTransport<UIMessage> (v7) so useChat() works over Electron IPC.
 *
 * CONTRACT (from source: packages/ai/src/ui/chat-transport.ts):
 *   sendMessages() returns Promise<ReadableStream<UIMessageChunk>>
 *   The stream MUST emit chunks in order:
 *     start → text-start → text-delta → text-end → finish
 *   Each text-start/text-delta/text-end MUST share the same `id` field.
 *   NEVER emit text-delta without a prior text-start for that id.
 *     (source: GitHub issue #11700 — missing text-start crashes processUIMessageStream)
 *
 * ARCHITECTURE:
 *   useChat({ transport }) → transport.sendMessages() → IPC → main process
 *   main process → streamText → toUIMessageStream → IPC chunks → ReadableStream
 *   ReadableStream → useChat → UIMessage[] → AI Elements render message.parts[]
 *
 * IMPORTANT: Do NOT use pipeTo() on the returned ReadableStream — it locks
 * the stream and prevents processUIMessageStream from reading it. Cleanup
 * happens in the terminal chunk handler and abort handler.
 */
import type { ChatTransport, UIMessage, UIMessageChunk } from "ai";

export interface IpcChatTransportConfig {
  /** The transcript text — sent as context for the chat. */
  transcript: string;
}

/**
 * ChatTransport that bridges useChat to the Electron main process via IPC.
 *
 * The main process sends UIMessageChunk objects via ai:stream events.
 * This transport collects them into a ReadableStream that useChat consumes.
 */
export class IpcChatTransport implements ChatTransport<UIMessage> {
  private transcript: string;

  constructor(config: IpcChatTransportConfig) {
    this.transcript = config.transcript;
  }

  /**
   * Send messages to the main process and return a ReadableStream<UIMessageChunk>.
   *
   * Called by useChat (via AbstractChat.makeRequest) when the user submits or regenerates.
   * The main process runs streamText() → toUIMessageStream() and sends chunks
   * back via IPC ai:stream events.
   *
   * CRITICAL: Do NOT call pipeTo() on this stream. useChat's processUIMessageStream
   * needs to read from it directly. pipeTo() locks the stream and causes a deadlock.
   * Cleanup is handled by unsubscribing in the terminal chunk handler.
   */
  async sendMessages(options: {
    trigger: "submit-message" | "regenerate-message";
    chatId: string;
    messageId: string | undefined;
    messages: UIMessage[];
    abortSignal: AbortSignal | undefined;
    [key: string]: unknown;
  }): Promise<ReadableStream<UIMessageChunk>> {
    const { chatId, messages, abortSignal } = options;

    let controller: ReadableStreamDefaultController<UIMessageChunk> | null = null;
    let subscribed = true;

    const stream = new ReadableStream<UIMessageChunk>({
      start: (c) => {
        controller = c;
      },
      cancel: () => {
        // useChat calls stream.cancel() when it stops reading (e.g. user presses stop).
        // Unsubscribe IPC listener and cancel main process stream.
        if (subscribed) {
          subscribed = false;
          unsubscribe();
          window.talkitdown.aiCancel({ streamId: chatId }).catch(() => {});
        }
      },
    });

    // Register IPC listener BEFORE calling aiChat to avoid race conditions.
    // The main process may send chunks synchronously after receiving the IPC call.
    const unsubscribe = window.talkitdown.onAiStream((event) => {
      if (event.streamId !== chatId) return;
      if (!controller) return;

      const chunk = event.chunk;
      if (!chunk) return;

      // Enqueue the UIMessageChunk into the ReadableStream.
      // Chunks arrive in order: start → text-start → text-delta* → text-end → finish
      // processUIMessageStream in useChat requires this exact ordering.
      controller.enqueue(chunk as UIMessageChunk);

      // Close on terminal chunks — this signals useChat that the stream is done.
      // Also unsubscribe the IPC listener since no more chunks will arrive.
      if (
        chunk.type === "finish" ||
        chunk.type === "error" ||
        chunk.type === "abort"
      ) {
        try {
          controller.close();
        } catch {
          // Already closed — ignore
        }
        controller = null;
        if (subscribed) {
          subscribed = false;
          unsubscribe();
        }
      }
    });

    // Send messages to main process via IPC.
    // aiChat returns immediately (async invoke); chunks arrive via onAiStream.
    const aiChatArgs: {
      streamId: string;
      transcript: string;
      messages: Array<{ id: string; role: string; parts: unknown[] }>;
      trigger?: "submit-message" | "regenerate-message";
      messageId?: string;
    } = {
      streamId: chatId,
      transcript: this.transcript,
      messages: messages.map((m) => ({
        id: m.id,
        role: m.role,
        parts: m.parts,
      })),
    };
    if (options.trigger) aiChatArgs.trigger = options.trigger;
    if (options.messageId) aiChatArgs.messageId = options.messageId;
    window.talkitdown.aiChat(aiChatArgs);

    // Handle abort signal — cancel main process stream and close our ReadableStream
    abortSignal?.addEventListener(
      "abort",
      () => {
        window.talkitdown.aiCancel({ streamId: chatId }).catch(() => {});
        try {
          controller?.close();
        } catch {
          // Already closed
        }
        controller = null;
        if (subscribed) {
          subscribed = false;
          unsubscribe();
        }
      },
      { once: true },
    );

    return stream;
  }

  /**
   * Reconnect to an in-progress stream.
   * Not supported in Electron IPC — return null.
   */
  async reconnectToStream(): Promise<ReadableStream<UIMessageChunk> | null> {
    return null;
  }
}
