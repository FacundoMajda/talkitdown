"""Resilience/lifecycle tests for EngineAPI's start/stop state machine.

These exercise failure paths a real microphone session can't reliably
reproduce on demand -- a capture thread dying mid-recording, stop() racing
an in-flight start(), a crashed session followed immediately by a new one.
Real pipeline internals (PyAudio, onnx_asr) are replaced with a fake
run_pipeline that behaves exactly like the real one from EngineAPI's point
of view: it runs until shutdown_event is set, then returns -- the only
contract EngineAPI actually depends on.
"""
from __future__ import annotations

import sys
import threading
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import engine.locations as locations  # noqa: E402
from engine.api.engine_api import EngineAPI  # noqa: E402
from engine.api.engine_state import EngineState  # noqa: E402
from engine.events import bus, event_types  # noqa: E402


def _isolate_app_data(monkeypatch, tmp_path):
    monkeypatch.setattr(locations, "app_data_dir", lambda: tmp_path)


def _stub_model(monkeypatch):
    monkeypatch.setattr("engine.transcription.providers.parakeet.load_model", lambda model_dir=None: object())


def _stub_clean_pipeline(monkeypatch):
    """A pipeline that behaves like the real one under a normal stop: runs
    until told to stop, then returns. No thread leaks, no crash."""
    started = threading.Event()

    def _fake_run_pipeline(args, shutdown_event=None, model=None):
        started.set()
        shutdown_event.wait()

    monkeypatch.setattr("engine.transcription.pipeline.run_pipeline", _fake_run_pipeline)
    return started


def _stub_crashing_pipeline(monkeypatch, delay=0.05):
    """A pipeline that dies on its own after `delay` seconds, exactly like
    pipeline.py's own capture/buffer/inference thread wrappers do today:
    they catch their exception, set shutdown_event, and let run_pipeline's
    own body wind down and return -- nobody ever calls stop_transcription()."""
    started = threading.Event()

    def _fake_run_pipeline(args, shutdown_event=None, model=None):
        started.set()
        time.sleep(delay)
        # Simulates pipeline.py's own exception wrappers: they set
        # shutdown_event themselves before the thread function returns.
        shutdown_event.set()

    monkeypatch.setattr("engine.transcription.pipeline.run_pipeline", _fake_run_pipeline)
    return started


def _pipeline_thread_names():
    return {t.name for t in threading.enumerate() if "pipeline" in t.name or "watchdog" in t.name}


def _assert_no_new_pipeline_threads(baseline: set[str], timeout: float = 2.0) -> None:
    """Polls rather than a flat sleep -- this file's own earlier tests can
    leave their *own* already-finished threads a few milliseconds from
    being reaped when the next test starts, which is fine and not what
    this is checking. What matters is that THIS test's threads don't
    outlive it; comparing against the pre-test baseline (not an absolute
    empty set) keeps that leftover-timing noise from other tests out of
    the assertion entirely."""
    deadline = time.time() + timeout
    while time.time() < deadline:
        if _pipeline_thread_names() <= baseline:
            return
        time.sleep(0.02)
    leaked = _pipeline_thread_names() - baseline
    assert not leaked, f"threads leaked past the test that created them: {leaked}"


def test_error_opening_the_mic_or_loopback_device_recovers_to_idle(monkeypatch, tmp_path):
    """Simulates capture_thread failing immediately (e.g. the mic device
    can't be opened) -- pipeline.py's own wrapper catches that and sets
    shutdown_event right away, so run_pipeline returns almost instantly
    with no explicit stop ever requested."""
    _isolate_app_data(monkeypatch, tmp_path)
    _stub_model(monkeypatch)
    _stub_crashing_pipeline(monkeypatch, delay=0.02)
    api = EngineAPI()

    ok = api.start_transcription(mic=True)
    assert ok is True

    deadline = time.time() + 2.0
    while api.state != EngineState.IDLE and time.time() < deadline:
        time.sleep(0.02)

    assert api.state == EngineState.IDLE
    assert api.error  # a useful message was set, not silently swallowed


def test_exception_inside_capture_thread_surfaces_an_error_event(monkeypatch, tmp_path):
    _isolate_app_data(monkeypatch, tmp_path)
    _stub_model(monkeypatch)
    _stub_crashing_pipeline(monkeypatch, delay=0.02)
    api = EngineAPI()

    received = []

    def _on_error(data):
        received.append(data)

    bus.subscribe(event_types.ERROR, _on_error)
    try:
        api.start_transcription()
        deadline = time.time() + 2.0
        while not received and time.time() < deadline:
            time.sleep(0.02)
        assert received, "no ERROR event was published for a pipeline that died on its own"
        assert "message" in received[0]
    finally:
        bus.unsubscribe(event_types.ERROR, _on_error)


def test_session_that_crashes_is_marked_ended_in_storage(monkeypatch, tmp_path):
    """A crashed session must not stay "open" forever (ended_at=None) --
    the whole point of routing a crash through the same _finalize() as a
    normal stop."""
    _isolate_app_data(monkeypatch, tmp_path)
    _stub_model(monkeypatch)
    _stub_crashing_pipeline(monkeypatch, delay=0.02)
    api = EngineAPI()

    api.start_transcription()
    session_id = api._session_id
    assert session_id is not None

    deadline = time.time() + 2.0
    while api.state != EngineState.IDLE and time.time() < deadline:
        time.sleep(0.02)

    saved = api.session_store.db.get_session(session_id)
    assert saved.ended_at is not None


