"""Session persistence — Markdown + SQLite index.

Two outputs, one source of truth:

- **Markdown** (``sessions/<session_id>.md``) — human-readable, Obsidian-friendly.
- **SQLite** (``sessions/index.db``) — queryable, full-text searchable, with FTS5 index.

The MD file is the *export*; the SQLite row is the *index*. Both are written
together by :meth:`SessionStore.save`. Either can be regenerated from the
other (see :meth:`SessionStore.rebuild_index`).
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import TypedDict

import yaml

from app.db import SessionDB

logger = logging.getLogger(__name__)


class TranscriptEntry(TypedDict, total=False):
    start: float | None
    text: str


@dataclass
class SessionData:
    """All data required to write a session file."""

    date: str = ""
    started_at: str = ""  # ISO timestamp when capture actually started
    ended_at: str = ""    # ISO timestamp when capture ended
    duration_sec: float = 0.0
    word_count: int = 0
    line_count: int = 0
    model: str = ""           # human label, e.g. "parakeet-tdt-0.6b-v3 (int8)"
    model_quantization: str = ""
    device_index: int | None = None
    device_name: str = ""     # loopback device display name
    app_version: str = ""
    transcript: list[TranscriptEntry] = field(default_factory=list)
    notes: str = ""
    enhanced: str | None = None


class SessionStore:
    """Writes session files to ``sessions/`` (MD export) and ``sessions/index.db`` (index).

    The MD file remains the human-readable surface; SQLite is the durable
    queryable store with FTS5 search. Both are written together.

    File format (MD)::

        ---
        date: '2026-07-16T14:30:00'
        duration_sec: 1847.3
        word_count: 420
        model: parakeet-tdt-0.6b-v3
        device: '2'
        audio_device: Speakers (Realtek)
        ---

        ## Transcript

        [14:30:02] good morning everyone
        ...

        ## Notes

        - Action item: update docs

        ## Enhanced Transcript

        cleaned text ...
    """

    def __init__(
        self,
        session_dir: Path = Path("sessions"),
        db: SessionDB | None = None,
    ):
        self.session_dir = session_dir
        self.session_dir.mkdir(parents=True, exist_ok=True)
        # Lazily initialised so importing this module doesn't open the DB
        # (useful for unit tests that only care about MD).
        self._db = db

    # ------------------------------------------------------------------
    # Public
    # ------------------------------------------------------------------

    @property
    def db(self) -> SessionDB:
        """Lazy SessionDB accessor — opened on first use."""
        if self._db is None:
            self._db = SessionDB(self.session_dir / "index.db")
        return self._db

    def save(self, data: SessionData, session_id: str | None = None) -> Path:
        """Write a session file, returning the path written.

        Writes both the MD file and a SQLite row. The caller's
        ``session_id`` is the canonical identity: the MD file is written
        as ``sessions/<session_id>.md`` and the SQLite row is UPSERTed on
        that same key. This guarantees one logical session == one file ==
        one DB row, eliminating the duplicate ``_N`` files caused by
        regenerating a timestamp at save time.

        On write failure, attempts a fallback write to the home directory
        so the in-memory session data isn't silently lost, then re-raises.
        """
        if not session_id:
            session_id = datetime.now().strftime("%Y-%m-%d_%H%M%S")
        content = self._build_content(data)
        # Reuse the canonical session_id as the filename stem.
        md_path = self.session_dir / f"{session_id}.md"
        try:
            md_path.write_text(content, encoding="utf-8")
        except OSError as e:
            logger.error("Failed to write session to %s: %s", md_path, e)
            fallback = self._write_fallback(session_id, content)
            raise RuntimeError(
                f"Failed to write session to {md_path}; "
                f"backup saved to {fallback}"
            ) from e

        # Best-effort SQLite index write — log but don't raise on failure
        # so a transient DB issue never loses the MD.
        try:
            self.db.create_session(
                session_id=session_id,
                model=data.model or None,
                device=str(data.device_index) if data.device_index is not None else None,
            )
            self.db.update_session_meta(
                session_id,
                md_path=str(md_path),
                duration_sec=data.duration_sec,
                word_count=data.word_count,
            )
            self.db.append_lines(
                session_id,
                (
                    {
                        "start": e.get("start"),
                        "end": None,
                        "text": e.get("text", ""),
                        "type": e.get("type", "final"),
                    }
                    for e in data.transcript
                    if e.get("text")
                ),
            )
            self.db.end_session(
                session_id,
                duration_sec=data.duration_sec,
                word_count=data.word_count,
            )
        except Exception as exc:  # pylint: disable=broad-except
            logger.warning("Failed to index session %s in SQLite: %s", md_path.name, exc)

        return md_path

    def load(self, path: Path) -> SessionData:
        """Read a session file back into a :class:`SessionData`.

        Only frontmatter and notes/transcript sections present in the file
        are restored; missing sections default to empty.
        """
        raw = path.read_text(encoding="utf-8")
        frontmatter_raw, body = self._split_frontmatter(raw)
        meta = yaml.safe_load(frontmatter_raw) or {}

        transcript = self._parse_transcript_section(body)
        notes = self._parse_named_section(body, "Notes")
        enhanced = self._parse_named_section(body, "Enhanced Transcript")

        return SessionData(
            date=str(meta.get("date", "")),
            duration_sec=float(meta.get("duration_sec", 0.0)),
            word_count=int(meta.get("word_count", 0)),
            model=str(meta.get("model", "")),
            device=str(meta.get("device", "")),
            audio_device=str(meta.get("audio_device", "")),
            transcript=transcript,
            notes=notes or "",
            enhanced=enhanced or None,
        )

    # ------------------------------------------------------------------
    # Internal: writing
    # ------------------------------------------------------------------

    def _build_content(self, data: SessionData) -> str:
        return (
            self._yaml_frontmatter(data)
            + self._transcript_section(data)
            + self._notes_section(data)
            + self._enhanced_section(data)
            + "\n"
        )

    def _write_fallback(self, timestamp: str, content: str) -> Path:
        """Best-effort emergency write so data isn't lost if the primary write fails."""
        fallback_dir = Path.home()
        fallback = fallback_dir / f"talkitdown_session_backup_{timestamp}.md"
        try:
            fallback.write_text(content, encoding="utf-8")
        except OSError as e:
            logger.critical("Fallback write also failed: %s. Session data lost.", e)
        return fallback

    # ------------------------------------------------------------------
    # Index maintenance
    # ------------------------------------------------------------------

    def rebuild_index(self) -> int:
        """Walk ``self.session_dir`` for ``*.md`` files and rebuild the
        SQLite rows from them. Useful if the DB was deleted or corrupted.

        Returns the number of sessions that were (re)indexed.
        """
        count = 0
        for path in sorted(self.session_dir.glob("*.md")):
            try:
                data = self.load(path)
            except Exception as exc:  # pylint: disable=broad-except
                logger.warning("Skipping %s during rebuild: %s", path, exc)
                continue
            session_id = path.stem
            try:
                self.db.create_session(
                    session_id=session_id,
                    model=data.model or None,
                    device=str(data.device_index) if data.device_index is not None else None,
                )
                self.db.update_session_meta(
                    session_id,
                    title=data.date,
                    md_path=str(path),
                    duration_sec=data.duration_sec,
                    word_count=data.word_count,
                )
                self.db.append_lines(
                    session_id,
                    (
                        {
                            "start": e.get("start"),
                            "end": None,
                            "text": e.get("text", ""),
                            "type": "final",
                        }
                        for e in data.transcript
                        if e.get("text")
                    ),
                )
                self.db.end_session(
                    session_id,
                    duration_sec=data.duration_sec,
                    word_count=data.word_count,
                )
                count += 1
            except Exception as exc:  # pylint: disable=broad-except
                logger.warning("DB write failed for %s: %s", path, exc)
        return count

    # ------------------------------------------------------------------
    # Internal: frontmatter
    # ------------------------------------------------------------------

    @staticmethod
    def _yaml_frontmatter(data: SessionData) -> str:
        """Frontmatter that actually describes the session — device name,
        model quantization, app version, timestamps, WPM. The previous
        version had ``model: default`` and ``audio_device: ''`` which made
        every session indistinguishable.
        """
        frontmatter: dict[str, object] = {
            "app_version": data.app_version,
            "started_at": data.started_at,
            "ended_at": data.ended_at,
            "duration_sec": round(data.duration_sec, 1),
            "word_count": data.word_count,
            "line_count": data.line_count,
            "words_per_minute": round(
                data.word_count / (data.duration_sec / 60), 1
            ) if data.duration_sec > 0 else 0.0,
            "model": data.model,
            "model_quantization": data.model_quantization,
            "device_index": data.device_index,
            "device_name": data.device_name,
        }
        # Drop empty optional fields so the frontmatter stays tight.
        frontmatter = {k: v for k, v in frontmatter.items() if v not in (None, "", 0)}
        dumped = yaml.safe_dump(frontmatter, allow_unicode=True, sort_keys=False)
        return f"---\n{dumped}---\n"

    @staticmethod
    def _split_frontmatter(raw: str) -> tuple[str, str]:
        """Split a file's content into (yaml_block, body)."""
        if not raw.startswith("---\n"):
            return "", raw
        end = raw.find("\n---\n", 4)
        if end == -1:
            return "", raw
        return raw[4:end], raw[end + 5 :]

    # ------------------------------------------------------------------
    # Internal: sections (write)
    # ------------------------------------------------------------------

    @staticmethod
    def _format_timestamp(start: float | None) -> str:
        """HH:MM:SS — no milliseconds, no padding cruft."""
        if start is None:
            return ""
        secs = int(float(start))
        h = secs // 3600
        m = (secs % 3600) // 60
        s = secs % 60
        return f"{h:02d}:{m:02d}:{s:02d}"

    @staticmethod
    def _format_duration(sec: float) -> str:
        """`M:SS` for short sessions, `H:MM:SS` for long ones."""
        total = int(sec)
        h = total // 3600
        m = (total % 3600) // 60
        s = total % 60
        if h:
            return f"{h}:{m:02d}:{s:02d}"
        return f"{m}:{s:02d}"

    @staticmethod
    def _dedupe_overlap(entries: list[TranscriptEntry]) -> list[TranscriptEntry]:
        """Strip the leading overlap between consecutive transcript lines.

        The pipeline emits each window's full text and the TUI dedupes the
        most recent line against history. But when we save the whole
        session to MD, older lines can still overlap with newer ones if the
        user kept the app open across many windows. We run a final pass
        here so the MD never shows the same phrase twice in a row.

        For each consecutive pair we look for the longest common subsequence
        (as a contiguous run of words) between the tail of the previous
        line and the head of the next one, and we drop everything in the
        next line up to and including that run.
        """
        if not entries:
            return entries

        def _norm_words(text: str) -> list[str]:
            return [
                "".join(c for c in w.lower() if c.isalnum())
                for w in text.split()
                if any(c.isalnum() for c in w)
            ]

        out: list[TranscriptEntry] = []
        for entry in entries:
            text = (entry.get("text") or "").strip()
            if not text:
                continue
            if out:
                prev_text = out[-1].get("text", "")
                prev_words = _norm_words(prev_text)
                curr_words = _norm_words(text)
                if prev_words and curr_words:
                    tail = prev_words[-20:]
                    head = curr_words[:20]
                    max_check = min(len(tail), len(head))
                    # Try the longest possible match first, descending.
                    best_len = 0
                    for n in range(max_check, 1, -1):
                        if tail[-n:] == head[:n]:
                            best_len = n
                            break
                    if best_len >= 2:
                        # Map back: consume best_len normalized words from
                        # the start of the original text.
                        orig_words = text.split()
                        consumed = 0
                        drop = 0
                        for w in orig_words:
                            wn = "".join(c for c in w.lower() if c.isalnum())
                            if wn:
                                consumed += 1
                            drop += 1
                            if consumed >= best_len:
                                break
                        text = " ".join(orig_words[drop:]).strip()
            if not text:
                continue
            out.append({"start": entry.get("start"), "text": text})
        return out

    def _transcript_section(self, data: SessionData) -> str:
        """Render the transcript as readable bullets with timestamps only
        when there is a noticeable gap (>=5s) or every 30s — keeps the MD
        scannable without burying every line under a `[HH:MM:SS]` prefix.
        """
        if not data.transcript:
            return ""

        entries = self._dedupe_overlap(list(data.transcript))

        header = "## Transcript\n"
        summary = (
            f"_{self._format_duration(data.duration_sec)} · "
            f"{data.word_count} words · {len(entries)} segments_\n\n"
        )

        bullets: list[str] = []
        last_ts: float | None = None
        for entry in entries:
            ts = entry.get("start")
            text = (entry.get("text") or "").strip()
            if not text:
                continue
            show_ts = False
            if ts is not None:
                # Show timestamp on the first line, after a >=5s gap, or every 30s.
                if last_ts is None or (ts - last_ts) >= 5.0:
                    show_ts = True
                elif bullets and not bullets[-1].startswith("- ["):
                    show_ts = True
                if ts is not None and ts - (last_ts or 0) >= 30:
                    show_ts = True
            prefix = f"[{self._format_timestamp(ts)}] " if show_ts else ""
            bullets.append(f"- {prefix}{text}")
            last_ts = ts

        return header + summary + "\n".join(bullets) + "\n"

    @staticmethod
    def _notes_section(data: SessionData) -> str:
        if not data.notes:
            return ""
        return f"\n## Notes\n\n{data.notes}\n"

    @staticmethod
    def _enhanced_section(data: SessionData) -> str:
        if not data.enhanced:
            return ""
        return f"\n## Enhanced Transcript\n\n{data.enhanced}\n"

    # ------------------------------------------------------------------
    # Internal: sections (read)
    # ------------------------------------------------------------------

    @staticmethod
    def _parse_named_section(body: str, heading: str) -> str:
        """Extract the text of a ``## <heading>`` section (until the next '## ' or EOF)."""
        marker = f"## {heading}"
        start = body.find(marker)
        if start == -1:
            return ""
        start += len(marker)
        next_heading = body.find("\n## ", start)
        section = body[start:next_heading] if next_heading != -1 else body[start:]
        return section.strip()

    @staticmethod
    def _parse_transcript_section(body: str) -> list[TranscriptEntry]:
        section = SessionStore._parse_named_section(body, "Transcript")
        if not section:
            return []

        entries: list[TranscriptEntry] = []
        for line in section.splitlines():
            line = line.strip()
            if not line:
                continue
            if line.startswith("[") and "]" in line:
                ts_str, _, text = line.partition("]")
                ts_str = ts_str.lstrip("[")
                start = SessionStore._parse_timestamp(ts_str)
                entries.append({"start": start, "text": text.strip()})
            else:
                entries.append({"start": None, "text": line})
        return entries

    @staticmethod
    def _parse_timestamp(ts_str: str) -> float | None:
        parts = ts_str.split(":")
        if len(parts) != 3:
            return None
        try:
            h, m, s = (int(p) for p in parts)
        except ValueError:
            return None
        return float(h * 3600 + m * 60 + s)