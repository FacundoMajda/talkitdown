import { describe, expect, it } from "vitest";
import { ENGINE_EVENTS, isEngineEventMessage } from "./protocol";

describe("isEngineEventMessage", () => {
  it("is true for an event message", () => {
    expect(isEngineEventMessage({ event: ENGINE_EVENTS.AUDIO_STARTED, data: {} })).toBe(true);
  });

  it("is false for a command reply (id-keyed message)", () => {
    expect(isEngineEventMessage({ id: 1, result: true })).toBe(false);
  });

  it("is false for an error reply", () => {
    expect(isEngineEventMessage({ id: "x", error: "boom" })).toBe(false);
  });
});
