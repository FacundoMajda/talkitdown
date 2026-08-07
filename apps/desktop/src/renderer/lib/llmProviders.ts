// Mirrors engine/summaries/enhancer.py's _KNOWN_BASE_URLS + the "ollama"/
// "openai_compat" special cases in get_provider() -- kept in sync by hand,
// same convention as parse_hotkey()'s TS/Python vocabulary. Only used here
// to label providers and to decide when the privacy confirm dialog in
// settings-dialog.tsx should gate a save, not to validate settings (the
// backend already does that at its own boundary).
export type LlmProviderCategory = "local" | "custom" | "third-party";

export interface LlmProviderOption {
  value: string;
  label: string;
  category: LlmProviderCategory;
}

export const LLM_PROVIDERS: LlmProviderOption[] = [
  { value: "ollama", label: "Ollama", category: "local" },
  { value: "openai_compat", label: "Custom endpoint (OpenAI-compatible)", category: "custom" },
  { value: "openai", label: "OpenAI", category: "third-party" },
  { value: "groq", label: "Groq", category: "third-party" },
  { value: "together", label: "Together AI", category: "third-party" },
  { value: "openrouter", label: "OpenRouter", category: "third-party" },
  { value: "deepseek", label: "DeepSeek", category: "third-party" },
  { value: "anyscale", label: "Anyscale", category: "third-party" },
  { value: "minimax", label: "MiniMax", category: "third-party" },
];

/** Unknown/custom-typed provider names (this field is still free text under
 * the hood, for setups this list doesn't anticipate) fall back to "custom"
 * rather than "third-party" -- silently gating an unrecognized provider
 * behind a "sends data to a third party" warning would be a worse guess
 * than a neutral "depends on where this points" one. */
export function providerCategory(providerName: string): LlmProviderCategory {
  return LLM_PROVIDERS.find((p) => p.value === providerName.toLowerCase())?.category ?? "custom";
}

export const PRIVACY_NOTES: Record<LlmProviderCategory, string> = {
  local: "Runs on your own machine -- nothing leaves your device.",
  custom:
    "Sends the transcript text to whatever endpoint is configured below. Point it at a local or self-hosted server to keep it private.",
  "third-party": "Sends the transcript text to this provider's servers over the internet for processing.",
};

/** Short label + shadcn Badge variant for the privacy category -- a quick
 * scan next to the section heading, next to (not instead of) the fuller
 * PRIVACY_NOTES sentence below the provider picker. */
export const PRIVACY_BADGES: Record<LlmProviderCategory, { label: string; variant: "secondary" | "outline" | "destructive" }> = {
  local: { label: "Private", variant: "secondary" },
  custom: { label: "Depends on endpoint", variant: "outline" },
  "third-party": { label: "Leaves your device", variant: "destructive" },
};
