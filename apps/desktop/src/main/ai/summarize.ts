/**
 * Summarize handler — template-aware transcript processing via Vercel AI SDK.
 *
 * Replaces the Python `summarize_stream` / `summarize_structured` commands.
 * Templates define system prompts + user instructions with placeholders
 * for transcript content. Uses `toUIMessageStream` for proper
 * UIMessageChunk streaming over IPC.
 *
 * ARCHITECTURE (v0.5.4):
 *   Main process: streamText → toUIMessageStream → UIMessageChunk via IPC
 *   Renderer:     useAiSummarize hook consumes chunks → MessageResponse
 */
import { streamText } from "ai";
import type { BrowserWindow } from "electron";
import type { LanguageModelV4 } from "@ai-sdk/provider";

// ---------------------------------------------------------------------------
// Built-in templates (mirrors engine/summaries/templates.py)
// ---------------------------------------------------------------------------
export interface LlmTemplate {
  id: string;
  label: string;
  description: string;
  output_format: "markdown" | "json";
  system_prompt: string;
  user_instructions: string;
  max_output_tokens: number;
  built_in: boolean;
}

export const BUILT_IN_TEMPLATES: LlmTemplate[] = [
  {
    id: "clean",
    label: "Clean Transcript",
    description: "Remove filler words, fix grammar, preserve meaning",
    output_format: "markdown",
    system_prompt:
      "You are a transcript editor. Clean the transcript by removing filler words (um, uh, so, like, you know), fixing grammar, and improving clarity. Preserve the original meaning and all substantive content. Do not add information that isn't in the transcript.",
    user_instructions:
      "Clean this transcript. Remove filler words, fix grammar, preserve all content:\n\n{transcript}",
    max_output_tokens: 4096,
    built_in: true,
  },
  {
    id: "meeting",
    label: "Meeting Notes",
    description: "Structured meeting summary with decisions and action items",
    output_format: "markdown",
    system_prompt:
      "You are a meeting notes assistant. Create structured meeting notes with: Summary, Key Points, Decisions Made, Action Items (with owners if mentioned), and Open Questions.",
    user_instructions:
      "Create meeting notes from this transcript:\n\n{transcript}",
    max_output_tokens: 4096,
    built_in: true,
  },
  {
    id: "action_items",
    label: "Action Items",
    description: "Extract action items with owners and deadlines",
    output_format: "markdown",
    system_prompt:
      "You are an action item extractor. Find every action item, task, or follow-up mentioned. For each, identify: the action, who is responsible (if mentioned), and any deadline (if mentioned).",
    user_instructions:
      "Extract action items from this transcript:\n\n{transcript}",
    max_output_tokens: 2048,
    built_in: true,
  },
  {
    id: "standup",
    label: "Standup Update",
    description: "Generate a standup update from the transcript",
    output_format: "markdown",
    system_prompt:
      "You are a standup assistant. Generate a standup update with: What was done, What is planned, Any blockers or dependencies.",
    user_instructions:
      "Generate a standup update from this transcript:\n\n{transcript}",
    max_output_tokens: 1024,
    built_in: true,
  },
];

// ---------------------------------------------------------------------------
// Template resolution
// ---------------------------------------------------------------------------

function resolveTemplate(
  templateId: string,
  customTemplate?: LlmTemplate | null,
): LlmTemplate {
  if (customTemplate) return customTemplate;
  const found = BUILT_IN_TEMPLATES.find((t) => t.id === templateId);
  if (found) return found;
  return BUILT_IN_TEMPLATES[0]!;
}

// ---------------------------------------------------------------------------
// Streaming summarize
// ---------------------------------------------------------------------------

export interface SummarizeRequest {
  streamId: string;
  transcript: string;
  templateId: string;
  customTemplate?: LlmTemplate | null;
  notes?: string;
  model: LanguageModelV4;
}

export interface SummarizeResult {
  text: string;
  json: unknown | null;
  format: "markdown" | "json" | null;
  template_id: string;
  durationMs: number;
}

/**
 * Stream a template-aware summary. UIMessageChunk objects are sent to the
 * renderer via `ai:stream` IPC events.
 *
 * Uses `instructions` for system prompt (v7 contract) and a single user
 * message with the template's user instructions + transcript.
 */
export async function streamSummarize(
  req: SummarizeRequest,
  win: BrowserWindow,
): Promise<SummarizeResult> {
  const { streamId, transcript, templateId, customTemplate, notes, model } = req;
  const started = Date.now();
  const template = resolveTemplate(templateId, customTemplate);

  // Build user message from template instructions
  const userContent = template.user_instructions
    .replace("{transcript}", transcript)
    .replace("{notes}", notes || "");

  const result = streamText({
    model,
    // v7: use `instructions` for system prompt
    instructions: template.system_prompt,
    messages: [{ role: "user", content: userContent }],
  });

  // Send UIMessageChunk objects via IPC
  const uiStream = result.toUIMessageStream();
  for await (const chunk of uiStream) {
    if (win.isDestroyed()) break;
    win.webContents.send("ai:stream", {
      streamId,
      chunk,
      // Extra metadata for the renderer's summarize hook
      kind: "summarize",
      format: template.output_format,
      templateId: template.id,
    });
  }

  const text = await result.text;

  // Parse JSON if the template expects it
  let json: unknown = null;
  if (template.output_format === "json") {
    try {
      const cleaned = text
        .replace(/^```json\s*/i, "")
        .replace(/\s*```$/i, "")
        .trim();
      json = JSON.parse(cleaned);
    } catch {
      json = null;
    }
  }

  return {
    text,
    json,
    format: template.output_format,
    template_id: template.id,
    durationMs: Date.now() - started,
  };
}
