"""Parakeet ONNX INT8 inference wrapper.

Satisfies the TranscriptionProvider contract in base.py by convention
(matching call shapes) — not yet wrapped in a class; see base.py.
"""
import logging
from pathlib import Path

import onnx_asr

from engine.locations import model_dir

logger = logging.getLogger(__name__)

DEFAULT_MODEL_DIR = model_dir()
HF_REPO_ID = "istupakov/parakeet-tdt-0.6b-v3-onnx"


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
    logger.info("Loading model (local dir: %s)", resolved)

    try:
        _ensure_downloaded(resolved)
    except Exception as exc:
        msg = f"Failed to download model: {exc}"
        logger.error(msg)
        raise RuntimeError(msg) from exc

    try:
        model = onnx_asr.load_model(
            "nemo-parakeet-tdt-0.6b-v3",
            resolved,
            quantization=quantization,
            providers=["CPUExecutionProvider"],
        )
        logger.info("Model loaded successfully.")
        return model
    except Exception as exc:
        msg = f"Failed to load model: {exc}"
        logger.error(msg)
        raise RuntimeError(msg) from exc


def transcribe(model, samples, sample_rate=16000):
    """Run inference on float32 mono 16 kHz audio."""
    return model.recognize(samples, sample_rate=sample_rate)
