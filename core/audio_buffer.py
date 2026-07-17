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


# Energy threshold for simple VAD — tuned for 16 kHz float32 audio.
# Lowered from the original 0.004 because real-world system-audio levels
# (USB speakers, Bluetooth, quiet YouTube playback) sit around 0.001–0.003,
# which the old threshold filtered as silence and never transcribed.
_ENERGY_THRESHOLD = 0.0005


def _has_speech(samples_float32, sample_rate=16000):
    """Check if audio energy exceeds the silence threshold.

    Uses RMS energy — simple, zero-dependency, good enough for a
    prototype.  Replace with WebRTC VAD or Silero VAD later if needed.
    """
    if len(samples_float32) == 0:
        return False
    rms = np.sqrt(np.mean(samples_float32**2))
    return rms >= _ENERGY_THRESHOLD


def _norm_words(text: str) -> list[str]:
    """Lowercase words with punctuation stripped — for fuzzy overlap match."""
    out = []
    for w in text.strip().lower().split():
        w = "".join(ch for ch in w if ch.isalnum())
        if w:
            out.append(w)
    return out


def _strip_prefix(previous: str, current: str) -> str:
    """Strip the leading overlap between two sliding-window transcriptions.

    With ``overlap_duration > 0`` the new window starts before the previous
    window ends, so its text overlaps the **tail** of the previous window.
    The overlap is rarely verbatim — the ASR model re-phrases words mid-way
    through the overlap (e.g. "conoces" → "conoce", accent drift), so a
    naive "tail of prev == head of curr" check misses it and the screen
    duplicates lines.

    Algorithm — find the longest *contiguous* matching run of normalized
    words between the **tail** of ``previous`` and the **head** of
    ``current`` (via ``difflib``), then drop everything in ``current`` up to
    and including that run. Requiring >= 3 matched words avoids false
    positives on single noisy tokens. The kept tail is mapped back to the
    original casing.
    """
    import difflib

    if not previous or not current:
        return current
    prev_words = _norm_words(previous)
    curr_words = _norm_words(current)
    if not prev_words or not curr_words:
        return current

    # Only the tail of previous can overlap the head of current.
    # Bound the search to a reasonable window to keep it cheap.
    tail = prev_words[-min(len(prev_words), 40):]
    head = curr_words[: min(len(curr_words), 40)]

    matcher = difflib.SequenceMatcher(None, tail, head, autojunk=False)
    best = None
    for block in matcher.get_matching_blocks():
        # block.a is offset into `tail` (the prev suffix); block.b into `head`.
        # We want the match that touches the END of `tail` AND the START of
        # `head` (i.e. a true boundary overlap), preferring the longest.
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

    # Strip current up to the END of the matched run (in original words).
    orig_curr = current.strip().split()
    # Map normalized-index offset back to original-index offset.
    # best.b is the index in the normalized head; convert via cumulative
    # count of normalized words consumed before best.b.
    norm_idx = best.b + best.size  # words consumed in normalized head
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
