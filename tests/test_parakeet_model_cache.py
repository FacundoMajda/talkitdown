"""Regression tests for parakeet.load_model()'s process-lifetime cache.

Repeatedly creating/destroying an ONNX Runtime InferenceSession is a
documented crash class on Windows (microsoft/onnxruntime#24529) -- these
guard against ever calling onnx_asr.load_model() more than once for the
same (dir, quantization), including when two threads race for it (the
background prewarm thread vs. a real start_transcription() call)."""
from __future__ import annotations

import sys
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from engine.transcription.providers import parakeet  # noqa: E402


def _fake_model_dir(tmp_path) -> str:
    d = tmp_path / "model"
    d.mkdir()
    (d / "weights.onnx").touch()
    return str(d)


def test_load_model_only_calls_onnx_asr_once_for_repeated_calls(monkeypatch, tmp_path):
    parakeet._model_cache.clear()
    calls = []

    def _fake_load(*args, **kwargs):
        calls.append(1)
        return object()

    monkeypatch.setattr(parakeet.onnx_asr, "load_model", _fake_load)
    model_dir = _fake_model_dir(tmp_path)

    first = parakeet.load_model(model_dir)
    second = parakeet.load_model(model_dir)

    assert first is second
    assert len(calls) == 1


def test_load_model_only_loads_once_when_two_threads_race(monkeypatch, tmp_path):
    parakeet._model_cache.clear()
    calls = []
    start_loading = threading.Event()
    proceed = threading.Event()

    def _fake_load(*args, **kwargs):
        calls.append(1)
        start_loading.set()
        # Hold the lock open long enough for the second thread to queue up
        # behind it, proving it can't slip through and load a second time.
        proceed.wait(timeout=2)
        return object()

    monkeypatch.setattr(parakeet.onnx_asr, "load_model", _fake_load)
    model_dir = _fake_model_dir(tmp_path)

    results = []
    threads = [
        threading.Thread(target=lambda: results.append(parakeet.load_model(model_dir)))
        for _ in range(2)
    ]
    threads[0].start()
    assert start_loading.wait(timeout=2), "first thread never started loading"
    threads[1].start()
    proceed.set()
    for t in threads:
        t.join(timeout=2)

    assert all(not t.is_alive() for t in threads), "model-load threads did not finish"
    assert len(results) == 2
    assert len(calls) == 1
    assert results[0] is results[1]
