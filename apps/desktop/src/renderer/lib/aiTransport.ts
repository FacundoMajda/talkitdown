/**
 * IPC ChatTransport for Vercel AI SDK's useChat hook.
 *
 * Implements the ChatTransport<UIMessage> interface (v7) so that useChat()
 * works over Electron IPC instead of HTTP. The transport:
 *
 * 1. Sends UIMessage[] to the main process via window.talkitdown.aiChat()
 * 2. Receives UIMessageChunk objects via window.talkitdown.onAiStream()
 * 3. Feeds them into a ReadableStream<UIMessageChunk> that useChat consumes
 *
 * ARCHITECTURE:
 *   useChat({ transport }) → transport.sendMessages() → IPC → main process
 *   main process → streamText → toUIMessageStream → IPC → ReadableStream → useChat
 *
 * This is the Electron equivalent of DefaultChatTransport (HTTP) or
 * DirectChatTransport (in-process). Same interface, different delivery.
 */
import type { ChatTransport, UIMessage, UIMessageChunk } from "ai";

export interface IpcChatTransportConfig {
  /** The transcript text — sent as context for the chat. */
  transcript: string;
}

/**
 * ChatTransport that bridges useChat to the Electron main process via IPC.
 *
 * Usage:
 * ```tsx
 * const transport = new IpcChatTransport({ transcript: "..." });
 * const { messages, sendMessage, status } = useChat({ transport });
 * ```
 */
export class IpcChatTransport implements ChatTransport<UIMessage> {
  private transcript: string;

  constructor(config: IpcChatTransportConfig) {
    this.transcript = config.transcript;
  }

  /**
   * Send messages to the main process and return a ReadableStream<UIMessageChunk>.
   *
   * This is called by useChat when the user submits a message or regenerates.
   * The main process runs streamText() → toUIMessageStream() and sends chunks
   * back via IPC. We collect them into a ReadableStream that useChat consumes.
   */
  async sendMessages(options: {
    trigger: "submit-message" | "regenerate-message";
    chatId: string;
    messageId: string | undefined;
    messages: UIMessage[];
    abortSignal: AbortSignal | undefined;
  }): Promise<ReadableStream<UIMessageChunk>> {
    const { chatId, messages, abortSignal } = options;
    let controller: ReadableStreamDefaultController<UIMessageChunk> | null = null;

    const stream = new ReadableStream<UIMessageChunk>({
      start: (c) => {
        controller = c;
      },
    });

    // Send messages to main process via IPC
    window.talkitdown.aiChat({
      streamId: chatId,
      transcript: this.transcript,
      messages: messages.map((m) => ({
        id: m.id,
        role: m.role,
        parts: m.parts,
      })),
    });

    // Listen for UIMessageChunk objects from main process
    const unsubscribe = window.talkitdown.onAiStream((event) => {
      if (event.streamId !== chatId) return;

      if (!controller) return;

      const chunk = event.chunk;
      if (!chunk) return;

      // Enqueue the chunk into the ReadableStream
      controller.enqueue(chunk as UIMessageChunk);

      // Close on terminal chunks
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
      }
    });

    // Handle abort signal
    abortSignal?.addEventListener("abort", () => {
      window.talkitdown.aiCancel({ streamId: chatId }).catch(() => {});
      try {
        controller?.close();
      } catch {
        // Already closed
      }
      controller = null;
      unsubscribe();
    });

    // Cleanup when stream ends naturally
    stream.pipeTo(
      new WritableStream({
        close: () => unsubscribe(),
        abort: () => {
          window.talkitdown.aiCancel({ streamId: chatId }).catch(() => {});
          unsubscribe();
        },
      }),
    ).catch(() => {});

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
