"""LevelMeter — horizontal audio level bar graph fed by ``app.audio_level``."""

from __future__ import annotations

import time

from textual.reactive import reactive
from textual.widgets import Static

# Bar segments — using Unicode block elements so each cell reads cleanly.
_FILLED = "█"
_EMPTY = "░"
_SEGMENTS = 24


class LevelMeter(Static):
    """Simple horizontal bar graph for the audio RMS level.

    Watches ``app.audio_level`` (0.0–1.0) and re-renders at most 8 Hz.
    Renders a flat dim zero-state when no level data is available so the
    meter never visually disappears between captures.
    """

    DEFAULT_CSS = """
    LevelMeter {
        height: 1;
        width: 100%;
        margin: 0 1 1 1;
        padding: 0 1;
    }

    LevelMeter.-active {
        background: $panel 50%;
    }
    """

    audio_level: reactive[float] = reactive(0.0, init=False)

    _THROTTLE_S = 0.125  # 8 Hz max refresh rate.

    def __init__(self, **kwargs) -> None:
        super().__init__(**kwargs)
        self._last_draw: float = 0.0
        self._level: float = 0.0

    def on_mount(self) -> None:
        self.audio_level = getattr(self.app, "audio_level", 0.0)
        self.watch(self.app, "audio_level", self._on_level_change)

    def _on_level_change(self, value: float) -> None:
        # Throttle redraws — bound the refresh rate even if the pipeline
        # emits faster than the renderer can paint.
        now = time.monotonic()
        if now - self._last_draw < self._THROTTLE_S:
            # Stash the latest value so the next tick picks it up.
            self._level = float(value)
            return
        self._level = float(value)
        self._last_draw = now
        self.set_class(self._level > 0.0, "-active")
        self.refresh()

    def render(self):
        # Coalesce any throttled value that arrived after the last draw.
        level = max(0.0, min(1.0, self._level))
        filled = int(round(level * _SEGMENTS))
        empty = _SEGMENTS - filled

        if filled == 0:
            # Dim zero-state — no data or quiet.
            return f"[dim]┤{_EMPTY * _SEGMENTS}├[/dim]"

        # Colour gradient: low → green, mid → yellow, high → red.
        if level < 0.4:
            colour = "green"
        elif level < 0.75:
            colour = "yellow"
        else:
            colour = "red"

        bar = f"[{colour}]{_FILLED * filled}[/][dim]{_EMPTY * empty}[/]"
        return f"[dim]┤[/]{bar}[dim]├[/]"