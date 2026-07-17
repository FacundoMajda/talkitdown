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


def list_loopback_devices():
    """Return a list of WASAPI loopback devices as dicts.

    Each entry has ``index``, ``name``, ``channels``, ``sample_rate``.
    Used by ``talkitdown init`` to pick and persist a default.
    """
    p = pyaudio.PyAudio()
    try:
        out = []
        for i in range(p.get_device_count()):
            info = p.get_device_info_by_index(i)
            if info.get("isLoopbackDevice", False):
                out.append({
                    "index": i,
                    "name": info.get("name", ""),
                    "channels": int(info.get("maxInputChannels", 0)),
                    "sample_rate": int(info.get("defaultSampleRate", 0)),
                })
        return out
    finally:
        p.terminate()


def list_devices():
    """Print available WASAPI loopback devices to stdout and exit."""
    print("Available WASAPI loopback devices:")
    print(f"{'Index':>6}  {'Channels':>8}  {'Sample Rate':>11}  {'Name'}")
    print("-" * 80)
    for d in list_loopback_devices():
        print(
            f"{d['index']:>6}  {d['channels']:>8}  {d['sample_rate']:>11}  {d['name']}"
        )


def detect_active_loopback(measure_seconds: float = 1.0) -> int | None:
    """Return the loopback device index currently playing audio.

    Opens each loopback device for ``measure_seconds`` and picks the one
    with the highest RMS — that is the speaker/output where sound is
    actually flowing. Falls back to the first loopback if everything is
    silent. ``None`` only if no loopback devices exist.

    This is the frictionless default: the user plugs in any speaker
    (USB, Bluetooth, onboard) and ``talkitdown`` captures it without
    prompting for a device index.
    """
    devices = list_loopback_devices()
    if not devices:
        return None
    if len(devices) == 1:
        return devices[0]["index"]

    import time as _time

    p = pyaudio.PyAudio()
    measurements: dict[int, float] = {}
    try:
        for d in devices:
            idx = d["index"]
            rate = d["sample_rate"]
            channels = d["channels"]
            rms_accum: list[float] = []
            stop_flag = {"stop": False}

            def _cb(in_data, frame_count, time_info, status_flags, _acc=rms_accum, _stop=stop_flag):
                if _stop["stop"]:
                    return (None, pyaudio.paComplete)
                samples = np.frombuffer(in_data, dtype=np.float32)
                if channels > 1:
                    samples = samples.reshape(-1, channels).mean(axis=1)
                rms = float(np.sqrt(np.mean(samples ** 2))) if len(samples) else 0.0
                _acc.append(rms)
                return (None, pyaudio.paContinue)

            try:
                stream = p.open(
                    format=pyaudio.paFloat32,
                    channels=channels,
                    rate=rate,
                    input=True,
                    input_device_index=idx,
                    frames_per_buffer=512,
                    stream_callback=_cb,
                )
                stream.start_stream()
                _time.sleep(measure_seconds)
                stop_flag["stop"] = True
                stream.stop_stream()
                stream.close()
            except Exception as exc:  # pylint: disable=broad-except
                # Device can't be opened (in use by another app, etc.) — skip.
                print(f"[detect] skip device {idx} ({d['name']}): {exc}", file=sys.stderr)
                continue

            if rms_accum:
                measurements[idx] = max(rms_accum)
            else:
                measurements[idx] = 0.0
    finally:
        p.terminate()

    if not measurements:
        return devices[0]["index"]

    best = max(measurements, key=measurements.get)
    if measurements[best] < 1e-4:
        # Everything is silent — fall back to the first available device.
        return devices[0]["index"]
    print(
        f"[detect] active loopback: [{best}] "
        f"(rms={measurements[best]:.4f}, others={ {k: round(v, 4) for k, v in measurements.items()} })",
        file=sys.stderr,
    )
    return best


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


