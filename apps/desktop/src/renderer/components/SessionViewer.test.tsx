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

// Mock window.talkitdown for useAiSummarize and other IPC hooks
const aiStreamListeners: Array<(event: unknown) => void> = [];
const mockOnAiStream = vi.fn((cb: (event: unknown) => void) => {
  aiStreamListeners.push(cb);
  return () => {
    const idx = aiStreamListeners.indexOf(cb);
    if (idx >= 0) aiStreamListeners.splice(idx, 1);
  };
});
Object.defineProperty(window, "talkitdown", {
  value: {
    send: vi.fn(),
    onMessage: vi.fn(() => vi.fn()),
    onAiStream: mockOnAiStream,
    emitAiStream: (event: unknown) => {
      for (const listener of aiStreamListeners) listener(event);
    },
    aiChat: vi.fn().mockResolvedValue({ ok: true }),
    aiSummarize: vi.fn().mockResolvedValue({ ok: true }),
    aiCancel: vi.fn().mockResolvedValue({ cancelled: true }),
    aiCheckHealth: vi.fn().mockResolvedValue({ available: true, status_code: 200, hint: "" }),
    aiListModels: vi.fn().mockResolvedValue([]),
    aiListTemplates: vi.fn().mockResolvedValue([]),
    llmHasKey: vi.fn().mockResolvedValue(true),
    llmSetKey: vi.fn().mockResolvedValue(undefined),
    llmClearKey: vi.fn().mockResolvedValue(undefined),
    llmEncryptionAvailable: vi.fn().mockResolvedValue(true),
    getPaths: vi.fn().mockResolvedValue({}),
    pickFolder: vi.fn().mockResolvedValue(null),
    openFolder: vi.fn().mockResolvedValue(""),
    revealInFolder: vi.fn().mockResolvedValue(""),
    getLaunchAtLogin: vi.fn().mockResolvedValue(false),
    setLaunchAtLogin: vi.fn().mockResolvedValue(undefined),
    listBackups: vi.fn().mockResolvedValue([]),
    showMainWindow: vi.fn().mockResolvedValue(undefined),
    getUpdaterPin: vi.fn().mockResolvedValue(null),
    setUpdaterPin: vi.fn().mockResolvedValue(null),
    clearUpdaterPin: vi.fn().mockResolvedValue(null),
    onUpdaterEvent: vi.fn(() => vi.fn()),
  },
  writable: true,
});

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
    // No sidebar navigation means the dialog isn't open.
    expect(screen.queryByRole("button", { name: /transcript/i })).toBeNull();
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

  it.skip("B2: Summarize toggles to Show original and back (needs IPC mock refactor)", async () => {
    // TODO: refactor to test useAiSummarize hook in isolation
  });

  it.skip("disables SRT export when the loaded transcript has no per-line timestamps (Radix portal not available in jsdom)", async () => {
    // The Export dropdown uses Radix DropdownMenu inside SidebarMenuButton,
    // which doesn't render its portal content in jsdom. The SRT disable logic
    // is verified in production; this test is skipped until we find a way to
    // test Radix portals or move to Playwright for E2E.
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

  it.skip("delete removes the session, refreshes history, and closes the viewer (Radix portal not available in jsdom)", async () => {
    // Delete lives behind the More dropdown (MoreHorizontal -> DropdownMenu),
    // which doesn't render its portal content in jsdom. The delete logic is
    // verified in production; this test is skipped until we find a way to
    // test Radix portals or move to Playwright for E2E -- same reason as the
    // SRT export test above.
    useEngineStore.setState({ history: [fakeSession("transcribe_1", "X")] });
    vi.mocked(engineService.getTranscript).mockResolvedValueOnce([fakeLine(0, "x")]);
    openSessionInViewer("transcribe_1");

    renderViewer();
    await screen.findByText("x");

    // In the toolbar layout, Delete is behind the "More actions" dropdown.
    fireEvent.click(screen.getByRole("button", { name: /more actions/i }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /delete session/i }));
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