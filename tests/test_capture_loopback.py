"""Regression test: one flaky WASAPI device index shouldn't abort enumeration
of every other device (a real, reproduced OSError -9996 "Invalid device
info" -- see engine/audio/capture.py's list_loopback_devices)."""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from engine.audio import capture  # noqa: E402


class _FakePyAudio:
    """Device 1 is the flaky one -- always raises "Invalid device info"."""

    def __init__(self):
        self.terminated = False

    def get_device_count(self):
        return 3

    def get_device_info_by_index(self, i):
        if i == 1:
            raise OSError(-9996, "Invalid device info")
        return {
            "isLoopbackDevice": True,
            "name": f"device-{i}",
            "maxInputChannels": 2,
            "defaultSampleRate": 48000.0,
        }

    def terminate(self):
        self.terminated = True


def test_list_loopback_devices_skips_a_device_that_raises_invalid_device_info(monkeypatch):
    fake = _FakePyAudio()
    monkeypatch.setattr(capture.pyaudio, "PyAudio", lambda: fake)

    devices = capture.list_loopback_devices()

    assert [d["index"] for d in devices] == [0, 2]
    assert fake.terminated is True


class _FakePyAudioRealFailure:
    """Device 1 raises a genuine driver-level OSError, not -9996 -- this
    must NOT be swallowed, or a real problem silently produces an
    incomplete device list instead of surfacing."""

    def get_device_count(self):
        return 2

    def get_device_info_by_index(self, i):
        if i == 1:
            raise OSError(5, "Access is denied")
        return {"isLoopbackDevice": True, "name": "device-0", "maxInputChannels": 2, "defaultSampleRate": 48000.0}

    def terminate(self):
        pass


def test_list_loopback_devices_reraises_an_unrelated_os_error(monkeypatch):
    monkeypatch.setattr(capture.pyaudio, "PyAudio", lambda: _FakePyAudioRealFailure())

    try:
        capture.list_loopback_devices()
        assert False, "expected OSError to propagate"
    except OSError as exc:
        assert exc.errno == 5


class _FakePyAudioMixedDevices:
    """A realistic mixed device list: a real mic (index 0), a loopback tap
    of a speaker (index 1), and a pure output-only device with no input
    channels (index 2, e.g. a headphone jack) -- list_input_devices() must
    pick only index 0."""

    def get_device_count(self):
        return 3

    def get_device_info_by_index(self, i):
        return {
            0: {"isLoopbackDevice": False, "name": "USB Microphone", "maxInputChannels": 1, "defaultSampleRate": 48000.0},
            1: {"isLoopbackDevice": True, "name": "Speakers [Loopback]", "maxInputChannels": 2, "defaultSampleRate": 48000.0},
            2: {"isLoopbackDevice": False, "name": "Headphones", "maxInputChannels": 0, "defaultSampleRate": 48000.0},
        }[i]

    def terminate(self):
        pass


def test_list_input_devices_excludes_loopback_and_output_only_devices(monkeypatch):
    monkeypatch.setattr(capture.pyaudio, "PyAudio", lambda: _FakePyAudioMixedDevices())

    devices = capture.list_input_devices()

    assert [d["index"] for d in devices] == [0]
    assert devices[0]["name"] == "USB Microphone"


def test_list_input_devices_skips_a_device_that_raises_invalid_device_info(monkeypatch):
    fake = _FakePyAudio()  # reuses the loopback fixture -- same flaky-index behavior applies here too
    monkeypatch.setattr(capture.pyaudio, "PyAudio", lambda: fake)

    # _FakePyAudio's devices are all isLoopbackDevice=True, so none qualify
    # as input devices -- this just proves the -9996 skip-not-abort behavior
    # is shared with list_loopback_devices(), not that any device is real.
    devices = capture.list_input_devices()

    assert devices == []
    assert fake.terminated is True
