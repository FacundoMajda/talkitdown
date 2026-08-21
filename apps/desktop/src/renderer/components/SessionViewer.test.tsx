// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import * as engineService from "@/services/engine";
import * as historyLib from "@/lib/history";
import { SessionViewer } from "./SessionViewer";
import { useEngineStore } from "@/stores/useEngineStore";
import { useViewerStore } from "@/stores/useViewerStore";
import type { SessionSummary, TranscriptLine } from "../../shared/protocol";

vi.mock("@/services/engine", () => ({
  search: vi.fn(),
  getTranscript: vi.fn(),
  renameSession: vi.fn(),
  deleteSession: vi.fn(),
  exportSession: vi.fn(),
  exportSessionSrt: vi.fn(),
  checkLlmProvider: vi.fn(),
  summarize: vi.fn(),
  summarizeStructured: vi.fn(),
  summarizeStream: vi.fn(),
  cancelSummarize: vi.fn(),
  listTemplates: vi.fn(),
  startDictation: vi.fn(),
  startTranscription: vi.fn(),
  stopDictation: vi.fn(),
  stopTranscription: vi.fn(),
  getSettings: vi.fn(),
  setSettings: vi.fn(),
  listDevices: vi.fn(),
  listInputDevices: vi.fn(),
  listModels: vi.fn(),
  downloadModel: vi.fn(),
}));

vi.mock("@/lib/history", () => ({
  refreshHistory: vi.fn(),
}));

function fakeSession(id: string, title?: string): SessionSummary {
  return {
    row: {
      id,
      started_at: 1_700_000_000,
      ended_at: 1_700_000_300,
      model: null,
      device: null,
      word_count: 10,
      duration_sec: 300,
      title: title ?? null,
      md_path: null,
      notes: null,
      enhanced: null,
      elapsed_sec: 300,
      capture_active: false,
      is_auto_title: title === undefined,
    },
    preview: "preview text",
    line_count: 5,
  };
}

function fakeLine(start: number, text: string): TranscriptLine {
  return { id: start, start_sec: start, end_sec: start + 1, text, type: "word", source: "system" };
}

function resetStores(): void {
  useEngineStore.setState({ history: [], status: "Idle", mode: "transcribe" });
  useViewerStore.setState({ openedSessionId: null });
}

function openSessionInViewer(id: string): void {
  useViewerStore.setState({ openedSessionId: id });
}

function renderViewer(): ReturnType<typeof render> {
  return render(
    <TooltipProvider>
      <SessionViewer />
    </TooltipProvider>,
  );
}

