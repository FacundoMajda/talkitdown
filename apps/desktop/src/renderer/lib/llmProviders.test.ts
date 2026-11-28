import { describe, expect, it } from "vitest";
import { defaultBaseUrl, providerCategory, LLM_PROVIDERS, PROVIDER_MODELS } from "./llmProviders";

describe("providerCategory", () => {
  it("classifies ollama as local", () => {
    expect(providerCategory("ollama")).toBe("local");
  });

  it("classifies openai_compat as custom (depends on where it points)", () => {
    expect(providerCategory("openai_compat")).toBe("custom");
  });

  it("classifies a known third-party alias as third-party", () => {
    expect(providerCategory("openai")).toBe("third-party");
    expect(providerCategory("groq")).toBe("third-party");
  });

  it("is case-insensitive", () => {
    expect(providerCategory("OLLAMA")).toBe("local");
  });

  it("falls back to custom for an unrecognized provider name, not third-party", () => {
    expect(providerCategory("some_future_provider")).toBe("custom");
  });

  it("does not offer commandcode (removed by user request)", () => {
    expect(LLM_PROVIDERS.map((p) => p.value)).not.toContain("commandcode");
    expect(providerCategory("commandcode")).toBe("custom");
  });
});

describe("defaultBaseUrl", () => {
  it("returns ollama default URL", () => {
    expect(defaultBaseUrl("ollama")).toBe("http://localhost:11434");
  });

  it("returns openai URL", () => {
    expect(defaultBaseUrl("openai")).toBe("https://api.openai.com/v1");
  });

  it("returns empty string for removed providers like commandcode", () => {
    expect(defaultBaseUrl("commandcode")).toBe("");
  });

  it("returns empty string for unknown provider", () => {
    expect(defaultBaseUrl("nonexistent")).toBe("");
  });

  it("returns empty string for openai_compat (user must supply)", () => {
    expect(defaultBaseUrl("openai_compat")).toBe("");
  });
});

describe("LLM_PROVIDERS", () => {
  it("includes all expected providers", () => {
    const values = LLM_PROVIDERS.map((p) => p.value);
    expect(values).toContain("ollama");
    expect(values).toContain("openai");
    expect(values).toContain("groq");
    expect(values).toContain("minimax");
    expect(values).toContain("deepseek");
    expect(values).not.toContain("commandcode");
    expect(values).toContain("openrouter");
    expect(values).toContain("mistral");
    expect(values).toContain("google");
    expect(values).toContain("xai");
    expect(values).toContain("cohere");
  });

  it("every provider has a defaultBaseUrl", () => {
    for (const p of LLM_PROVIDERS) {
      expect(typeof p.defaultBaseUrl).toBe("string");
    }
  });

  it("every third-party provider has a non-empty defaultBaseUrl", () => {
    for (const p of LLM_PROVIDERS) {
      if (p.category === "third-party") {
        expect(p.defaultBaseUrl.length).toBeGreaterThan(0);
      }
    }
  });
});

describe("PROVIDER_MODELS", () => {
  it("does not have commandcode models (provider removed)", () => {
    expect(PROVIDER_MODELS.commandcode).toBeUndefined();
  });

  it("has models for ollama", () => {
    expect((PROVIDER_MODELS.ollama ?? []).length).toBeGreaterThan(0);
  });

  it("every provider in LLM_PROVIDERS has an entry in PROVIDER_MODELS (even if empty)", () => {
    for (const p of LLM_PROVIDERS) {
      expect(PROVIDER_MODELS).toHaveProperty(p.value);
    }
  });
});
