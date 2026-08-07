"""Pipeline orchestration — wire capture, buffer, and inference threads."""
import logging
import queue
import threading

import numpy as np
import pyaudiowpatch as pyaudio

from engine.audio.buffer import _BufferManager, _Chunk, _has_speech, _strip_prefix
from engine.audio.capture import capture_thread
from engine.transcription.providers.parakeet import load_model, transcribe
from engine.events import bus, event_types

logger = logging.getLogger(__name__)


def _publish_transcript_event(type_, text, start, end, level=0.0):
    """Publish a transcript event on the bus. level is normalized RMS (0.0–1.0)."""
    bus.publish(
        event_types.PARTIAL_TRANSCRIPT if type_ == "partial" else event_types.FINAL_TRANSCRIPT,
        {
            "text": text,
            "start": round(start, 2),
            "end": round(end, 2),
            "level": round(float(level), 3),
        },
    )


def _mix_loop(sys_deque, mic_deque, raw_deque, shutdown_event):
    """Drain sys_deque + mic_deque, sum them sample-for-sample, push one _Chunk to raw_deque.

    Naively pushing both deques into raw_deque would interleave chunks in
    race order rather than truly mix waveforms, so this sums the raw samples
    instead (zero-padding the shorter side to match length).
    """
    while not shutdown_event.is_set():
        sys_chunks = []
        while True:
            try:
                sys_chunks.append(sys_deque.popleft())
            except IndexError:
                break
        mic_chunks = []
        while True:
            try:
                mic_chunks.append(mic_deque.popleft())
            except IndexError:
                break

        if not sys_chunks and not mic_chunks:
            shutdown_event.wait(0.03)
            continue

        sys_samples = (
            np.concatenate([c.samples for c in sys_chunks])
            if sys_chunks else np.zeros(0, dtype=np.float32)
        )
        mic_samples = (
            np.concatenate([c.samples for c in mic_chunks])
            if mic_chunks else np.zeros(0, dtype=np.float32)
        )
        timestamp = sys_chunks[0].timestamp if sys_chunks else mic_chunks[0].timestamp

        n = max(len(sys_samples), len(mic_samples))
        if len(sys_samples) < n:
            sys_samples = np.pad(sys_samples, (0, n - len(sys_samples)))
        if len(mic_samples) < n:
            mic_samples = np.pad(mic_samples, (0, n - len(mic_samples)))

        mixed = np.clip(sys_samples + mic_samples, -1.0, 1.0).astype(np.float32)
        raw_deque.append(_Chunk(mixed, timestamp))
        shutdown_event.wait(0.03)


