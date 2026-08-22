"""Unit tests for engine/main.py's stdio command dispatch, JSON serialization,
and the standalone hotkey-toggle wiring."""
from __future__ import annotations

import dataclasses
import io
import json
import queue
import sys
import threading
import time
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from engine.main import (  # noqa: E402
    _stdin_reader,
    build_commands,
    dispatch_line,
    make_hotkey_toggle,
    make_ptt_callbacks,
    to_jsonable,
)
from engine.settings import config as settings_config  # noqa: E402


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
        def export_session_srt(self, session_id): ...
        def delete_session(self, session_id): ...
        def rename_session(self, session_id, title): ...
        def summarize(self, transcript, notes=""): ...
        def summarize_structured(self, transcript, template_id="clean", notes=""): ...
        def summarize_stream(self, stream_id, transcript, template_id="clean", notes=""): ...
        def cancel_summarize(self, stream_id): ...
        def list_templates(self): ...
        def set_llm_api_key(self, key): ...
        def check_llm_health(self): ...
        def chat_stream(self, session_id, transcript, message): ...
        def list_llm_models(self): ...
        def check_llm_provider(self): ...
        def get_settings(self): ...
        def set_settings(self, **kw): ...
        def list_devices(self): ...
        def list_input_devices(self): ...
        def list_models(self): ...
        def download_model(self, name=""): ...
        def start_dictation(self): ...
        def stop_dictation(self): ...
        def transcribe_file(self, path): ...

    commands = build_commands(_StubApi())

    for name in (
        "start_transcription", "stop_transcription", "search",
        "get_transcript", "export_session", "export_session_srt", "delete_session", "rename_session", "summarize",
        "summarize_structured", "summarize_stream", "cancel_summarize",
        "list_templates", "set_llm_api_key", "check_llm_health",
        "chat_stream", "list_llm_models",
        "check_llm_provider",
        "get_settings", "set_settings", "list_devices", "list_input_devices", "list_models", "download_model",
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
        self.calls.append("start_dictation")
        self._running = True

    def stop_dictation(self):
        self.calls.append("stop_dictation")
        self._running = False

    def start_transcription(self, **kwargs):
        self.calls.append("start_transcription")
        self._running = True

    def stop_transcription(self):
        self.calls.append("stop_transcription")
        self._running = False


def _fake_get_settings(activation_mode: str, active_mode: str = "dictate"):
    return lambda: {"dictation_activation_mode": activation_mode, "active_mode": active_mode}


def test_hotkey_toggle_starts_dictation_when_active_mode_is_dictate(monkeypatch):
    monkeypatch.setattr(settings_config, "get_settings", _fake_get_settings("toggle", "dictate"))
    api = _FakeApi(running=False)
    toggle = make_hotkey_toggle(api)

    toggle()

    assert api.calls == ["start_dictation"]


def test_hotkey_toggle_starts_transcription_when_active_mode_is_transcribe(monkeypatch):
    monkeypatch.setattr(settings_config, "get_settings", _fake_get_settings("toggle", "transcribe"))
    api = _FakeApi(running=False)
    toggle = make_hotkey_toggle(api)

    toggle()

    assert api.calls == ["start_transcription"]


def test_hotkey_toggle_stops_dictation_when_running_in_dictate_mode(monkeypatch):
    monkeypatch.setattr(settings_config, "get_settings", _fake_get_settings("toggle", "dictate"))
    api = _FakeApi(running=True)
    toggle = make_hotkey_toggle(api)

    toggle()

    assert api.calls == ["stop_dictation"]


def test_hotkey_toggle_stops_transcription_when_running_in_transcribe_mode(monkeypatch):
    monkeypatch.setattr(settings_config, "get_settings", _fake_get_settings("toggle", "transcribe"))
    api = _FakeApi(running=True)
    toggle = make_hotkey_toggle(api)

    toggle()

    assert api.calls == ["stop_transcription"]


def test_ptt_press_starts_dictation_in_push_to_talk_mode(monkeypatch):
    monkeypatch.setattr(settings_config, "get_settings", _fake_get_settings("push_to_talk", "dictate"))
    api = _FakeApi(running=False)
    press, _release = make_ptt_callbacks(api)

    press()

    assert api.calls == ["start_dictation"]


def test_ptt_press_starts_transcription_when_active_mode_is_transcribe(monkeypatch):
    monkeypatch.setattr(settings_config, "get_settings", _fake_get_settings("push_to_talk", "transcribe"))
    api = _FakeApi(running=False)
    press, _release = make_ptt_callbacks(api)

    press()

    assert api.calls == ["start_transcription"]


def test_ptt_press_is_a_no_op_in_toggle_mode(monkeypatch):
    monkeypatch.setattr(settings_config, "get_settings", _fake_get_settings("toggle"))
    api = _FakeApi(running=False)
    press, _release = make_ptt_callbacks(api)

    press()

    assert api.calls == []


def test_ptt_release_stops_what_its_own_press_started(monkeypatch):
    monkeypatch.setattr(settings_config, "get_settings", _fake_get_settings("push_to_talk"))
    api = _FakeApi(running=False)
    press, release = make_ptt_callbacks(api)

    press()
    release()

    assert api.calls == ["start_dictation", "stop_dictation"]


def test_ptt_release_without_a_prior_press_is_a_no_op(monkeypatch):
    monkeypatch.setattr(settings_config, "get_settings", _fake_get_settings("push_to_talk"))
    api = _FakeApi(running=False)
    _press, release = make_ptt_callbacks(api)

    release()

    assert api.calls == []


def test_ptt_release_still_stops_after_mode_flips_mid_hold(monkeypatch):
    """A press that started dictation must still be releasable even if the
    user flips the setting back to "toggle" while still holding the key --
    otherwise the recording is stuck on with nothing left to stop it."""
    api = _FakeApi(running=False)
    press, release = make_ptt_callbacks(api)
    monkeypatch.setattr(settings_config, "get_settings", _fake_get_settings("push_to_talk"))

    press()
    monkeypatch.setattr(settings_config, "get_settings", _fake_get_settings("toggle"))
    release()

    assert api.calls == ["start_dictation", "stop_dictation"]


def test_ptt_press_does_not_restart_when_already_running(monkeypatch):
    monkeypatch.setattr(settings_config, "get_settings", _fake_get_settings("push_to_talk"))
    api = _FakeApi(running=True)
    press, _release = make_ptt_callbacks(api)

    press()

    assert api.calls == []


def test_ptt_release_does_not_stop_a_session_ptt_never_started(monkeypatch):
    """A session already running via another mechanism (the toggle hotkey)
    when Right Ctrl is pressed must not get stopped by *this* press's
    release -- this press didn't start it, so it shouldn't be able to end
    it either."""
    monkeypatch.setattr(settings_config, "get_settings", _fake_get_settings("push_to_talk"))
    api = _FakeApi(running=True)
    press, release = make_ptt_callbacks(api)

    press()
    release()

    assert api.calls == []


def test_stdin_reader_keeps_reading_while_a_slow_command_is_still_dispatching(capsys):
    """Regression: the stdin-reading loop used to call dispatch_line inline,
    so a slow handler (e.g. stop_dictation's thread.join) blocked reading
    the NEXT line entirely -- from the UI's side, every button pressed
    while Stop was still shutting down just silently did nothing.

    Reading and dispatching are decoupled via a queue + a dedicated reader
    thread, but dispatch itself must run on the *caller's* thread (main()'s
    own loop) rather than a second worker thread -- start_transcription's
    first onnx_asr/onnxruntime import hangs indefinitely when it runs off
    the real process main thread under a Node child_process.spawn parent
    (confirmed by direct reproduction outside this test suite; a plain
    subprocess pipe into the same interpreter never hangs). This test
    exercises the reader thread in isolation: it must keep queuing lines
    regardless of how slowly something else drains the queue."""
    line_queue: "queue.Queue[str | None]" = queue.Queue()
    fake_stdin = io.StringIO(
        json.dumps({"cmd": "slow", "args": {"value": "slow-done"}, "id": "s1"}) + "\n"
        + json.dumps({"cmd": "fast", "args": {"value": "fast-done"}, "id": "f1"}) + "\n"
    )
    with mock.patch.object(sys, "stdin", fake_stdin):
        reader = threading.Thread(target=_stdin_reader, args=(line_queue,), daemon=True)
        reader.start()
        reader.join(timeout=2.0)
    assert not reader.is_alive()

    # Both lines must have been queued even though nothing has dispatched
    # either of them yet -- reading never waits on execution.
    release_slow = threading.Event()

    def _slow(value):
        release_slow.wait(timeout=2.0)
        return value

    commands = {"slow": _slow, "fast": lambda value: value}

    def _drain():
        while True:
            line = line_queue.get()
            if line is None:
                return
            dispatch_line(line, commands)

    drainer = threading.Thread(target=_drain, daemon=True)
    drainer.start()
    time.sleep(0.1)  # give the drainer a moment to pick up "slow" and block on it
    release_slow.set()  # let "slow" finish; "fast" should then run right after
    line_queue.put(None)
    drainer.join(timeout=2.0)
    assert not drainer.is_alive()

    lines = [json.loads(line) for line in capsys.readouterr().out.strip().splitlines()]
    ids_in_order = [line["id"] for line in lines]
    assert ids_in_order == ["s1", "f1"]  # both replied, in submission order
    assert lines[0]["result"] == "slow-done"
    assert lines[1]["result"] == "fast-done"
