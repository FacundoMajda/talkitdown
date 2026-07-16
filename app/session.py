"""Session persistence — Markdown + SQLite index.

Two outputs, one source of truth:

- **Markdown** (``sessions/<timestamp>.md``) — human-readable, Obsidian-friendly.
- **SQLite** (``app.db``) — queryable, full-text searchable, with FTS5 index.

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
    duration_sec: float = 0.0
    word_count: int = 0
    model: str = ""
    device: str = ""
    audio_device: str = ""
    transcript: list[TranscriptEntry] = field(default_factory=list)
    notes: str = ""
    enhanced: str | None = None


class SessionStore:
    """Writes session files to ``sessions/`` (MD export) and ``app.db`` (index).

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

    def save(self, data: SessionData) -> Path:
        """Write a session file, returning the path written.

        Writes both the MD file and a SQLite row. Collisions on the MD
        filename are handled by appending ``_N`` (e.g. ``_1``, ``_2``)
        to the stem before the ``.md`` extension. Uses atomic exclusive
        creation to avoid races between concurrent writers.

        On write failure, attempts a fallback write to the home directory
        so the in-memory session data isn't silently lost, then re-raises.
        """
        timestamp = datetime.now().strftime("%Y-%m-%d_%H%M%S")
        content = self._build_content(data)

        md_path: Path
        try:
            md_path = self._write_unique(timestamp, content)
        except OSError as e:
            logger.error("Failed to write session to %s: %s", self.session_dir, e)
            fallback = self._write_fallback(timestamp, content)
            raise RuntimeError(
                f"Failed to write session to {self.session_dir}; "
                f"backup saved to {fallback}"
            ) from e

        # Best-effort SQLite index write — log but don't raise on failure
        # so a transient DB issue never loses the MD.
        try:
            session_id = md_path.stem
            self.db.create_session(
                session_id=session_id,
                model=data.model or None,
                device=str(data.device) if data.device else None,
            )
            self.db.update_session_meta(
                session_id,
                title=data.date,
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

    def _write_unique(self, timestamp: str, content: str) -> Path:
        """Atomically create a unique file, incrementing suffix on collision."""
        counter = 0
        while True:
            suffix = f"_{counter}" if counter else ""
            path = self.session_dir / f"{timestamp}{suffix}.md"
            try:
                with path.open("x", encoding="utf-8") as f:
                    f.write(content)
                return path
            except FileExistsError:
                counter += 1
                if counter > 1000:
                    raise OSError(
                        f"Could not find a unique filename after 1000 attempts "
                        f"in {self.session_dir}"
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
                    device=str(data.device) if data.device else None,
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
        frontmatter = {
            "date": data.date,
            "duration_sec": round(data.duration_sec, 1),
            "word_count": data.word_count,
            "model": data.model,
            "device": data.device,
            "audio_device": data.audio_device,
        }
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
        if start is None:
            return ""
        secs = int(float(start))
        h = secs // 3600
        m = (secs % 3600) // 60
        s = secs % 60
        return f"[{h:02d}:{m:02d}:{s:02d}]"

    def _transcript_section(self, data: SessionData) -> str:
        if not data.transcript:
            return ""
        lines = ["## Transcript\n"]
        for entry in data.transcript:
            ts = self._format_timestamp(entry.get("start"))
            text = entry.get("text", "")
            lines.append(f"{ts} {text}".strip())
        return "\n".join(lines) + "\n"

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