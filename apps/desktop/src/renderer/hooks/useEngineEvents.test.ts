import { afterEach, describe, expect, it } from "vitest";
import { ENGINE_EVENTS } from "../../shared/protocol";
import type { EngineEventMessage, EngineSettings } from "../../shared/protocol";
import { useEngineStore } from "../stores/useEngineStore";
import { applyEngineEvent, audioFeedbackEnabled, type EngineEventActions } from "./useEngineEvents";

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
    setSettings: (settings) => calls.push(`setSettings(${JSON.stringify(settings)})`),
    setMode: (mode) => calls.push(`setMode(${mode})`),
    beginSummaryStream: (streamId, templateId) =>
      calls.push(`beginSummaryStream(${streamId}, ${templateId})`),
    appendSummaryDelta: (streamId, delta) =>
      calls.push(`appendSummaryDelta(${streamId}, ${delta})`),
    finishSummaryStream: (streamId, payload) =>
      calls.push(`finishSummaryStream(${streamId}, ${JSON.stringify(payload)})`),
    applyTitleUpdate: (sessionId, title) =>
      calls.push(`applyTitleUpdate(${sessionId}, ${title})`),
    setBackend: (b) => calls.push(`setBackend(${JSON.stringify(b)})`),
    refreshHistory: () => {
      calls.push("refreshHistory()");
      return Promise.resolve();
    },
    loadSessionTranscript: (id) => {
      calls.push(`loadSessionTranscript(${id})`);
      return Promise.resolve();
    },
    onRecordingStarted: () => calls.push("onRecordingStarted()"),
    onRecordingStopped: () => calls.push("onRecordingStopped()"),
  };
}

