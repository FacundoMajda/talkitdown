import { afterEach, describe, expect, it, vi } from "vitest";
import * as engineService from "@/services/engine";
import { useEngineStore } from "@/stores/useEngineStore";
import type { SessionSummary } from "../../shared/protocol";
import { refreshHistory } from "./history";

vi.mock("@/services/engine", () => ({
  search: vi.fn(),
}));

function fakeSession(id: string): SessionSummary {
  return {
    row: {
      id,
      started_at: 1_700_000_000,
      ended_at: 1_700_000_300,
      model: null,
      device: null,
      word_count: 42,
      duration_sec: 300,
      title: `Session ${id}`,
      md_path: null,
      notes: null,
      enhanced: null,
      elapsed_sec: 300,
      capture_active: false,
      is_auto_title: true,
    },
    preview: "preview",
    line_count: 7,
  };
}

describe("refreshHistory -- single fetch+store path for the sessions list", () => {
  afterEach(() => {
    useEngineStore.setState({ history: [] });
    vi.clearAllMocks();
  });

  it("fetches with an empty query (engine treats '' as 'list all') and writes to the engine store", async () => {
    vi.mocked(engineService.search).mockResolvedValueOnce([fakeSession("a"), fakeSession("b")]);
    await refreshHistory();
    expect(engineService.search).toHaveBeenCalledWith("");
    expect(useEngineStore.getState().history.map((s) => s.row.id)).toEqual(["a", "b"]);
  });

  it("overwrites the previous list (no duplication across refreshes)", async () => {
    useEngineStore.setState({ history: [fakeSession("stale")] });
    vi.mocked(engineService.search).mockResolvedValueOnce([fakeSession("fresh")]);
    await refreshHistory();
    expect(useEngineStore.getState().history.map((s) => s.row.id)).toEqual(["fresh"]);
  });

  it("propagates the fetch error -- the caller decides how to surface it", async () => {
    const err = new Error("engine down");
    vi.mocked(engineService.search).mockRejectedValueOnce(err);
    await expect(refreshHistory()).rejects.toBe(err);
  });
});