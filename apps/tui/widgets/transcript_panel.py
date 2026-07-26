"""TranscriptPanel — styled RichLog with partial/final/timestamp hierarchy + search."""

from __future__ import annotations

from typing import TypedDict

from textual.containers import Horizontal, Vertical
from textual.widgets import Input, RichLog, Rule, Static


class _PartialLine(Static):
    """Live (in-flight) caption — a single ephemeral line, never committed."""


class TranscriptEntry(TypedDict, total=False):
    """Single transcript line — matches the shape stored in session_state."""

    time: str
    text: str
    start: float | None
    type: str


class TranscriptPanel(Vertical):
    """Left panel: streaming transcript with final/partial hierarchy and search."""

    DEFAULT_CSS = """
    TranscriptPanel {
        border: solid $primary;
    }

    #tp-header {
        height: auto;
        min-height: 1;
        background: $primary 25%;
    }

    #tp-title {
        width: 1fr;
        padding: 0 1;
        text-style: bold;
        color: $text;
        content-align: left middle;
    }

    #tp-summary {
        height: auto;
        padding: 0 1;
        color: $text-muted;
        background: $surface;
    }
    #tp-summary:empty { display: none; }

    TranscriptPanel > RichLog {
        height: 1fr;
        background: $surface;
    }

    #tp-find {
        dock: bottom;
        margin: 0 1;
    }
    #tp-find.-hidden { display: none; }

    #tp-partial {
        height: auto;
        max-height: 3;
        padding: 0 1;
        color: $text-muted;
        text-style: italic;
        background: $panel;
        border-top: solid $primary 30%;
    }
    #tp-partial:empty { display: none; }
    """

    def __init__(self, **kwargs):
        super().__init__(**kwargs)
        self._entries: list[TranscriptEntry] = []
        self._partial: str = ""
        self._search: str = ""
        self._rendered = 0

    def compose(self):
        with Horizontal(id="tp-header"):
            yield Static("Transcript", id="tp-title")
        yield Static("", id="tp-summary")
        yield RichLog(id="transcript-log", highlight=True, markup=True, wrap=True)
        yield Rule()
        yield _PartialLine(id="tp-partial")
        yield Input(placeholder="Search transcript… (Esc to close)", id="tp-find", classes="-hidden")

    def update_transcript(
        self,
        entries: list[TranscriptEntry],
        current_partial: str,
    ) -> None:
        """Append new finals to RichLog; render partial in dedicated widget."""
        self._entries = list(entries)
        self._partial = current_partial or ""
        self._update_summary()

        if self._search:
            self._full_render()
            return

        log = self.query_one("#transcript-log", RichLog)
        if len(entries) > self._rendered:
            for entry in entries[self._rendered:]:
                log.write(self._format_final(entry))
            self._rendered = len(entries)
        elif len(entries) < self._rendered:
            self._full_render()
            return

        partial_widget = self.query_one("#tp-partial", _PartialLine)
        if self._partial:
            partial_widget.update(self._format_partial(self._partial))
        else:
            partial_widget.update("")
        if not self._entries and not self._partial:
            partial_widget.update("[dim italic]Waiting for audio…[/dim italic]")

    def _update_summary(self) -> None:
        """Render duration · words · segments summary line."""
        secs = 0
        if self._entries and self._entries[0].get("start") is not None:
            first = self._entries[0]["start"]
            last = next(
                (e["start"] for e in reversed(self._entries) if e.get("start")),
                first,
            )
            secs = int(float(last) - float(first)) if last and first else 0
        words = sum(len(e.get("text", "").split()) for e in self._entries)
        segs = len(self._entries)
        try:
            summary = self.query_one("#tp-summary", Static)
            if secs > 0 or words > 0:
                dur = self._format_dur(secs)
                summary.update(f"[dim]{dur} · {words} words · {segs} segments[/dim]")
            else:
                summary.update("")
        except Exception:
            pass

    @staticmethod
    def _format_dur(secs: int) -> str:
        m, s = divmod(secs, 60)
        if secs >= 3600:
            h, rem = divmod(secs, 3600)
            m, s = divmod(rem, 60)
            return f"{h}:{m:02d}:{s:02d}"
        return f"{m}:{s:02d}"

    def _full_render(self) -> None:
        log = self.query_one("#transcript-log", RichLog)
        log.clear()
        self._rendered = len(self._entries)

        if self._search:
            q = self._search.lower()
            matches = 0
            for entry in self._entries:
                text = entry.get("text", "")
                if q in text.lower():
                    matches += 1
                    log.write(self._format_final(entry).replace(
                        text, f"[reverse]{text}[/]", 1))
            log.write(f"[dim]{matches} match(es) for '{self._search}'[/dim]")
            self.query_one("#tp-partial", _PartialLine).update("")
            return

        for entry in self._entries:
            log.write(self._format_final(entry))
        partial_widget = self.query_one("#tp-partial", _PartialLine)
        if self._partial:
            partial_widget.update(self._format_partial(self._partial))
        elif not self._entries:
            partial_widget.update("[dim italic]Waiting for audio…[/dim italic]")
        else:
            partial_widget.update("")

    # Search (Ctrl+F)

    def start_search(self) -> None:
        editor = self.query_one("#tp-find", Input)
        editor.remove_class("-hidden")
        editor.focus()
        editor.select_all()

    def _close_search(self) -> None:
        editor = self.query_one("#tp-find", Input)
        editor.add_class("-hidden")
        editor.blur()
        self._search = ""
        self._full_render()

    def on_input_changed(self, event: Input.Changed) -> None:
        if event.input.id == "tp-find":
            self._search = event.value.strip()
            self._full_render()

    def on_input_submitted(self, event: Input.Submitted) -> None:
        if event.input.id == "tp-find":
            event.input.blur()

    def on_key(self, event) -> None:
        if event.key == "escape" and not self.query_one("#tp-find", Input).has_class("-hidden"):
            self._close_search()
            event.stop()

    @staticmethod
    def _format_final(entry: TranscriptEntry) -> str:
        ts = entry.get("time", "")
        text = entry.get("text", "")
        if ts:
            return f"[dim]{ts}[/] [bold]{text}[/]"
        return f"[bold]{text}[/]"

    @staticmethod
    def _format_partial(line: str) -> str:
        if line and line.startswith("["):
            end = line.find("]")
            if end != -1:
                ts = line[: end + 1]
                rest = line[end + 1 :].lstrip()
                return f"[dim]{ts}[/] [dim italic]{rest}[/]"
        return f"[dim italic]{line}[/]"
