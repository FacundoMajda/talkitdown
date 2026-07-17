"""LevelMeter — horizontal audio level bar graph fed by app.audio_level."""

from __future__ import annotations

import time

from textual.reactive import reactive
from textual.widgets import Static

_FILLED = "█"
_EMPTY = "░"
_SEGMENTS = 24


class LevelMeter(Static):
    """Horizontal bar graph for audio RMS level (0.0–1.0), throttled at 8 Hz."""

    DEFAULT_CSS = """
    LevelMeter {
        height: 1;
        width: 100%;
        margin: 1 1 0 0;
        padding: 0 1;
        content-align: left middle;
    }
    LevelMeter.-active { background: $panel 50%; }
    """

    audio_level: reactive[float] = reactive(0.0, init=False)
    _THROTTLE_S = 0.125

    def __init__(self, **kwargs) -> None:
        super().__init__(**kwargs)
        self._last_draw: float = 0.0
        self._level: float = 0.0

    def on_mount(self) -> None:
        self.audio_level = getattr(self.app, "audio_level", 0.0)
        self.watch(self.app, "audio_level", self._on_level_change)

    def _on_level_change(self, value: float) -> None:
        now = time.monotonic()
        if now - self._last_draw < self._THROTTLE_S:
            self._level = float(value)
            return
        self._level = float(value)
        self._last_draw = now
        self.set_class(self._level > 0.0, "-active")
        self.refresh()

    def render(self):
        level = max(0.0, min(1.0, self._level))
        filled = int(round(level * _SEGMENTS))
        empty = _SEGMENTS - filled

        if filled == 0:
            return f"[dim]┤{_EMPTY * _SEGMENTS}├[/dim]"

        if level < 0.4:
            colour = "green"
        elif level < 0.75:
            colour = "yellow"
        else:
            colour = "red"

        bar = f"[{colour}]{_FILLED * filled}[/][dim]{_EMPTY * empty}[/]"
        return f"[dim]┤[/]{bar}[dim]├[/]"
