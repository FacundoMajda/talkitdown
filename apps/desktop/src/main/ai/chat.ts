/**
 * Chat handler — streams a conversation about a transcript via Vercel AI SDK.
 *
 * Replaces the Python `chat_stream` command. Uses `convertToModelMessages`
 * + `toUIMessageStream` to produce proper UIMessageChunk objects that flow
 * over IPC to the renderer's ChatTransport.
 *
 * ARCHITECTURE (v0.5.4):
 *   Main process: streamText → toUIMessageStream → UIMessageChunk via IPC
 *   Renderer:     ChatTransport → ReadableStream<UIMessageChunk> → useChat → AI Elements
 */
import { streamText, convertToModelMessages } from "ai";
import type { UIMessage } from "ai";
import type { BrowserWindow } from "electron";
import type { LanguageModelV4 } from "@ai-sdk/provider";

export interface ChatRequest {
  streamId: string;
  /** The transcript text — injected as context, NOT as a message. */
  transcript: string;
  /** UIMessage[] from useChat — includes full parts[] history. */
  messages: UIMessage[];
  model: LanguageModelV4;
}

/**
 * Stream a chat response about a transcript.
 *
 * UIMessageChunk objects are sent to the renderer via `ai:stream` IPC events.
 * The renderer's ChatTransport consumes them to build UIMessage[].parts[].
 *
 * System prompt is set via `instructions` (v7 contract) — NOT as a system
 * message in the messages array.
 */
export async function streamChat(
  req: ChatRequest,
  win: BrowserWindow,
): Promise<{ text: string; durationMs: number }> {
  const { streamId, transcript, messages, model } = req;
  const started = Date.now();

  // Convert UIMessage[] → ModelMessage[] (strips parts, builds content arrays)
  const modelMessages = await convertToModelMessages(messages);

  const result = streamText({
    model,
    // v7: use `instructions` for system prompt, NOT a system message
    instructions: `You are a helpful assistant that answers questions about a transcript.

The user will share a transcript and ask questions about it. Answer based ONLY on what the transcript says. If the information is not in the transcript, say so clearly.

Be concise and direct. Quote relevant parts when helpful.

TRANSCRIPT CONTEXT:
${transcript}`,
    messages: modelMessages,
  });

  // Send UIMessageChunk objects via IPC — the renderer's ChatTransport
  // creates a ReadableStream<UIMessageChunk> from these events.
  const uiStream = result.toUIMessageStream();
  for await (const chunk of uiStream) {
    if (win.isDestroyed()) break;
    win.webContents.send("ai:stream", {
      streamId,
      chunk,
    });
  }

  return { text: await result.text, durationMs: Date.now() - started };
}
