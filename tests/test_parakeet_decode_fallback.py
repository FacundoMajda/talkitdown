"""Tests for the GPU->CPU decode-fallback state machine in parakeet.transcribe().

Covers the branches added to work around DirectML/GPU backends that raise
UnicodeDecodeError on every inference window for some hardware: consecutive
failure counting, the threshold-triggered swap to a CPU model, staying on
CPU once switched, and the double-failure give-up path.
"""

from unittest.mock import MagicMock, patch

import pytest

import engine.transcription.providers.parakeet as parakeet


def _decode_error():
    return UnicodeDecodeError("utf-8", b"", 0, 1, "invalid continuation byte")


def _model(side_effect):
    model = MagicMock()
    model.recognize.side_effect = side_effect
    return model


@pytest.fixture(autouse=True)
def _reset_fallback_state():
    parakeet._model_cache.clear()
    parakeet._decode_fail_count = 0
    parakeet._decode_fallback_active = False
    parakeet._decode_fallback_model = None
    yield
    parakeet._model_cache.clear()
    parakeet._decode_fail_count = 0
    parakeet._decode_fallback_active = False
    parakeet._decode_fallback_model = None


def test_transcribe_resets_counter_on_success():
    model = _model(["hello"])
    result = parakeet.transcribe(model, [0.0])
    assert result == "hello"
    assert parakeet._decode_fail_count == 0


def test_transcribe_skips_window_below_threshold():
    model = _model(_decode_error())
    result = parakeet.transcribe(model, [0.0])
    assert result == ""
    assert parakeet._decode_fail_count == 1
    assert parakeet._decode_fallback_active is False


def test_transcribe_triggers_cpu_fallback_after_threshold():
    model = _model(_decode_error())
    fallback_model = _model(["recovered"])

    def _install_fallback(*args, **kwargs):
        parakeet._decode_fallback_model = fallback_model
        return fallback_model

    with patch.object(parakeet, "_load_cpu_fallback", side_effect=_install_fallback) as fake_load, \
         patch.object(parakeet, "_publish_backend") as fake_publish:
        for _ in range(parakeet._decode_fail_threshold - 1):
            parakeet.transcribe(model, [0.0])
        result = parakeet.transcribe(model, [0.0])

    assert result == "recovered"
    assert parakeet._decode_fallback_active is True
    fake_load.assert_called_once()
    fake_publish.assert_called_once_with("cpu")


def test_transcribe_routes_to_fallback_once_active():
    parakeet._decode_fallback_active = True
    parakeet._decode_fallback_model = _model(["from cpu"])
    gpu_model = _model(["should not be used"])

    result = parakeet.transcribe(gpu_model, [0.0])

    assert result == "from cpu"
    gpu_model.recognize.assert_not_called()


def test_transcribe_gives_up_when_cpu_fallback_also_broken():
    model = _model(_decode_error())
    fallback_model = _model(_decode_error())

    def _install_fallback(*args, **kwargs):
        parakeet._decode_fallback_model = fallback_model
        return fallback_model

    with patch.object(parakeet, "_load_cpu_fallback", side_effect=_install_fallback), \
         patch.object(parakeet, "_publish_backend"):
        for _ in range(parakeet._decode_fail_threshold - 1):
            parakeet.transcribe(model, [0.0])
        result = parakeet.transcribe(model, [0.0])

    assert result == ""
    assert parakeet._decode_fallback_active is True
