"""Pipeline orchestration — wire capture, buffer, and inference threads."""
import json
import queue
import sys
import threading

import numpy as np

from core.audio_buffer import _BufferManager, _has_speech, _strip_prefix
from core.audio_capture import capture_thread
from core.transcriber import load_model, transcribe


def emit_jsonl(type_, text, start, end, level=0.0):
    """Write a single JSONL record to stdout.

    ``level`` carries the normalized RMS amplitude for the inference window
    (0.0–1.0). It is consumed by the TUI's audio level meter.
    """
    record = {
        "type": type_,
        "text": text,
        "start": round(start, 2),
        "end": round(end, 2),
        "level": round(float(level), 3),
    }
    print(json.dumps(record), flush=True)


def run_pipeline(args, shutdown_event=None):
    """Start the capture → buffer → inference pipeline.

    The model is loaded by the caller (``pipeline_runner.start``); we just
    re-use the cached instance via the module-level ``onnx_asr`` session.
    Loading it again here caused a redundant ~4s stall on every Space press.
    """
    if shutdown_event is None:
        shutdown_event = threading.Event()
    from collections import deque
    raw_deque = deque(maxlen=200)
    buffer_queue = queue.Queue(maxsize=2)

    # Reload model in this thread — onnx_asr caches by directory so this
    # only validates the directory, not the heavy weights.
    model = load_model(getattr(args, "model_dir", None))
    buffer_mgr = _BufferManager(args.buffer_duration, args.overlap_duration)
    time_base = None

    # Resolve device: explicit --device wins; otherwise auto-detect which
    # loopback is currently playing audio (USB speakers, Bluetooth, etc.).
    from core.audio_capture import detect_active_loopback, list_loopback_devices
    device_id = getattr(args, "device", None)
    device_name = ""
    if device_id is None:
        device_id = detect_active_loopback()
        if device_id is not None:
            print(f"[INFO] Auto-selected device: {device_id}", file=sys.stderr)
    # Resolve human-readable device name (used by the TUI header)
    if device_id is not None:
        try:
            for d in list_loopback_devices():
                if d["index"] == device_id:
                    device_name = d["name"]
                    break
        except Exception:  # pylint: disable=broad-except
            pass
    if device_name:
        # Stash on args so the pipeline runner / TUI can read it
        try:
            args.device_name = device_name
        except Exception:  # args might be a frozen Namespace
            pass

    # Thread: capture
    def _capture_wrapper():
        try:
            capture_thread(raw_deque, device_id, shutdown_event)
        except Exception as exc:
            print(f"[ERROR] Capture thread failed: {exc}", file=sys.stderr)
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
                if window is not None and _has_speech(window.samples):
                    try:
                        buffer_queue.put(window, timeout=1.0)
                    except queue.Full:
                        print(
                            "[WARN] Inference queue full — skipping one window",
                            file=sys.stderr,
                        )
        except Exception as exc:
            print(f"[ERROR] Buffer thread failed: {exc}", file=sys.stderr)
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

                    # `partial` shows the FULL window text (what's being read);
                    # `final` carries ONLY the new tail (deduped overlap removed).
                    # Emitting both with `deduped` duplicated the line on screen.
                    emit_jsonl(
                        "partial", clean,
                        window.start_time - time_base,
                        window.end_time - time_base,
                        level=level,
                    )
                    if deduped.strip():
                        emit_jsonl(
                            "final", deduped,
                            window.start_time - time_base,
                            window.end_time - time_base,
                            level=level,
                        )

                except Exception as exc:
                    print(f"[ERROR] Inference failed: {exc}", file=sys.stderr)
        except Exception as exc:
            print(f"[ERROR] Inference thread failed: {exc}", file=sys.stderr)
            shutdown_event.set()

    # Start threads
    cap_thread = threading.Thread(target=_capture_wrapper, daemon=True)
    buf_thread = threading.Thread(target=buffer_loop, daemon=True)
    inf_thread = threading.Thread(target=inference_loop, daemon=True)

    cap_thread.start()
    buf_thread.start()
    inf_thread.start()

    # Wait for shutdown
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
                    emit_jsonl(
                        "final", deduped,
                        window.start_time - time_base,
                        window.end_time - time_base,
                        level=level,
                    )
    except queue.Empty:
        pass

    # Join threads
    cap_thread.join(timeout=2.0)
    buf_thread.join(timeout=2.0)
    inf_thread.join(timeout=5.0)


