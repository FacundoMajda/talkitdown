import { afterEach, describe, expect, it } from "vitest";
import { useViewerStore } from "./useViewerStore";

describe("useViewerStore -- the 'which session is open right now' state", () => {
  afterEach(() => {
    useViewerStore.setState({ openedSessionId: null });
  });

  it("starts with nothing open", () => {
    expect(useViewerStore.getState().openedSessionId).toBeNull();
  });

  it("setOpenedSessionId stores the id, replaces it, and clears it", () => {
    const { setOpenedSessionId } = useViewerStore.getState();
    setOpenedSessionId("transcribe_42");
    expect(useViewerStore.getState().openedSessionId).toBe("transcribe_42");

    // Same id -> no churn, last write wins (used to compare objects which
    // always differed across rename-driven refreshes).
    setOpenedSessionId("dictate_99");
    expect(useViewerStore.getState().openedSessionId).toBe("dictate_99");

    setOpenedSessionId(null);
    expect(useViewerStore.getState().openedSessionId).toBeNull();
  });

  it("opening from two different components is the same id -- no race between History and Home", () => {
    // Simulate: HistorySheet opens A, then Home opens B. Same store, no
    // handshake required.
    const { setOpenedSessionId } = useViewerStore.getState();
    setOpenedSessionId("A");
    setOpenedSessionId("B");
    expect(useViewerStore.getState().openedSessionId).toBe("B");
  });
});