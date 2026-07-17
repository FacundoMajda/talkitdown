"""Parakeet ONNX INT8 inference wrapper."""
import sys
from pathlib import Path

import onnx_asr

from core.locations import model_dir

# Default local model directory — portable, under the user's app-data dir
# (so it works regardless of install location: venv, pipx, uv tool, binary).
DEFAULT_MODEL_DIR = model_dir()

# HuggingFace repo hosting the ONNX-exported INT8 weights. Sourced from
# ``onnx_asr``'s own resolver; pinned here so we can drive the download
# ourselves (the library's auto-download path is unreliable on first run).
HF_REPO_ID = "istupakov/parakeet-tdt-0.6b-v3-onnx"


def _ensure_downloaded(model_dir: str) -> None:
    """Force-download the ONNX model from HuggingFace into ``model_dir``.

    ``onnx_asr``'s built-in resolver silently skips the download path on
    some first runs, so we drive ``snapshot_download`` ourselves.  Idempotent:
    a non-empty directory is left alone.
    """
    target = Path(model_dir)
    # If we already have any .onnx file, the model is cached.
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
    """Load Parakeet-TDT-0.6b-v3 ONNX model.

    First run downloads ~670 MB from HuggingFace into a stable per-user
    cache (``%APPDATA%\\talkitdown\\models\\parakeet-v3``); subsequent runs
    load instantly from disk.

    Parameters
    ----------
    model_dir : str, optional
        Path to local model directory.  Defaults to the portable app-data
        path so it works regardless of install location.
    quantization : str
        Quantization level (default ``"int8"``).

    Raises
    ------
    RuntimeError
        If the model cannot be loaded.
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
    """Run inference on audio samples.

    Parameters
    ----------
    model : onnx_asr ONNXModel
        Loaded ASR model.
    samples : numpy.ndarray
        Float32 mono audio at 16 kHz.
    sample_rate : int
        Sample rate of the audio (must match model expectation).

    Returns
    -------
    str
        Transcribed text.
    """
    result = model.recognize(samples, sample_rate=sample_rate)
    return result
