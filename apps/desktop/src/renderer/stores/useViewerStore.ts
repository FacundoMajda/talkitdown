// The "which session is open right now" state -- previously duplicated as
// `openedSession` local state in BOTH HistorySheet and DictationSurface. With
// one source of truth, opening a session from Home and then History (or vice
// versa) no longer needs a fragile handshake: whichever component the user
// just clicked writes the same id, and the single SessionViewer instance
// renders it.
import { create } from "zustand";

interface ViewerState {
  /** null = nothing open. The SessionViewer resolves this id against the
   * engine store's `history` array so a rename that swaps the session
   * object keeps the dialog open on the same id -- see SessionViewer's
   * own id-based useEffect dep. */
  openedSessionId: string | null;
  setOpenedSessionId: (id: string | null) => void;
}

export const useViewerStore = create<ViewerState>((set) => ({
  openedSessionId: null,
  setOpenedSessionId: (id) => set({ openedSessionId: id }),
}));