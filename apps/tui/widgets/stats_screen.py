"""StatsScreen — DataTable overview of all sessions."""

from __future__ import annotations

from pathlib import Path

from rich.text import Text
from textual.app import ComposeResult
from textual.binding import Binding
from textual.containers import Vertical
from textual.screen import ModalScreen
from textual.widgets import DataTable, Static

from engine.storage.sqlite import SessionRow


class StatsScreen(ModalScreen[None]):
    """Modal screen showing session statistics via DataTable."""

    BINDINGS = [
        Binding("escape,q", "dismiss", "Close", priority=True),
    ]

    DEFAULT_CSS = """
    StatsScreen { align: center middle; }

    StatsScreen > Vertical {
        width: 90%;
        max-width: 120;
        height: 85%;
        background: $panel;
        border: thick $primary;
        padding: 1 2;
    }

    #stats-title  { text-style: bold; color: $primary; margin-bottom: 1; }
    #stats-table  { height: 1fr; }
    #stats-footer { margin-top: 1; color: $text-muted; text-style: italic; }
    """

    def __init__(self, db, store=None, **kwargs):
        super().__init__(**kwargs)
        self.db = db

    def compose(self) -> ComposeResult:
        with Vertical():
            yield Static("Session Statistics", id="stats-title")
            yield DataTable(id="stats-table", cursor_type="row", zebra_stripes=True)
            yield Static("Esc/Q to close", id="stats-footer")

    def on_mount(self) -> None:
        table = self.query_one("#stats-table", DataTable)
        table.add_columns(
            "Date", "Title", "Words", "Duration", "WPM", "Device"
        )

        try:
            rows = self.db.list_sessions(limit=200)
        except Exception:
            table.add_row("(no sessions)")
            return

        for summary in rows:
            row = summary.row
            started = (row.started_iso or "").replace("T", " ")
            title = row.title or started
            dur = self._fmt_dur(row.duration_sec or 0)
            wpm = self._calc_wpm(row.word_count or 0, row.duration_sec or 0)
            device = row.device or "—"
            table.add_row(
                Text(started, style="dim"),
                title,
                str(row.word_count or 0),
                dur,
                wpm,
                Text(device, style="dim"),
            )

    @staticmethod
    def _fmt_dur(secs: float) -> str:
        total = int(secs)
        h, rem = divmod(total, 3600)
        m, s = divmod(rem, 60)
        if h:
            return f"{h}:{m:02d}:{s:02d}"
        return f"{m}:{s:02d}"

    @staticmethod
    def _calc_wpm(words: int, secs: float) -> str:
        if secs > 0:
            wpm = round(words / (secs / 60))
            return str(wpm)
        return "—"

    def action_dismiss(self) -> None:
        self.dismiss(None)
