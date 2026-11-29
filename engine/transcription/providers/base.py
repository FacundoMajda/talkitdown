"""Contract future transcription providers must satisfy.

parakeet.py's free functions (load_model/transcribe) currently satisfy this
contract by convention — same call shapes — without being wrapped in a
class. That's deliberate: forcing parakeet.py into a class-based provider
is out of scope here. This ABC exists so a second ASR engine has a documented
shape to implement against.
"""
from __future__ import annotations

import abc

from engine.audio.buffer import TARGET_SR


class TranscriptionProvider(abc.ABC):
    """Minimal ASR provider contract: load a model, then transcribe audio."""

    @abc.abstractmethod
    def load(self, model_dir=None):
        """Load/prepare the model, optionally from a given local directory."""

    @abc.abstractmethod
    def transcribe(self, samples, sample_rate=TARGET_SR):
        """Run inference on float32 mono audio at sample_rate, return text."""
