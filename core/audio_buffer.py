"""Audio buffer management with energy-based VAD, sliding window, prefix tracking."""
from dataclasses import dataclass

import numpy as np


@dataclass
class _Chunk:
    """A chunk of 16kHz mono float32 audio with wall-clock timestamp."""

    samples: np.ndarray  # float32, 16kHz mono
    timestamp: float  # wall-clock seconds


@dataclass
class _Window:
    """A full inference window of audio."""

    samples: np.ndarray  # float32, 16kHz mono, buffer_duration * 16000 samples
    start_time: float
    end_time: float


# Energy threshold for simple VAD — tuned for 16 kHz float32 audio.
# RMS below this → silence (skip inference).
_ENERGY_THRESHOLD = 0.004


def _has_speech(samples_float32, sample_rate=16000):
    """Check if audio energy exceeds the silence threshold.

    Uses RMS energy — simple, zero-dependency, good enough for a
    prototype.  Replace with WebRTC VAD or Silero VAD later if needed.
    """
    if len(samples_float32) == 0:
        return False
    rms = np.sqrt(np.mean(samples_float32**2))
    return rms >= _ENERGY_THRESHOLD


def _strip_prefix(previous: str, current: str) -> str:
    """Strip the leading overlap between two sliding-window transcriptions.

    With ``overlap_duration > 0`` the new window starts 2s before the
    previous window ends, so its text **begins** with words that already
    appeared at the **tail** of the previous window — not from index 0.

    Algorithm — find the longest ``k`` such that the last ``k`` words of
    ``previous`` equal the first ``k`` words of ``current``. The new
    content begins right after that overlap.

    Requires ``k >= 2`` consecutive matching words. Lower thresholds add
    too many false positives because each word alone is noise-prone.
    """
    if not previous or not current:
        return current
    prev_words = previous.strip().split()
    curr_words = current.strip().split()
    if not prev_words or not curr_words:
        return current

    max_overlap = min(len(prev_words), len(curr_words))
    # Try the longest overlap first; descend until we find one.
    for k in range(max_overlap, 1, -1):
        if prev_words[-k:] == curr_words[:k]:
            tail = " ".join(curr_words[k:])
            return tail if tail.strip() else ""

    return current


class _BufferManager:
    """Sliding ring buffer with overlap support.

    Accumulates audio samples.  Once ``buffer_samples`` have been accumulated
    a ``_Window`` is returned and the buffer is trimmed to the overlap region.
    """

    def __init__(self, buffer_duration: float, overlap_duration: float):
        self.buffer_samples = int(buffer_duration * 16000)
        self.overlap_samples = int(overlap_duration * 16000)
        self._buffer = np.zeros(0, dtype=np.float32)
        self._start_time = 0.0
        self._last_text = ""

    def add(self, samples: np.ndarray, timestamp: float):
        """Add audio samples.  Returns ``_Window`` if buffer is full, else ``None``."""
        if len(self._buffer) == 0:
            self._start_time = timestamp

        self._buffer = np.concatenate([self._buffer, samples])

        if len(self._buffer) >= self.buffer_samples:
            window_samples = self._buffer[: self.buffer_samples]
            start = self._start_time
            end = start + self.buffer_samples / 16000.0

            # Keep only the overlap tail for the next window
            if self.overlap_samples > 0:
                self._buffer = self._buffer[-self.overlap_samples :]
                self._start_time = end - self.overlap_samples / 16000.0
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
