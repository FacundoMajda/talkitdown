"""SessionBrowserScreen — modal for listing & selecting prior sessions."""

from __future__ import annotations

from datetime import datetime
from pathlib import Path
from typing import Iterable

from textual.app import ComposeResult
from textual.binding import Binding
from textual.containers import Vertical
from textual.screen import ModalScreen
from textual.widgets import DataTable, Input, Static

from app.db import SessionDB, SessionSummary
from app.session import SessionStore


class SessionBrowserScreen(ModalScreen[str | None]):
    """Browse past sessions with a fuzzy filter.

    Returns the selected ``session_id`` on ``dismiss(value)``, or ``None``
    if the user cancels. Selection is via Enter; Up/Down navigate.
    """

    BINDINGS = [
        Binding("escape", "cancel", "Cancel"),
        Binding("enter", "select", "Open", priority=False),
        Binding("ctrl+r", "resume_last", "Resume last"),
        Binding("up", "focus_table", show=False),
        Binding("down", "focus_table", show=False),
    ]

    DEFAULT_CSS = """
    SessionBrowserScreen {
        align: center middle;
        background: $surface 90%;
    }

    #sb-frame {
        width: 90%;
        max-width: 110;
        height: 80%;
        background: $panel;
        border: thick $primary;
        padding: 1 2;
    }

    #sb-title {
        text-style: bold;
        color: $primary;
        margin-bottom: 1;
    }

    #sb-input {
        margin-bottom: 1;
    }

    #sb-table {
        height: 1fr;
    }

    #sb-help {
        margin-top: 1;
        color: $text-muted;
        text-style: italic;
    }
    """

    def __init__(
        self,
        db: SessionDB,
        store: SessionStore | None = None,
        *, default_query: str = "",
    ) -> None:
        super().__init__()
        self.db = db
        self.store = store
        self.default_query = default_query
        self._rows: list[SessionSummary] = []

    def compose(self) -> ComposeResult:
        with Vertical(id="sb-frame"):
            yield Static("Sessions", id="sb-title")
            yield Input(
                placeholder="Type to filter (OR across tokens)...",
                id="sb-input",
                value=self.default_query,
            )
            yield DataTable(id="sb-table", cursor_type="row")
            yield Static(
                "↑/↓ navigate · Enter open · Ctrl+R resume last · Esc cancel",
                id="sb-help",
            )

    def on_mount(self) -> None:
        table = self.query_one("#sb-table", DataTable)
        table.add_columns("Started", "Title / Preview", "Words", "Lines", "Source")
        self._reload(self.default_query)
        self.query_one("#sb-input", Input).focus()

    def on_input_changed(self, event: Input.Changed) -> None:
        self._reload(event.value)

    def on_data_table_row_highlighted(
        self, _event: DataTable.RowHighlighted
    ) -> None:
        # No-op: selection is the highlight cursor; we read it on action_select.
        pass

    def _reload(self, query: str) -> None:
        table = self.query_one("#sb-table", DataTable)
        table.clear()
        rows = self.db.search(query, limit=200) if query.strip() else self.db.list_sessions(limit=200)
        self._rows = rows
        for summary in rows:
            source = (
                Path(summary.row.md_path).name
                if summary.row.md_path
                else "—"
            )
            title = (summary.row.title or "").split("T")[0]
            started = summary.row.started_iso.replace("T", " ")
            preview = summary.preview or "(empty)"
            table.add_row(
                started,
                f"{title}   {preview}",
                f"{summary.row.word_count}",
                f"{summary.line_count}",
                source,
                key=summary.row.id,
            )

    # ------------------------------------------------------------------
    # Actions
    # ------------------------------------------------------------------

    def action_select(self) -> None:
        table = self.query_one("#sb-table", DataTable)
        try:
            row_key = table.coordinate_to_cell_key(table.cursor_coordinate).row_key
        except Exception:
            return
        if row_key is None or row_key.value is None:
            return
        self.dismiss(row_key.value)

    def action_resume_last(self) -> None:
        most_recent = self.db.most_recent()
        if most_recent is None:
            self.notify("No previous sessions")
            return
        self.dismiss(most_recent.id)

    def action_cancel(self) -> None:
        self.dismiss(None)

    def action_focus_table(self) -> None:
        self.query_one("#sb-table", DataTable).focus()
