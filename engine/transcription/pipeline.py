"""Pipeline orchestration — wire capture, buffer, and inference threads.

Two composable audio sources, "system" (WASAPI loopback) and "microphone",
not one mixed one. Dictate uses microphone only, Transcribe uses system
only by default, and Transcribe's mic opt-in runs both -- each source gets
its own independent capture -> buffer -> inference chain (sharing only the
loaded ASR model and the session's shutdown_event), so every transcript
segment keeps its source instead of being blended into one unattributable
waveform. See EngineAPI.start_transcription's mic/loopback docstring for
how a caller picks which sources are active.
"""
import logging
import queue
import threading
from collections import deque

import numpy as np
import pyaudiowpatch as pyaudio

from engine.audio.buffer import _BufferManager, _has_speech, _strip_prefix
from engine.audio.capture import capture_thread
from engine.transcription.number_normalizer import normalize_numbers
from engine.transcription.providers.parakeet import load_model, transcribe
from engine.events import bus, event_types

logger = logging.getLogger(__name__)


def _publish_transcript_event(type_, text, start, end, source, level=0.0):
    """Publish a transcript event on the bus. level is normalized RMS (0.0–1.0)."""
    bus.publish(
        event_types.PARTIAL_TRANSCRIPT if type_ == "partial" else event_types.FINAL_TRANSCRIPT,
        {
            "text": text,
            "start": round(start, 2),
            "end": round(end, 2),
            "level": round(float(level), 3),
            "source": source,
        },
    )


class _SourceChain:
    """One audio source's independent state: its own raw capture queue,
    inference queue, sliding-window buffer, and per-partial dedup/time-base
    tracking. Two of these run concurrently for Transcribe+Mic -- nothing
    here is shared between sources, which is the whole point."""

    def __init__(self, source: str, buffer_duration: float, overlap_duration: float):
        self.source = source
        self.raw_deque = deque(maxlen=200)
        self.buffer_queue = queue.Queue(maxsize=2)
        self.buffer_mgr = _BufferManager(buffer_duration, overlap_duration)
        self.time_base: float | None = None


def _infer_and_publish(chain: _SourceChain, window, model, session_id, language: str | None = None) -> None:
    """Run inference on one buffered window and publish partial/final
    events tagged with the chain's source. Never raises -- one bad window
    must not end the recording (see ERROR_INFERENCE_WINDOW below), whether
    it happens live or during the end-of-recording flush.

    The number normalizer only runs on the "final" text, not the partial --
    partials are an ephemeral live preview, never persisted or injected, so
    normalizing them would be pure wasted work (see
    engine/transcription/number_normalizer.py).
    """
    try:
        text = transcribe(model, window.samples, language=language)
        if not text or not text.strip():
            chain.buffer_mgr.last_text = ""
            return

        clean = text.strip()
        deduped = _strip_prefix(chain.buffer_mgr.last_text, clean)
        chain.buffer_mgr.last_text = clean

        if chain.time_base is None:
            chain.time_base = window.start_time

        rms = float(np.sqrt(np.mean(window.samples**2)))
        level = min(1.0, rms * 50)

        _publish_transcript_event(
            "partial", clean,
            window.start_time - chain.time_base, window.end_time - chain.time_base,
            chain.source, level=level,
        )
        if deduped.strip():
            _publish_transcript_event(
                "final", normalize_numbers(deduped, language=language or "es"),
                window.start_time - chain.time_base, window.end_time - chain.time_base,
                chain.source, level=level,
            )
    except Exception:
        logger.exception("ERROR_INFERENCE_WINDOW source=%s session_id=%s", chain.source, session_id)


