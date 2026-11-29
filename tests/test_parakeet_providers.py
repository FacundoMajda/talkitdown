"""Tests for the GPU provider-selection logic in parakeet.py.

These exercise the NEW branches added for v0.5.2:
  - _select_providers() preferring DirectML when available, else CPU
  - load_model() passing DML-first providers and verifying the real backend
  - load_model() falling back to CPU-only when the DML load crashes

They do NOT require a GPU: onnxruntime is mocked so the selection / fallback
code paths run for real. Actual DirectML execution on hardware (opset/int64
compat, perf) still needs a machine with onnxruntime-directml installed.
"""

import sys
from unittest.mock import MagicMock, patch

import pytest

import engine.transcription.providers.parakeet as parakeet


@pytest.fixture(autouse=True)
def _clear_cache():
    parakeet._model_cache.clear()
    yield
    parakeet._model_cache.clear()


def _fake_ort(providers):
    """Build a fake onnxruntime module exposing `get_available_providers`."""
    fake = MagicMock()
    fake.get_available_providers.return_value = list(providers)
    fake.SessionOptions.return_value = MagicMock()
    fake.ExecutionMode.ORT_SEQUENTIAL = "ORT_SEQUENTIAL"
    return fake


def test_select_providers_cpu_only_when_dml_absent():
    fake = _fake_ort(["AzureExecutionProvider", "CPUExecutionProvider"])
    with patch.dict(sys.modules, {"onnxruntime": fake}):
        selected, using_dml = parakeet._select_providers()
    assert selected == ["CPUExecutionProvider"]
    assert using_dml is False


def test_select_providers_prefers_dml_when_available():
    fake = _fake_ort(["DmlExecutionProvider", "CPUExecutionProvider"])
    with patch.dict(sys.modules, {"onnxruntime": fake}):
        selected, using_dml = parakeet._select_providers()
    assert selected == ["DmlExecutionProvider", "CPUExecutionProvider"]
    assert using_dml is True


def test_select_providers_cpu_when_onnxruntime_import_fails():
    # Simulate onnxruntime not importable at all -> safe CPU default.
    real = sys.modules.pop("onnxruntime", None)
    sys.modules["onnxruntime"] = None  # import raises ImportError
    try:
        selected, using_dml = parakeet._select_providers()
    finally:
        if real is not None:
            sys.modules["onnxruntime"] = real
        else:
            sys.modules.pop("onnxruntime", None)
    assert selected == ["CPUExecutionProvider"]
    assert using_dml is False


def test_load_model_passes_dml_first_and_verifies_backend():
    fake = _fake_ort(["DmlExecutionProvider", "CPUExecutionProvider"])
    fake_session = MagicMock()
    fake_session.get_providers.return_value = ["DmlExecutionProvider", "CPUExecutionProvider"]
    fake_model = MagicMock()
    fake_model.session = fake_session

    captured = []

    def fake_load_model(*args, **kwargs):
        captured.append(kwargs.get("providers"))
        return fake_model

    with patch.dict(sys.modules, {"onnxruntime": fake}), patch.object(
        parakeet.onnx_asr, "load_model", side_effect=fake_load_model
    ), patch.object(parakeet, "_ensure_downloaded", lambda *a, **k: None):
        model = parakeet.load_model(model_dir="/tmp/fake-dml-1", quantization="int8")

    assert captured == [["DmlExecutionProvider", "CPUExecutionProvider"]]
    assert model is fake_model


def test_load_model_falls_back_to_cpu_when_dml_load_crashes():
    # Mirrors onnxruntime#27177: get_available_providers() advertises DML but
    # the actual session creation then crashes. The code must retry on CPU.
    fake = _fake_ort(["DmlExecutionProvider", "CPUExecutionProvider"])
    fake_session = MagicMock()
    fake_session.get_providers.return_value = ["CPUExecutionProvider"]
    fake_model = MagicMock()
    fake_model.session = fake_session

    captured = []

    def fake_load_model(*args, **kwargs):
        providers = kwargs.get("providers")
        captured.append(providers)
        if providers == ["DmlExecutionProvider", "CPUExecutionProvider"]:
            raise RuntimeError("simulated DML load crash (onnxruntime#27177)")
        return fake_model

    with patch.dict(sys.modules, {"onnxruntime": fake}), patch.object(
        parakeet.onnx_asr, "load_model", side_effect=fake_load_model
    ), patch.object(parakeet, "_ensure_downloaded", lambda *a, **k: None):
        model = parakeet.load_model(model_dir="/tmp/fake-dml-2", quantization="int8")

    assert captured == [
        ["DmlExecutionProvider", "CPUExecutionProvider"],
        ["CPUExecutionProvider"],
    ]
    assert model is fake_model


def test_load_model_cpu_only_path_unchanged():
    fake = _fake_ort(["AzureExecutionProvider", "CPUExecutionProvider"])
    fake_session = MagicMock()
    fake_session.get_providers.return_value = ["CPUExecutionProvider"]
    fake_model = MagicMock()
    fake_model.session = fake_session

    captured = []

    def fake_load_model(*args, **kwargs):
        captured.append(kwargs.get("providers"))
        return fake_model

    with patch.dict(sys.modules, {"onnxruntime": fake}), patch.object(
        parakeet.onnx_asr, "load_model", side_effect=fake_load_model
    ), patch.object(parakeet, "_ensure_downloaded", lambda *a, **k: None):
        model = parakeet.load_model(model_dir="/tmp/fake-cpu-1", quantization="int8")

    assert captured == [["CPUExecutionProvider"]]
    assert model is fake_model
