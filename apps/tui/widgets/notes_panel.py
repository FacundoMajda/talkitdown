"""NotesPanel — title bar with live word count, TextArea, copy button."""

from __future__ import annotations

from textual.containers import Horizontal, Vertical
from textual.widgets import Static, TextArea


class NotesPanel(Vertical):
    """Right panel: free-text note entry synced to session state."""

    DEFAULT_CSS = """
    NotesPanel {
        border: solid $secondary;
    }

    #notes-header {
        dock: top;
        height: auto;
        min-height: 1;
        background: $secondary 30%;
        color: $text;
        text-style: bold;
    }

    #notes-title {
        width: 1fr;
        padding: 0 1;
        content-align: left middle;
    }

    #notes-area {
        height: 1fr;
        border: none;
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
        with Horizontal(id="notes-header"):
            yield Static("Notes — 0 words", id="notes-title")
        yield TextArea(id="notes-area", text="", show_line_numbers=False)
        yield Static("Ctrl+S to save session", id="notes-hint")

    def on_mount(self) -> None:
        self._refresh_title()
        self.watch(self.app, "notes_word_count", lambda _v: self._refresh_title())

    def _refresh_title(self) -> None:
        count = getattr(self.app, "notes_word_count", 0)
        label = "1 word" if count == 1 else f"{count} words"
        try:
            self.query_one("#notes-title", Static).update(f"Notes — {label}")
        except Exception:
            pass

    def note_text(self) -> str:
        try:
            return self.query_one("#notes-area", TextArea).text
        except Exception:
            return getattr(self.app, "session_state", {}).get("notes", "")

    def on_text_area_changed(self, event: TextArea.Changed) -> None:
        text = event.text_area.text
        if hasattr(self.app, "session_state"):
            self.app.session_state["notes"] = text
            try:
                sid = self.app.session_state["session_id"]
                self.app.session_db.update_session_meta(sid, notes=text)
            except Exception:
                pass
        if hasattr(self.app, "notes_word_count"):
            self.app.notes_word_count = len(text.split())
