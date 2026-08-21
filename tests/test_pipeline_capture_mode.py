"""Regression tests for run_pipeline's mic/loopback branching and per-source
tagging.

Two things this file guards:
  1. The original beta-report bug ("Dictate also hears my speakers") --
     Dictate must never open a loopback stream, and mic/loopback stay
     independent rather than mixed into one waveform.
  2. Source attribution -- when both sources are active (Transcribe+Mic),
     each one runs its own capture/buffer/inference chain and every
     transcript event is tagged with which source actually produced it.

These stub out real audio I/O and the ASR call; nothing here touches a
real microphone, speaker, or model.
"""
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
from engine.events import bus, event_types  # noqa: E402
from engine.settings import config as settings_config  # noqa: E402
from engine.transcription import pipeline  # noqa: E402


def _run(monkeypatch, *, mic, loopback, mic_device=None, device=None):
    capture_calls = []
    loopback_detection_calls = []

    def fake_capture_thread(raw_deque, device_id, shutdown_event, loopback=True, fatal_on_stream_stop=True, pa=None):
        capture_calls.append({"device_id": device_id, "loopback": loopback, "pa": pa})

    def fake_detect_active_loopback():
        loopback_detection_calls.append(True)
        return None

    monkeypatch.setattr(pipeline, "capture_thread", fake_capture_thread)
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
    return capture_calls, loopback_detection_calls


def test_dictate_mic_only_never_opens_loopback(monkeypatch):
    capture_calls, _ = _run(monkeypatch, mic=True, loopback=False)

    assert len(capture_calls) == 1
    assert capture_calls[0]["loopback"] is False


def test_dictate_never_queries_loopback_device_detection(monkeypatch):
    """Regression: run_pipeline used to unconditionally call
    detect_active_loopback() before even branching on mic/loopback -- wasted
    WASAPI enumeration for a session that will never open a loopback
    stream, and a real risk of resolving a loopback index into the mic-only
    capture_thread call by mistake."""
    _, loopback_detection_calls = _run(monkeypatch, mic=True, loopback=False)

    assert loopback_detection_calls == []


def test_dictate_passes_the_configured_mic_device_to_capture_thread(monkeypatch):
    capture_calls, _ = _run(monkeypatch, mic=True, loopback=False, mic_device=3)

    assert capture_calls[0]["device_id"] == 3


def test_transcribe_default_is_loopback_only(monkeypatch):
    capture_calls, loopback_detection_calls = _run(monkeypatch, mic=False, loopback=True)

    assert len(capture_calls) == 1
    assert capture_calls[0]["loopback"] is True
    assert loopback_detection_calls == [True]  # auto-detect DOES run for Transcribe, no explicit device given


def test_transcribe_with_mic_opt_in_runs_two_independent_chains(monkeypatch):
    """Two capture legs, not one mixed waveform -- system and mic each get
    their own capture_thread call."""
    capture_calls, _ = _run(monkeypatch, mic=True, loopback=True, mic_device=7)

    assert len(capture_calls) == 2  # system-audio leg + mic leg
    mic_leg = next(c for c in capture_calls if c["loopback"] is False)
    system_leg = next(c for c in capture_calls if c["loopback"] is True)
    assert mic_leg["device_id"] == 7
    assert mic_leg["pa"] is system_leg["pa"] is not None  # shared PyAudio -- see run_pipeline's docstring


