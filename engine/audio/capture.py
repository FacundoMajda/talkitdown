"""WASAPI loopback capture via pyaudiowpatch."""
import logging

import numpy as np
import pyaudiowpatch as pyaudio

from engine.audio.buffer import TARGET_SR, _Chunk

logger = logging.getLogger(__name__)


def _resample(samples, orig_rate):
    """Resample mono float32 audio to TARGET_SR."""
    if orig_rate == TARGET_SR:
        return samples.astype(np.float32)
    target_len = int(round(len(samples) * TARGET_SR / orig_rate))
    return np.interp(
        np.linspace(0, len(samples) - 1, target_len),
        np.arange(len(samples)),
        samples,
    ).astype(np.float32)


def list_loopback_devices():
    """List WASAPI loopback devices as dicts with index, name, channels, sample_rate."""
    p = pyaudio.PyAudio()
    try:
        out = []
        for i in range(p.get_device_count()):
            try:
                info = p.get_device_info_by_index(i)
            except OSError as exc:
                # WASAPI's device list can be transiently inconsistent right
                # as an endpoint changes state -- "Invalid device info" (-9996)
                # for one stale index shouldn't take down enumeration of every
                # other, still-valid device (reproduced directly; a known,
                # documented pyaudiowpatch/PortAudio WASAPI flake, not
                # specific to this app). Only that one specific, known flake
                # is worth swallowing -- any other OSError (permissions, a
                # real driver problem) should surface instead of silently
                # producing an incomplete device list.
                if getattr(exc, "errno", None) != -9996:
                    raise
                logger.warning("skip device index %s: invalid device info", i)
                continue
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


def list_input_devices():
    """List real microphone (non-loopback) input devices as dicts with
    index, name, channels, sample_rate -- the mic-selection counterpart to
    list_loopback_devices(), for Dictate's device picker. Loopback devices
    are WASAPI's *output* endpoints tapped for capture; excluded here since
    picking one as a "microphone" would silently capture system audio
    instead, which is exactly the bug Dictate/Transcribe separation fixed."""
    p = pyaudio.PyAudio()
    try:
        out = []
        for i in range(p.get_device_count()):
            try:
                info = p.get_device_info_by_index(i)
            except OSError as exc:
                if getattr(exc, "errno", None) != -9996:
                    raise
                logger.warning("skip device index %s: invalid device info", i)
                continue
            if not info.get("isLoopbackDevice", False) and int(info.get("maxInputChannels", 0)) > 0:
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
    """Print available WASAPI loopback devices to stdout."""
    print("Available WASAPI loopback devices:")
    print(f"{'Index':>6}  {'Channels':>8}  {'Sample Rate':>11}  {'Name'}")
    print("-" * 80)
    for d in list_loopback_devices():
        print(
            f"{d['index']:>6}  {d['channels']:>8}  {d['sample_rate']:>11}  {d['name']}"
        )


def detect_active_loopback(measure_seconds: float = 1.0) -> int | None:
    """Find the loopback device currently playing audio by measuring RMS.

    Returns the index with the highest energy, or the first available if
    all are silent. Returns None only if no loopback devices exist.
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
            except Exception as exc:
                logger.warning("skip device %s (%s): %s", idx, d['name'], exc)
                continue

            measurements[idx] = max(rms_accum) if rms_accum else 0.0
    finally:
        p.terminate()

    if not measurements:
        return devices[0]["index"]

    best = max(measurements, key=measurements.get)
    if measurements[best] < 1e-4:
        return devices[0]["index"]
    logger.info(
        "active loopback: [%s] (rms=%.4f, others=%s)",
        best, measurements[best], {k: round(v, 4) for k, v in measurements.items()},
    )
    return best


def capture_thread(raw_deque, device_id, shutdown_event, loopback: bool = True,
                    fatal_on_stream_stop: bool = True, pa=None):
    """WASAPI loopback (or mic, when loopback=False) capture loop. Pushes _Chunk objects to raw_deque.

    pa: an existing pyaudio.PyAudio instance to reuse instead of creating one.
    Required when this runs concurrently with another capture_thread (e.g. mic +
    loopback at once) — two independent PyAudio() instances opening WASAPI
    streams from two different threads at the same time reliably segfaults
    (reproduced directly, unrelated to this app's own code); one shared
    instance opening both streams does not.
    """
    owns_pa = pa is None
    p = pa if pa is not None else pyaudio.PyAudio()
    try:
        if device_id is not None:
            device_info = p.get_device_info_by_index(device_id)
        elif loopback:
            device_info = p.get_default_wasapi_loopback()
        else:
            device_info = p.get_default_input_device_info()

        rate = int(device_info["defaultSampleRate"])
        channels = device_info["maxInputChannels"]

        def callback(in_data, frame_count, time_info, status_flags):
            if shutdown_event.is_set():
                return (None, pyaudio.paComplete)
            samples = np.frombuffer(in_data, dtype=np.float32)
            if channels > 1:
                samples = samples.reshape(-1, channels).mean(axis=1)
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

        while not shutdown_event.is_set():
            if stream.is_active():
                shutdown_event.wait(0.1)
            else:
                logger.error("WASAPI stream stopped unexpectedly (device disconnected?)")
                # A mic hiccup shouldn't kill system-audio transcription, so
                # only the loopback capture treats this as fatal.
                if fatal_on_stream_stop:
                    shutdown_event.set()
                break

        stream.stop_stream()
        stream.close()
    except Exception as e:
        logger.error("Capture failed: %s", e)
        raise
    finally:
        if owns_pa:
            p.terminate()