def run_pipeline(args, shutdown_event=None, model=None):
    """Start one capture -> buffer -> inference chain per active audio
    source (system and/or microphone), tagging every transcript event with
    its source.

    Pass an already-loaded `model` (e.g. from EngineAPI.start_transcription's
    own validation load) to avoid a redundant ~4s reload — previously this
    function always reloaded regardless of what the caller had already
    loaded, despite a docstring here claiming the load was reused.
    """
    if shutdown_event is None:
        shutdown_event = threading.Event()

    from engine.settings.config import (
        DEFAULT_LANGUAGE,
        DEFAULT_VAD_ENERGY_THRESHOLD,
        get_settings,
        resolve_effective_language,
    )
    # Resolved once per recording, not per VAD check (each chain's buffer
    # loop calls _has_speech() many times a second) -- same rationale as
    # dictation_paste_mode being cached once per dictation session rather
    # than re-read from settings.json on every segment. Same for `language`:
    # a mid-session change in Settings takes effect on the NEXT recording,
    # not this one -- no engine restart needed either way (see
    # engine/settings/config.py's language setting docstring).
    settings = get_settings()
    vad_threshold = settings.get("vad_energy_threshold", DEFAULT_VAD_ENERGY_THRESHOLD)
    language = resolve_effective_language(settings.get("language", DEFAULT_LANGUAGE))

    if model is None:
        model = load_model(getattr(args, "model_dir", None))

    mic_enabled = getattr(args, "mic", False)
    # Dictate passes loopback=False explicitly (see EngineAPI.start_dictation)
    # so it never opens a system-audio stream at all.
    loopback_enabled = getattr(args, "loopback", True)
    mic_device_id = getattr(args, "mic_device", None)
    session_id = getattr(args, "session_id", None)

    # Resolve the loopback device: explicit --device wins, otherwise
    # auto-detect. Skipped entirely for pure Dictate (loopback_enabled=False)
    # -- querying/auto-detecting a *system-audio* device for a session that
    # will never open one is both wasted WASAPI enumeration and a real risk
    # of resolving the wrong thing (a loopback device index has no relation
    # to an input/mic device index).
    device_id = None
    if loopback_enabled:
        from engine.audio.capture import detect_active_loopback, list_loopback_devices
        device_id = getattr(args, "device", None)
        if device_id is None:
            device_id = detect_active_loopback()
            if device_id is not None:
                logger.info("Auto-selected device: %s", device_id)
        if device_id is not None:
            device_name = ""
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

    chains: list[_SourceChain] = []
    if loopback_enabled:
        chains.append(_SourceChain("system", args.buffer_duration, args.overlap_duration))
    if mic_enabled:
        chains.append(_SourceChain("microphone", args.buffer_duration, args.overlap_duration))

    # Loopback + mic capture_thread each opening their own PyAudio()
    # concurrently from two threads segfaults (reproduced directly,
    # unrelated to app logic — WASAPI/PortAudio isn't safe to
    # initialize from two threads at once). One shared instance is, so
    # this is only needed once both sources are actually active.
    shared_pa = pyaudio.PyAudio() if len(chains) > 1 else None

    # A mic hiccup during Transcribe+Mic shouldn't kill the system-audio
    # side; a source running alone (pure Dictate, or pure Transcribe) has
    # nothing to fall back to, so its own failure is fatal. Applies to
    # every stage of a chain (capture, buffer, inference), not just capture --
    # an uncaught exception in any of them must not take down a healthy
    # sibling chain.
    def _is_fatal(chain: _SourceChain) -> bool:
        return not (chain.source == "microphone" and len(chains) > 1)

    def _make_capture_thread(chain: _SourceChain) -> threading.Thread:
        is_mic = chain.source == "microphone"
        dev = mic_device_id if is_mic else device_id
        fatal = _is_fatal(chain)

        def _run():
            try:
                capture_thread(
                    chain.raw_deque, dev, shutdown_event,
                    loopback=not is_mic, fatal_on_stream_stop=fatal, pa=shared_pa,
                )
            except Exception:
                logger.exception("ERROR_CAPTURE source=%s session_id=%s", chain.source, session_id)
                if fatal:
                    shutdown_event.set()

        return threading.Thread(target=_run, daemon=True)

    def _make_buffer_thread(chain: _SourceChain) -> threading.Thread:
        fatal = _is_fatal(chain)

        def _run():
            try:
                while not shutdown_event.is_set():
                    try:
                        chunk = chain.raw_deque.popleft()
                    except IndexError:
                        shutdown_event.wait(0.01)
                        continue

                    window = chain.buffer_mgr.add(chunk.samples, chunk.timestamp)
                    if window is not None and _has_speech(window.samples, threshold=vad_threshold):
                        try:
                            chain.buffer_queue.put(window, timeout=1.0)
                        except queue.Full:
                            logger.warning("Inference queue full — skipping one window (source=%s)", chain.source)
            except Exception:
                logger.exception("ERROR_BUFFER source=%s session_id=%s", chain.source, session_id)
                if fatal:
                    shutdown_event.set()

        return threading.Thread(target=_run, daemon=True)

    def _make_inference_thread(chain: _SourceChain) -> threading.Thread:
        fatal = _is_fatal(chain)

        def _run():
            try:
                while not shutdown_event.is_set():
                    try:
                        window = chain.buffer_queue.get(timeout=0.5)
                    except queue.Empty:
                        continue
                    _infer_and_publish(chain, window, model, session_id, language)
            except Exception:
                logger.exception("ERROR_INFERENCE_THREAD source=%s session_id=%s", chain.source, session_id)
                if fatal:
                    shutdown_event.set()

        return threading.Thread(target=_run, daemon=True)

    threads: list[threading.Thread] = []
    for chain in chains:
        threads.append(_make_capture_thread(chain))
        threads.append(_make_buffer_thread(chain))
        threads.append(_make_inference_thread(chain))

    for t in threads:
        t.start()

    bus.publish(event_types.AUDIO_STARTED, {"session_id": session_id})

    try:
        while not shutdown_event.is_set():
            shutdown_event.wait(0.5)
    except KeyboardInterrupt:
        shutdown_event.set()

    # Flush remaining inference, per source.
    for chain in chains:
        try:
            while True:
                window = chain.buffer_queue.get_nowait()
                _infer_and_publish(chain, window, model, session_id, language)
        except queue.Empty:
            pass

    logger.info("CAPTURE_STOPPED session_id=%s", session_id)
    for t in threads:
        t.join(timeout=5.0)
    if shared_pa is not None:
        shared_pa.terminate()
    # Session bookkeeping (end_session, unsubscribing handlers, the
    # RECORDING_STOPPED event) lives entirely in EngineAPI._finalize now --
    # that is the one place a session's lifecycle is owned, whether this
    # thread ends via an explicit stop or on its own after an error.
    logger.info("WORKERS_JOINED session_id=%s", session_id)
