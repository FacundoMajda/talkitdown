"""Parakeet ONNX INT8 inference wrapper.

Satisfies the TranscriptionProvider contract in base.py by convention
(matching call shapes) — not yet wrapped in a class; see base.py.
"""
import sys
from pathlib import Path

import onnx_asr

from engine.locations import model_dir

DEFAULT_MODEL_DIR = model_dir()
HF_REPO_ID = "istupakov/parakeet-tdt-0.6b-v3-onnx"


def _ensure_downloaded(model_dir: str) -> None:
    """Download model from HuggingFace if not already cached."""
    target = Path(model_dir)
    if target.exists() and any(target.glob("*.onnx")):
        return
    target.mkdir(parents=True, exist_ok=True)

    from huggingface_hub import snapshot_download

    print(
        f"[INFO] Downloading {HF_REPO_ID} → {model_dir} (~670 MB, first run only)",
        file=sys.stderr,
    )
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


def load_model(model_dir=None, quantization="int8"):
    """Load Parakeet-TDT-0.6b-v3 ONNX model from local cache.

    First run downloads ~670 MB from HuggingFace to %APPDATA%/talkitdown.
    """
    resolved = model_dir or DEFAULT_MODEL_DIR
    print(f"[INFO] Loading model (local dir: {resolved}) …", file=sys.stderr)

    try:
        _ensure_downloaded(resolved)
    except Exception as exc:
        msg = f"Failed to download model: {exc}"
        print(f"[ERROR] {msg}", file=sys.stderr)
        raise RuntimeError(msg) from exc

    try:
        model = onnx_asr.load_model(
            "nemo-parakeet-tdt-0.6b-v3",
            resolved,
            quantization=quantization,
            providers=["CPUExecutionProvider"],
        )
        print("[INFO] Model loaded successfully.", file=sys.stderr)
        return model
    except Exception as exc:
        msg = f"Failed to load model: {exc}"
        print(f"[ERROR] {msg}", file=sys.stderr)
        raise RuntimeError(msg) from exc


def transcribe(model, samples, sample_rate=16000):
    """Run inference on float32 mono 16 kHz audio."""
    return model.recognize(samples, sample_rate=sample_rate)