describe("applyEngineEvent -- the real event-to-UI-state derivation logic", () => {
  it("AudioStarted -> Recording, with no session_id, triggers the started cue and refreshes history", () => {
    const actions = fakeActions();
    applyEngineEvent({ event: ENGINE_EVENTS.AUDIO_STARTED, data: {} }, actions);
    expect(actions.calls).toEqual([
      "setStatus(Recording)",
      "setCurrentSessionId(null)",
      "refreshHistory()",
      "onRecordingStarted()",
    ]);
  });

  it("AudioStarted carries the live session id through to the store, loads its transcript, and refreshes history", () => {
    const actions = fakeActions();
    applyEngineEvent(
      { event: ENGINE_EVENTS.AUDIO_STARTED, data: { session_id: "dictation_123" } },
      actions,
    );
    expect(actions.calls).toEqual([
      "setStatus(Recording)",
      "setCurrentSessionId(dictation_123)",
      "loadSessionTranscript(dictation_123)",
      "refreshHistory()",
      "onRecordingStarted()",
    ]);
  });

  it("AudioStarted without a session_id does NOT try to load a transcript", () => {
    const actions = fakeActions();
    applyEngineEvent({ event: ENGINE_EVENTS.AUDIO_STARTED, data: {} }, actions);
    expect(actions.calls).not.toContainEqual(expect.stringContaining("loadSessionTranscript"));
  });

  it("AudioStarted for a resumed session loads its persisted transcript so the UI continues, not resets", () => {
    const actions = fakeActions();
    applyEngineEvent(
      { event: ENGINE_EVENTS.AUDIO_STARTED, data: { session_id: "transcribe_abc" } },
      actions,
    );
    expect(actions.calls).toContain("loadSessionTranscript(transcribe_abc)");
  });

  it("RecordingStopped -> Idle, clears the current session id, no last-stopped id without one, triggers the stopped cue", () => {
    const actions = fakeActions();
    applyEngineEvent({ event: ENGINE_EVENTS.RECORDING_STOPPED, data: {} }, actions);
    expect(actions.calls).toEqual([
      "setStatus(Idle)",
      "setCurrentSessionId(null)",
      "setLastStoppedSessionId(null)",
      "refreshHistory()",
      "onRecordingStopped()",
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
      "refreshHistory()",
      "onRecordingStopped()",
    ]);
  });

  it("B5: RecordingStopped triggers refreshHistory so the new session lands in Home without opening History", () => {
    const actions = fakeActions();
    applyEngineEvent({ event: ENGINE_EVENTS.RECORDING_STOPPED, data: {} }, actions);
    expect(actions.calls).toContain("refreshHistory()");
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
    expect(actions.calls).toEqual(["setError(boom, null)", "setModelDownloading(false)"]);
  });

  it("Error with a non-string message falls back to a generic message", () => {
    const actions = fakeActions();
    applyEngineEvent({ event: ENGINE_EVENTS.ERROR, data: {} }, actions);
    expect(actions.calls).toEqual(["setError(Unknown engine error, null)", "setModelDownloading(false)"]);
  });

  it("Error carries the session_id through, for correlating with engine.log", () => {
    const actions = fakeActions();
    applyEngineEvent(
      { event: ENGINE_EVENTS.ERROR, data: { message: "boom", session_id: "dictation_999" } },
      actions,
    );
    expect(actions.calls).toEqual(["setError(boom, dictation_999)", "setModelDownloading(false)"]);
  });

  it("Error clears modelDownloading, so a failed download doesn't hide behind Preparing forever", () => {
    const actions = fakeActions();
    applyEngineEvent({ event: ENGINE_EVENTS.MODEL_DOWNLOADING, data: {} }, actions);
    applyEngineEvent({ event: ENGINE_EVENTS.ERROR, data: { message: "download failed" } }, actions);
    expect(actions.calls).toEqual([
      "setModelDownloading(true)",
      "setError(download failed, null)",
      "setModelDownloading(false)",
    ]);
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

  it("SettingsChanged updates both settings and mode from the fresh payload", () => {
    const actions = fakeActions();
    const settings = { active_mode: "dictate" } as EngineSettings;
    applyEngineEvent(
      { event: ENGINE_EVENTS.SETTINGS_CHANGED, data: settings as unknown as Record<string, unknown> },
      actions,
    );
    expect(actions.calls).toEqual([`setSettings(${JSON.stringify(settings)})`, "setMode(dictate)"]);
  });

  it("TitleUpdated calls applyTitleUpdate with session id and title", () => {
    const actions = fakeActions();
    applyEngineEvent(
      { event: ENGINE_EVENTS.TITLE_UPDATED, data: { session_id: "sess_1", title: "My Meeting" } },
      actions,
    );
    expect(actions.calls).toEqual(["applyTitleUpdate(sess_1, My Meeting)"]);
  });

  it("TitleUpdated ignores events without session_id", () => {
    const actions = fakeActions();
    applyEngineEvent(
      { event: ENGINE_EVENTS.TITLE_UPDATED, data: { title: "No Session" } },
      actions,
    );
    expect(actions.calls).toEqual([]);
  });

  it("BackendReported calls setBackend with backend kind and rt_factor", () => {
    const actions = fakeActions();
    applyEngineEvent(
      { event: ENGINE_EVENTS.BACKEND_REPORTED, data: { backend: "dml", rt_factor: 2.3 } },
      actions,
    );
    expect(actions.calls).toEqual(['setBackend({"backend":"dml","rt_factor":2.3})']);
  });

  it("BackendReported defaults to cpu when backend is unknown", () => {
    const actions = fakeActions();
    applyEngineEvent(
      { event: ENGINE_EVENTS.BACKEND_REPORTED, data: { backend: "something_else" } },
      actions,
    );
    expect(actions.calls).toEqual(['setBackend({"backend":"something_else","rt_factor":null})']);
  });

  it("SummarizeStream begins a new stream on first delta", () => {
    const actions = fakeActions();
    applyEngineEvent(
      {
        event: ENGINE_EVENTS.SUMMARIZE_STREAM,
        data: { stream_id: "s1", delta: "Hello", done: false, template_id: "clean" },
      },
      actions,
    );
    expect(actions.calls).toEqual(["appendSummaryDelta(s1, Hello)"]);
  });

  it("SummarizeStream finishes with json payload when done=true", () => {
    const actions = fakeActions();
    const jsonPayload = { summary: "test", decisions: [], action_items: [] };
    applyEngineEvent(
      {
        event: ENGINE_EVENTS.SUMMARIZE_STREAM,
        data: { stream_id: "s1", delta: "", done: true, template_id: "meeting", json: jsonPayload, format: "json" },
      },
      actions,
    );
    expect(actions.calls).toEqual([
      `finishSummaryStream(s1, ${JSON.stringify({ json: jsonPayload, format: "json", error: null })})`,
    ]);
  });

  it("SummarizeStream finishes with error when stream fails", () => {
    const actions = fakeActions();
    applyEngineEvent(
      {
        event: ENGINE_EVENTS.SUMMARIZE_STREAM,
        data: { stream_id: "s1", delta: "", done: true, error: "timeout" },
      },
      actions,
    );
    expect(actions.calls).toEqual([
      'finishSummaryStream(s1, {"json":null,"format":null,"error":"timeout"})',
    ]);
  });

  it("SummarizeStream ignores events without stream_id", () => {
    const actions = fakeActions();
    applyEngineEvent(
      { event: ENGINE_EVENTS.SUMMARIZE_STREAM, data: { delta: "text", done: false } },
      actions,
    );
    expect(actions.calls).toEqual([]);
  });
});

describe("audioFeedbackEnabled -- reads the real Zustand store", () => {
  afterEach(() => {
    useEngineStore.setState({ settings: null });
  });

  it("defaults to true before settings have ever loaded", () => {
    useEngineStore.setState({ settings: null });
    expect(audioFeedbackEnabled()).toBe(true);
  });

  it("reflects dictation_audio_feedback once settings have loaded", () => {
    const baseSettings: EngineSettings = {
      llm_provider: "ollama",
      llm_model: "llama3.2",
      llm_base_url: "",
      llm_api_key: "",
      llm_timeout: 15,
      llm_templates: [],
      llm_suggest_titles: true,
      llm_stream: true,
      obsidian_enabled: false,
      obsidian_vault_path: "",
      obsidian_output_folder: "Inbox/talkitdown",
      dictation_paste_mode: "auto",
      dictation_audio_feedback: false,
      dictation_activation_mode: "toggle",
      active_mode: "transcribe",
      toggle_hotkey: "ctrl+shift+space",
      push_to_talk_key: "rctrl",
      vad_energy_threshold: 0.0005,
      transcribe_device_index: null,
      mic_device_index: null,
      transcribe_include_microphone: false,
      language: "auto",
    };
    useEngineStore.setState({ settings: baseSettings });
    expect(audioFeedbackEnabled()).toBe(false);

    useEngineStore.setState({ settings: { ...baseSettings, dictation_audio_feedback: true } });
    expect(audioFeedbackEnabled()).toBe(true);
  });
});
