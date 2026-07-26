"""Tests for EngineAPI.start_dictation/stop_dictation: transcription +
live text injection + auto-save, wired through the real event bus with the
pipeline/model/injector calls mocked out (no real audio/model/keystrokes)."""
from __future__ import annotations

import sys
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import engine.locations as locations  # noqa: E402
from engine.api.engine_api import EngineAPI  # noqa: E402
from engine.events import bus, event_types  # noqa: E402


def _isolate_app_data(monkeypatch, tmp_path):
    monkeypatch.setattr(locations, "app_data_dir", lambda: tmp_path)


def _stub_pipeline(monkeypatch):
    ready = threading.Event()

    def _fake_run_pipeline(args, shutdown_event=None, model=None):
        ready.set()
        shutdown_event.wait()

    monkeypatch.setattr("engine.transcription.pipeline.run_pipeline", _fake_run_pipeline)
    monkeypatch.setattr("engine.transcription.providers.parakeet.load_model", lambda model_dir=None: object())
    return ready


def test_start_dictation_injects_and_persists_final_segments(monkeypatch, tmp_path):
    _isolate_app_data(monkeypatch, tmp_path)
    ready = _stub_pipeline(monkeypatch)
    injected = []
    monkeypatch.setattr("engine.dictation.injector.type_text", lambda text: injected.append(text))

    api = EngineAPI()
    try:
        ok = api.start_dictation()
        assert ok is True
        ready.wait(timeout=2.0)
        session_id = api._dictation_session_id
        assert session_id is not None

        bus.publish(event_types.FINAL_TRANSCRIPT, {"text": "hello world", "start": 0.0, "end": 1.0})

        assert injected == ["hello world "]
        lines = api.session_store.db.get_transcript(session_id)
        assert any(line["text"] == "hello world" for line in lines)
    finally:
        api.stop_dictation()


def test_stop_dictation_unsubscribes_the_injector(monkeypatch, tmp_path):
    _isolate_app_data(monkeypatch, tmp_path)
    ready = _stub_pipeline(monkeypatch)
    injected = []
    monkeypatch.setattr("engine.dictation.injector.type_text", lambda text: injected.append(text))

    api = EngineAPI()
    ok = api.start_dictation()
    assert ok is True
    ready.wait(timeout=2.0)

    api.stop_dictation()
    assert api.is_running is False

    bus.publish(event_types.FINAL_TRANSCRIPT, {"text": "should not be injected", "start": 0.0, "end": 1.0})

    assert injected == []


def test_start_dictation_is_idempotent_while_already_running(monkeypatch, tmp_path):
    _isolate_app_data(monkeypatch, tmp_path)
    ready = _stub_pipeline(monkeypatch)
    monkeypatch.setattr("engine.dictation.injector.type_text", lambda text: None)

    api = EngineAPI()
    try:
        assert api.start_dictation() is True
        ready.wait(timeout=2.0)
        first_session = api._dictation_session_id

        assert api.start_dictation() is True  # no-op, must not raise or replace the session
        assert api._dictation_session_id == first_session
    finally:
        api.stop_dictation()


def test_empty_final_transcript_text_is_not_injected(monkeypatch, tmp_path):
    _isolate_app_data(monkeypatch, tmp_path)
    ready = _stub_pipeline(monkeypatch)
    injected = []
    monkeypatch.setattr("engine.dictation.injector.type_text", lambda text: injected.append(text))

    api = EngineAPI()
    try:
        api.start_dictation()
        ready.wait(timeout=2.0)

        bus.publish(event_types.FINAL_TRANSCRIPT, {"text": "   ", "start": 0.0, "end": 1.0})

        assert injected == []
    finally:
        api.stop_dictation()
