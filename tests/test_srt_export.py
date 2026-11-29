"""Unit tests for engine.storage.srt_export — the pure SRT serializer that
turns a session's stored transcript lines into DaVinci Resolve-compatible
``.srt`` text.

Run: pytest tests/test_srt_export.py
"""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from engine.storage.srt_export import (  # noqa: E402
    SRT_CHARS_PER_LINE,
    SRT_LINES_PER_BLOCK,
    SRT_WORDS_PER_BLOCK,
    generate_srt,
    sanitize_filename,
    srt_time,
)


# --- timing format -----------------------------------------------------------


def test_srt_time_matches_spec_example():
    # Spec: 0.0 -> 00:00:00,000, 3.2 -> 00:00:03,200
    assert srt_time(0.0) == "00:00:00,000"
    assert srt_time(3.2) == "00:00:03,200"
    assert srt_time(7.1) == "00:00:07,100"
    assert srt_time(10.8) == "00:00:10,800"


def test_srt_time_rounds_milliseconds_and_carries_units():
    # .9995 rounds to 1000ms -> carries into the next second.
    assert srt_time(0.9995) == "00:00:01,000"
    # 3599.9995s rounds up to a full 3600s -> carries minutes into the next hour
    # (a "60" in the seconds/minutes field is invalid SRT, so the carry must run
    # all the way through to HH).
    assert srt_time(3599.9995) == "01:00:00,000"
    # Whole minutes/hours roll over with zero-padding.
    assert srt_time(3661.5) == "01:01:01,500"


# --- filename sanitization ---------------------------------------------------


def test_sanitize_filename_strips_path_separators_and_windows_chars():
    bad = 'My "Talk": <final> | copy\\right? *star*'
    cleaned = sanitize_filename(bad)
    # hostiles replaced with spaces, then whitespace collapsed + stripped
    assert cleaned == "My Talk final copy right star"
    assert "/" not in cleaned and "\\" not in cleaned


def test_sanitize_filename_collapses_whitespace_and_falls_back_for_empty():
    assert sanitize_filename("  ") == "session"
    assert sanitize_filename("") == "session"
    assert sanitize_filename("a   b\t\n c") == "a b c"


# --- core SRT generation -----------------------------------------------------


def test_generate_srt_basic_structure_matches_spec_example():
    """Three timed segments -> three sequentially-numbered cues, blank line
    between each, trailing newline, comma in the timestamp separator."""
    transcript = [
        {"start_sec": 0.0, "end_sec": 3.2, "text": "Este es un ejemplo de subtítulo"},
        {"start_sec": 3.5, "end_sec": 7.1, "text": "Cada bloque incluye inicio, final"},
        {"start_sec": 7.4, "end_sec": 10.8, "text": "y el texto correspondiente"},
    ]

    srt = generate_srt(transcript)

    lines = srt.splitlines()
    # Cue 1
    assert lines[0] == "1"
    assert lines[1] == "00:00:00,000 --> 00:00:03,200"
    assert lines[2] == "Este es un ejemplo de subtítulo"
    # blank line separates cues
    assert lines[3] == ""
    # Cue 2
    assert lines[4] == "2"
    assert lines[5] == "00:00:03,500 --> 00:00:07,100"
    assert lines[6] == "Cada bloque incluye inicio, final"
    assert lines[7] == ""
    # Cue 3
    assert lines[8] == "3"
    assert lines[9] == "00:00:07,400 --> 00:00:10,800"
    assert lines[10] == "y el texto correspondiente"
    # trailing blank line + newline
    assert lines[11] == ""
    assert srt.endswith("\n")


def test_generate_srt_wraps_long_lines_within_char_limit():
    """A segment longer than SRT_CHARS_PER_LINE wraps onto multiple lines,
    each still <= the limit."""
    long_text = "word " * 20  # 100 chars, far over 42
    srt = generate_srt([{"start_sec": 0.0, "end_sec": 2.0, "text": long_text.strip()}])

    body_lines = [ln for ln in srt.splitlines() if ln and not ln[0].isdigit() and "-->" not in ln]
    # The single cue's text lines are all within the limit.
    for line in body_lines:
        assert len(line) <= SRT_CHARS_PER_LINE


def test_generate_srt_respects_lines_per_block_cap():
    """No cue ever exceeds SRT_LINES_PER_BLOCK lines; overflow becomes a new
    numbered cue that advances in time."""
    # 30 short words wrap to ~4 lines at 42 chars/line, so a single 2-line block
    # cap is exceeded and the segment MUST split into >1 cue.
    text = "word " * 30
    srt = generate_srt([{"start_sec": 0.0, "end_sec": 6.0, "text": text.strip()}])

    cues = srt.strip().split("\n\n")
    for cue in cues:
        body = cue.splitlines()[2:]  # drop index + timestamp
        assert len(body) <= SRT_LINES_PER_BLOCK
    # one long segment must split into more than one cue.
    assert len(cues) >= 2
    # ...and the split cues must advance in time (no duplicate timestamps).
    starts = [c.splitlines()[1].split(" --> ")[0] for c in cues]
    assert len(set(starts)) == len(starts)


