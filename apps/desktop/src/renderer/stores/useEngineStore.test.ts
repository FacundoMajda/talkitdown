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

  it("summaryStream starts null", () => {
    expect(useEngineStore.getState().summaryStream).toBeNull();
  });

  it("beginSummaryStream creates a new stream state", () => {
    useEngineStore.getState().beginSummaryStream("s1", "clean");
    const stream = useEngineStore.getState().summaryStream;
    expect(stream).not.toBeNull();
    expect(stream!.streamId).toBe("s1");
    expect(stream!.templateId).toBe("clean");
    expect(stream!.text).toBe("");
    expect(stream!.json).toBeNull();
    expect(stream!.error).toBeNull();
  });

  it("appendSummaryDelta accumulates text on matching stream", () => {
    useEngineStore.getState().beginSummaryStream("s1", "clean");
    useEngineStore.getState().appendSummaryDelta("s1", "Hello ");
    useEngineStore.getState().appendSummaryDelta("s1", "world");

    expect(useEngineStore.getState().summaryStream!.text).toBe("Hello world");
  });

  it("appendSummaryDelta ignores mismatched stream ids", () => {
    useEngineStore.getState().beginSummaryStream("s1", "clean");
    useEngineStore.getState().appendSummaryDelta("s1", "real");
    useEngineStore.getState().appendSummaryDelta("wrong", "ignored");

    expect(useEngineStore.getState().summaryStream!.text).toBe("real");
  });

  it("finishSummaryStream marks stream as done with json payload", () => {
    useEngineStore.getState().beginSummaryStream("s1", "meeting");
    useEngineStore.getState().appendSummaryDelta("s1", "summary text");
    const json = { summary: "test", decisions: ["dec1"] };
    useEngineStore.getState().finishSummaryStream("s1", { json, format: "json" });

    const stream = useEngineStore.getState().summaryStream;
    expect(stream!.json).toEqual(json);
    expect(stream!.format).toBe("json");
    expect(stream!.error).toBeNull();
  });

  it("finishSummaryStream stores error when stream fails", () => {
    useEngineStore.getState().beginSummaryStream("s1", "clean");
    useEngineStore.getState().finishSummaryStream("s1", { error: "timeout" });

    expect(useEngineStore.getState().summaryStream!.error).toBe("timeout");
  });

  it("backend starts as cpu with null rtFactor", () => {
    const backend = useEngineStore.getState().backend;
    expect(backend.kind).toBe("cpu");
    expect(backend.rtFactor).toBeNull();
  });

  it("setBackend updates kind and rtFactor", () => {
    useEngineStore.getState().setBackend({ backend: "dml", rt_factor: 2.3 });
    const backend = useEngineStore.getState().backend;
    expect(backend.kind).toBe("dml");
    expect(backend.rtFactor).toBe(2.3);
  });

  it("setBackend maps unknown backend to cpu", () => {
    useEngineStore.getState().setBackend({ backend: "unknown_ep", rt_factor: null });
    expect(useEngineStore.getState().backend.kind).toBe("cpu");
  });

  it("setBackend maps cuda correctly", () => {
    useEngineStore.getState().setBackend({ backend: "cuda", rt_factor: 4.1 });
    expect(useEngineStore.getState().backend.kind).toBe("cuda");
    expect(useEngineStore.getState().backend.rtFactor).toBe(4.1);
  });

  it("applyTitleUpdate refreshes history entry and sets currentSessionTitle", () => {
    useEngineStore.setState({
      history: [
        {
          row: {
            id: "s1", started_at: 1, ended_at: 2, model: null, device: null,
            word_count: 10, duration_sec: 60, title: "Old", md_path: null,
            notes: null, enhanced: null, elapsed_sec: 60, capture_active: false,
            is_auto_title: false,
          },
          preview: "Old",
          line_count: 1,
        },
      ],
      currentSessionId: "s1",
    });

    useEngineStore.getState().applyTitleUpdate("s1", "New Title");

    const state = useEngineStore.getState();
    expect(state.currentSessionTitle).toBe("New Title");
    const entry = state.history[0];
    expect(entry).toBeDefined();
    expect(entry!.row.title).toBe("New Title");
    expect(entry!.row.is_auto_title).toBe(true);
  });
});
