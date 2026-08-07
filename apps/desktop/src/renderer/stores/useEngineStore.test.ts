import { beforeEach, describe, expect, it } from "vitest";
import { useEngineStore } from "./useEngineStore";

const initialState = useEngineStore.getState();

beforeEach(() => {
  useEngineStore.setState(initialState, true);
});

describe("useEngineStore", () => {
  it("starts Idle with empty collections", () => {
    const state = useEngineStore.getState();
    expect(state.status).toBe("Idle");
    expect(state.transcript).toEqual([]);
    expect(state.partialTranscript).toBeNull();
    expect(state.selectedDeviceIndex).toBeNull();
  });

  it("appendFinal appends and clears the partial transcript", () => {
    const { setPartial, appendFinal } = useEngineStore.getState();
    setPartial({ text: "in progress", start: 0, end: 1, level: 0.1, source: null });

    appendFinal({ text: "done", start: 0, end: 1, level: 0.5, source: null });

    const state = useEngineStore.getState();
    expect(state.transcript).toEqual([{ text: "done", start: 0, end: 1, level: 0.5, source: null }]);
    expect(state.partialTranscript).toBeNull();
  });

  it("appendFinal accumulates across multiple calls", () => {
    const { appendFinal } = useEngineStore.getState();
    appendFinal({ text: "one", start: 0, end: 1, level: 0.1, source: null });
    appendFinal({ text: "two", start: 1, end: 2, level: 0.2, source: null });

    expect(useEngineStore.getState().transcript.map((s) => s.text)).toEqual(["one", "two"]);
  });

  it("setError also flips status to Error", () => {
    useEngineStore.getState().setError("something broke");

    const state = useEngineStore.getState();
    expect(state.status).toBe("Error");
    expect(state.errorMessage).toBe("something broke");
  });

  it("clearError only clears the message, not the status", () => {
    useEngineStore.getState().setError("boom");
    useEngineStore.getState().clearError();

    const state = useEngineStore.getState();
    expect(state.errorMessage).toBeNull();
    expect(state.status).toBe("Error");
  });

  it("setCurrentSessionTitle sets the live title, and setCurrentSessionId resets it", () => {
    useEngineStore.getState().setCurrentSessionTitle("Team sync");
    expect(useEngineStore.getState().currentSessionTitle).toBe("Team sync");

    useEngineStore.getState().setCurrentSessionId("sess-1");
    expect(useEngineStore.getState().currentSessionId).toBe("sess-1");
    expect(useEngineStore.getState().currentSessionTitle).toBeNull();
  });

  it("setSelectedDeviceIndex(null) means auto-detect", () => {
    useEngineStore.getState().setSelectedDeviceIndex(3);
    expect(useEngineStore.getState().selectedDeviceIndex).toBe(3);

    useEngineStore.getState().setSelectedDeviceIndex(null);
    expect(useEngineStore.getState().selectedDeviceIndex).toBeNull();
  });
});
