"""DeviceSelector — pick WASAPI loopback device or auto-detect."""

from __future__ import annotations

import logging

from textual.widgets import Select

logger = logging.getLogger(__name__)

_AUTO = object()


class DeviceSelector(Select):
    """Dropdown to select a WASAPI loopback device. Auto-detect is the default."""

    DEFAULT_CSS = """
    DeviceSelector {
        height: 3;
        margin: 1 1 0 0;
    }
    """

    def __init__(self, **kwargs):
        super().__init__(
            options=[("Auto-detect device", _AUTO)],
            prompt="Auto-detect device",
            allow_blank=False,
            **kwargs,
        )

    def on_mount(self) -> None:
        self._populate()

    def _populate(self) -> None:
        try:
            from engine.audio.capture import list_loopback_devices

            devices = list_loopback_devices()
        except Exception as exc:
            logger.warning("Could not list loopback devices: %s", exc)
            self.set_options([("Auto-detect", _AUTO)])
            return

        opts: list[tuple[str, object]] = [("Auto-detect", _AUTO)]
        for d in devices:
            label = d.get("name", f"Device #{d['index']}")
            opts.append((f"{label}", d["index"]))
        self.set_options(opts)
        self.value = _AUTO

    @property
    def device_index(self) -> int | None:
        """Return the selected device index, or None for auto-detect."""
        v = self.value
        if v is _AUTO:
            return None
        return v
