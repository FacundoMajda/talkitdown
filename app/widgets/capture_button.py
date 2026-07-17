"""CaptureButton — visible START/STOP affordance with pulsing REC dot."""

from __future__ import annotations

from textual.message import Message
from textual.reactive import reactive
from textual.widgets import Static


class CaptureButton(Static):
    """Prominent capture toggle.

    Shows ``[START]`` when the app is idle/error/loading and
    ``[STOP] REC`` with a pulsing red dot while listening. The pulse is a CSS
    class toggle driven by a reactive bool flipped at 4 Hz.

    Clicking the button posts a :class:`Clicked` message — the parent
    app reacts by calling ``action_toggle_capture``. Keyboard users keep
    Space as a binding on the App itself.
    """

    DEFAULT_CSS = """
    CaptureButton {
        width: 1fr;
        height: 3;
        content-align: center middle;
        text-style: bold;
        background: $panel;
        color: $text;
        border: round $primary;
        margin: 1 1 0 1;
    }

    CaptureButton:hover {
        background: $boost;
    }

    CaptureButton.-listening {
        background: $error 60%;
        color: $text;
        border: heavy $error;
    }

    CaptureButton.-pulse {
        background: $error;
        color: $text;
    }

    CaptureButton.-disabled {
        opacity: 60%;
    }
    """

    class Clicked(Message):
        """Posted when the user clicks the button."""

    state: reactive[str] = reactive("idle", init=False)
    pulsing: reactive[bool] = reactive(False, init=False)

    def on_mount(self) -> None:
        # Initial sync with app state.
        self.state = getattr(self.app, "state", "idle")
        self.watch(self.app, "state", self._on_state_change)
        # Pulse the REC dot while listening — 4 Hz toggle.
        self.set_interval(0.25, self._tick_pulse)

    def _on_state_change(self, value: str) -> None:
        self.state = value
        for cls in ("-listening", "-loading", "-error", "-disabled"):
            self.set_class(value in cls, cls)
        if value != "listening":
            self.pulsing = False
        self.refresh()

    def _tick_pulse(self) -> None:
        # Only animate while actually listening.
        if self.state != "listening":
            if self.pulsing:
                self.pulsing = False
            return
        self.pulsing = not self.pulsing

    def watch_pulsing(self, value: bool) -> None:
        self.set_class(value, "-pulse")
        self.refresh()

    def on_click(self) -> None:
        # Ignore clicks while the model is loading or enhancing.
        if self.state == "loading":
            return
        self.post_message(self.Clicked())

    def render(self):
        if self.state == "listening":
            dot = "[bold reverse] [/]" if self.pulsing else "[dim reverse] [/]"
            return f"{dot}  [bold]\\[STOP\\] REC[/bold]  — press Space or click to stop"
        if self.state == "loading":
            return "[dim]\\[○\\]  LOADING MODEL…[/dim]"
        if self.state == "error":
            return "[bold red]\\[X\\]  PIPELINE ERROR — click or press Space to retry[/bold red]"
        return "[bold green]\\[START\\]  START CAPTURE[/bold green]   [dim](or press Space)[/dim]"