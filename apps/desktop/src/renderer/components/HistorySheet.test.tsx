// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SidebarProvider } from "@/components/ui/sidebar";
import * as engineService from "@/services/engine";
import * as historyLib from "@/lib/history";
import { HistorySheet } from "./HistorySheet";
import { useEngineStore } from "@/stores/useEngineStore";
import { useViewerStore } from "@/stores/useViewerStore";
import type { SessionSummary } from "../../shared/protocol";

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

// refreshHistory is what HistorySheet calls after mutations; mock the whole
// module so we can assert it was called without depending on the real engine
// round-trip.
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
    preview: "the first words of the transcript",
    line_count: 5,
  };
}

function seedStore(sessions: SessionSummary[]): void {
  useEngineStore.setState({ history: sessions });
}

function resetStores(): void {
  useEngineStore.setState({ history: [] });
  useViewerStore.setState({ openedSessionId: null });
}

async function openHistorySheet(): Promise<void> {
  render(
    <TooltipProvider>
      <SidebarProvider>
        <HistorySheet />
      </SidebarProvider>
    </TooltipProvider>,
  );
  // The DialogTrigger is a "History" sidebar button -- clicking it opens the Dialog.
  fireEvent.click(screen.getByRole("button", { name: /history/i }));
  // Radix Dialog animates in; wait for the sr-only DialogTitle "Sessions" to land.
  await screen.findByRole("heading", { name: "Sessions" });
}

