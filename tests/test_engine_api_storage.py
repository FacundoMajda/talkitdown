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
from engine.events import bus, event_types  # noqa: E402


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


def test_dictate_and_transcribe_sessions_get_distinguishable_ids(monkeypatch, tmp_path):
    """Dictate (mic=True, hears you) and Transcribe (mic=False, hears your
    speakers) are two separate features -- their sessions must be tellable
    apart in history, not just two labels over otherwise-identical rows
    that give no hint which mode produced which entry."""
    _isolate_app_data(monkeypatch, tmp_path)
    monkeypatch.setattr("engine.transcription.providers.parakeet.load_model", lambda model_dir=None: object())

    def _fake_run_pipeline(args, shutdown_event=None, model=None):
        shutdown_event.wait()

    monkeypatch.setattr("engine.transcription.pipeline.run_pipeline", _fake_run_pipeline)

    api = EngineAPI()
    api.start_transcription(mic=True)
    dictate_id = api._session_id
    api.stop_transcription()

    api.start_transcription(mic=False)
    transcribe_id = api._session_id
    api.stop_transcription()

    assert dictate_id is not None and dictate_id.startswith("dictate_")
    assert transcribe_id is not None and transcribe_id.startswith("transcribe_")
    assert dictate_id != transcribe_id


def test_start_transcription_persists_a_session_without_dictation(monkeypatch, tmp_path):
    """Regression: plain Transcribe-mode recordings (start_transcription, not
    start_dictation) previously saved nothing at all -- only start_dictation
    created a session and appended finalized lines to it. start_transcription
    now owns session creation/auto-save itself, and start_dictation just
    layers text injection on top of that same session."""
    _isolate_app_data(monkeypatch, tmp_path)
    api = EngineAPI()

    ready = threading.Event()

    def _fake_run_pipeline(args, shutdown_event=None, model=None):
        ready.set()
        shutdown_event.wait()

    monkeypatch.setattr("engine.transcription.pipeline.run_pipeline", _fake_run_pipeline)
    monkeypatch.setattr("engine.transcription.providers.parakeet.load_model", lambda model_dir=None: object())

    ok = api.start_transcription()
    assert ok is True
    ready.wait(timeout=2.0)
    session_id = api._session_id
    assert session_id is not None

    bus.publish(event_types.FINAL_TRANSCRIPT, {"text": "plain transcribe line", "start": 0.0, "end": 1.0})

    lines = api.session_store.db.get_transcript(session_id)
    assert any(line["text"] == "plain transcribe line" for line in lines)

    api.stop_transcription()
    saved = api.session_store.db.get_session(session_id)
    assert saved.ended_at is not None


def test_stop_transcription_persists_real_word_count_and_duration(monkeypatch, tmp_path):
    """Regression: _finalize() called end_session() with no word_count/
    duration_sec, so every session -- even one with a full real transcript --
    was permanently stuck at word_count=0, indistinguishable from an empty
    test session when browsing history or deciding what's safe to delete."""
    _isolate_app_data(monkeypatch, tmp_path)
    api = EngineAPI()

    ready = threading.Event()

    def _fake_run_pipeline(args, shutdown_event=None, model=None):
        ready.set()
        shutdown_event.wait()

    monkeypatch.setattr("engine.transcription.pipeline.run_pipeline", _fake_run_pipeline)
    monkeypatch.setattr("engine.transcription.providers.parakeet.load_model", lambda model_dir=None: object())

    api.start_transcription()
    ready.wait(timeout=2.0)
    session_id = api._session_id

    bus.publish(event_types.FINAL_TRANSCRIPT, {"text": "hello there world", "start": 0.0, "end": 1.0})
    bus.publish(event_types.FINAL_TRANSCRIPT, {"text": "four more words here", "start": 1.0, "end": 2.0})

    api.stop_transcription()

    saved = api.session_store.db.get_session(session_id)
    assert saved.word_count == 7  # "hello there world" (3) + "four more words here" (4)
    assert saved.duration_sec > 0