def test_generate_srt_respects_words_per_block_cap():
    """Even single (very long) words per line, a block never exceeds the word
    ceiling -- forcing a split."""
    text = "alpha " * (SRT_WORDS_PER_BLOCK + 10)  # 52 words, each short enough to share lines
    srt = generate_srt([{"start_sec": 0.0, "end_sec": 10.0, "text": text.strip()}])

    cues = srt.strip().split("\n\n")
    for cue in cues:
        body = cue.splitlines()[2:]
        word_count = sum(len(line.split()) for line in body)
        assert word_count <= SRT_WORDS_PER_BLOCK


def test_generate_srt_drops_segments_without_timestamps():
    """Segments with start_sec=None can't be placed in time -> skipped with an
    info log, not exported as a 00:00:00 cue."""
    transcript = [
        {"start_sec": None, "end_sec": None, "text": "I have no time code"},
        {"start_sec": 5.0, "end_sec": 8.0, "text": "I do"},
    ]

    srt = generate_srt(transcript)

    cues = srt.strip().split("\n\n")
    assert len(cues) == 1
    assert "00:00:05,000 --> 00:00:08,000" in cues[0]
    assert "no time code" not in srt


def test_generate_srt_skips_empty_text_segments():
    transcript = [
        {"start_sec": 0.0, "end_sec": 1.0, "text": "first"},
        {"start_sec": 1.0, "end_sec": 2.0, "text": "   "},
        {"start_sec": 2.0, "end_sec": 3.0, "text": "third"},
    ]

    srt = generate_srt(transcript)

    cues = srt.strip().split("\n\n")
    assert [c.splitlines()[0] for c in cues] == ["1", "2"]
    assert "first" in cues[0] and "third" in cues[1]


def test_generate_srt_fills_missing_end_from_next_start():
    """When a segment has no end_sec, borrow the NEXT segment's start."""
    transcript = [
        {"start_sec": 0.0, "end_sec": None, "text": "first"},
        {"start_sec": 4.0, "end_sec": 6.0, "text": "second"},
    ]

    srt = generate_srt(transcript)

    cues = srt.strip().split("\n\n")
    assert "00:00:00,000 --> 00:00:04,000" in cues[0]


def test_generate_srt_fills_last_missing_end_with_default_duration():
    """The final segment with no end gets start + SRT_DEFAULT_SEGMENT_DURATION."""
    from engine.storage.srt_export import SRT_DEFAULT_SEGMENT_DURATION

    transcript = [{"start_sec": 5.0, "end_sec": None, "text": "only segment"}]

    srt = generate_srt(transcript)

    expected_end = srt_time(5.0 + SRT_DEFAULT_SEGMENT_DURATION)
    assert f"00:00:05,000 --> {expected_end}" in srt


def test_generate_srt_raises_when_no_text():
    import pytest

    with pytest.raises(ValueError, match="No transcript text"):
        generate_srt([{"start_sec": 0.0, "end_sec": 1.0, "text": "   "}])
    with pytest.raises(ValueError, match="No transcript text"):
        generate_srt([])


def test_generate_srt_raises_when_no_timed_segments():
    import pytest

    # Has text, but no usable start_sec on any line.
    transcript = [
        {"start_sec": None, "end_sec": None, "text": "untimed"},
    ]

    with pytest.raises(ValueError, match="No timed transcript segments"):
        generate_srt(transcript)


def test_generate_srt_fixes_inverted_or_zero_duration():
    """end <= start is nudged to start + a small default so no zero/negative
    cue survives into a video editor's timeline."""
    from engine.storage.srt_export import SRT_DEFAULT_SEGMENT_DURATION

    transcript = [{"start_sec": 10.0, "end_sec": 10.0, "text": "zero span"}]

    srt = generate_srt(transcript)

    expected_end = srt_time(10.0 + SRT_DEFAULT_SEGMENT_DURATION)
    assert f"00:00:10,000 --> {expected_end}" in srt


def test_generate_srt_starts_numbering_at_one():
    srt = generate_srt(
        [{"start_sec": float(i), "end_sec": float(i) + 1, "text": f"cue {i}"} for i in range(3)]
    )

    assert srt.startswith("1\n")
    assert srt.index("2\n") > srt.index("1\n")
    assert srt.index("3\n") > srt.index("2\n")


def test_generate_srt_utf8_preserves_non_ascii_text():
    srt = generate_srt([{"start_sec": 0.0, "end_sec": 2.0, "text": "español café ñoño"}])

    assert "español café ñoño" in srt
