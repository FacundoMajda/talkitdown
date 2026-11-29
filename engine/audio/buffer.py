"""Audio buffer management with energy-based VAD, sliding window, prefix tracking."""
from dataclasses import dataclass

import numpy as np


# Canonical sample rate for the whole audio pipeline -- capture.py resamples
# to this, everything downstream (buffering, VAD, the ASR model) assumes it.
# Defined here (not capture.py) because capture.py already imports _Chunk
# from this module; importing back the other way would be circular.
TARGET_SR = 16000


@dataclass
class _Chunk:
    """16kHz mono float32 audio chunk with wall-clock timestamp."""

    samples: np.ndarray
    timestamp: float


@dataclass
class _Window:
    """Full inference window of audio."""

    samples: np.ndarray
    start_time: float
    end_time: float


# Tuned for 16 kHz float32. Only used as this function's own default when a
# caller doesn't pass `threshold` explicitly -- the real runtime path
# (transcription/pipeline.py) always resolves it from the vad_energy_threshold
# setting instead (see engine/settings/config.py's DEFAULT_VAD_ENERGY_THRESHOLD
# for why this was raised from 0.0005).
_ENERGY_THRESHOLD = 0.0015


def _has_speech(samples_float32, threshold=_ENERGY_THRESHOLD):
    """RMS energy VAD — returns True if audio exceeds silence threshold.

    `threshold` defaults to the module constant but is resolved from the
    vad_energy_threshold setting once per pipeline run (see
    transcription/pipeline.py) rather than read here per-window."""
    if len(samples_float32) == 0:
        return False
    rms = np.sqrt(np.mean(samples_float32**2))
    return rms >= threshold


def _norm_words(text: str) -> list[str]:
    """Lowercased, punctuation-stripped words for fuzzy overlap matching."""
    out = []
    for w in text.strip().lower().split():
        w = "".join(ch for ch in w if ch.isalnum())
        if w:
            out.append(w)
    return out


def _strip_prefix(previous: str, current: str) -> str:
    """Strip the leading overlap between consecutive sliding-window transcriptions.

    Sliding windows overlap, so the tail of the previous window repeats in
    the head of the next — but the ASR rarely produces an exact verbatim
    match (accent drift, partial words). Uses difflib to find the longest
    contiguous matching run between the tail of ``previous`` and the head of
    ``current`` and drops it. Requires >= 3 matched words to avoid false
    positives on single noisy tokens.
    """
    import difflib

    if not previous or not current:
        return current
    prev_words = _norm_words(previous)
    curr_words = _norm_words(current)
    if not prev_words or not curr_words:
        return current

    tail = prev_words[-min(len(prev_words), 40):]
    head = curr_words[: min(len(curr_words), 40)]

    matcher = difflib.SequenceMatcher(None, tail, head, autojunk=False)
    best = None
    for block in matcher.get_matching_blocks():
        size = block.size
        if size < 3:
            continue
        reaches_prev_end = (block.a + size) >= len(tail) - 1
        reaches_curr_start = block.b <= 1
        if reaches_prev_end and reaches_curr_start:
            best = block
            break
        if best is None or size > best.size:
            best = block

    if best is None or best.size < 3:
        return current

    orig_curr = current.strip().split()
    norm_idx = best.b + best.size
    stripped = 0
    cons = 0
    for w in orig_curr:
        if cons >= norm_idx:
            break
        cons += 1
        stripped += 1
    tail_text = " ".join(orig_curr[stripped:])
    return tail_text if tail_text.strip() else ""


class _BufferManager:
    """Sliding ring buffer with overlap for ASR inference windows."""

    def __init__(self, buffer_duration: float, overlap_duration: float):
        self.buffer_samples = int(buffer_duration * TARGET_SR)
        self.overlap_samples = int(overlap_duration * TARGET_SR)
        self._buffer = np.zeros(0, dtype=np.float32)
        self._start_time = 0.0
        self._last_text = ""

    def add(self, samples: np.ndarray, timestamp: float):
        """Add audio samples; returns _Window if buffer is full."""
        if len(self._buffer) == 0:
            self._start_time = timestamp

        self._buffer = np.concatenate([self._buffer, samples])

        if len(self._buffer) >= self.buffer_samples:
            window_samples = self._buffer[: self.buffer_samples]
            start = self._start_time
            end = start + self.buffer_samples / TARGET_SR

            if self.overlap_samples > 0:
                self._buffer = self._buffer[-self.overlap_samples :]
                self._start_time = end - self.overlap_samples / TARGET_SR
            else:
                self._buffer = np.array([], dtype=np.float32)

            return _Window(samples=window_samples, start_time=start, end_time=end)
        return None

    @property
    def last_text(self) -> str:
        return self._last_text

    @last_text.setter
    def last_text(self, text: str):
        self._last_text = text or ""