def test_resume_session_id_appends_to_the_existing_session(monkeypatch, tmp_path):
    """Resuming must not fragment one logical recording into two rows --
    new lines land after the old ones, in the same session, with a
    cumulative word_count covering the whole thing."""
    _isolate_app_data(monkeypatch, tmp_path)
    api = EngineAPI()

    ready = threading.Event()

    def _fake_run_pipeline(args, shutdown_event=None, model=None):
        ready.set()
        shutdown_event.wait()

    monkeypatch.setattr("engine.transcription.pipeline.run_pipeline", _fake_run_pipeline)
    monkeypatch.setattr("engine.transcription.providers.parakeet.load_model", lambda model_dir=None: object())

    api.start_transcription(mic=False)
    ready.wait(timeout=2.0)
    original_id = api._session_id
    bus.publish(event_types.FINAL_TRANSCRIPT, {"text": "first part", "start": 0.0, "end": 1.0})
    api.stop_transcription()

    ready.clear()
    ok = api.start_transcription(mic=False, resume_session_id=original_id)
    assert ok is True
    ready.wait(timeout=2.0)
    assert api._session_id == original_id  # no new row, same session continues

    bus.publish(event_types.FINAL_TRANSCRIPT, {"text": "second part", "start": 5.0, "end": 6.0})
    api.stop_transcription()

    lines = api.session_store.db.get_transcript(original_id)
    assert [line["text"] for line in lines] == ["first part", "second part"]
    saved = api.session_store.db.get_session(original_id)
    assert saved.word_count == 4  # "first part" (2) + "second part" (2)

    # No stray second row was created for the resumed recording.
    all_ids = [s.row.id for s in api.session_store.db.list_sessions(limit=50)]
    assert all_ids.count(original_id) == 1


def test_resume_session_id_that_does_not_exist_fails_cleanly(monkeypatch, tmp_path):
    _isolate_app_data(monkeypatch, tmp_path)
    api = EngineAPI()
    monkeypatch.setattr("engine.transcription.providers.parakeet.load_model", lambda model_dir=None: object())

    ok = api.start_transcription(resume_session_id="transcribe_does_not_exist")

    assert ok is False
    assert api.state.value == "Idle"
    assert api.error == "That session no longer exists."


def test_resume_derives_mic_from_the_session_id_prefix(monkeypatch, tmp_path):
    """A dictate_ id must keep recording as Dictate (mic=True) on resume even
    if the caller passes mic=False -- the id prefix is the source of truth,
    not whatever the resuming call happens to pass."""
    _isolate_app_data(monkeypatch, tmp_path)
    api = EngineAPI()

    captured_args = []

    def _fake_run_pipeline(args, shutdown_event=None, model=None):
        captured_args.append(args)
        shutdown_event.wait()

    monkeypatch.setattr("engine.transcription.pipeline.run_pipeline", _fake_run_pipeline)
    monkeypatch.setattr("engine.transcription.providers.parakeet.load_model", lambda model_dir=None: object())

    api.session_store.db.create_session(session_id="dictate_123")

    ok = api.start_transcription(mic=False, resume_session_id="dictate_123")

    assert ok is True
    assert captured_args[0].mic is True


def test_start_transcription_failure_sets_error_and_returns_false(monkeypatch, tmp_path, caplog):
    """The UI-facing error() is a short, generic message -- the raw
    exception (which can be an arbitrary, possibly sensitive library
    string) goes to the log instead, correlated by session_id via
    logger.exception's full traceback. Support/debugging follows the
    session_id from the UI into the log rather than parsing exception
    text out of a user-facing string."""
    _isolate_app_data(monkeypatch, tmp_path)
    api = EngineAPI()

    def _boom(model_dir=None):
        raise RuntimeError("no model for you")

    monkeypatch.setattr("engine.transcription.providers.parakeet.load_model", _boom)

    with caplog.at_level("ERROR", logger="engine.api.engine_api"):
        ok = api.start_transcription()

    assert ok is False
    assert api.is_running is False
    assert api.state.value == "Idle"
    assert api.error == "Failed to load the transcription model."
    assert "ERROR_MODEL_LOAD" in caplog.text
    assert "no model for you" in caplog.text  # full detail landed in the log
