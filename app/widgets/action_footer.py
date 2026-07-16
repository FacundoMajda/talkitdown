"""ActionFooter — grouped, colour-coded key buttons in the bottom bar."""

from __future__ import annotations

from textual.reactive import reactive
from textual.widgets import Static


def _cap(key: str, label: str, colour: str, *, active: bool = False) -> str:
    """Render a single key cap with its label, colour-coded.

    ``active`` toggles the cap between its category colour (active state
    the user is in) and a dimmer variant.
    """
    colour = colour if active else f"dim {colour}"
    return f"[{colour}][reverse] {key} [/][/] [dim]{label}[/]"


def _separator() -> str:
    return "  [dim]│[/]"


class ActionFooter(Static):
    """Bottom bar showing key buttons grouped by category.

    Groups (left → right):
      - Capture (Space) — red/primary, swaps to "STOP" during listening.
      - Save (Ctrl+S) — green.
      - Sessions (Ctrl+T new, Ctrl+L browse, Ctrl+R resume, Ctrl+K palette).
      - Navigate (N notes, Q quit).
      - Enhance (E) — accent; dimmed when the transcript is empty.
      - Help (?) — muted.
    """

    DEFAULT_CSS = """
    ActionFooter {
        dock: bottom;
        height: 1;
        background: $surface;
        color: $text;
        padding: 0 1;
    }

    ActionFooter.-listening {
        background: $warning 20%;
    }
    """

    state: reactive[str] = reactive("idle", init=False)

    def on_mount(self) -> None:
        self.state = getattr(self.app, "state", "idle")
        self.watch(self.app, "state", self._on_state_change)
        # Refresh once a second so the elapsed / word-count derived UI
        # elsewhere stays in sync without forcing a full TUI repaint.
        self.set_interval(1.0, self.refresh)

    def _on_state_change(self, value: str) -> None:
        self.state = value
        self.set_class(value == "listening", "-listening")
        self.refresh()

    # ------------------------------------------------------------------
    # Rendering
    # ------------------------------------------------------------------

    def _has_transcript(self) -> bool:
        session_state = getattr(self.app, "session_state", None) or {}
        return bool(session_state.get("transcript"))

    def render(self):
        listening = self.state == "listening"

        capture = _cap(
            "SPACE", "STOP" if listening else "START", "red", active=listening
        )

        parts = [capture]
        parts.append(_separator())
        parts.append(_cap("Ctrl+S", "Save", "green"))
        parts.append(_separator())
        # Sessions group — the part that was missing from the legend.
        parts.append(_cap("Ctrl+T", "New", "magenta"))
        parts.append(_cap("Ctrl+L", "History", "magenta"))
        parts.append(_cap("Ctrl+R", "Resume", "magenta"))
        parts.append(_cap("F2", "Rename", "magenta"))
        parts.append(_cap("Ctrl+F", "Find", "magenta"))
        parts.append(_cap("Ctrl+K", "Search", "magenta"))
        parts.append(_separator())
        parts.append(_cap("N", "Notes", "white"))
        parts.append(_cap("Q", "Quit", "white"))
        parts.append(_separator())
        parts.append(
            _cap("E", "Enhance", "cyan", active=self._has_transcript())
        )
        parts.append(_separator())
        parts.append(_cap("?", "Help", "white"))

        return "   ".join(parts)