def run_pipeline(args, shutdown_event=None, model=None):
    """Start capture → buffer → inference pipeline.

    Pass an already-loaded `model` (e.g. from EngineAPI.start_transcription's
    own validation load) to avoid a redundant ~4s reload — previously this
    function always reloaded regardless of what the caller had already
    loaded, despite a docstring here claiming the load was reused.
    """
    if shutdown_event is None:
        shutdown_event = threading.Event()
    from collections import deque

    from engine.settings.config import DEFAULT_VAD_ENERGY_THRESHOLD, get_settings
    # Resolved once per recording, not per VAD check (buffer_loop calls
    # _has_speech() many times a second) -- same rationale as
    # dictation_paste_mode being cached once per dictation session rather
    # than re-read from settings.json on every segment.
    vad_threshold = get_settings().get("vad_energy_threshold", DEFAULT_VAD_ENERGY_THRESHOLD)
    raw_deque = deque(maxlen=200)
    buffer_queue = queue.Queue(maxsize=2)

    if model is None:
        model = load_model(getattr(args, "model_dir", None))
    buffer_mgr = _BufferManager(args.buffer_duration, args.overlap_duration)
    time_base = None

    mic_enabled = getattr(args, "mic", False)
    # Dictate passes loopback=False explicitly (see EngineAPI.start_dictation)
    # so it never opens a system-audio stream at all -- the mixer path below
    # only exists for Transcribe's opt-in "also capture my mic" case, and
    # must not run just because a mic is involved.
    loopback_enabled = getattr(args, "loopback", True)
    mic_device_id = getattr(args, "mic_device", None)
    extra_threads: list[threading.Thread] = []
    shared_pa = None

    # Resolve the loopback device: explicit --device wins, otherwise
    # auto-detect. Skipped entirely for pure Dictate (loopback_enabled=False)
    # -- querying/auto-detecting a *system-audio* device for a session that
    # will never open one is both wasted WASAPI enumeration and a real risk
    # of resolving the wrong thing (a loopback device index has no relation
    # to an input/mic device index).
    device_id = None
    device_name = ""
    if loopback_enabled:
        from engine.audio.capture import detect_active_loopback, list_loopback_devices
        device_id = getattr(args, "device", None)
        if device_id is None:
            device_id = detect_active_loopback()
            if device_id is not None:
                logger.info("Auto-selected device: %s", device_id)
        if device_id is not None:
            try:
                for d in list_loopback_devices():
                    if d["index"] == device_id:
                        device_name = d["name"]
                        break
            except Exception:
                logger.debug("Could not resolve device name for index %s", device_id, exc_info=True)
        if device_name:
            try:
                args.device_name = device_name
            except Exception:
                logger.debug("Could not set device_name on args", exc_info=True)

    if mic_enabled and loopback_enabled:
        sys_deque = deque(maxlen=200)
        mic_deque = deque(maxlen=200)
        # Loopback + mic capture_thread each opening their own PyAudio()
        # concurrently from two threads segfaults (reproduced directly,
        # unrelated to app logic — WASAPI/PortAudio isn't safe to
        # initialize from two threads at once). One shared instance is.
        shared_pa = pyaudio.PyAudio()

        def _capture_wrapper():
            try:
                capture_thread(sys_deque, device_id, shutdown_event, pa=shared_pa)
            except Exception:
                logger.exception("ERROR_CAPTURE session_id=%s", getattr(args, "session_id", None))
                shutdown_event.set()

        def _mic_wrapper():
            try:
                capture_thread(
                    mic_deque, mic_device_id, shutdown_event,
                    loopback=False, fatal_on_stream_stop=False, pa=shared_pa,
                )
            except Exception:
                # Not fatal_on_stream_stop: a mic hiccup shouldn't kill
                # system-audio transcription, so this doesn't set
                # shutdown_event -- but it must still be visible, not silent.
                logger.exception("ERROR_MIC_CAPTURE session_id=%s", getattr(args, "session_id", None))

        def _mixer_wrapper():
            try:
                _mix_loop(sys_deque, mic_deque, raw_deque, shutdown_event)
            except Exception:
                logger.exception("ERROR_MIXER session_id=%s", getattr(args, "session_id", None))
                shutdown_event.set()

        extra_threads = [
            threading.Thread(target=_mic_wrapper, daemon=True),
            threading.Thread(target=_mixer_wrapper, daemon=True),
        ]
    elif mic_enabled:
        # Dictate: mic only, no loopback stream, no mixer -- that whole code
        # path above doesn't run for this mode at all.
        def _capture_wrapper():
            try:
                capture_thread(raw_deque, mic_device_id, shutdown_event, loopback=False)
            except Exception:
                logger.exception("ERROR_CAPTURE session_id=%s", getattr(args, "session_id", None))
                shutdown_event.set()
    else:
        # Thread: capture (system audio only -- Transcribe's default)
        def _capture_wrapper():
            try:
                capture_thread(raw_deque, device_id, shutdown_event)
            except Exception:
                logger.exception("ERROR_CAPTURE session_id=%s", getattr(args, "session_id", None))
                shutdown_event.set()

    # Thread: buffer + VAD
    def buffer_loop():
        try:
            while not shutdown_event.is_set():
                try:
                    chunk = raw_deque.popleft()
                except IndexError:
                    shutdown_event.wait(0.01)
                    continue

                window = buffer_mgr.add(chunk.samples, chunk.timestamp)
                if window is not None and _has_speech(window.samples, threshold=vad_threshold):
                    try:
                        buffer_queue.put(window, timeout=1.0)
                    except queue.Full:
                        logger.warning("Inference queue full — skipping one window")
        except Exception:
            logger.exception("ERROR_BUFFER session_id=%s", getattr(args, "session_id", None))
            shutdown_event.set()

    # Thread: inference
    def inference_loop():
        nonlocal time_base
        try:
            while not shutdown_event.is_set():
                try:
                    window = buffer_queue.get(timeout=0.5)
                except queue.Empty:
                    continue

                try:
                    text = transcribe(model, window.samples)
                    if not text or not text.strip():
                        buffer_mgr.last_text = ""
                        continue

                    clean = text.strip()
                    deduped = _strip_prefix(buffer_mgr.last_text, clean)
                    buffer_mgr.last_text = clean

                    if time_base is None:
                        time_base = window.start_time

                    rms = float(np.sqrt(np.mean(window.samples**2)))
                    level = min(1.0, rms * 50)

                    _publish_transcript_event(
                        "partial", clean,
                        window.start_time - time_base,
                        window.end_time - time_base,
                        level=level,
                    )
                    if deduped.strip():
                        _publish_transcript_event(
                            "final", deduped,
                            window.start_time - time_base,
                            window.end_time - time_base,
                            level=level,
                        )

                except Exception:
                    # Deliberately not fatal -- one bad window shouldn't end
                    # the recording, but it must be visible, not silent.
                    logger.exception("ERROR_INFERENCE_WINDOW session_id=%s", getattr(args, "session_id", None))
        except Exception:
            logger.exception("ERROR_INFERENCE_THREAD session_id=%s", getattr(args, "session_id", None))
            shutdown_event.set()

    cap_thread = threading.Thread(target=_capture_wrapper, daemon=True)
    buf_thread = threading.Thread(target=buffer_loop, daemon=True)
    inf_thread = threading.Thread(target=inference_loop, daemon=True)

    cap_thread.start()
    for t in extra_threads:
        t.start()
    buf_thread.start()
    inf_thread.start()

    bus.publish(event_types.AUDIO_STARTED, {"session_id": getattr(args, "session_id", None)})

    try:
        while not shutdown_event.is_set():
            shutdown_event.wait(0.5)
    except KeyboardInterrupt:
        shutdown_event.set()

    # Flush remaining inference
    try:
        while True:
            window = buffer_queue.get_nowait()
            text = transcribe(model, window.samples)
            if text and text.strip():
                deduped = _strip_prefix(buffer_mgr.last_text, text.strip())
                buffer_mgr.last_text = text.strip()
                if time_base is None:
                    time_base = window.start_time
                rms = float(np.sqrt(np.mean(window.samples**2)))
                level = min(1.0, rms * 50)
                if deduped.strip():
                    _publish_transcript_event(
                        "final", deduped,
                        window.start_time - time_base,
                        window.end_time - time_base,
                        level=level,
                    )
    except queue.Empty:
        pass

    session_id = getattr(args, "session_id", None)
    logger.info("CAPTURE_STOPPED session_id=%s", session_id)
    cap_thread.join(timeout=2.0)
    for t in extra_threads:
        t.join(timeout=2.0)
    if shared_pa is not None:
        shared_pa.terminate()
    buf_thread.join(timeout=2.0)
    inf_thread.join(timeout=5.0)
    # Session bookkeeping (end_session, unsubscribing handlers, the
    # RECORDING_STOPPED event) lives entirely in EngineAPI._finalize now --
    # that is the one place a session's lifecycle is owned, whether this
    # thread ends via an explicit stop or on its own after an error.
    logger.info("WORKERS_JOINED session_id=%s", session_id)
