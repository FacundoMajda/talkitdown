// Single place both DictationSurface's recent-sessions teaser and
// HistorySheet's full list refresh from, so there's one fetch-and-store-
// update path instead of two.
import * as engineService from "@/services/engine";
import { useEngineStore } from "@/stores/useEngineStore";

export async function refreshHistory(): Promise<void> {
  // Empty query: SessionDB.search() treats "" as "list all" per its own code.
  const results = await engineService.search("");
  useEngineStore.getState().setHistory(results);
}
