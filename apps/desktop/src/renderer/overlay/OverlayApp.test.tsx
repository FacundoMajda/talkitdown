// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { OverlayApp } from "./OverlayApp";
import { useEngineStore } from "@/stores/useEngineStore";

vi.mock("@/hooks/useEngineEvents", () => ({
  useEngineEvents: vi.fn(),
}));

vi.mock("@/services/engine", () => ({
  getSettings: vi.fn().mockResolvedValue({ active_mode: "dictate" }),
  setSettings: vi.fn().mockResolvedValue({}),
  startDictation: vi.fn().mockResolvedValue({ started: true }),
  startTranscription: vi.fn().mockResolvedValue({ started: true }),
  stopDictation: vi.fn().mockResolvedValue({}),
  stopTranscription: vi.fn().mockResolvedValue({}),
}));

function resetStore(): void {
  useEngineStore.setState({
    status: "Idle",
    errorMessage: null,
    modelDownloading: false,
    partialTranscript: null,
    mode: "dictate",
  });
}

describe("OverlayApp — the floating control bar", () => {
  beforeEach(() => resetStore());
  afterEach(() => {
    cleanup();
    resetStore();
  });

  it("renders the start button and mode label when idle", () => {
    render(<OverlayApp />);
    expect(screen.getByLabelText("Start dictation")).toBeDefined();
    expect(screen.getByText(/Dictation/)).toBeDefined();
  });

  it("renders the stop button and timer when recording", () => {
    useEngineStore.setState({ status: "Recording" });
    render(<OverlayApp />);
    expect(screen.getByLabelText("Stop recording")).toBeDefined();
  });

  it("renders an error state with an open-app button", () => {
    useEngineStore.setState({ status: "Error", errorMessage: "Something went wrong" });
    render(<OverlayApp />);
    expect(screen.getByText("Engine error")).toBeDefined();
    expect(screen.getByText("Open app")).toBeDefined();
  });

  it("shows the partial transcript text while recording", () => {
    useEngineStore.setState({
      status: "Recording",
      partialTranscript: { text: "hello world", start: 0, end: 1, level: 0.5, source: "system" },
    });
    render(<OverlayApp />);
    expect(screen.getByText("hello world")).toBeDefined();
  });

  it("calls stop when the stop button is clicked", async () => {
    const { stopDictation } = await import("@/services/engine");
    useEngineStore.setState({ status: "Recording", mode: "dictate" });
    render(<OverlayApp />);
    fireEvent.click(screen.getByLabelText("Stop recording"));
    await vi.waitFor(() => {
      expect(stopDictation).toHaveBeenCalled();
    });
  });

  it("switches mode label when the store mode changes", () => {
    useEngineStore.setState({ mode: "transcribe" });
    render(<OverlayApp />);
    expect(screen.getByLabelText("Start transcription")).toBeDefined();
    expect(screen.getByText(/Transcribe/)).toBeDefined();
  });
});
