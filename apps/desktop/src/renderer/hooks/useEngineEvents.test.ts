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
    setError: (message, sessionId) => calls.push(`setError(${message}, ${sessionId})`),
    setCurrentSessionId: (id) => calls.push(`setCurrentSessionId(${id})`),
    setLastStoppedSessionId: (id) => calls.push(`setLastStoppedSessionId(${id})`),
    setModelDownloading: (downloading) => calls.push(`setModelDownloading(${downloading})`),
  };
}

describe("applyEngineEvent -- the real event-to-UI-state derivation logic", () => {
  it("AudioStarted -> Recording, with no session_id", () => {
    const actions = fakeActions();
    applyEngineEvent({ event: ENGINE_EVENTS.AUDIO_STARTED, data: {} }, actions);
    expect(actions.calls).toEqual(["setStatus(Recording)", "setCurrentSessionId(null)"]);
  });

  it("AudioStarted carries the live session id through to the store", () => {
    const actions = fakeActions();
    applyEngineEvent(
      { event: ENGINE_EVENTS.AUDIO_STARTED, data: { session_id: "dictation_123" } },
      actions,
    );
    expect(actions.calls).toEqual(["setStatus(Recording)", "setCurrentSessionId(dictation_123)"]);
  });

  it("RecordingStopped -> Idle, clears the current session id, no last-stopped id without one", () => {
    const actions = fakeActions();
    applyEngineEvent({ event: ENGINE_EVENTS.RECORDING_STOPPED, data: {} }, actions);
    expect(actions.calls).toEqual([
      "setStatus(Idle)",
      "setCurrentSessionId(null)",
      "setLastStoppedSessionId(null)",
    ]);
  });

  it("RecordingStopped carries the stopped session's id through for Resume", () => {
    const actions = fakeActions();
    applyEngineEvent(
      { event: ENGINE_EVENTS.RECORDING_STOPPED, data: { session_id: "transcribe_123" } },
      actions,
    );
    expect(actions.calls).toEqual([
      "setStatus(Idle)",
      "setCurrentSessionId(null)",
      "setLastStoppedSessionId(transcribe_123)",
    ]);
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
    expect(actions.calls).toEqual(["setError(boom, null)"]);
  });

  it("Error with a non-string message falls back to a generic message", () => {
    const actions = fakeActions();
    applyEngineEvent({ event: ENGINE_EVENTS.ERROR, data: {} }, actions);
    expect(actions.calls).toEqual(["setError(Unknown engine error, null)"]);
  });

  it("Error carries the session_id through, for correlating with engine.log", () => {
    const actions = fakeActions();
    applyEngineEvent(
      { event: ENGINE_EVENTS.ERROR, data: { message: "boom", session_id: "dictation_999" } },
      actions,
    );
    expect(actions.calls).toEqual(["setError(boom, dictation_999)"]);
  });

  it("DictationToggle triggers no store action yet (documented, not a bug)", () => {
    const actions = fakeActions();
    applyEngineEvent({ event: ENGINE_EVENTS.DICTATION_TOGGLE, data: {} }, actions);
    expect(actions.calls).toEqual([]);
  });

  it("ModelDownloading flags the store, ModelDownloaded clears it", () => {
    const actions = fakeActions();
    applyEngineEvent({ event: ENGINE_EVENTS.MODEL_DOWNLOADING, data: {} }, actions);
    applyEngineEvent({ event: ENGINE_EVENTS.MODEL_DOWNLOADED, data: {} }, actions);
    expect(actions.calls).toEqual(["setModelDownloading(true)", "setModelDownloading(false)"]);
  });
});
