"""Regression tests for run_pipeline's mic/loopback branching -- the exact
bug from the beta report ("Dictate also hears my speakers") was this
function always opening a loopback stream and mixing it in whenever mic=True.
These stub out real audio I/O and just assert which capture path runs."""
from __future__ import annotations

import sys
import threading
from pathlib import Path
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import engine.audio.capture as capture_module  # noqa: E402
from engine.transcription import pipeline  # noqa: E402


def _run(monkeypatch, *, mic, loopback):
    capture_calls = []
    mix_calls = []

    def fake_capture_thread(raw_deque, device_id, shutdown_event, loopback=True, fatal_on_stream_stop=True, pa=None):
        capture_calls.append({"device_id": device_id, "loopback": loopback, "pa": pa})

    def fake_mix_loop(sys_deque, mic_deque, raw_deque, shutdown_event):
        mix_calls.append(True)

    monkeypatch.setattr(pipeline, "capture_thread", fake_capture_thread)
    monkeypatch.setattr(pipeline, "_mix_loop", fake_mix_loop)
    # run_pipeline does `from engine.audio.capture import ...` inside the
    # function body (re-imported fresh each call), so these must be patched
    # on the source module, not on pipeline's own (unrelated) top-level name.
    monkeypatch.setattr(capture_module, "detect_active_loopback", lambda: None)
    monkeypatch.setattr(capture_module, "list_loopback_devices", lambda: [])

    args = SimpleNamespace(
        device=None, mic=mic, loopback=loopback, model_dir=None,
        buffer_duration=5.0, overlap_duration=2.0, session_id="test",
    )
    shutdown_event = threading.Event()
    shutdown_event.set()  # exit the run loop immediately after threads start
    pipeline.run_pipeline(args, shutdown_event=shutdown_event, model=object())
    return capture_calls, mix_calls


def test_dictate_mic_only_never_opens_loopback_or_mixes(monkeypatch):
    capture_calls, mix_calls = _run(monkeypatch, mic=True, loopback=False)

    assert len(capture_calls) == 1
    assert capture_calls[0]["loopback"] is False
    assert mix_calls == []


def test_transcribe_default_is_loopback_only(monkeypatch):
    capture_calls, mix_calls = _run(monkeypatch, mic=False, loopback=True)

    assert len(capture_calls) == 1
    assert capture_calls[0]["loopback"] is True
    assert mix_calls == []


def test_transcribe_with_mic_opt_in_mixes_both(monkeypatch):
    capture_calls, mix_calls = _run(monkeypatch, mic=True, loopback=True)

    assert len(capture_calls) == 2  # system-audio leg + mic leg
    assert mix_calls == [True]
