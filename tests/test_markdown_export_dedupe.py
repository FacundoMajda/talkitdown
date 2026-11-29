"""Unit tests for SessionStore._dedupe_overlap's source-awareness.

Regression: this dedup used to compare ANY two adjacent transcript entries
by text overlap alone. Once a session can mix "system" and "microphone"
entries chronologically, two adjacent entries from DIFFERENT sources could
share a trailing/leading phrase by coincidence (e.g. both say "yeah okay"),
and the old logic would strip words from one speaker's line based on the
other's -- a real correctness bug specific to source-tagged transcripts.
"""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from engine.storage.markdown_export import SessionStore  # noqa: E402


def test_dedupe_still_strips_real_overlap_within_the_same_source():
    entries = [
        {"start": 0.0, "text": "the quick brown fox jumps", "source": "system"},
        {"start": 2.0, "text": "brown fox jumps over the lazy dog", "source": "system"},
    ]

    result = SessionStore._dedupe_overlap(entries)

    assert [e["text"] for e in result] == ["the quick brown fox jumps", "over the lazy dog"]


def test_dedupe_does_not_strip_overlap_across_different_sources():
    """Same overlapping words as the test above, but the second entry is
    from a different source -- must NOT be treated as a sliding-window
    repeat, since the two sources are independent audio streams."""
    entries = [
        {"start": 0.0, "text": "the quick brown fox jumps", "source": "system"},
        {"start": 2.0, "text": "brown fox jumps over the lazy dog", "source": "microphone"},
    ]

    result = SessionStore._dedupe_overlap(entries)

    assert [e["text"] for e in result] == [
        "the quick brown fox jumps",
        "brown fox jumps over the lazy dog",
    ]


def test_dedupe_treats_missing_source_as_a_single_shared_group():
    """Legacy entries with no source at all (None on both) behave exactly
    like before this fix -- still deduped against each other."""
    entries = [
        {"start": 0.0, "text": "the quick brown fox jumps"},
        {"start": 2.0, "text": "brown fox jumps over the lazy dog"},
    ]

    result = SessionStore._dedupe_overlap(entries)

    assert [e["text"] for e in result] == ["the quick brown fox jumps", "over the lazy dog"]
