"""Unit tests for engine/main.py's stdio command dispatch, JSON serialization,
and the standalone hotkey-toggle wiring."""
from __future__ import annotations

import dataclasses
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from engine.main import build_commands, dispatch_line, make_hotkey_toggle, to_jsonable  # noqa: E402


@dataclasses.dataclass
class _FakeRow:
    id: str
    word_count: int


@dataclasses.dataclass
class _FakeSummary:
    row: _FakeRow
    preview: str


def test_to_jsonable_converts_nested_dataclasses():
    value = [_FakeSummary(row=_FakeRow(id="s1", word_count=3), preview="hi")]

    result = to_jsonable(value)

    assert result == [{"row": {"id": "s1", "word_count": 3}, "preview": "hi"}]


def test_to_jsonable_passes_through_plain_values():
    assert to_jsonable(None) is None
    assert to_jsonable(True) is True
    assert to_jsonable({"a": 1}) == {"a": 1}
    assert to_jsonable("text") == "text"


def test_dispatch_line_with_id_prints_correlated_result(capsys):
    commands = {"echo": lambda value: value}

    dispatch_line(json.dumps({"cmd": "echo", "args": {"value": 42}, "id": "req-1"}), commands)

    out = capsys.readouterr().out.strip()
    assert json.loads(out) == {"id": "req-1", "result": 42}


def test_dispatch_line_without_id_prints_nothing_on_success(capsys):
    commands = {"echo": lambda value: value}

    dispatch_line(json.dumps({"cmd": "echo", "args": {"value": 1}}), commands)

    assert capsys.readouterr().out.strip() == ""


def test_dispatch_line_unknown_command_replies_error_when_id_present(capsys):
    dispatch_line(json.dumps({"cmd": "does_not_exist", "id": "req-2"}), commands={})

    out = capsys.readouterr().out.strip()
    payload = json.loads(out)
    assert payload["id"] == "req-2"
    assert "does_not_exist" in payload["error"]


def test_dispatch_line_malformed_json_does_not_raise(capsys):
    dispatch_line("not valid json{{{", commands={})  # must not raise

    # No id could be recovered from unparseable input, so no reply line.
    assert capsys.readouterr().out.strip() == ""


def test_build_commands_exposes_every_documented_command():
    class _StubApi:
        def start_transcription(self, **kw): ...
        def stop_transcription(self): ...
        def search(self, query, limit=50): ...
        def get_transcript(self, session_id): ...
        def export_session(self, session_id): ...
        def delete_session(self, session_id): ...
        def rename_session(self, session_id, title): ...
        def summarize(self, transcript, notes=""): ...
        def get_settings(self): ...
        def set_settings(self, **kw): ...
        def list_devices(self): ...
        def list_models(self): ...
        def download_model(self, name=""): ...
        def start_dictation(self): ...
        def stop_dictation(self): ...
        def transcribe_file(self, path): ...

    commands = build_commands(_StubApi())

    for name in (
        "start_transcription", "stop_transcription", "search",
        "get_transcript", "export_session", "delete_session", "rename_session", "summarize",
        "get_settings", "set_settings", "list_devices", "list_models", "download_model",
        "start_dictation", "stop_dictation", "transcribe_file",
    ):
        assert name in commands


class _FakeApi:
    def __init__(self, running: bool):
        self._running = running
        self.calls = []

    @property
    def is_running(self) -> bool:
        return self._running

    def start_dictation(self, **kwargs):
        self.calls.append("start")
        self._running = True

    def stop_dictation(self):
        self.calls.append("stop")
        self._running = False


def test_hotkey_toggle_starts_when_idle():
    api = _FakeApi(running=False)
    toggle = make_hotkey_toggle(api)

    toggle()

    assert api.calls == ["start"]


def test_hotkey_toggle_stops_when_running():
    api = _FakeApi(running=True)
    toggle = make_hotkey_toggle(api)

    toggle()

    assert api.calls == ["stop"]
