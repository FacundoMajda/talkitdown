"""TranscriptPanel — styled RichLog with partial/final/timestamp hierarchy."""

from __future__ import annotations

from typing import TypedDict

from textual.containers import Vertical
from textual.widgets import RichLog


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
    - Empty state: dim "Waiting for audio…" hint.
    """

    DEFAULT_CSS = """
    TranscriptPanel {
        width: 3fr;
        border: solid $primary;
    }

    TranscriptPanel > RichLog {
        height: 1fr;
        background: $surface;
    }
    """

    def compose(self):
        yield RichLog(id="transcript-log", highlight=True, markup=True, wrap=True)

    # ------------------------------------------------------------------
    # Public API used by TalkitdownApp._handle_record
    # ------------------------------------------------------------------

    def update_transcript(
        self,
        entries: list[TranscriptEntry],
        current_partial: str,
    ) -> None:
        """Rebuild the RichLog from the canonical transcript list.

        ``current_partial`` is the live utterance being transcribed — it
        renders dim+italic. ``entries`` are the committed finals.
        """
        log = self.query_one("#transcript-log", RichLog)
        log.clear()

        for entry in entries:
            log.write(self._format_final(entry))

        if current_partial:
            log.write(self._format_partial(current_partial))
        elif not entries:
            log.write("[dim italic]Waiting for audio…[/dim italic]")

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
        # ``line`` already includes the timestamp and the text.
        # Split on the first ']' so we can style the timestamp dim and
        # the partial text dim+italic.
        if line and line.startswith("["):
            end = line.find("]")
            if end != -1:
                ts = line[: end + 1]
                rest = line[end + 1 :].lstrip()
                return f"[dim]{ts}[/] [dim italic]{rest}[/]"
        return f"[dim italic]{line}[/]"