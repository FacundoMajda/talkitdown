"""Regression tests for run_pipeline's mic/loopback branching -- the exact
bug from the beta report ("Dictate also hears my speakers") was this
function always opening a loopback stream and mixing it in whenever mic=True.
These stub out real audio I/O and just assert which capture path runs."""
from __future__ import annotations

import sys
import threading
from pathlib import Path
from types import SimpleNamespace

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import engine.audio.capture as capture_module  # noqa: E402
from engine.audio.buffer import TARGET_SR, _Chunk  # noqa: E402
from engine.settings import config as settings_config  # noqa: E402
from engine.transcription import pipeline  # noqa: E402


def _run(monkeypatch, *, mic, loopback, mic_device=None, device=None):
    capture_calls = []
    mix_calls = []
    loopback_detection_calls = []

    def fake_capture_thread(raw_deque, device_id, shutdown_event, loopback=True, fatal_on_stream_stop=True, pa=None):
        capture_calls.append({"device_id": device_id, "loopback": loopback, "pa": pa})

    def fake_mix_loop(sys_deque, mic_deque, raw_deque, shutdown_event):
        mix_calls.append(True)

    def fake_detect_active_loopback():
        loopback_detection_calls.append(True)
        return None

    monkeypatch.setattr(pipeline, "capture_thread", fake_capture_thread)
    monkeypatch.setattr(pipeline, "_mix_loop", fake_mix_loop)
    # run_pipeline does `from engine.audio.capture import ...` inside the
    # function body (re-imported fresh each call), so these must be patched
    # on the source module, not on pipeline's own (unrelated) top-level name.
    monkeypatch.setattr(capture_module, "detect_active_loopback", fake_detect_active_loopback)
    monkeypatch.setattr(capture_module, "list_loopback_devices", lambda: [])

    args = SimpleNamespace(
        device=device, mic=mic, loopback=loopback, mic_device=mic_device, model_dir=None,
        buffer_duration=5.0, overlap_duration=2.0, session_id="test",
    )
    shutdown_event = threading.Event()
    shutdown_event.set()  # exit the run loop immediately after threads start
    pipeline.run_pipeline(args, shutdown_event=shutdown_event, model=object())
    return capture_calls, mix_calls, loopback_detection_calls


def test_dictate_mic_only_never_opens_loopback_or_mixes(monkeypatch):
    capture_calls, mix_calls, _ = _run(monkeypatch, mic=True, loopback=False)

    assert len(capture_calls) == 1
    assert capture_calls[0]["loopback"] is False
    assert mix_calls == []


def test_dictate_never_queries_loopback_device_detection(monkeypatch):
    """Regression: run_pipeline used to unconditionally call
    detect_active_loopback() before even branching on mic/loopback -- wasted
    WASAPI enumeration for a session that will never open a loopback
    stream, and a real risk of resolving a loopback index into the mic-only
    capture_thread call by mistake."""
    _, _, loopback_detection_calls = _run(monkeypatch, mic=True, loopback=False)

    assert loopback_detection_calls == []


def test_dictate_passes_the_configured_mic_device_to_capture_thread(monkeypatch):
    capture_calls, _, _ = _run(monkeypatch, mic=True, loopback=False, mic_device=3)

    assert capture_calls[0]["device_id"] == 3


def test_transcribe_default_is_loopback_only(monkeypatch):
    capture_calls, mix_calls, loopback_detection_calls = _run(monkeypatch, mic=False, loopback=True)

    assert len(capture_calls) == 1
    assert capture_calls[0]["loopback"] is True
    assert mix_calls == []
    assert loopback_detection_calls == [True]  # auto-detect DOES run for Transcribe, no explicit device given


def test_transcribe_with_mic_opt_in_mixes_both(monkeypatch):
    capture_calls, mix_calls, _ = _run(monkeypatch, mic=True, loopback=True, mic_device=7)

    assert len(capture_calls) == 2  # system-audio leg + mic leg
    assert mix_calls == [True]
    mic_leg = next(c for c in capture_calls if c["loopback"] is False)
    assert mic_leg["device_id"] == 7


def test_vad_energy_threshold_setting_actually_reaches_has_speech(monkeypatch, tmp_path):
    """Runtime-correctness check, not just a getter/setter test: proves
    changing the vad_energy_threshold setting changes what run_pipeline's
    real buffer_loop thread actually passes to _has_speech, end to end."""
    monkeypatch.setattr(settings_config, "_settings_file", lambda: tmp_path / "settings.json")
    settings_config.set_settings(vad_energy_threshold=0.0021)

    threshold_calls = []

    def fake_has_speech(samples, threshold=None):
        threshold_calls.append(threshold)
        return False  # doesn't matter -- only the threshold argument is under test

    def fake_capture_thread(raw_deque, device_id, shutdown_event, loopback=True, fatal_on_stream_stop=True, pa=None):
        # One chunk already as large as a full buffer window -- buffer_loop
        # picks it up on its very next poll, no need to wait for multiple
        # smaller chunks to accumulate.
        raw_deque.append(_Chunk(np.zeros(int(5.0 * TARGET_SR), dtype=np.float32), 0.0))

    monkeypatch.setattr(pipeline, "_has_speech", fake_has_speech)
    monkeypatch.setattr(pipeline, "capture_thread", fake_capture_thread)
    monkeypatch.setattr(capture_module, "detect_active_loopback", lambda: None)
    monkeypatch.setattr(capture_module, "list_loopback_devices", lambda: [])

    args = SimpleNamespace(
        device=None, mic=False, loopback=True, model_dir=None,
        buffer_duration=5.0, overlap_duration=2.0, session_id="test",
    )
    shutdown_event = threading.Event()
    # Real threads, real timing: give buffer_loop a moment to actually run
    # before tearing the pipeline down, instead of exiting instantly.
    threading.Timer(0.3, shutdown_event.set).start()
    pipeline.run_pipeline(args, shutdown_event=shutdown_event, model=object())

    assert threshold_calls, "_has_speech was never called -- buffer_loop didn't run in time"
    assert threshold_calls[0] == 0.0021
