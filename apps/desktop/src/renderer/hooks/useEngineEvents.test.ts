import { describe, expect, it } from "vitest";
import { ENGINE_EVENTS } from "../../shared/protocol";
import type { EngineEventMessage } from "../../shared/protocol";
import { applyEngineEvent, type EngineEventActions } from "./useEngineEvents";

function fakeActions(): EngineEventActions & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    setStatus: (status) => calls.push(`setStatus(${status})`),
    setPartial: (segment) => calls.push(`setPartial(${JSON.stringify(segment)})`),
    appendFinal: (segment) => calls.push(`appendFinal(${JSON.stringify(segment)})`),
    setError: (message) => calls.push(`setError(${message})`),
  };
}

describe("applyEngineEvent -- the real event-to-UI-state derivation logic", () => {
  it("AudioStarted -> Recording", () => {
    const actions = fakeActions();
    applyEngineEvent({ event: ENGINE_EVENTS.AUDIO_STARTED, data: {} }, actions);
    expect(actions.calls).toEqual(["setStatus(Recording)"]);
  });

  it("RecordingStopped -> Idle", () => {
    const actions = fakeActions();
    applyEngineEvent({ event: ENGINE_EVENTS.RECORDING_STOPPED, data: {} }, actions);
    expect(actions.calls).toEqual(["setStatus(Idle)"]);
  });

  it("PartialTranscript updates the partial segment and stays Recording", () => {
    const actions = fakeActions();
    const message: EngineEventMessage = {
      event: ENGINE_EVENTS.PARTIAL_TRANSCRIPT,
      data: { text: "hola", start: 0, end: 1, level: 0.5 },
    };
    applyEngineEvent(message, actions);
    expect(actions.calls[0]).toContain("setPartial(");
    expect(actions.calls[0]).toContain("hola");
    expect(actions.calls[1]).toBe("setStatus(Recording)");
  });

  it("FinalTranscript appends the segment and stays Recording", () => {
    const actions = fakeActions();
    const message: EngineEventMessage = {
      event: ENGINE_EVENTS.FINAL_TRANSCRIPT,
      data: { text: "hola mundo", start: 0, end: 2, level: 0.7 },
    };
    applyEngineEvent(message, actions);
    expect(actions.calls[0]).toContain("appendFinal(");
    expect(actions.calls[0]).toContain("hola mundo");
    expect(actions.calls[1]).toBe("setStatus(Recording)");
  });

  it("Error sets the error message from data.message", () => {
    const actions = fakeActions();
    applyEngineEvent({ event: ENGINE_EVENTS.ERROR, data: { message: "boom" } }, actions);
    expect(actions.calls).toEqual(["setError(boom)"]);
  });

  it("Error with a non-string message falls back to a generic message", () => {
    const actions = fakeActions();
    applyEngineEvent({ event: ENGINE_EVENTS.ERROR, data: {} }, actions);
    expect(actions.calls).toEqual(["setError(Unknown engine error)"]);
  });

  it("DictationToggle triggers no store action yet (documented, not a bug)", () => {
    const actions = fakeActions();
    applyEngineEvent({ event: ENGINE_EVENTS.DICTATION_TOGGLE, data: {} }, actions);
    expect(actions.calls).toEqual([]);
  });
});
