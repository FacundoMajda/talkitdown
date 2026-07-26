"""SessionBrowserScreen — modal for listing and selecting prior sessions."""

from __future__ import annotations

from pathlib import Path

from textual.app import ComposeResult
from textual.binding import Binding
from textual.containers import Vertical
from textual.screen import ModalScreen
from textual.widgets import DataTable, Input, Static

from engine.storage.sqlite import SessionDB, SessionSummary
from engine.storage.markdown_export import SessionStore


class SessionBrowserScreen(ModalScreen[str | None]):
    """Browse past sessions with filter. Returns session_id or None."""

    BINDINGS = [
        Binding("escape", "cancel", "Cancel", priority=True),
        Binding("enter", "select", "Open", priority=True),
        Binding("ctrl+r", "resume_last", "Resume last", priority=True),
        Binding("f2", "rename", "Rename", priority=True),
        Binding("delete", "delete", "Delete", priority=True),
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

    #sb-title { text-style: bold; color: $primary; margin-bottom: 1; }
    #sb-input { margin-bottom: 1; }
    #sb-table { height: 1fr; }
    #sb-help { margin-top: 1; color: $text-muted; text-style: italic; }

    #sb-rename { margin-top: 1; }
    #sb-rename.-hidden { display: none; }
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
            yield Input(
                placeholder="Rename selected session — Enter saves, Esc cancels",
                id="sb-rename",
                classes="-hidden",
            )
            yield Static(
                "↑/↓ navigate · Enter open · F2 rename · Del delete · Ctrl+R resume · Esc cancel",
                id="sb-help",
            )

    def on_mount(self) -> None:
        table = self.query_one("#sb-table", DataTable)
        table.add_columns("Started", "Title / Preview", "Words", "Lines", "Source")
        self._reload(self.default_query)
        self.query_one("#sb-input", Input).focus()

    def on_input_changed(self, event: Input.Changed) -> None:
        self._reload(event.value)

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

    # Actions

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

    # Rename (F2)

    def action_rename(self) -> None:
        table = self.query_one("#sb-table", DataTable)
        try:
            row_key = table.coordinate_to_cell_key(table.cursor_coordinate).row_key
        except Exception:
            return
        if row_key is None or row_key.value is None:
            return
        self._rename_target = row_key.value
        editor = self.query_one("#sb-rename", Input)
        try:
            row = self.db.get_session(row_key.value)
            editor.value = row.title or row_key.value if row else row_key.value
        except Exception:
            editor.value = row_key.value
        editor.remove_class("-hidden")
        editor.focus()
        editor.select_all()

    def _commit_rename(self) -> None:
        editor = self.query_one("#sb-rename", Input)
        new_title = editor.value.strip()
        editor.add_class("-hidden")
        editor.blur()
        target = getattr(self, "_rename_target", None)
        if target and new_title:
            try:
                self.db.update_session_meta(target, title=new_title, is_auto_title=False)
                self.app.notify(f"Renamed: {new_title}")
            except Exception as exc:
                self.app.notify(f"Rename failed: {exc}", severity="error")
        self._reload(self.query_one("#sb-input", Input).value)

    def on_input_submitted(self, event: Input.Submitted) -> None:
        if event.input.id == "sb-rename":
            self._commit_rename()

    def on_key(self, event) -> None:
        if event.key == "escape" and not self.query_one("#sb-rename", Input).has_class("-hidden"):
            self.query_one("#sb-rename", Input).add_class("-hidden")
            self.query_one("#sb-rename", Input).blur()
            event.stop()

    # Delete (Del)

    def action_delete(self) -> None:
        table = self.query_one("#sb-table", DataTable)
        try:
            row_key = table.coordinate_to_cell_key(table.cursor_coordinate).row_key
        except Exception:
            return
        if row_key is None or row_key.value is None:
            return
        target = row_key.value
        try:
            row = self.db.get_session(target)
            label = row.title or target if row else target
        except Exception:
            label = target
        if getattr(self, "_delete_armed", None) != target:
            self._delete_armed = target
            self.app.notify(f"Press Del again to delete '{label}'", severity="warning")
            return
        self._delete_armed = None
        try:
            self.db.delete_session(target)
            self.app.notify(f"Deleted: {label}")
        except Exception as exc:
            self.app.notify(f"Delete failed: {exc}", severity="error")
        self._reload(self.query_one("#sb-input", Input).value)

    def on_input_changed(self, event: Input.Changed) -> None:
        if event.input.id == "sb-input":
            self._delete_armed = None
        super().on_input_changed(event)
