"""Benchmark talkitdown's Parakeet transcription backend on the ACTIVE runtime.

Measures model-load time and average transcribe latency on synthetic audio.
Run it twice to compare CPU vs GPU:

    # CPU (base onnxruntime)
    python engine/scripts/benchmark_gpu.py

    # GPU (after: pip install onnxruntime-directml)
    python engine/scripts/benchmark_gpu.py

The script just benchmarks whichever onnxruntime is installed -- onnxruntime and
onnxruntime-directml are mutually exclusive, so the two runs happen in two
environments (or the same venv before/after swapping the package).
"""

import argparse
import os
import sys
import time

import numpy as np


def default_model_dir():
    appdata = os.environ.get("APPDATA")
    if appdata:
        return os.path.join(appdata, "talkitdown", "models", "parakeet-v3")
    return os.path.join(os.path.expanduser("~"), ".cache", "talkitdown", "models", "parakeet-v3")


def synth_speech(seconds=10.0, sample_rate=16000, seed=0):
    """Band-limited noise + tones so the encoder does real work (speech-like
    bandwidth) without needing a recorded file."""
    rng = np.random.default_rng(seed)
    t = np.linspace(0, seconds, int(seconds * sample_rate), endpoint=False)
    # A few formant-ish tones modulated by an envelope, plus band-limited noise.
    sig = np.zeros_like(t, dtype=np.float32)
    for f in (120, 350, 900, 1800):
        sig += np.sin(2 * np.pi * f * t) * (0.2 + 0.2 * np.sin(2 * np.pi * 3 * t))
    noise = rng.normal(0, 0.15, size=t.shape).astype(np.float32)
    sig = (sig + noise).astype(np.float32)
    sig /= np.max(np.abs(sig)) + 1e-6
    return sig


def main():
    parser = argparse.ArgumentParser(description="Benchmark Parakeet on the active runtime")
    parser.add_argument("--model-dir", default=default_model_dir())
    parser.add_argument("--seconds", type=float, default=10.0)
    parser.add_argument("--runs", type=int, default=5)
    args = parser.parse_args()

    import onnxruntime as ort
    import onnx_asr

    print(f"onnxruntime {ort.__version__}")
    print(f"available: {ort.get_available_providers()}")
    using_dml = "DmlExecutionProvider" in ort.get_available_providers()
    providers = ["DmlExecutionProvider", "CPUExecutionProvider"] if using_dml else ["CPUExecutionProvider"]

    sess_options = ort.SessionOptions()
    sess_options.intra_op_num_threads = max(2, min(8, os.cpu_count() or 4))
    if using_dml:
        sess_options.enable_mem_pattern = False
        sess_options.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL

    if not (os.path.isdir(args.model_dir) and any(f.endswith(".onnx") for f in os.listdir(args.model_dir))):
        print(f"Model not found at {args.model_dir}")
        return 2

    t0 = time.time()
    try:
        model = onnx_asr.load_model(
            "nemo-parakeet-tdt-0.6b-v3", args.model_dir,
            quantization="int8", providers=providers, sess_options=sess_options,
        )
    except Exception:
        if not using_dml:
            raise
        model = onnx_asr.load_model(
            "nemo-parakeet-tdt-0.6b-v3", args.model_dir,
            quantization="int8", providers=["CPUExecutionProvider"], sess_options=sess_options,
        )
    load_ms = (time.time() - t0) * 1000

    audio = synth_speech(args.seconds)
    model.recognize(audio, sample_rate=16000)  # warmup
    times = []
    for _ in range(args.runs):
        t1 = time.time()
        model.recognize(audio, sample_rate=16000)
        times.append((time.time() - t1) * 1000)
    avg = sum(times) / len(times)

    print(f"backend:    {'DmlExecutionProvider' if using_dml else 'CPUExecutionProvider'}")
    print(f"load_ms:    {load_ms:.0f}")
    print(f"audio:      {args.seconds:.0f} s synthetic, {args.runs} runs")
    print(f"avg_transcribe_ms: {avg:.0f}")
    print(f"realtime_factor:   {args.seconds * 1000 / avg:.2f}x")
    return 0


if __name__ == "__main__":
    sys.exit(main())
