"""NotesPanel — title bar with live word count, TextArea, save hint footer."""

from __future__ import annotations

from textual.containers import Vertical
from textual.widgets import Static, TextArea


class NotesPanel(Vertical):
    """Right panel: free-text note entry synced to session state.

    Layout::

        ┌─ Notes — N words ─────────┐
        │ ┌──────────────────────┐  │
        │ │ TextArea (editable)  │  │
        │ └──────────────────────┘  │
        │ Ctrl+S to save session     │
        └────────────────────────────┘
    """

    DEFAULT_CSS = """
    NotesPanel {
        width: 2fr;
        border: solid $secondary;
    }

    #notes-title {
        dock: top;
        height: 1;
        background: $secondary 30%;
        color: $text;
        text-style: bold;
        padding: 0 1;
    }

    #notes-area {
        height: 1fr;
    }

    #notes-hint {
        dock: bottom;
        height: 1;
        background: $surface;
        color: $text-muted;
        padding: 0 1;
        text-style: italic;
    }
    """

    def compose(self):
        yield Static("Notes — 0 words", id="notes-title")
        yield TextArea(id="notes-area", text="", show_line_numbers=True)
        yield Static("Ctrl+S to save session", id="notes-hint")

    # ------------------------------------------------------------------
    # Reactivity
    # ------------------------------------------------------------------

    def on_mount(self) -> None:
        # Sync the initial word count (might already be > 0 in theory).
        self._refresh_title()
        # Watch the *notes* word count, not the transcript word count.
        # The notes title must reflect the user's note text, not the
        # transcription pipeline's output.
        self.watch(self.app, "notes_word_count", lambda _v: self._refresh_title())

    def _refresh_title(self) -> None:
        count = getattr(self.app, "notes_word_count", 0)
        label = "1 word" if count == 1 else f"{count} words"
        try:
            self.query_one("#notes-title", Static).update(f"Notes — {label}")
        except Exception:
            pass

    # ------------------------------------------------------------------
    # Live-sync to session state (preserved from the original widget)
    # ------------------------------------------------------------------

    def on_text_area_changed(self, event: TextArea.Changed) -> None:
        """Mirror edits into session_state and recompute the title count.

        Word count for the notes title is computed here (not in the
        app) so the title tracks *keystroke-level* changes — it does
        not depend on the transcript pipeline state.
        """
        text = event.text_area.text
        if hasattr(self.app, "session_state"):
            self.app.session_state["notes"] = text
        if hasattr(self.app, "notes_word_count"):
            # ``split()`` collapses runs of whitespace and returns an
            # empty list for an empty string, so the count is correct
            # at zero too.
            self.app.notes_word_count = len(text.split())

    # ------------------------------------------------------------------
    # Helper for the app to recompute word count when notes change.
    # ------------------------------------------------------------------

    def note_text(self) -> str:
        try:
            return self.query_one("#notes-area", TextArea).text
        except Exception:
            return ""