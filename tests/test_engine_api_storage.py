"""Regression test for the dual-SessionDB architecture bug in EngineAPI.

Previously, EngineAPI opened its own SessionDB directly while apps/tui
opened a second, independent one via its own SessionStore -- both pointed
at the same index.db file but were two separate connections with no single
owner, and EngineAPI's was never closed. EngineAPI now owns one
SessionStore; every consumer (search(), and any client reading
engine.session_store/engine.db) must share that single instance.
"""
from __future__ import annotations

import sys
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import engine.locations as locations  # noqa: E402
from engine.api.engine_api import EngineAPI  # noqa: E402


def _isolate_app_data(monkeypatch, tmp_path):
    monkeypatch.setattr(locations, "app_data_dir", lambda: tmp_path)


def test_db_property_is_the_session_store_db_not_a_second_connection(monkeypatch, tmp_path):
    _isolate_app_data(monkeypatch, tmp_path)

    api = EngineAPI()

    assert api.db is api.session_store.db


def test_search_uses_the_shared_store_and_sees_saved_sessions(monkeypatch, tmp_path):
    _isolate_app_data(monkeypatch, tmp_path)

    api = EngineAPI()
    api.session_store.db.create_session(session_id="s1")
    api.session_store.db.append_lines("s1", [{"start": 0.0, "text": "unique_probe_text"}])

    results = api.search("unique_probe_text")

    assert len(results) == 1
    assert results[0].row.id == "s1"


def test_two_engine_api_instances_in_the_same_process_still_share_one_db_file(monkeypatch, tmp_path):
    """Guards against regressing to a per-instance private connection: two
    EngineAPI instances pointed at the same app-data dir must observe each
    other's writes through the shared index.db file."""
    _isolate_app_data(monkeypatch, tmp_path)

    api_a = EngineAPI()
    api_a.session_store.db.create_session(session_id="shared-session")
    api_a.session_store.db.append_lines("shared-session", [{"start": 0.0, "text": "cross_instance_probe"}])

    api_b = EngineAPI()
    results = api_b.search("cross_instance_probe")

    assert len(results) == 1
    assert results[0].row.id == "shared-session"


def test_is_running_reflects_pipeline_thread_lifecycle(monkeypatch, tmp_path):
    _isolate_app_data(monkeypatch, tmp_path)
    api = EngineAPI()

    assert api.is_running is False

    ready = threading.Event()
    stop = threading.Event()

    def _fake_run_pipeline(args, shutdown_event=None, model=None):
        ready.set()
        shutdown_event.wait()

    monkeypatch.setattr("engine.transcription.pipeline.run_pipeline", _fake_run_pipeline)
    monkeypatch.setattr("engine.transcription.providers.parakeet.load_model", lambda model_dir=None: object())

    ok = api.start_transcription()
    assert ok is True
    ready.wait(timeout=2.0)

    assert api.is_running is True

    api.stop_transcription()

    assert api.is_running is False


def test_start_transcription_failure_sets_error_and_returns_false(monkeypatch, tmp_path):
    _isolate_app_data(monkeypatch, tmp_path)
    api = EngineAPI()

    def _boom(model_dir=None):
        raise RuntimeError("no model for you")

    monkeypatch.setattr("engine.transcription.providers.parakeet.load_model", _boom)

    ok = api.start_transcription()

    assert ok is False
    assert api.is_running is False
    assert "no model for you" in api.error
