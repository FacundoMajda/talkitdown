"""EngineAPI.set_settings() must broadcast SettingsChanged so every open
window (main + overlay, each its own store instance) converges on the same
settings without polling -- see engine/api/engine_api.py's set_settings."""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from engine.api.engine_api import EngineAPI  # noqa: E402
from engine.events import bus, event_types  # noqa: E402
from engine.settings import config as settings_config  # noqa: E402


def _isolate_app_data(monkeypatch, tmp_path):
    monkeypatch.setattr(settings_config, "_settings_file", lambda: tmp_path / "settings.json")


def test_set_settings_publishes_settings_changed_with_the_fresh_merged_view(monkeypatch, tmp_path):
    _isolate_app_data(monkeypatch, tmp_path)
    api = EngineAPI()
    received = []
    bus.subscribe(event_types.SETTINGS_CHANGED, received.append)

    result = api.set_settings(active_mode="dictate")

    assert received == [result]
    assert received[0]["active_mode"] == "dictate"