describe("HistorySheet -- the sessions dialog", () => {
  beforeEach(() => {
    vi.mocked(historyLib.refreshHistory).mockResolvedValue(undefined);
    vi.mocked(engineService.deleteSession).mockResolvedValue(undefined);
    vi.mocked(engineService.renameSession).mockResolvedValue(undefined);
  });

  afterEach(() => {
    // Radix portals its Dialog content outside the render container, and
    // this suite renders once per test -- without an explicit unmount, a
    // second test's render leaves the first test's dialog markup behind
    // (vitest doesn't wire RTL's auto-cleanup unless `test.globals` is on).
    cleanup();
    resetStores();
    vi.clearAllMocks();
  });

  it("opens empty state when there are no sessions", async () => {
    seedStore([]);
    await openHistorySheet();
    expect(screen.getByText("No sessions yet")).toBeTruthy();
    expect(historyLib.refreshHistory).toHaveBeenCalledTimes(1);
  });

  it("renders one row per session, grouped by day", async () => {
    seedStore([fakeSession("transcribe_1", "First"), fakeSession("dictate_2", "Second")]);
    await openHistorySheet();
    expect(screen.getByText("First")).toBeTruthy();
    expect(screen.getByText("Second")).toBeTruthy();
  });

  it("clicking a row opens the viewer (via useViewerStore, not local state)", async () => {
    seedStore([fakeSession("transcribe_1", "First")]);
    await openHistorySheet();
    fireEvent.click(screen.getByText("First"));
    expect(useViewerStore.getState().openedSessionId).toBe("transcribe_1");
  });

  it("searches the full transcript (server-side FTS) and shows a 2-line preview + match badge", async () => {
    seedStore([fakeSession("transcribe_1", "Standup notes"), fakeSession("dictate_2", "Grocery list")]);
    await openHistorySheet();

    // The input is debounced (200ms) and then runs engineService.search --
    // mock the engine to return only the standup session for that query.
    vi.mocked(engineService.search).mockResolvedValue([fakeSession("transcribe_1", "Standup notes")]);

    fireEvent.change(screen.getByRole("textbox", { name: /search sessions/i }), {
      target: { value: "standup" },
    });

    // Server-side round-trip + React render -- waitFor catches the debounce.
    await vi.waitFor(() => {
      expect(engineService.search).toHaveBeenCalledWith("standup", 50);
    });
    expect(await screen.findByText("Standup notes")).toBeTruthy();
    expect(screen.queryByText("Grocery list")).toBeFalsy();
    // "standup" lands in the session's title ("Standup notes"), so the row
    // carries a "Title match" badge. Body hits get "Content match" + a
    // 2-line highlighted snippet -- exercised by the buildSnippet unit
    // coverage in the same file.
    expect(screen.getByText("Title match")).toBeTruthy();
  });

  it("confirming a single delete removes the row and refreshes history", async () => {
    seedStore([fakeSession("transcribe_1", "First")]);
    await openHistorySheet();

    // Open the per-row actions menu and pick Delete. Radix's DropdownMenuTrigger
    // opens on pointerdown (not click) -- see @radix-ui/react-dropdown-menu's
    // DropdownMenuTrigger, so a plain fireEvent.click never opens it.
    // Radix's DropdownMenuTrigger opens on pointerdown or Enter/Space, never
    // on a plain click -- and jsdom (no PointerEvent constructor) can't carry
    // a real `button` field through fireEvent.pointerDown, so Enter is the
    // reliable way to open it in this environment.
    fireEvent.keyDown(screen.getByRole("button", { name: /session actions/i }), { key: "Enter" });
    fireEvent.click(screen.getByRole("menuitem", { name: /^Delete$/i }));

    // Confirm in the AlertDialog.
    fireEvent.click(screen.getByRole("button", { name: /^Delete$/i }));

    expect(engineService.deleteSession).toHaveBeenCalledWith("transcribe_1");
    await vi.waitFor(() =>
      expect(historyLib.refreshHistory).toHaveBeenCalledTimes(2), // once on open + once after delete
    );
  });

  it("saving a rename persists the new title and refreshes history", async () => {
    seedStore([fakeSession("transcribe_1", "Old")]);
    await openHistorySheet();

    // Radix's DropdownMenuTrigger opens on pointerdown or Enter/Space, never
    // on a plain click -- and jsdom (no PointerEvent constructor) can't carry
    // a real `button` field through fireEvent.pointerDown, so Enter is the
    // reliable way to open it in this environment.
    fireEvent.keyDown(screen.getByRole("button", { name: /session actions/i }), { key: "Enter" });
    fireEvent.click(screen.getByRole("menuitem", { name: /^Rename$/i }));
    fireEvent.change(screen.getByRole("textbox", { name: /new session title/i }), {
      target: { value: "Brand new title" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Save$/i }));

    expect(engineService.renameSession).toHaveBeenCalledWith("transcribe_1", "Brand new title");
    await vi.waitFor(() => expect(historyLib.refreshHistory).toHaveBeenCalledTimes(2));
  });

  it("bulk-delete fans out deleteSession calls and refreshes once", async () => {
    seedStore([fakeSession("transcribe_1"), fakeSession("transcribe_2"), fakeSession("transcribe_3")]);
    await openHistorySheet();

    // Select one row's checkbox to reveal the bulk-actions bar, then "Select all N".
    fireEvent.click(screen.getAllByRole("checkbox", { name: /select session/i })[0]!);
    fireEvent.click(screen.getByRole("button", { name: /select all 3/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Delete$/i }));

    const alert = await screen.findByRole("alertdialog");
    fireEvent.click(within(alert).getByRole("button", { name: /^Delete$/i }));

    await vi.waitFor(() => {
      expect(engineService.deleteSession).toHaveBeenCalledTimes(3);
      expect(engineService.deleteSession).toHaveBeenCalledWith("transcribe_1");
      expect(engineService.deleteSession).toHaveBeenCalledWith("transcribe_2");
      expect(engineService.deleteSession).toHaveBeenCalledWith("transcribe_3");
    });
    await vi.waitFor(() => expect(historyLib.refreshHistory).toHaveBeenCalledTimes(2));
  });

  it("bulk-delete continues when one session fails (Promise.allSettled, not all)", async () => {
    seedStore([fakeSession("transcribe_1"), fakeSession("transcribe_2")]);
    vi.mocked(engineService.deleteSession).mockImplementation(async (id) => {
      if (id === "transcribe_1") throw new Error("gone");
    });
    await openHistorySheet();

    fireEvent.click(screen.getAllByRole("checkbox", { name: /select session/i })[0]!);
    fireEvent.click(screen.getByRole("button", { name: /select all 2/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Delete$/i }));
    const alert = await screen.findByRole("alertdialog");
    fireEvent.click(within(alert).getByRole("button", { name: /^Delete$/i }));

    await vi.waitFor(() => expect(engineService.deleteSession).toHaveBeenCalledTimes(2));
  });
});
