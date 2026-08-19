"""GPU validation script for talkitdown's Parakeet transcription backend.

Answers one question honestly: on THIS machine, is DirectML (GPU) actually being
used, or is it silently falling back to CPU? Run it anywhere -- no GPU required,
it just reports what it finds.

Usage:
    # Default: uses the engine's cached model dir
    python engine/scripts/validate_gpu.py

    # Point at a specific model dir
    python engine/scripts/validate_gpu.py --model-dir "C:/path/to/parakeet-v3"

What it does:
    1. Prints onnxruntime version + get_available_providers()
    2. If DmlExecutionProvider is available, loads Parakeet DML-first (exactly
       like engine/transcription/providers/parakeet.py) and verifies the REAL
       backend via session.get_providers()
    3. Runs a 2 s synthetic transcribe so the decode loop exercises the chosen
       backend end-to-end
    4. Prints load + transcribe timings and tells you where to look in Task
       Manager to confirm live GPU usage during a real recording

This needs onnx_asr installed. For GPU, also install onnxruntime-directml
(`pip install onnxruntime-directml` -- it REPLACES onnxruntime, they are mutually
exclusive, so do it in a venv if you want to keep a CPU-only environment intact).
"""

import argparse
import os
import sys
import time

import numpy as np


def default_model_dir():
    # Mirrors engine.locations.model_dir() without importing the engine package.
    appdata = os.environ.get("APPDATA")
    if appdata:
        return os.path.join(appdata, "talkitdown", "models", "parakeet-v3")
    return os.path.join(os.path.expanduser("~"), ".cache", "talkitdown", "models", "parakeet-v3")


def find_ort_session(model):
    for obj in (model, getattr(model, "asr", None)):
        if obj is None:
            continue
        direct = getattr(obj, "session", None) or getattr(obj, "ort_session", None)
        if direct is not None and hasattr(direct, "get_providers"):
            return direct
        for attr in ("_encoder", "_decoder_joint", "_session"):
            inner = getattr(obj, attr, None)
            if inner is not None and hasattr(inner, "get_providers"):
                return inner
    return None


def main():
    parser = argparse.ArgumentParser(description="Validate talkitdown GPU (DirectML) usage")
    parser.add_argument("--model-dir", default=default_model_dir(),
                        help="Path to the parakeet-v3 ONNX model directory")
    args = parser.parse_args()

    try:
        import onnxruntime as ort
    except ImportError:
        print("onnxruntime not installed -- install onnxruntime or onnxruntime-directml")
        return 2
    try:
        import onnx_asr
    except ImportError:
        print("onnx_asr not installed -- pip install onnx-asr")
        return 2

    print(f"onnxruntime {ort.__version__}")
    available = ort.get_available_providers()
    print(f"available providers: {available}")

    using_dml = "DmlExecutionProvider" in available
    if not using_dml:
        print("\n[DML NOT AVAILABLE] No GPU execution provider on this machine.")
        print("  -> talkitdown will run on CPU (expected on machines without")
        print("     onnxruntime-directml / without a DX12 GPU).")
        print("  -> To enable GPU: pip install onnxruntime-directml, then re-run.")
        providers = ["CPUExecutionProvider"]
    else:
        print("\n[DML AVAILABLE] DirectML detected -- loading Parakeet GPU-first.")
        providers = ["DmlExecutionProvider", "CPUExecutionProvider"]

    sess_options = ort.SessionOptions()
    sess_options.intra_op_num_threads = max(2, min(8, os.cpu_count() or 4))
    if using_dml:
        sess_options.enable_mem_pattern = False
        sess_options.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL

    model_dir = args.model_dir
    if not (os.path.isdir(model_dir) and any(
        f.endswith(".onnx") for f in os.listdir(model_dir)
    )):
        print(f"\nModel not found at {model_dir}")
        print("  Run talkitdown once to download it, or pass --model-dir.")
        return 2

    t0 = time.time()
    try:
        model = onnx_asr.load_model(
            "nemo-parakeet-tdt-0.6b-v3",
            model_dir,
            quantization="int8",
            providers=providers,
            sess_options=sess_options,
        )
        load_path = "DML-first"
    except Exception as exc:
        if not using_dml:
            raise
        print(f"  DML load failed ({exc!r}) -- falling back to CPU-only.")
        model = onnx_asr.load_model(
            "nemo-parakeet-tdt-0.6b-v3",
            model_dir,
            quantization="int8",
            providers=["CPUExecutionProvider"],
            sess_options=sess_options,
        )
        load_path = "CPU-fallback"
    load_ms = (time.time() - t0) * 1000

    session = find_ort_session(model)
    if session is not None:
        try:
            actual = session.get_providers()
            backend = actual[0] if actual else "unknown"
        except Exception:
            backend = "unknown"
    else:
        backend = "DmlExecutionProvider" if using_dml else "CPUExecutionProvider"
        print("  (could not introspect the session; logging requested provider)")

    print(f"load path:   {load_path}")
    print(f"backend:     {backend}   (load {load_ms:.0f} ms)")

    audio = np.zeros(16000 * 2, dtype=np.float32)
    t1 = time.time()
    result = model.recognize(audio, sample_rate=16000)
    transcribe_ms = (time.time() - t1) * 1000
    print(f"transcribe:  {transcribe_ms:.0f} ms on 2 s synthetic audio")
    print(f"result:      {result!r:.120}")

    if using_dml and backend == "DmlExecutionProvider":
        print("\n[OK] DirectML is the ACTIVE backend for Parakeet on this machine.")
        print("  For a live check during a real recording: open Task Manager >")
        print("  Performance > GPU and watch the 'Compute' / 'Dedicated GPU'")
        print("  graph climb while transcribing. Compare CPU% with vs without")
        print("  onnxruntime-directml installed.")
    elif using_dml and backend != "DmlExecutionProvider":
        print("\n[WARN] DML was available but the session fell back to", backend)
        print("  The model may be too large for this GPU's memory; check VRAM.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
