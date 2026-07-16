"""DashboardHeader — composite top bar with state, elapsed, word count, device."""

from __future__ import annotations

import time

from textual.reactive import reactive
from textual.widgets import Static


class DashboardHeader(Static):
    """Top bar showing capture state, elapsed time, word count, and device.

    Updates every second via ``set_interval`` (the same cadence as the
    elapsed counter). Watches ``app.state`` so colour and icon swap
    automatically when the app transitions between phases.
    """

    DEFAULT_CSS = """
    DashboardHeader {
        dock: top;
        height: 1;
        padding: 0 1;
        text-style: bold;
        background: $surface;
        color: $text;
    }

    DashboardHeader.-idle {
        background: $success 20%;
    }

    DashboardHeader.-listening {
        background: $warning 30%;
        color: $text;
    }

    DashboardHeader.-loading {
        background: $primary 30%;
    }

    DashboardHeader.-error {
        background: $error 40%;
    }
    """

    state: reactive[str] = reactive("idle", init=False)

    _STATE_ICONS = {
        "idle": ("●", "green"),
        "listening": ("●", "yellow"),
        "loading": ("◌", "blue"),
        "error": ("✕", "red"),
    }

    def on_mount(self) -> None:
        # Pull the initial state from the app (might already differ from "idle").
        self.state = getattr(self.app, "state", "idle")
        # 1Hz tick — matches the elapsed counter cadence.
        self.set_interval(1.0, self._tick)
        # Subscribe to future state changes so the colour swaps.
        self.watch(self.app, "state", self._on_state_change)

    def _on_state_change(self, value: str) -> None:
        self.state = value
        self._apply_state_class(value)

    def _apply_state_class(self, value: str) -> None:
        for cls in ("-idle", "-listening", "-loading", "-error"):
            self.set_class(value in cls, cls)

    def _tick(self) -> None:
        """Per-second refresh — driven by set_interval."""
        self.refresh()

    def _elapsed_str(self) -> str:
        # Only show running elapsed while actively listening. In every
        # other state (idle, loading, error) we MUST render 0:00 —
        # otherwise the previous session's frozen value stays visible.
        state = getattr(self.app, "state", "idle")
        if state != "listening":
            return "0:00"
        start = getattr(self.app, "_session_start_time", None)
        if not start:
            return "0:00"
        elapsed = max(0, int(time.time() - start))
        m, s = divmod(elapsed, 60)
        if elapsed >= 3600:
            h, rem = divmod(elapsed, 3600)
            m, s = divmod(rem, 60)
            return f"{h}:{m:02d}:{s:02d}"
        return f"{m}:{s:02d}"

    def _word_count(self) -> int:
        return getattr(self.app, "word_count", 0)

    def _device_name(self) -> str:
        args = getattr(self.app, "args", None)
        device = getattr(args, "device", None) if args else None
        if device is None:
            return "default"
        return f"#{device}"

    def render(self):
        state = getattr(self.app, "state", "idle")
        icon, colour = self._STATE_ICONS.get(state, ("●", "green"))
        elapsed = self._elapsed_str()
        words = self._word_count()
        device = self._device_name()

        word_label = "1 word" if words == 1 else f"{words} words"

        # Left segment — state icon + label.
        if state == "listening":
            left = f"[bold {colour}]LISTENING[/]"
        elif state == "loading":
            left = f"[bold {colour}]LOADING MODEL…[/]"
        elif state == "error":
            left = f"[bold {colour}]ERROR[/]"
        else:
            left = f"[bold {colour}]IDLE[/]"

        right = (
            f"[dim]{elapsed}[/]   "
            f"[bold]{words}[/] [dim]{word_label}[/]   "
            f"[dim]device:[/] [bold]{device}[/]"
        )
        return f"{icon} {left}   {right}"