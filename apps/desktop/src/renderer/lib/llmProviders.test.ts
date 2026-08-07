import { describe, expect, it } from "vitest";
import { providerCategory } from "./llmProviders";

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
    // A wrong guess here would gate a save behind a "sends data to a third
    // party" warning that doesn't actually apply -- neutral is the safer
    // default for a name this list doesn't know.
    expect(providerCategory("some_future_provider")).toBe("custom");
  });
});
