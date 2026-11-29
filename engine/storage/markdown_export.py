"""Session persistence — Markdown + SQLite index.

MD is the human-readable export; SQLite is the source of truth with FTS5
search. Both are written together by SessionStore.save.
"""
from __future__ import annotations

import logging
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import TypedDict

import yaml

from engine.storage.sqlite import SessionDB

logger = logging.getLogger(__name__)


class TranscriptEntry(TypedDict, total=False):
    start: float | None
    text: str
    source: str | None


@dataclass
class SessionData:
    """All data required to write a session file."""

    date: str = ""
    started_at: str = ""
    ended_at: str = ""
    duration_sec: float = 0.0
    word_count: int = 0
    line_count: int = 0
    model: str = ""
    model_quantization: str = ""
    device_index: int | None = None
    device_name: str = ""
    app_version: str = ""
    transcript: list[TranscriptEntry] = field(default_factory=list)
    notes: str = ""
    enhanced: str | None = None


def export_to_obsidian(md_path: Path, vault_path: str, output_folder: str) -> Path:
    """Copy an already-written session Markdown file into an Obsidian vault.

    Reuses the exact file talkitdown already generates -- no new format, no
    second serialization path. Raises on any failure (vault disconnected,
    permission error, an output_folder that resolves outside the vault,
    etc.); callers must treat this as a non-fatal, non-blocking secondary
    step, never letting a failure here affect the local session save that
    already happened.
    """
    vault_root = Path(vault_path).resolve()
    dest_dir = (vault_root / output_folder).resolve()
    # output_folder is a user Setting (SettingsSheet's free-text field, not
    # a fixed value), so "../../elsewhere" has to be rejected here rather
    # than trusted to write wherever it points.
    if vault_root != dest_dir and vault_root not in dest_dir.parents:
        raise ValueError(f"output_folder {output_folder!r} escapes the vault root")
    dest_dir.mkdir(parents=True, exist_ok=True)
    dest = dest_dir / md_path.name
    # read_bytes/write_bytes, not read_text/write_text -- text mode
    # normalizes newlines (\r\n -> \n) on Windows, which would silently
    # rewrite the file talkitdown already saved instead of copying it
    # byte-for-byte.
    dest.write_bytes(md_path.read_bytes())
    return dest