def test_transcribe_with_mic_tags_each_final_transcript_by_its_real_source(monkeypatch):
    """The core new guarantee: source travels from capture through to the
    published event, per source, never blended -- this is what makes "what
    I heard" vs "what I said" possible downstream, without any speaker
    diarization. Distinguishes the two chains by feeding each a distinct
    constant sample value and having the stubbed ASR call read it back,
    since both chains otherwise look identical to a test."""
    events: list[dict] = []

    def on_final(data):
        events.append(data)

    bus.subscribe(event_types.FINAL_TRANSCRIPT, on_final)

    # Fill values safely outside [-_VAD_ENERGY_THRESHOLD_MAX, +] so VAD
    # gating can't filter either one out regardless of the real on-disk
    # vad_energy_threshold setting.
    def fake_capture_thread(raw_deque, device_id, shutdown_event, loopback=True, fatal_on_stream_stop=True, pa=None):
        fill = 0.1 if loopback else 0.2
        raw_deque.append(_Chunk(np.full(int(5.0 * TARGET_SR), fill, dtype=np.float32), 0.0))

    def fake_transcribe(model, samples, sample_rate=TARGET_SR, language=None):
        return "heard from speakers" if float(np.mean(samples)) < 0.15 else "said by me"

    monkeypatch.setattr(pipeline, "capture_thread", fake_capture_thread)
    monkeypatch.setattr(pipeline, "transcribe", fake_transcribe)
    monkeypatch.setattr(capture_module, "detect_active_loopback", lambda: None)
    monkeypatch.setattr(capture_module, "list_loopback_devices", lambda: [])

    args = SimpleNamespace(
        device=None, mic=True, loopback=True, mic_device=None, model_dir=None,
        buffer_duration=5.0, overlap_duration=2.0, session_id="test",
    )
    shutdown_event = threading.Event()
    # Real threads, real timing -- give both chains a moment to actually
    # run inference before tearing the pipeline down.
    threading.Timer(0.3, shutdown_event.set).start()
    try:
        pipeline.run_pipeline(args, shutdown_event=shutdown_event, model=object())
    finally:
        bus.unsubscribe(event_types.FINAL_TRANSCRIPT, on_final)

    by_source = {e.get("source"): e.get("text") for e in events}
    assert by_source.get("system") == "heard from speakers"
    assert by_source.get("microphone") == "said by me"


def test_buffer_thread_error_in_mic_chain_does_not_kill_system_chain(monkeypatch):
    """Regression: the buffer thread's exception handler used to call
    shutdown_event.set() unconditionally, ignoring the fatal/non-fatal
    distinction capture_thread already respects -- a crash in the mic-only
    VAD/windowing loop killed the healthy system-audio chain's session too.
    Proven by feeding the system chain continuously and checking it keeps
    producing transcripts well past the instant the mic chain dies, rather
    than the whole pipeline shutting down within microseconds of the crash.
    """
    events: list[dict] = []

    def on_partial(data):
        events.append(data)

    bus.subscribe(event_types.PARTIAL_TRANSCRIPT, on_partial)

    def fake_capture_thread(raw_deque, device_id, shutdown_event, loopback=True, fatal_on_stream_stop=True, pa=None):
        chunk = _Chunk(np.full(int(5.0 * TARGET_SR), 0.1 if loopback else 0.2, dtype=np.float32), 0.0)
        if not loopback:
            raw_deque.append(chunk)  # mic: one chunk is enough to trigger the crash below
            return
        while not shutdown_event.is_set():  # system: keep feeding like real capture would
            raw_deque.append(chunk)
            shutdown_event.wait(0.03)

    def fake_has_speech(samples, threshold=None):
        if abs(float(np.mean(samples)) - 0.2) < 1e-6:  # mic's fill value
            raise RuntimeError("simulated VAD crash in mic chain")
        return True

    def fake_transcribe(model, samples, sample_rate=TARGET_SR, language=None):
        return "heard from speakers"

    monkeypatch.setattr(pipeline, "capture_thread", fake_capture_thread)
    monkeypatch.setattr(pipeline, "_has_speech", fake_has_speech)
    monkeypatch.setattr(pipeline, "transcribe", fake_transcribe)
    monkeypatch.setattr(capture_module, "detect_active_loopback", lambda: None)
    monkeypatch.setattr(capture_module, "list_loopback_devices", lambda: [])

    args = SimpleNamespace(
        device=None, mic=True, loopback=True, mic_device=None, model_dir=None,
        buffer_duration=5.0, overlap_duration=2.0, session_id="test",
    )
    shutdown_event = threading.Event()
    threading.Timer(0.25, shutdown_event.set).start()
    try:
        pipeline.run_pipeline(args, shutdown_event=shutdown_event, model=object())
    finally:
        bus.unsubscribe(event_types.PARTIAL_TRANSCRIPT, on_partial)

    system_events = [e for e in events if e.get("source") == "system"]
    assert len(system_events) >= 2, (
        "system chain stopped producing transcripts almost immediately -- "
        "the mic chain's buffer-thread crash likely killed the whole session"
    )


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
