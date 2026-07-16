"""EmptyState — first-launch onboarding overlay."""

from __future__ import annotations

from pathlib import Path

from textual.binding import Binding
from textual.containers import Vertical
from textual.screen import Screen
from textual.widgets import Static


class EmptyState(Screen):
    """First-launch overlay shown when no previous sessions exist.

    Dismisses on Escape or Q, and on Space/Enter it dismisses AND starts
    capture in one step (forwards the action to the underlying App).
    Mirrors how ``HelpScreen`` behaves so the user has one consistent
    mental model for overlays.
    """

    BINDINGS = [
        Binding("space,enter", "dismiss_and_start", "Start capture"),
        Binding("escape,?,q", "dismiss", "Close"),
    ]

    DEFAULT_CSS = """
    EmptyState {
        align: center middle;
    }

    EmptyState > Vertical {
        width: 60;
        padding: 2 4;
        background: $panel;
        border: thick $primary;
    }

    EmptyState Static {
        width: 100%;
        text-align: center;
    }

    #empty-title {
        text-style: bold;
        margin-bottom: 1;
    }

    #empty-keys {
        margin-top: 1;
        color: $text-muted;
    }

    #empty-cta {
        margin-top: 1;
        text-style: bold;
    }
    """

    def compose(self):
        with Vertical():
            yield Static("[bold]Welcome to talkitdown[/bold]", id="empty-title")
            yield Static(
                "Real-time transcription for system audio.\n"
                "Capture meetings, calls, or anything playing on your\n"
                "machine and clean it up later with an LLM."
            )
            yield Static(
                "[reverse red] SPACE [/]   Start capture (also dismisses)\n"
                "[reverse green] Ctrl+S [/]   Save the session\n"
                "[reverse cyan] E [/]        Enhance with an LLM\n"
                "[reverse] ? [/]        Toggle this help\n"
                "[reverse] Esc/Q [/]  Just dismiss this overlay",
                id="empty-keys",
            )
            yield Static(
                "Press [reverse red] Space [/] or [reverse red] Enter [/] to begin.",
                id="empty-cta",
            )

    def action_dismiss(self) -> None:
        self.app.pop_screen()

    def action_dismiss_and_start(self) -> None:
        """Dismiss the overlay and immediately forward Space/Enter to the
        App so capture starts in one keystroke. Some Textual versions
        swallow the key otherwise and the user has to press Space twice.
        """
        self.app.pop_screen()
        # Forward the action to the underlying App. Calling action_* directly
        # bypasses any focus quirks in the underlying screen.
        try:
            self.app.action_toggle_capture()
        except Exception:
            pass
