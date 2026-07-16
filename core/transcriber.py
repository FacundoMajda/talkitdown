"""Parakeet ONNX INT8 inference wrapper."""
import sys
from pathlib import Path

import onnx_asr

# Default local model directory (project root / models / parakeet-v3)
HERE = Path(__file__).resolve().parent
DEFAULT_MODEL_DIR = str(HERE.parent / "models" / "parakeet-v3")


def load_model(model_dir=None, quantization="int8"):
    """Load Parakeet-TDT-0.6b-v3 ONNX model.

    Uses a local ``model_dir``.  On first run onnx-asr downloads the model
    from HuggingFace into that directory automatically — subsequent runs
    load instantly from disk (~670 MB total).

    Parameters
    ----------
    model_dir : str, optional
        Path to local model directory.  Defaults to ``models/parakeet-v3/``
        inside the project root.  If the directory doesn't exist, onnx-asr
        will create it and download the model there.
    quantization : str
        Quantization level (default ``"int8"``).
    """
    try:
        model_dir = model_dir or DEFAULT_MODEL_DIR
        print(
            f"[INFO] Loading model (local dir: {model_dir}) …",
            file=sys.stderr,
        )
        model = onnx_asr.load_model(
            "nemo-parakeet-tdt-0.6b-v3",
            model_dir,
            quantization=quantization,
            providers=["CPUExecutionProvider"],
        )
        print("[INFO] Model loaded successfully.", file=sys.stderr)
        return model
    except Exception as exc:
        print(f"[ERROR] Failed to load model: {exc}", file=sys.stderr)
        sys.exit(1)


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
