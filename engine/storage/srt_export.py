"""SRT subtitle generation for a transcribed session.

Builds a DaVinci Resolve-compatible ``.srt`` file from a session's stored
transcript lines (which already carry per-segment start/end timestamps from
the STT pipeline), applying standard subtitle readability rules: a maximum
number of characters per line, words per cue block, and lines per block.

This lives in ``storage`` alongside ``markdown_export`` -- both are pure
serializers over the same ``list[dict]`` transcript shape that
``SessionDB.get_transcript`` returns -- so adding a new export format never
touches the DB layer or the EngineAPI command surface beyond a thin wrapper.
"""
from __future__ import annotations

import logging
import re

logger = logging.getLogger(__name__)

# Readability limits, following TV subtitle / DaVinci Resolve conventions:
#   * 42 chars/line is the traditional ceiling (broadcast specs allow up to 45,
#     but we stay conservative so Resolve's default caption templates accept the
#     timing without reflowing).
#   * 2 lines per cue is the Resolve/player limit; a longer segment is split into
#     follow-up cues rather than a single tall block.
#   * one cue holds at most this many words; a segment exceeding it is split
#     across multiple sequentially-numbered cues sharing (proportionally) the
#     segment's time range.
SRT_CHARS_PER_LINE = 42
SRT_WORDS_PER_BLOCK = 42
SRT_LINES_PER_BLOCK = 2

# Minimum duration (seconds) assumed for a segment missing an end timestamp
# when the following segment's start can't fill the gap (e.g. the last line of
# a session). "Configurable" only in the sense of being a named constant -- it
# is not exposed in the settings UI, matching v1 scope.
SRT_DEFAULT_SEGMENT_DURATION = 1.0


def srt_time(seconds: float) -> str:
    """Format a second offset as an SRT timestamp ``HH:MM:SS,mmm``.

    Mirrors the conversion helper specified for this feature so the exact same
    rounding (Python ``round`` -> banker's rounding on .5) is used everywhere.
    """
    ms = int(round(seconds * 1000))
    h, ms = divmod(ms, 3600000)
    m, ms = divmod(ms, 60000)
    s, ms = divmod(ms, 1000)
    return f"{h:02}:{m:02}:{s:02},{ms:03}"


def sanitize_filename(name: str) -> str:
    """Make a session title safe to use as a file basename on any OS.

    Strips path separators and other filename-hostile characters, then
    collapses whitespace. Returns a non-empty fallback ("session") so we never
    hand the OS an empty name.
    """
    cleaned = re.sub(r'[<>:"/\\|?*\x00-\x1f]', " ", name).strip()
    cleaned = re.sub(r"\s+", " ", cleaned)
    return cleaned or "session"


def _wrap_line(text: str, max_chars: int) -> list[str]:
    """Greedy word-wrap a single string into lines of <= max_chars columns.

    Never breaks a word: a single word longer than max_chars becomes its own
    line anyway -- subtitle renderers would rather overflow width than split a
    word mid-character.
    """
    words = text.split()
    if not words:
        return []
    lines: list[str] = []
    current = words[0]
    for w in words[1:]:
        if len(current) + 1 + len(w) <= max_chars:
            current += " " + w
        else:
            lines.append(current)
            current = w
    lines.append(current)
    return lines


def _group_into_blocks(
    lines: list[str],
    max_words_per_block: int,
    max_lines_per_block: int,
) -> list[list[str]]:
    """Group already-wrapped lines into cue blocks under the word/line caps.

    Starts a new block when the current one has reached ``max_lines_per_block``
    lines or would otherwise exceed ``max_words_per_block`` words -- whichever
    comes first, so both caps are always honored together.
    """
    if not lines:
        return []
    blocks: list[list[str]] = []
    current: list[str] = []
    current_words = 0
    for line in lines:
        words_in_line = len(line.split())
        if current and (len(current) >= max_lines_per_block or current_words + words_in_line > max_words_per_block):
            blocks.append(current)
            current = []
            current_words = 0
        current.append(line)
        current_words += words_in_line
    if current:
        blocks.append(current)
    return blocks


def _segment_to_blocks(text: str) -> list[list[str]]:
    """Split one segment's text into one or more SRT cue blocks."""
    lines = _wrap_line(text, SRT_CHARS_PER_LINE)
    return _group_into_blocks(lines, SRT_WORDS_PER_BLOCK, SRT_LINES_PER_BLOCK)


def _block_word_count(block: list[str]) -> int:
    return sum(len(line.split()) for line in block)


def generate_srt(transcript: list[dict]) -> str:
    """Render a stored session transcript into SRT subtitle text.

    Args:
        transcript: list of dicts with ``start_sec`` (float|None),
            ``end_sec`` (float|None), ``text`` (str) -- as returned by
            ``SessionDB.get_transcript``.

    Returns:
        A UTF-8 SRT document string (caller handles the file write). Each cue is
        numbered sequentially from 1, separated from the next by a blank line,
        and the document ends with a trailing newline.

    Raises:
        ValueError: if there is no text at all, or if no segment has a usable
            start timestamp -- SRT without timing is meaningless to a subtitle
            editor.
    """
    usable = [t for t in transcript if (t.get("text") or "").strip()]
    if not usable:
        raise ValueError("No transcript text to export as SRT")

    timed: list[dict] = []
    untimed: list[dict] = []
    for entry in usable:
        if entry.get("start_sec") is not None:
            timed.append(entry)
        else:
            untimed.append(entry)
    if untimed:
        logger.info("SRT_EXPORT_DROPPED_UNTIMED count=%d", len(untimed))

    out_parts: list[str] = []
    index = 0
    for i, entry in enumerate(timed):
        start = float(entry["start_sec"])
        end = entry.get("end_sec")
        if end is None:
            nxt = timed[i + 1].get("start_sec") if i + 1 < len(timed) else None
            end = float(nxt) if nxt is not None else start + SRT_DEFAULT_SEGMENT_DURATION
        end = float(end)
        if end <= start:
            end = start + SRT_DEFAULT_SEGMENT_DURATION

        blocks = _segment_to_blocks(entry["text"].strip())
        if not blocks:
            continue
        # Distribute the segment's [start, end) window across its blocks
        # proportionally to word count, so a long segment split into several
        # cues advances in time instead of stacking identical timestamps.
        total_words = sum(_block_word_count(b) for b in blocks) or 1
        offset = 0.0
        for block in blocks:
            share = _block_word_count(block) / total_words
            span = (end - start) * share
            blk_start = start + offset
            blk_end = blk_start + span
            offset += span
            index += 1
            out_parts.append(f"{index}\n{srt_time(blk_start)} --> {srt_time(blk_end)}\n" + "\n".join(block))

    if not out_parts:
        raise ValueError("No timed transcript segments to export as SRT")

    return "\n\n".join(out_parts) + "\n\n"
