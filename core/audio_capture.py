"""WASAPI loopback capture via pyaudiowpatch."""
import sys

import numpy as np
import pyaudiowpatch as pyaudio

from core.audio_buffer import _Chunk

TARGET_SR = 16000


def _resample(samples, orig_rate):
    """Resample mono float32 audio to TARGET_SR using linear interpolation."""
    if orig_rate == TARGET_SR:
        return samples.astype(np.float32)
    target_len = int(round(len(samples) * TARGET_SR / orig_rate))
    return np.interp(
        np.linspace(0, len(samples) - 1, target_len),
        np.arange(len(samples)),
        samples,
    ).astype(np.float32)


def list_devices():
    """Print available WASAPI loopback devices to stdout and exit."""
    p = pyaudio.PyAudio()
    try:
        print("Available WASAPI loopback devices:")
        print(f"{'Index':>6}  {'Channels':>8}  {'Sample Rate':>11}  {'Name'}")
        print("-" * 80)
        for i in range(p.get_device_count()):
            info = p.get_device_info_by_index(i)
            if info.get("isLoopbackDevice", False):
                rate = int(info.get("defaultSampleRate", 0))
                print(
                    f"{i:>6}  {info['maxInputChannels']:>8}  {rate:>11}  {info['name']}"
                )
    finally:
        p.terminate()


def capture_thread(raw_deque, device_id, shutdown_event):
    """Run WASAPI loopback capture, pushing ``_Chunk`` objects to ``raw_deque``.

    Parameters
    ----------
    raw_deque : collections.deque
        Thread-safe bounded deque that receives ``_Chunk`` instances from the
        pyaudiowpatch callback.
    device_id : int or None
        Explicit WASAPI device index, or ``None`` for default loopback.
    shutdown_event : threading.Event
        Set to signal the capture loop to stop.
    """
    p = pyaudio.PyAudio()
    try:
        if device_id is not None:
            device_info = p.get_device_info_by_index(device_id)
        else:
            device_info = p.get_default_wasapi_loopback()

        rate = int(device_info["defaultSampleRate"])
        channels = device_info["maxInputChannels"]

        def callback(in_data, frame_count, time_info, status_flags):
            if shutdown_event.is_set():
                return (None, pyaudio.paComplete)

            # bytes -> float32
            samples = np.frombuffer(in_data, dtype=np.float32)

            # Stereo -> mono
            if channels > 1:
                samples = samples.reshape(-1, channels).mean(axis=1)

            # Resample to 16 kHz
            samples = _resample(samples, rate)

            raw_deque.append(_Chunk(samples, time_info.get("input_buffer_adc_time", 0.0)))
            return (None, pyaudio.paContinue)

        stream = p.open(
            format=pyaudio.paFloat32,
            channels=channels,
            rate=rate,
            input=True,
            input_device_index=device_info["index"],
            frames_per_buffer=512,
            stream_callback=callback,
        )
        stream.start_stream()

        # Keep thread alive until shutdown or stream failure
        while not shutdown_event.is_set():
            if stream.is_active():
                shutdown_event.wait(0.1)
            else:
                print(
                    "[ERROR] WASAPI stream stopped unexpectedly (device disconnected?)",
                    file=sys.stderr,
                )
                shutdown_event.set()
                break

        stream.stop_stream()
        stream.close()
    except Exception as e:
        print(f"[ERROR] Capture failed: {e}", file=sys.stderr)
        raise
    finally:
        p.terminate()


