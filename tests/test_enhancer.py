"""Unit tests for engine/summaries/enhancer.py's check_provider_reachable() --
a fast TCP-connect probe used to warn before summarize()'s own full retry
budget (up to ~45s at defaults) is spent finding out the same thing."""
from __future__ import annotations

import socket
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from engine.settings import config as settings_config  # noqa: E402
from engine.summaries import enhancer  # noqa: E402


def _isolate_settings_file(monkeypatch, tmp_path):
    monkeypatch.setattr(settings_config, "_settings_file", lambda: tmp_path / "settings.json")


def test_reports_available_when_something_is_listening(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)
    # Bind a real local socket instead of assuming any specific port is
    # free/occupied on the machine running this test.
    server = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    server.bind(("127.0.0.1", 0))
    server.listen(1)
    port = server.getsockname()[1]
    try:
        settings_config.set_settings(llm_provider="ollama", llm_base_url=f"http://127.0.0.1:{port}")

        result = enhancer.check_provider_reachable(timeout=1.0)

        assert result == {"available": True, "provider": "ollama"}
    finally:
        server.close()


def test_reports_unavailable_when_nothing_is_listening(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)
    # Bind-then-close to get a port that was free a moment ago, without
    # hardcoding one that might be in use on the test runner.
    probe = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    probe.bind(("127.0.0.1", 0))
    port = probe.getsockname()[1]
    probe.close()
    settings_config.set_settings(llm_provider="ollama", llm_base_url=f"http://127.0.0.1:{port}")

    result = enhancer.check_provider_reachable(timeout=1.0)

    assert result == {"available": False, "provider": "ollama"}


def test_ollama_default_base_url_is_localhost_11434(monkeypatch, tmp_path):
    """No base_url override -- must probe Ollama's real default, not skip
    the check or silently report available."""
    _isolate_settings_file(monkeypatch, tmp_path)
    monkeypatch.delenv("OLLAMA_HOST", raising=False)
    seen = {}

    def _fake_create_connection(address, timeout):
        seen["address"] = address
        raise OSError("simulated: nothing listening")

    monkeypatch.setattr(enhancer.socket, "create_connection", _fake_create_connection)

    result = enhancer.check_provider_reachable(timeout=1.0)

    assert seen["address"] == ("localhost", 11434)
    assert result == {"available": False, "provider": "ollama"}


def test_unknown_provider_with_no_base_url_reports_unavailable(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)
    settings_config.set_settings(llm_provider="some_unlisted_provider")

    result = enhancer.check_provider_reachable(timeout=1.0)

    assert result == {"available": False, "provider": "some_unlisted_provider"}