class SessionStore:
    """Writes session files to sessions/ (MD export) and index.db (SQLite)."""

    def __init__(
        self,
        session_dir: Path = Path("sessions"),
        db: SessionDB | None = None,
    ):
        self.session_dir = session_dir
        self.session_dir.mkdir(parents=True, exist_ok=True)
        self._db = db

    @property
    def db(self) -> SessionDB:
        if self._db is None:
            self._db = SessionDB(self.session_dir / "index.db")
        return self._db

    def save(self, data: SessionData, session_id: str | None = None, *, end: bool = True) -> Path:
        """Write session to SQLite first (source of truth), then MD export.

        Args:
            end: if True (default), mark the session as ended in SQLite.
                 Pass False when saving mid-session (e.g. Ctrl+S while still
                 capturing) to avoid setting ended_at prematurely.
        """
        if not session_id:
            session_id = datetime.now().strftime("%Y-%m-%d_%H%M%S")
        content = self._build_content(data)
        md_path = self.session_dir / f"{session_id}.md"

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
            if end:
                self.db.end_session(
                    session_id,
                    duration_sec=data.duration_sec,
                    word_count=data.word_count,
                )
        except Exception as exc:
            logger.warning("Failed to index session %s in SQLite: %s", session_id, exc)

        try:
            md_path.write_text(content, encoding="utf-8")
        except OSError as e:
            logger.error("Failed to write session to %s: %s", md_path, e)
            fallback = self._write_fallback(session_id, content)
            raise RuntimeError(
                f"Failed to write session to {md_path}; "
                f"backup saved to {fallback}"
            ) from e

        return md_path

    def load(self, path: Path) -> SessionData:
        """Read a session file back into SessionData."""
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
            device_index=meta.get("device_index"),
            device_name=str(meta.get("device_name", "")),
            transcript=transcript,
            notes=notes or "",
            enhanced=enhanced or None,
        )

    # Internal: writing

    def _build_content(self, data: SessionData) -> str:
        return (
            self._yaml_frontmatter(data)
            + self._transcript_section(data)
            + self._notes_section(data)
            + self._enhanced_section(data)
            + "\n"
        )

    def _write_fallback(self, timestamp: str, content: str) -> Path:
        fallback_dir = Path.home()
        fallback = fallback_dir / f"talkitdown_session_backup_{timestamp}.md"
        try:
            fallback.write_text(content, encoding="utf-8")
        except OSError as e:
            logger.critical("Fallback write also failed: %s. Session data lost.", e)
        return fallback

    # Index maintenance

    def rebuild_index(self) -> int:
        """Walk session_dir for *.md files and rebuild SQLite rows."""
        count = 0
        for path in sorted(self.session_dir.glob("*.md")):
            try:
                data = self.load(path)
            except Exception as exc:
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
            except Exception as exc:
                logger.warning("DB write failed for %s: %s", path, exc)
        return count

    # Internal: frontmatter

    @staticmethod
    def _yaml_frontmatter(data: SessionData) -> str:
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
        frontmatter = {k: v for k, v in frontmatter.items() if v not in (None, "", 0)}
        dumped = yaml.safe_dump(frontmatter, allow_unicode=True, sort_keys=False)
        return f"---\n{dumped}---\n"

    @staticmethod
    def _split_frontmatter(raw: str) -> tuple[str, str]:
        if not raw.startswith("---\n"):
            return "", raw
        end = raw.find("\n---\n", 4)
        if end == -1:
            return "", raw
        return raw[4:end], raw[end + 5 :]

    # Internal: sections (write)

    @staticmethod
    def _format_timestamp(start: float | None) -> str:
        if start is None:
            return ""
        secs = int(float(start))
        h = secs // 3600
        m = (secs % 3600) // 60
        s = secs % 60
        return f"{h:02d}:{m:02d}:{s:02d}"

    @staticmethod
    def _format_duration(sec: float) -> str:
        total = int(sec)
        h = total // 3600
        m = (total % 3600) // 60
        s = total % 60
        if h:
            return f"{h}:{m:02d}:{s:02d}"
        return f"{m}:{s:02d}"

    @staticmethod
    def _dedupe_overlap(entries: list[TranscriptEntry]) -> list[TranscriptEntry]:
        """Strip leading overlap between consecutive transcript lines.

        Pipeline windows overlap, so adjacent lines may repeat phrases. Finds
        the longest common tail/head word run between each pair and drops it.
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
            # Only compare adjacent entries from the SAME source -- each
            # source's pipeline chain already dedupes its own sliding-window
            # overlap independently (see pipeline.py's per-chain
            # _strip_prefix). Comparing across sources would risk stripping
            # words from one speaker just because the other said something
            # with a similar trailing/leading phrase.
            if out and out[-1].get("source") == entry.get("source"):
                prev_text = out[-1].get("text", "")
                prev_words = _norm_words(prev_text)
                curr_words = _norm_words(text)
                if prev_words and curr_words:
                    tail = prev_words[-20:]
                    head = curr_words[:20]
                    max_check = min(len(tail), len(head))
                    best_len = 0
                    for n in range(max_check, 1, -1):
                        if tail[-n:] == head[:n]:
                            best_len = n
                            break
                    if best_len >= 2:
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
            # source must survive this rebuild -- both _transcript_section's
            # mark_source check AND this same loop's own out[-1].get("source")
            # comparison on the NEXT entry depend on it still being here.
            out.append({"start": entry.get("start"), "text": text, "source": entry.get("source")})
        return out

    def _transcript_section(self, data: SessionData) -> str:
        """Render transcript as bullets with timestamps on gaps >=5s or every 30s."""
        if not data.transcript:
            return ""

        entries = self._dedupe_overlap(list(data.transcript))

        header = "## Transcript\n"
        summary = (
            f"_{self._format_duration(data.duration_sec)} · "
            f"{data.word_count} words · {len(entries)} segments_\n\n"
        )

        # Only mark source when the session actually mixed both -- a
        # single-source session's export stays exactly as before, no
        # visual noise for the common case.
        sources_present = {e.get("source") for e in entries if e.get("source")}
        mark_source = len(sources_present) > 1

        bullets: list[str] = []
        last_ts: float | None = None
        for entry in entries:
            ts = entry.get("start")
            text = (entry.get("text") or "").strip()
            if not text:
                continue
            show_ts = False
            if ts is not None:
                if last_ts is None or (ts - last_ts) >= 5.0:
                    show_ts = True
                elif bullets and not bullets[-1].startswith("- ["):
                    show_ts = True
                if ts is not None and ts - (last_ts or 0) >= 30:
                    show_ts = True
            prefix = f"[{self._format_timestamp(ts)}] " if show_ts else ""
            source_tag = "**[You]** " if mark_source and entry.get("source") == "microphone" else ""
            bullets.append(f"- {prefix}{source_tag}{text}")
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

    # Internal: sections (read)

    @staticmethod
    def _parse_named_section(body: str, heading: str) -> str:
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
