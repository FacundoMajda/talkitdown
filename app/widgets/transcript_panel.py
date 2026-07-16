"""TranscriptPanel — styled RichLog with partial/final/timestamp hierarchy + search."""

from __future__ import annotations

from typing import TypedDict

from textual.containers import Horizontal, Vertical
from textual.widgets import Button, Input, RichLog, Static


class _PartialLine(Static):
    """Live (in-flight) caption — a single ephemeral line, never committed."""


class TranscriptEntry(TypedDict, total=False):
    """Single transcript line — matches the shape stored in session_state."""

    time: str
    text: str
    start: float | None
    type: str


class TranscriptPanel(Vertical):
    """Left panel: streaming transcript with visual hierarchy.

    - Final lines: bold text, dim timestamp.
    - Partial lines: dim + italic (current utterance being transcribed).
    - ``Ctrl+F`` opens a find-bar that filters visible lines to matches
      (case-insensitive substring) and shows a match count; Esc/Enter
      closes it and restores the full transcript.
    - A ``⧉ Copy`` button copies the whole transcript as plain text.
    """

    DEFAULT_CSS = """
    TranscriptPanel {
        width: 3fr;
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

    #tp-copy {
        width: 12;
        min-width: 12;
        height: 1;
        margin: 0;
        padding: 0 1;
        border: tall $primary;
        background: $primary;
        color: $text;
        text-style: bold;
        content-align: center middle;
    }

    #tp-copy:hover {
        background: $primary-lighten-2;
    }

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
            yield Button("Copy", id="tp-copy", variant="primary")
        yield RichLog(id="transcript-log", highlight=True, markup=True, wrap=True)
        yield _PartialLine(id="tp-partial")
        yield Input(placeholder="Find in transcript… (Esc to close)", id="tp-find", classes="-hidden")

    # ------------------------------------------------------------------
    # Public API used by TalkitdownApp._handle_record
    # ------------------------------------------------------------------

    def update_transcript(
        self,
        entries: list[TranscriptEntry],
        current_partial: str,
    ) -> None:
        """Append only NEW finals to the RichLog; render the live partial
        in its own dedicated widget so it never accumulates as duplicate
        committed lines.
        """
        self._entries = list(entries)
        self._partial = current_partial or ""

        if self._search:
            self._full_render()
            return

        log = self.query_one("#transcript-log", RichLog)
        # Append finals that haven't been rendered yet.
        if len(entries) > self._rendered:
            for entry in entries[self._rendered:]:
                log.write(self._format_final(entry))
            self._rendered = len(entries)
        elif len(entries) < self._rendered:
            # List shrank (new session) — rebuild.
            self._full_render()
            return

        # Live partial lives in its own widget (always exactly one line).
        partial_widget = self.query_one("#tp-partial", _PartialLine)
        if self._partial:
            partial_widget.update(self._format_partial(self._partial))
        else:
            partial_widget.update("")
        if not self._entries and not self._partial:
            partial_widget.update("[dim italic]Waiting for audio…[/dim italic]")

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
                # Non-matching lines are omitted while searching (find-bar UX).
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

    # ------------------------------------------------------------------
    # Search (Ctrl+F)
    # ------------------------------------------------------------------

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
            # Enter keeps the filter; Esc closes (handled below).
            event.input.blur()

    def on_key(self, event) -> None:
        if event.key == "escape" and not self.query_one("#tp-find", Input).has_class("-hidden"):
            self._close_search()
            event.stop()

    # ------------------------------------------------------------------
    # Copy to clipboard
    # ------------------------------------------------------------------

    def on_button_pressed(self, event: Button.Pressed) -> None:
        if event.button.id == "tp-copy":
            text = self.plain_text()
            if not text.strip():
                self.app.notify("Transcript is empty — nothing to copy", severity="warning")
                return
            try:
                self.app.copy_to_clipboard(text)
                self.app.notify("Transcript copied to clipboard")
            except Exception as exc:  # pylint: disable=broad-except
                self.app.notify(f"Copy failed: {exc}", severity="error")

    def plain_text(self) -> str:
        """Return the whole transcript as plain text, timestamps included."""
        lines = [
            (f"{e.get('time', '')} {e.get('text', '')}".strip())
            for e in self._entries
        ]
        if self._partial:
            lines.append(self._partial)
        return "\n".join(lines)

    # ------------------------------------------------------------------
    # Formatting helpers
    # ------------------------------------------------------------------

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
