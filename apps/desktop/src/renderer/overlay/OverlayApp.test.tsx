// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { OverlayApp } from "./OverlayApp";
import { useEngineStore } from "@/stores/useEngineStore";

// This component subscribes to the real preload bridge via useEngineEvents --
// no Electron/DOM bridge exists under vitest, so the hook itself is mocked
// out (HistorySheet.test.tsx mocks whole modules the same way).
vi.mock("@/hooks/useEngineEvents", () => ({
  useEngineEvents: vi.fn(),
}));

vi.mock("@/services/engine", () => ({
  getSettings: vi.fn().mockResolvedValue({ active_mode: "dictate" }),
  setSettings: vi.fn(),
  stopDictation: vi.fn(),
  stopTranscription: vi.fn(),
}));

function resetStore(): void {
  useEngineStore.setState({
    status: "Idle",
    errorMessage: null,
    modelDownloading: false,
    partialTranscript: null,
  });
}

describe("OverlayApp -- the floating status bubble", () => {
  beforeEach(() => resetStore());
  afterEach(() => {
    cleanup();
    resetStore();
  });

  it("wraps a long, unbreakable error message instead of truncating it, and grows taller not wider", () => {
    const longMessage = "Typing was blocked (0/22 keys delivered) — copy to clipboard";
    useEngineStore.setState({ status: "Error", errorMessage: longMessage });
    render(<OverlayApp />);

    const bubble = screen.getByText(longMessage);
    const classes = bubble.className.split(/\s+/);
    expect(classes).toContain("break-words");
    expect(classes).toContain("wrap-anywhere");
    expect(classes).not.toContain("truncate");

    // Width is capped (grows sideways only up to a point); height grows
    // beyond the single-line baseline to fit the wrapped text instead.
    const capsule = bubble.closest<HTMLElement>("[style*='width']");
    expect(capsule).not.toBeNull();
    expect(capsule?.style.width).toBe("360px");
    expect(Number.parseInt(capsule?.style.height ?? "0", 10)).toBeGreaterThan(56);
  });

  it("keeps the single-line baseline height for a short/normal error message", () => {
    useEngineStore.setState({ status: "Error", errorMessage: "Something went wrong" });
    render(<OverlayApp />);

    const bubble = screen.getByText("Something went wrong");
    const classes = bubble.className.split(/\s+/);
    expect(classes).toContain("break-words");
    expect(classes).toContain("wrap-anywhere");

    const capsule = bubble.closest<HTMLElement>("[style*='width']");
    expect(capsule?.style.height).toBe("56px");
  });

  it("renders the idle capsule without an error message (no regression outside the error phase)", () => {
    render(<OverlayApp />);
    expect(screen.queryByText(/something went wrong/i)).toBeNull();
  });
});
