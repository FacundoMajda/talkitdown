"""HelpScreen — multi-section keybinding reference overlay."""

from __future__ import annotations

from textual.binding import Binding
from textual.containers import Vertical
from textual.screen import Screen
from textual.widgets import Static


def _key(key: str, colour: str) -> str:
    return f"[reverse {colour}] {key} [/]"


def _section(title: str, colour: str, rows: list[tuple[str, str]]) -> str:
    out = [f"[bold {colour}]{title}[/]"]
    for key, desc in rows:
        out.append(f"  {_key(key, colour)}   [dim]{desc}[/]")
    return "\n".join(out)


class HelpScreen(Screen):
    """Keybinding reference overlay organised by category. Dismiss with Escape / ? / Q."""

    BINDINGS = [
        Binding("escape,?,q", "dismiss", "Close", priority=True),
    ]

    DEFAULT_CSS = """
    HelpScreen { align: center middle; }

    HelpScreen > Vertical {
        width: 64;
        padding: 2 4;
        background: $panel;
        border: thick $primary;
    }

    HelpScreen Static { width: 100%; }

    #help-title {
        text-style: bold;
        text-align: center;
        margin-bottom: 1;
    }

    #help-footer {
        margin-top: 1;
        text-align: center;
        color: $text-muted;
        text-style: italic;
    }
    """

    def compose(self):
        with Vertical():
            yield Static("[bold]Talkitdown — Keybindings[/bold]", id="help-title")

            yield Static(
                _section(
                    "CAPTURE",
                    "red",
                    [
                        ("SPACE", "Start / Stop capture (also: click the button)"),
                        ("Ctrl+Shift+Space", "Start / Stop capture globally, even unfocused"),
                        ("\\[○\\]", "Pulsing REC indicator while listening"),
                    ],
                )
            )

            yield Static(
                _section(
                    "SAVE & QUIT",
                    "green",
                    [
                        ("Ctrl+S", "Save the current session to disk"),
                        ("Q", "Quit (auto-saves if there is content)"),
                    ],
                )
            )

            yield Static(
                _section(
                    "NAVIGATION",
                    "white",
                    [
                        ("N", "Focus the notes panel"),
                        ("Tab", "Cycle focus across panels"),
                        ("Ctrl+Shift+O", "Toggle the floating transcript overlay"),
                    ],
                )
            )

            yield Static(
                _section(
                    "ENHANCEMENT",
                    "cyan",
                    [
                        ("E", "Run LLM enhancement on the transcript"),
                    ],
                )
            )

            yield Static(
                "Press [reverse]ESC[/], [reverse]?[/] or [reverse]Q[/] to close.",
                id="help-footer",
            )

    def action_dismiss(self) -> None:
        self.app.pop_screen()