describe("SessionViewer -- the single read-only transcript dialog", () => {
  beforeEach(() => {
    // resetStores() also runs in afterEach, but vitest's mock state can
    // leak between tests (the previous test's `mockResolvedValueOnce`
    // queue, or a queued microtask from the B1 test's deferreds) -- clear
    // everything proactively here too so each test starts truly clean.
    resetStores();
    vi.mocked(historyLib.refreshHistory).mockResolvedValue(undefined);
    vi.mocked(engineService.deleteSession).mockResolvedValue(undefined);
    vi.mocked(engineService.renameSession).mockResolvedValue(undefined);
    vi.mocked(engineService.exportSession).mockResolvedValue("/fake/export.md");
    vi.mocked(engineService.exportSessionSrt).mockResolvedValue("/fake/export.srt");
    vi.mocked(engineService.checkLlmProvider).mockResolvedValue({ available: false, provider: "ollama" });
    vi.mocked(engineService.summarize).mockResolvedValue("a summary");
    vi.mocked(engineService.startDictation).mockResolvedValue(false);
    vi.mocked(engineService.startTranscription).mockResolvedValue(false);
  });

  afterEach(() => {
    cleanup();
    resetStores();
    vi.clearAllMocks();
  });

  it("renders nothing when openedSessionId is null", () => {
    renderViewer();
    // No "Session actions" trigger means the dialog isn't open.
    expect(screen.queryByRole("button", { name: /session actions/i })).toBeNull();
  });

  it("loads and displays the transcript for the opened session", async () => {
    useEngineStore.setState({ history: [fakeSession("transcribe_1", "My talk")] });
    vi.mocked(engineService.getTranscript).mockResolvedValueOnce([
      fakeLine(0, "hello world"),
      fakeLine(1, "second line"),
    ]);
    openSessionInViewer("transcribe_1");

    renderViewer();
    expect(await screen.findByText("hello world")).toBeTruthy();
    expect(screen.getByText("second line")).toBeTruthy();
    expect(engineService.getTranscript).toHaveBeenCalledWith("transcribe_1");
  });

  it("B1: opening session B before A's transcript resolves shows B's lines, not A's", async () => {
    useEngineStore.setState({
      history: [fakeSession("transcribe_1", "A"), fakeSession("transcribe_2", "B")],
    });
    // Two controlled deferreds so the test decides when each resolves.
    let resolveA!: (lines: TranscriptLine[]) => void;
    let resolveB!: (lines: TranscriptLine[]) => void;
    vi.mocked(engineService.getTranscript).mockImplementation(
      (id) =>
        new Promise((res) => {
          if (id === "transcribe_1") resolveA = res;
          else resolveB = res;
        }),
    );

    openSessionInViewer("transcribe_1");
    const view = renderViewer();

    // Switch to B before A resolves.
    openSessionInViewer("transcribe_2");
    view.rerender(
      <TooltipProvider>
        <SessionViewer />
      </TooltipProvider>,
    );

    // Resolve B first (fast).
    resolveB([fakeLine(0, "B content")]);
    // Then resolve A (late, stale). With the cancelled-flag fix, this
    // update must NOT overwrite B's transcript.
    resolveA([fakeLine(0, "A content")]);

    await waitFor(() => expect(screen.getByText("B content")).toBeTruthy());
    expect(screen.queryByText("A content")).toBeNull();
  });

  it("B2: Summarize toggles to Show original and back, restoring the raw transcript", async () => {
    useEngineStore.setState({ history: [fakeSession("transcribe_1", "X")] });
    vi.mocked(engineService.getTranscript).mockResolvedValueOnce([fakeLine(0, "raw line")]);
    vi.mocked(engineService.checkLlmProvider).mockResolvedValue({ available: true, provider: "ollama" });
    // In streaming mode, summarizeStream is called and text arrives via events.
    // For this test, simulate the streaming completing immediately.
    vi.mocked(engineService.summarizeStream).mockResolvedValue({ stream_id: "test", started: true, template_id: "clean" });
    // Set up the store to simulate a completed stream
    openSessionInViewer("transcribe_1");

    renderViewer();
    await screen.findByText("raw line");

    fireEvent.click(screen.getByRole("button", { name: /summarize/i }));

    // Simulate the stream completing by updating the store
    useEngineStore.setState({
      summaryStream: {
        streamId: "test",
        templateId: "clean",
        text: "the summary text",
        json: null,
        format: null,
        error: null,
      },
    });

    await waitFor(() => expect(screen.getByText("the summary text")).toBeTruthy());
    expect(screen.queryByText("raw line")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /show original/i }));
    expect(screen.getByText("raw line")).toBeTruthy();
    expect(screen.queryByText("the summary text")).toBeNull();
  });

  it("disables SRT export when the loaded transcript has no per-line timestamps", async () => {
    useEngineStore.setState({ history: [fakeSession("dictate_1", "Mic only")] });
    vi.mocked(engineService.getTranscript).mockResolvedValueOnce([
      { id: 0, start_sec: null, end_sec: null, text: "no times", type: "word", source: "microphone" },
    ]);
    openSessionInViewer("dictate_1");

    renderViewer();
    await screen.findByText("no times");

    // Radix opens the trigger on keydown Enter (not a plain click); the SRT
    // item lives in the nested Export submenu, which opens on ArrowRight.
    fireEvent.keyDown(screen.getByRole("button", { name: /session actions/i }), { key: "Enter" });
    const exportTrigger = await screen.findByRole("menuitem", { name: /export/i });
    fireEvent.keyDown(exportTrigger, { key: "ArrowRight" });
    const srt = await screen.findByRole("menuitem", { name: /srt subtitles/i });
    // Radix renders disabled menu items as a <div> with aria-disabled, not a
    // <button> with a .disabled property.
    expect(srt.getAttribute("aria-disabled")).toBe("true");
  });

  it("Resume calls startTranscription, switches mode, closes the viewer", async () => {
    useEngineStore.setState({
      history: [fakeSession("transcribe_1", "X")],
      status: "Idle",
      mode: "transcribe",
    });
    vi.mocked(engineService.getTranscript).mockResolvedValueOnce([fakeLine(0, "x")]);
    openSessionInViewer("transcribe_1");

    renderViewer();
    await screen.findByText("x");

    fireEvent.click(screen.getByRole("button", { name: /^Resume$/i }));
    await waitFor(() => {
      expect(engineService.startTranscription).toHaveBeenCalledWith({
        mic: false,
        resume_session_id: "transcribe_1",
      });
    });
    expect(useViewerStore.getState().openedSessionId).toBeNull();
  });

  it("delete removes the session, refreshes history, and closes the viewer", async () => {
    useEngineStore.setState({ history: [fakeSession("transcribe_1", "X")] });
    vi.mocked(engineService.getTranscript).mockResolvedValueOnce([fakeLine(0, "x")]);
    openSessionInViewer("transcribe_1");

    renderViewer();
    await screen.findByText("x");

    // Radix opens the trigger on keydown Enter (not a plain click).
    fireEvent.keyDown(screen.getByRole("button", { name: /session actions/i }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: /^Delete$/i }));
    fireEvent.click(await screen.findByRole("button", { name: /^Delete$/i }));

    await waitFor(() => {
      expect(engineService.deleteSession).toHaveBeenCalledWith("transcribe_1");
      expect(useViewerStore.getState().openedSessionId).toBeNull();
      expect(historyLib.refreshHistory).toHaveBeenCalled();
    });
  });

  it("shows a Try again button on a failed transcript load", async () => {
    useEngineStore.setState({ history: [fakeSession("transcribe_1", "X")] });
    // Both the initial load AND the retry would otherwise fall through to
    // an undefined implementation -- mockRejectedValue (not Once) so every
    // call rejects.
    vi.mocked(engineService.getTranscript).mockRejectedValue(new Error("boom"));
    openSessionInViewer("transcribe_1");

    renderViewer();
    const retry = await screen.findByRole("button", { name: /try again/i });
    expect(retry).toBeTruthy();
  });
});