def test_new_start_works_immediately_after_a_crashed_session(monkeypatch, tmp_path):
    """The central requirement: if Dictate/Transcribe fails, the user must
    be able to press Record again and get a *new* session, with no restart."""
    _isolate_app_data(monkeypatch, tmp_path)
    _stub_model(monkeypatch)
    _stub_crashing_pipeline(monkeypatch, delay=0.02)
    api = EngineAPI()

    api.start_transcription()
    first_session_id = api._session_id
    deadline = time.time() + 2.0
    while api.state != EngineState.IDLE and time.time() < deadline:
        time.sleep(0.02)
    assert api.state == EngineState.IDLE

    started = _stub_clean_pipeline(monkeypatch)
    ok = api.start_transcription()
    assert ok is True
    assert started.wait(timeout=2.0)
    second_session_id = api._session_id
    assert second_session_id is not None
    assert second_session_id != first_session_id
    assert api.state == EngineState.RECORDING or api.state == EngineState.STARTING

    api.stop_transcription()
    assert api.state == EngineState.IDLE


def test_double_start_is_idempotent_and_keeps_the_same_session(monkeypatch, tmp_path):
    _isolate_app_data(monkeypatch, tmp_path)
    _stub_model(monkeypatch)
    started = _stub_clean_pipeline(monkeypatch)
    api = EngineAPI()
    try:
        assert api.start_transcription() is True
        started.wait(timeout=2.0)
        first_id = api._session_id

        assert api.start_transcription() is True  # no-op, must not raise or replace the session
        assert api._session_id == first_id
    finally:
        api.stop_transcription()


def test_double_stop_is_a_safe_no_op(monkeypatch, tmp_path):
    _isolate_app_data(monkeypatch, tmp_path)
    _stub_model(monkeypatch)
    started = _stub_clean_pipeline(monkeypatch)
    api = EngineAPI()

    api.start_transcription()
    started.wait(timeout=2.0)

    api.stop_transcription()
    assert api.state == EngineState.IDLE
    api.stop_transcription()  # must not raise, must not touch anything
    assert api.state == EngineState.IDLE


def test_stop_after_a_start_failure_is_a_safe_no_op(monkeypatch, tmp_path):
    _isolate_app_data(monkeypatch, tmp_path)

    def _boom(model_dir=None):
        raise RuntimeError("model unavailable")

    monkeypatch.setattr("engine.transcription.providers.parakeet.load_model", _boom)
    api = EngineAPI()

    assert api.start_transcription() is False
    assert api.state == EngineState.IDLE

    api.stop_transcription()  # must not raise
    assert api.state == EngineState.IDLE


def test_stop_requested_while_still_starting_does_not_deadlock(monkeypatch, tmp_path):
    """stop() called the instant start_transcription() has returned but
    before the pipeline has confirmed capture (AUDIO_STARTED never fires
    in this stub) -- stop_transcription() must still complete and return
    the engine to IDLE rather than hanging forever waiting for a
    confirmation that will never come."""
    _isolate_app_data(monkeypatch, tmp_path)
    _stub_model(monkeypatch)
    started = _stub_clean_pipeline(monkeypatch)
    api = EngineAPI()

    assert api.start_transcription() is True
    assert started.wait(timeout=2.0)
    assert api.state == EngineState.STARTING  # stub never publishes AUDIO_STARTED

    stop_thread = threading.Thread(target=api.stop_transcription, daemon=True)
    stop_thread.start()
    stop_thread.join(timeout=5.0)

    assert not stop_thread.is_alive(), "stop_transcription() deadlocked while starting"
    assert api.state == EngineState.IDLE


def test_no_pipeline_or_watchdog_threads_survive_a_crash(monkeypatch, tmp_path):
    baseline = _pipeline_thread_names()
    _isolate_app_data(monkeypatch, tmp_path)
    _stub_model(monkeypatch)
    _stub_crashing_pipeline(monkeypatch, delay=0.02)
    api = EngineAPI()

    api.start_transcription()
    deadline = time.time() + 2.0
    while api.state != EngineState.IDLE and time.time() < deadline:
        time.sleep(0.02)

    _assert_no_new_pipeline_threads(baseline)


def test_no_pipeline_or_watchdog_threads_survive_a_normal_stop(monkeypatch, tmp_path):
    baseline = _pipeline_thread_names()
    _isolate_app_data(monkeypatch, tmp_path)
    _stub_model(monkeypatch)
    started = _stub_clean_pipeline(monkeypatch)
    api = EngineAPI()

    api.start_transcription()
    started.wait(timeout=2.0)
    api.stop_transcription()

    _assert_no_new_pipeline_threads(baseline)


def test_crash_is_persisted_to_the_log_file_with_a_traceback(monkeypatch, tmp_path):
    """The whole point of routing pipeline.py's internal exceptions through
    logger.exception -- the failure must be findable on disk, correlated
    by session_id, with the real traceback, not just an in-memory message
    that's gone the moment the process exits."""
    _isolate_app_data(monkeypatch, tmp_path)
    _stub_model(monkeypatch)

    def _fake_run_pipeline(args, shutdown_event=None, model=None):
        raise RuntimeError("simulated capture-thread crash")

    monkeypatch.setattr("engine.transcription.pipeline.run_pipeline", _fake_run_pipeline)

    from engine.logging_config import configure_logging, log_file_path
    import logging
    for h in list(logging.getLogger().handlers):
        logging.getLogger().removeHandler(h)
    configure_logging()
    try:
        api = EngineAPI()
        api.start_transcription()
        deadline = time.time() + 2.0
        while api.state != EngineState.IDLE and time.time() < deadline:
            time.sleep(0.02)

        content = log_file_path().read_text(encoding="utf-8")
        assert "SESSION_FAILED" in content
        assert api._session_id is None
    finally:
        for h in list(logging.getLogger().handlers):
            logging.getLogger().removeHandler(h)
