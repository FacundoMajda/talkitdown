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


def _select_providers():
    """Pick the ONNX Runtime execution providers to request, generically.

    Returns ``(providers_list, using_gpu_bool)``.

    GPU is OPT-IN and automatic: onnxruntime (CPU) stays the base dependency, so
    talkitdown keeps running on every machine with zero setup and a small
    footprint. We never depend on onnxruntime-directml / onnxruntime-gpu by name
    -- those packages are mutually exclusive with onnxruntime (CPU), so
    hard-requiring one would break every CPU-only install. Instead we detect
    whatever execution providers the installed onnxruntime build exposes and
    prefer ANY local GPU provider (DmlExecutionProvider on Windows, CUDA /
    TensorRT / CoreML / OpenVINO elsewhere) over CPU, always keeping CPU as the
    guaranteed fallback. This makes "use GPU only if available" work for ANY GPU
    without naming a specific one.

    AzureExecutionProvider is excluded: it is a cloud-offload stub, not local
    hardware acceleration, so it must not displace CPU.
    """
    try:
        import onnxruntime

        available = onnxruntime.get_available_providers()
    except Exception:
        return ["CPUExecutionProvider"], False

    # Local GPU providers, excluding CPU and the Azure cloud stub.
    gpu_eps = [
        p
        for p in available
        if p not in ("CPUExecutionProvider", "AzureExecutionProvider")
    ]
    if gpu_eps:
        # DML first among GPU EPs: it is the cross-vendor Windows default and the
        # one talkitdown is built/tested against. Other order is best-effort;
        # ORT falls through to the next EP (and finally CPU) on load failure.
        gpu_eps.sort(key=lambda p: (p != "DmlExecutionProvider", p))
        return gpu_eps + ["CPUExecutionProvider"], True
    return ["CPUExecutionProvider"], False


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


def _find_ort_session(model):
    """Best-effort locate the underlying ONNX Runtime InferenceSession so we can
    report the REAL execution provider (session.get_providers()), not just what
    we requested. onnx_asr's wrapper shape varies across versions, so check the
    public-ish spots and return the first object exposing get_providers().
    Returns None if nothing matches; the caller then logs the requested
    provider, which is still correct on a GPU machine.
    """
    for obj in (model, getattr(model, "asr", None)):
        if obj is None:
            continue
        sess = getattr(obj, "session", None) or getattr(obj, "ort_session", None)
        if sess is not None and hasattr(sess, "get_providers"):
            return sess
    return None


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

            # GPU acceleration is OPT-IN and automatic: prefer whatever local GPU
            # execution provider the installed onnxruntime exposes (DirectML on
            # Windows, CUDA/TensorRT/CoreML/OpenVINO elsewhere), otherwise CPU.
            # See _select_providers() -- it detects ANY GPU, it does not name one.
            providers, using_gpu = _select_providers()
            if using_gpu:
                # DirectML disallows memory-pattern reuse and parallel execution;
                # pin these explicitly so a future ORT default change can't
                # regress. Harmless for other GPU EPs (just slightly less optimal).
                sess_options.enable_mem_pattern = False
                sess_options.execution_mode = onnxruntime.ExecutionMode.ORT_SEQUENTIAL
                logger.info("GPU execution provider detected -- attempting GPU path.")

            try:
                model = onnx_asr.load_model(
                    "nemo-parakeet-tdt-0.6b-v3",
                    resolved,
                    quantization=quantization,
                    providers=providers,
                    sess_options=sess_options,
                )
            except Exception as exc:
                # get_available_providers() can advertise a GPU EP even when the
                # actual session creation then crashes on this machine
                # (onnxruntime#27177 / #13276). Don't trust the pre-check alone:
                # if the GPU path failed, retry exactly once on CPU only. That is
                # the safety net that keeps "use GPU only if available" from
                # becoming a hard crash on a box with half-broken GPU support.
                if using_gpu:
                    logger.warning(
                        "GPU load failed (%s) -- falling back to CPU.", exc
                    )
                    model = onnx_asr.load_model(
                        "nemo-parakeet-tdt-0.6b-v3",
                        resolved,
                        quantization=quantization,
                        providers=["CPUExecutionProvider"],
                        sess_options=sess_options,
                    )
                else:
                    raise

            # Verify which backend ACTUALLY took effect. session.get_providers()
            # reports the real registered providers (first entry = the one in
            # use), unlike get_available_providers() which only lists what was
            # compiled in. Log it so a GPU-less box is self-explanatory.
            backend = "CPUExecutionProvider" if not using_gpu else "GPUExecutionProvider"
            session = _find_ort_session(model)
            if session is not None:
                try:
                    actual = session.get_providers()
                    if actual:
                        backend = actual[0]
                except Exception:
                    pass
            logger.info("Model loaded successfully (backend: %s).", backend)
            _model_cache[cache_key] = model
            return model
        except Exception as exc:
            msg = f"Failed to load model: {exc}"
            logger.error(msg)
            raise RuntimeError(msg) from exc


def transcribe(model, samples, sample_rate=TARGET_SR, language=None):
    """Run inference on float32 mono 16 kHz audio.

    `language`, if given, is forwarded to onnx_asr's recognize() as a hint.
    NOTE: parakeet-tdt-0.6b-v3 is a NeMo TDT transducer (see onnx_asr's
    NemoConformerTdt) with no language-conditioning input at all -- unlike
    Whisper/Canary's prompt-token models, its decode loop never reads this
    kwarg (verified against the installed onnx_asr package), so it has no
    effect on what the model actually transcribes today. Threaded through
    anyway so a future model/library upgrade that DOES support steering
    doesn't need a second wiring pass.
    """
    kwargs = {"language": language} if language else {}
    return model.recognize(samples, sample_rate=sample_rate, **kwargs)
