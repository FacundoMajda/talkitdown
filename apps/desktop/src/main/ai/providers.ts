/**
 * Provider factory — creates Vercel AI SDK providers from talkitdown settings.
 *
 * Replaces the Python enhancer.py provider resolution with a single, typed,
 * testable layer. Every provider goes through `createOpenAICompatible()` so
 * Command Code, MiniMax, OpenRouter, and any other OpenAI-compatible gateway
 * work out of the box. Direct providers (OpenAI, Anthropic) can be added
 * later as dedicated `@ai-sdk/*` adapters.
 */
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModelV4 } from "@ai-sdk/provider";

// ---------------------------------------------------------------------------
// Known provider base URLs (mirrors llmProviders.ts on the renderer side).
// Only the renderer needs the full curated list; the main process needs
// enough to resolve a base URL from a provider key.
// ---------------------------------------------------------------------------
const KNOWN_BASE_URLS: Record<string, string> = {
  openai: "https://api.openai.com/v1",
  anthropic: "https://api.anthropic.com/v1",
  commandcode: "https://api.commandcode.ai/provider/v1",
  deepseek: "https://api.deepseek.com/v1",
  groq: "https://api.groq.com/openai/v1",
  mistral: "https://api.mistral.ai/v1",
  openrouter: "https://openrouter.ai/api/v1",
  together: "https://api.together.xyz/v1",
  fireworks: "https://api.fireworks.ai/inference/v1",
  perplexity: "https://api.perplexity.ai",
  xai: "https://api.x.ai/v1",
  bigmodel: "https://open.bigmodel.cn/api/paas/v4",
  minimax: "https://api.minimax.chat/v1",
  huggingface: "https://api-inference.huggingface.co/v1",
};

export interface ProviderSettings {
  provider: string;
  model: string;
  baseUrl?: string | undefined;
  apiKey: string;
  timeout?: number | undefined;
}

/**
 * Create a Vercel AI SDK LanguageModel from talkitdown settings.
 *
 * The returned model can be passed directly to `streamText()` or
 * `generateText()` from the `ai` package.
 */
export function createModel(settings: ProviderSettings): LanguageModelV4 {
  const baseURL =
    settings.baseUrl || KNOWN_BASE_URLS[settings.provider] || "https://api.openai.com/v1";

  const client = createOpenAICompatible({
    name: settings.provider,
    apiKey: settings.apiKey,
    baseURL,
  });

  // OpenAI-compatible providers expect the full model ID (e.g.
  // "xiaomi/mimo-v2.5" for Command Code). The `client()` function
  // returns a LanguageModelV4 that the AI SDK can use directly.
  return client(settings.model);
}

/**
 * Fast reachability probe — a minimal chat completion with max_tokens=1.
 * Returns HTTP status code and a human-readable hint.
 */
export async function checkHealth(
  settings: ProviderSettings,
  timeoutMs = 12_000,
): Promise<{ available: boolean; status_code: number | null; hint: string }> {
  const baseURL =
    settings.baseUrl || KNOWN_BASE_URLS[settings.provider] || "https://api.openai.com/v1";

  try {
    const res = await fetch(`${baseURL}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${settings.apiKey}`,
      },
      body: JSON.stringify({
        model: settings.model,
        messages: [{ role: "user", content: "hi" }],
        max_tokens: 1,
        stream: false,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (res.ok) return { available: true, status_code: res.status, hint: "OK" };
    if (res.status === 401) return { available: false, status_code: 401, hint: "Invalid API key" };
    if (res.status === 404) return { available: false, status_code: 404, hint: "Wrong base URL or model" };
    if (res.status === 429) return { available: false, status_code: 429, hint: "Rate limited" };

    return { available: false, status_code: res.status, hint: `HTTP ${res.status}` };
  } catch (err: unknown) {
    if (err instanceof Error && err.name === "TimeoutError") {
      return { available: false, status_code: null, hint: "Timeout" };
    }
    return { available: false, status_code: null, hint: String(err) };
  }
}

/**
 * List available models from the provider's /models endpoint.
 * Returns [{id, name}] — empty array if the provider doesn't support it.
 */
export async function listModels(
  settings: ProviderSettings,
  timeoutMs = 10_000,
): Promise<Array<{ id: string; name: string }>> {
  const baseURL =
    settings.baseUrl || KNOWN_BASE_URLS[settings.provider] || "https://api.openai.com/v1";

  try {
    const res = await fetch(`${baseURL}/models`, {
      headers: { Authorization: `Bearer ${settings.apiKey}` },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return [];

    const data = (await res.json()) as { data?: Array<{ id: string; name?: string }> };
    return (data.data ?? []).map((m) => ({
      id: m.id,
      name: m.name ?? m.id,
    }));
  } catch {
    return [];
  }
}
