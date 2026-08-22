/**
 * LLM provider registry — kept in sync with engine/summaries/enhancer.py's
 * _KNOWN_BASE_URLS. Each provider has its default base URL, category,
 * and curated model list from models.dev (2026-08-19).
 */
export type LlmProviderCategory = "local" | "custom" | "third-party";

export interface LlmProviderOption {
  value: string;
  label: string;
  category: LlmProviderCategory;
  /** Default base URL for this provider. Empty = user must supply. */
  defaultBaseUrl: string;
}

export const LLM_PROVIDERS: LlmProviderOption[] = [
  { value: "ollama", label: "Ollama", category: "local", defaultBaseUrl: "http://localhost:11434" },
  { value: "openai_compat", label: "Custom endpoint (OpenAI-compatible)", category: "custom", defaultBaseUrl: "" },
  { value: "commandcode", label: "Command Code", category: "third-party", defaultBaseUrl: "https://api.commandcode.ai/provider/v1" },
  { value: "openai", label: "OpenAI", category: "third-party", defaultBaseUrl: "https://api.openai.com/v1" },
  { value: "groq", label: "Groq", category: "third-party", defaultBaseUrl: "https://api.groq.com/openai/v1" },
  { value: "minimax", label: "MiniMax", category: "third-party", defaultBaseUrl: "https://api.minimax.io/v1" },
  { value: "openrouter", label: "OpenRouter", category: "third-party", defaultBaseUrl: "https://openrouter.ai/api/v1" },
  { value: "deepseek", label: "DeepSeek", category: "third-party", defaultBaseUrl: "https://api.deepseek.com/v1" },
  { value: "mistral", label: "Mistral", category: "third-party", defaultBaseUrl: "https://api.mistral.ai/v1" },
  { value: "google", label: "Google (Gemini)", category: "third-party", defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta" },
  { value: "xai", label: "xAI (Grok)", category: "third-party", defaultBaseUrl: "https://api.x.ai/v1" },
  { value: "cohere", label: "Cohere", category: "third-party", defaultBaseUrl: "https://api.cohere.com/v1" },
];

/** Curated model suggestions per provider from models.dev (2026-08-19).
 *  The user can always type a custom model name. */
export const PROVIDER_MODELS: Record<string, string[]> = {
  ollama: [
    "llama3.2", "llama3.2:3b", "llama3.1", "mistral", "mixtral",
    "phi3", "gemma2", "qwen2.5", "deepseek-r1",
  ],
  commandcode: [
    // IDs verificados contra GET /provider/v1/models (2026-08-22).
    // Anthropic (sin prefijo de org en Command Code)
    "claude-sonnet-5", "claude-fable-5", "claude-opus-5", "claude-opus-4-8",
    "claude-opus-4-7", "claude-haiku-4-5-20251001",
    // OpenAI
    "gpt-5.6-sol", "gpt-5.6-terra", "gpt-5.6-luna", "gpt-5.5", "gpt-5.4",
    "gpt-5.3-codex", "gpt-5.4-mini",
    // DeepSeek
    "deepseek/deepseek-v4-flash", "deepseek/deepseek-v4-pro",
    "deepseek/deepseek-v4-flash-vision-exp",
    // Moonshot (case-sensitive, con prefijo)
    "moonshotai/Kimi-K3", "moonshotai/Kimi-K2.7-Code", "moonshotai/Kimi-K2.6",
    // GLM
    "zai-org/GLM-5.3", "zai-org/GLM-5.2", "zai-org/GLM-5.2-Fast",
    // Qwen
    "Qwen/Qwen3.8-Max", "Qwen/Qwen3.7-Max", "Qwen/Qwen3.7-Plus", "Qwen/Qwen3.7-Flash",
    // MiniMax
    "MiniMaxAI/MiniMax-M3", "MiniMaxAI/MiniMax-M2.7",
    // Xiaomi
    "xiaomi/mimo-v2.5", "xiaomi/mimo-v2.5-pro",
    // Otros
    "stepfun/Step-3.7-Flash", "tencent/hy3-paid", "sakana/fugu-ultra",
    "nvidia/nemotron-3-ultra-550b-a55b", "thinkingmachines/inkling",
    "stealth/ox-alpha", "poolside/laguna-s-2.1-free",
  ],
  openai: [
    "gpt-5.5", "gpt-5.4", "gpt-5.4-mini", "gpt-4o", "gpt-4o-mini",
    "gpt-4-turbo", "o1-mini", "o1-pro",
  ],
  groq: [
    "llama-3.3-70b-versatile", "llama-3.1-8b-instant", "mixtral-8x7b-32768",
    "gemma2-9b-it", "deepseek-r1-distill-llama-70b",
  ],
  minimax: [
    "MiniMax-M3", "MiniMax-M2.7", "MiniMax-M2.5", "MiniMax-M2.1",
    "MiniMax-M2",
  ],
  openrouter: [
    "anthropic/claude-sonnet-latest", "anthropic/claude-opus-latest",
    "openai/gpt-5.5", "google/gemini-3.1-pro-preview",
    "deepseek/deepseek-v4-flash", "meta-llama/llama-3.3-70b-instruct",
  ],
  deepseek: [
    "deepseek-v4-flash", "deepseek-v4-pro", "deepseek-chat", "deepseek-reasoner",
  ],
  mistral: [
    "mistral-medium-2508", "mistral-small-latest", "mistral-large-latest",
    "devstral-medium-2507", "mistral-nemo",
  ],
  google: [
    "gemini-3.1-pro-preview", "gemini-flash-lite-latest", "gemini-3.5-flash-lite",
    "gemini-2.5-flash-lite", "gemma-4-26b-a4b-it",
  ],
  xai: [
    "grok-4.6", "grok-4.5", "grok-4.3", "grok-4.20-0309-reasoning",
    "grok-4.20-0309-non-reasoning",
  ],
  cohere: [
    "command-a-reasoning-08-2025", "command-r-plus-08-2024",
    "command-a-translate-08-2025", "c4ai-aya-expanse-32b",
  ],
  openai_compat: [],
};

/** Returns the default base URL for a provider, or "" if unknown. */
export function defaultBaseUrl(provider: string): string {
  return LLM_PROVIDERS.find((p) => p.value === provider)?.defaultBaseUrl ?? "";
}

/** Unknown/custom-typed provider names fall back to "custom". */
export function providerCategory(providerName: string): LlmProviderCategory {
  return LLM_PROVIDERS.find((p) => p.value === providerName.toLowerCase())?.category ?? "custom";
}

export const PRIVACY_NOTES: Record<LlmProviderCategory, string> = {
  local: "Runs on your own machine -- nothing leaves your device.",
  custom:
    "Sends the transcript text to whatever endpoint is configured below. Point it at a local or self-hosted server to keep it private.",
  "third-party": "Sends the transcript text to this provider's servers over the internet for processing.",
};

export const PRIVACY_BADGES: Record<LlmProviderCategory, { label: string; variant: "secondary" | "outline" | "destructive" }> = {
  local: { label: "Private", variant: "secondary" },
  custom: { label: "Depends on endpoint", variant: "outline" },
  "third-party": { label: "Leaves your device", variant: "destructive" },
};
