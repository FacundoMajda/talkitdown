"""Parakeet ONNX INT8 inference wrapper.

Satisfies the TranscriptionProvider contract in base.py by convention
(matching call shapes) — not yet wrapped in a class; see base.py.
"""
import logging
import os
import threading
from pathlib import Path

import onnx_asr

from engine.audio.buffer import TARGET_SR
from engine.locations import model_dir

logger = logging.getLogger(__name__)

DEFAULT_MODEL_DIR = model_dir()
HF_REPO_ID = "istupakov/parakeet-tdt-0.6b-v3-onnx"

# Reused across every start_transcription() call for the life of the process
# -- NOT just a speed optimization. onnx_asr.load_model() creates a real
# ONNX Runtime InferenceSession, and repeatedly creating/destroying one is a
# documented ONNX Runtime crash class on Windows (a stop immediately
# followed by another start tears down and rebuilds the session within
# milliseconds, and one reliably landed as an access-violation crash --
# reproduced directly, matches microsoft/onnxruntime#24529). Caching means
# the same session just gets reused; there's nothing left to race.
_model_cache: dict[tuple[str, str], object] = {}
# Guards the check-then-load-then-populate sequence below -- without this,
# the background prewarm thread (engine/main.py) and a real
# start_transcription() landing at the same moment could both see an empty
# cache and both call onnx_asr.load_model() concurrently, which is exactly
# the concurrent-session-creation crash this cache was added to eliminate.
_load_lock = threading.Lock()


def _ensure_downloaded(model_dir: str) -> None:
    """Download model from HuggingFace if not already cached.

    Publishes ModelDownloading/ModelDownloaded around the blocking transfer
    so the UI shows a "preparing your local speech engine" state instead of
    a frozen "Starting..." for however long the ~670MB first-run download
    takes. No byte-level progress -- huggingface_hub's own tqdm bars go to
    this process's stderr (visible in engine.log), not over the event bus;
    wiring a percentage into the bus would mean vendoring into
    snapshot_download's internals, out of scope for what this needed to fix
    (a frozen-looking UI), not a shortcut taken out of laziness.
    """
    target = Path(model_dir)
    if target.exists() and any(target.glob("*.onnx")):
        return
    target.mkdir(parents=True, exist_ok=True)

    from huggingface_hub import snapshot_download

    from engine.events import bus, event_types

    logger.info("Downloading %s -> %s (~670 MB, first run only)", HF_REPO_ID, model_dir)
    bus.publish(event_types.MODEL_DOWNLOADING, {"repo_id": HF_REPO_ID})
    try:
        snapshot_download(
            repo_id=HF_REPO_ID,
            local_dir=model_dir,
            allow_patterns=[
                "*.onnx",
                "*.onnx_data",
                "config.json",
                "tokenizer.json",
                "tokenizer_config.json",
                "*.txt",
                "*.yaml",
            ],
        )
    finally:
        bus.publish(event_types.MODEL_DOWNLOADED, {"repo_id": HF_REPO_ID})


def load_model(model_dir=None, quantization="int8"):
    """Load Parakeet-TDT-0.6b-v3 ONNX model from local cache.

    First run downloads ~670 MB from HuggingFace to %APPDATA%/talkitdown.
    """
    resolved = model_dir or DEFAULT_MODEL_DIR
    cache_key = (resolved, quantization)
    cached = _model_cache.get(cache_key)
    if cached is not None:
        return cached

    with _load_lock:
        # Re-check: another thread may have finished loading while this one
        # was waiting for the lock.
        cached = _model_cache.get(cache_key)
        if cached is not None:
            return cached

        logger.info("Loading model (local dir: %s)", resolved)

        try:
            _ensure_downloaded(resolved)
        except Exception as exc:
            msg = f"Failed to download model: {exc}"
            logger.error(msg)
            raise RuntimeError(msg) from exc

        try:
            import onnxruntime

            # Left uncapped, ONNX Runtime grabs close to every logical core
            # for its intra-op thread pool -- on a many-core machine that
            # competes with Electron's own UI/compositor threads for the few
            # seconds around launch, right when the window is opening and
            # animating. Measured: capping this barely changes load time
            # (model loading is I/O/graph-optimization bound, not thread-
            # parallel bound) but leaves real headroom for the UI thread, so
            # this is a one-sided win, not a latency-for-smoothness trade.
            sess_options = onnxruntime.SessionOptions()
            sess_options.intra_op_num_threads = max(2, min(8, os.cpu_count() or 4))

            model = onnx_asr.load_model(
                "nemo-parakeet-tdt-0.6b-v3",
                resolved,
                quantization=quantization,
                providers=["CPUExecutionProvider"],
                sess_options=sess_options,
            )
            logger.info("Model loaded successfully.")
            _model_cache[cache_key] = model
            return model
        except Exception as exc:
            msg = f"Failed to load model: {exc}"
            logger.error(msg)
            raise RuntimeError(msg) from exc


def transcribe(model, samples, sample_rate=TARGET_SR):
    """Run inference on float32 mono 16 kHz audio."""
    return model.recognize(samples, sample_rate=sample_rate)
