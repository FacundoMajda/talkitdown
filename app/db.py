"""SQLite session index — durable, queryable history of every session.

The Markdown files in ``sessions/`` remain the human-readable export, but this
DB is the source of truth. WAL mode gives us concurrent readers (the TUI while
capture writes) plus one writer. We use a 1s busy_timeout plus application-
level retry with jitter for lock contention.

Schema overview::

    sessions(id, started_at, ended_at, model, device, word_count,
             duration_sec, title, md_path)
    transcript_lines(id, session_id, start_sec, end_sec, text, type)
    transcript_fts  -- FTS5 index over transcript_lines.text for /-style search
    prefs(key, value)  -- user preferences (default device/model/etc.)
    schema_version(version)  -- single-row migration tracker
"""
from __future__ import annotations

import json
import logging
import random
import sqlite3
import threading
import time
from contextlib import contextmanager
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Iterable

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Schema
# ---------------------------------------------------------------------------

SCHEMA = """
CREATE TABLE IF NOT EXISTS schema_version (
    version INTEGER NOT NULL PRIMARY KEY
);

CREATE TABLE IF NOT EXISTS sessions (
    id              TEXT PRIMARY KEY,
    started_at      REAL NOT NULL,
    ended_at        REAL,
    model           TEXT,
    device          TEXT,
    word_count      INTEGER NOT NULL DEFAULT 0,
    duration_sec    REAL NOT NULL DEFAULT 0,
    title           TEXT,
    md_path         TEXT,
    notes           TEXT,
    enhanced        TEXT,
    elapsed_sec     REAL NOT NULL DEFAULT 0,
    capture_active  INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_sessions_started ON sessions(started_at DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_ended   ON sessions(ended_at DESC);

CREATE TABLE IF NOT EXISTS transcript_lines (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id  TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    start_sec   REAL,
    end_sec     REAL,
    text        TEXT NOT NULL,
    type        TEXT NOT NULL DEFAULT 'final',
    created_at  REAL NOT NULL DEFAULT (julianday('now'))
);
CREATE INDEX IF NOT EXISTS idx_lines_session ON transcript_lines(session_id, id);

-- Inline FTS5 (no external content) so snippet() works in joins/transactions.
CREATE VIRTUAL TABLE IF NOT EXISTS transcript_fts USING fts5(
    text,
    tokenize='unicode61 remove_diacritics 2'
);
-- Map FTS rowid ↔ transcript_lines.id explicitly via rowid aliasing at insert
-- time (we keep FTS rowid == transcript_lines.id).

CREATE TABLE IF NOT EXISTS prefs (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
"""

CURRENT_SCHEMA_VERSION = 2


@dataclass
class SessionRow:
    """Lightweight projection of a sessions row."""

    id: str
    started_at: float
    ended_at: float | None
    model: str | None
    device: str | None
    word_count: int
    duration_sec: float
    title: str | None
    md_path: str | None
    notes: str | None = None
    enhanced: str | None = None
    elapsed_sec: float = 0.0
    capture_active: bool = False

    @property
    def started_iso(self) -> str:
        return datetime.fromtimestamp(self.started_at).isoformat(timespec="seconds")

    @property
    def ended_iso(self) -> str | None:
        if self.ended_at is None:
            return None
        return datetime.fromtimestamp(self.ended_at).isoformat(timespec="seconds")


@dataclass
class SessionSummary:
    """Session row joined with a content preview, for list views."""

    row: SessionRow
    preview: str  # first ~60 chars of transcript
    line_count: int


# ---------------------------------------------------------------------------
# Store
# ---------------------------------------------------------------------------


class SessionDB:
    """Thread-safe SQLite session index.

    One instance per process. Connections are per-thread (sqlite3 default in
    Python) so callers don't need to lock around transactions. Lock contention
    is handled by ``busy_timeout`` + small application-level retries.
    """

    def __init__(self, db_path: Path | str = Path("sessions") / "index.db"):
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._local = threading.local()
        # Eager init — guarantee schema exists on first connection.
        conn = self._conn()
        try:
            self._init_schema(conn)
            conn.commit()
        finally:
            conn.close()
        # Drop the connection reference so the next _conn() opens a fresh
        # one with our schema in place.
        self._local.conn = None

    # ------------------------------------------------------------------
    # Connection plumbing
    # ------------------------------------------------------------------

    def _conn(self) -> sqlite3.Connection:
        """Per-thread sqlite3 connection."""
        conn = getattr(self._local, "conn", None)
        if conn is None:
            conn = sqlite3.connect(
                str(self.db_path),
                isolation_level=None,  # autocommit; we use explicit BEGIN
                check_same_thread=False,
                timeout=1.0,  # busy_timeout
            )
            conn.execute("PRAGMA journal_mode=WAL")
            conn.execute("PRAGMA foreign_keys=ON")
            conn.row_factory = sqlite3.Row
            self._local.conn = conn
        return conn

    def close(self) -> None:
        """Close all per-thread connections so the file lock is released.

        Essential on Windows, where an open sqlite3 handle keeps ``index.db``
        (and its ``-wal``/``-shm`` siblings) locked and prevents deletion or
        move of the directory. Called on app shutdown and from tests.
        """
        conn = getattr(self._local, "conn", None)
        if conn is not None:
            try:
                conn.close()
            except sqlite3.Error:
                pass
        self._local.conn = None

    @contextmanager
    def transaction(self):
        """Atomic write transaction with retries on lock contention.

        Yields the connection; commits on success, rolls back on exception.
        Retries with jitter up to 15 times (matching hermes-agent's pattern).
        """
        last_error: Exception | None = None
        for attempt in range(15):
            try:
                conn = self._conn()
                conn.execute("BEGIN IMMEDIATE")
                try:
                    yield conn
                    conn.execute("COMMIT")
                    return
                except Exception:
                    conn.execute("ROLLBACK")
                    raise
            except sqlite3.OperationalError as exc:
                if "locked" in str(exc).lower() or "busy" in str(exc).lower():
                    last_error = exc
                    time.sleep(0.02 + random.random() * 0.13)  # 20–150ms jitter
                    continue
                raise
        raise RuntimeError(
            f"DB lock contention after 15 attempts: {last_error}"
        ) from last_error

    def _init_schema(self, conn: sqlite3.Connection) -> None:
        conn.executescript(SCHEMA)
        row = conn.execute("SELECT version FROM schema_version").fetchone()
        if row is None:
            conn.execute(
                "INSERT INTO schema_version(version) VALUES (?)",
                (CURRENT_SCHEMA_VERSION,),
            )
            return
        # Migrate older DBs that lack the resume columns (added in v2).
        cols = {r["name"] for r in conn.execute("PRAGMA table_info(sessions)")}
        for col, ddl in (
            ("notes", "ALTER TABLE sessions ADD COLUMN notes TEXT"),
            ("enhanced", "ALTER TABLE sessions ADD COLUMN enhanced TEXT"),
            ("elapsed_sec", "ALTER TABLE sessions ADD COLUMN elapsed_sec REAL NOT NULL DEFAULT 0"),
            ("capture_active", "ALTER TABLE sessions ADD COLUMN capture_active INTEGER NOT NULL DEFAULT 0"),
        ):
            if col not in cols:
                conn.execute(ddl)

    # ------------------------------------------------------------------
    # Session lifecycle
    # ------------------------------------------------------------------

    def create_session(
        self,
        *,
        session_id: str,
        model: str | None = None,
        device: str | None = None,
        title: str | None = None,
    ) -> SessionRow:
        """Insert a new empty session row.

        Idempotent via ``INSERT OR IGNORE`` on PK collision. Returns the
        canonical :class:`SessionRow` (loaded back from the DB).
        """
        now = time.time()
        with self.transaction() as conn:
            conn.execute(
                """
                INSERT OR IGNORE INTO sessions
                    (id, started_at, model, device, title)
                VALUES (?, ?, ?, ?, ?)
                """,
                (session_id, now, model, device, title),
            )
        return self.get_session(session_id)  # type: ignore[return-value]

    def end_session(self, session_id: str, *, duration_sec: float = 0.0, word_count: int = 0) -> None:
        """Mark a session as ended."""
        with self.transaction() as conn:
            conn.execute(
                """
                UPDATE sessions
                SET ended_at = ?, duration_sec = ?, word_count = ?
                WHERE id = ?
                """,
                (time.time(), duration_sec, word_count, session_id),
            )

    def delete_session(self, session_id: str) -> None:
        """Hard-delete a session and all its transcript lines (cascade).

        Also removes the Markdown export if its path is recorded, so the
        on-disk history stays consistent with the index.
        """
        row = self.get_session(session_id)
        if row is not None and row.md_path:
            try:
                Path(row.md_path).unlink(missing_ok=True)
            except OSError:
                pass
        with self.transaction() as conn:
            conn.execute("DELETE FROM transcript_lines WHERE session_id = ?", (session_id,))
            conn.execute("DELETE FROM transcript_fts WHERE rowid IN "
                         "(SELECT id FROM transcript_lines WHERE session_id = ?)", (session_id,))
            conn.execute("DELETE FROM sessions WHERE id = ?", (session_id,))

    def update_session_meta(
        self,
        session_id: str,
        *,
        title: str | None = None,
        md_path: str | None = None,
        duration_sec: float | None = None,
        word_count: int | None = None,
        notes: str | None = None,
        enhanced: str | None = None,
        elapsed_sec: float | None = None,
        capture_active: bool | None = None,
    ) -> None:
        """Patch session metadata. Only non-None fields are written."""
        fields: dict[str, object] = {}
        if title is not None:
            fields["title"] = title
        if md_path is not None:
            fields["md_path"] = md_path
        if duration_sec is not None:
            fields["duration_sec"] = duration_sec
        if word_count is not None:
            fields["word_count"] = word_count
        if notes is not None:
            fields["notes"] = notes
        if enhanced is not None:
            fields["enhanced"] = enhanced
        if elapsed_sec is not None:
            fields["elapsed_sec"] = elapsed_sec
        if capture_active is not None:
            fields["capture_active"] = 1 if capture_active else 0
        if not fields:
            return
        assignments = ", ".join(f"{k} = ?" for k in fields)
        values = list(fields.values()) + [session_id]
        with self.transaction() as conn:
            conn.execute(
                f"UPDATE sessions SET {assignments} WHERE id = ?",
                values,
            )

    def get_session(self, session_id: str) -> SessionRow | None:
        conn = self._conn()
        row = conn.execute(
            "SELECT * FROM sessions WHERE id = ?", (session_id,)
        ).fetchone()
        if row is None:
            return None
        return _row_to_session(row)

    def list_sessions(self, limit: int = 50) -> list[SessionSummary]:
        """Most recently started first, with transcript preview + line count."""
        conn = self._conn()
        rows = conn.execute(
            """
            SELECT s.*,
                   COALESCE(
                       (SELECT SUBSTR(text, 1, 60)
                        FROM transcript_lines
                        WHERE session_id = s.id
                        ORDER BY id ASC LIMIT 1),
                       ''
                   ) AS preview,
                   COALESCE(
                       (SELECT COUNT(*) FROM transcript_lines
                        WHERE session_id = s.id),
                       0
                   ) AS line_count
            FROM sessions s
            ORDER BY started_at DESC
            LIMIT ?
            """,
            (limit,),
        ).fetchall()
        return [
            SessionSummary(
                row=_row_to_session(r),
                preview=r["preview"],
                line_count=r["line_count"],
            )
            for r in rows
        ]

    def most_recent(self) -> SessionRow | None:
        return next((s.row for s in self.list_sessions(limit=1)), None)

    # ------------------------------------------------------------------
    # Transcript lines
    # ------------------------------------------------------------------

    def append_lines(
        self,
        session_id: str,
        lines: Iterable[dict],
    ) -> None:
        """Bulk insert transcript lines + auto-update FTS index.

        Each ``lines`` item must have ``text`` and may have ``start``,
        ``end``, ``type``. Designed to be called periodically (e.g. every
        few seconds) to amortize the write cost.
        """
        rows = [
            (
                session_id,
                ln.get("start"),
                ln.get("end"),
                ln["text"],
                ln.get("type", "final"),
            )
            for ln in lines
            if ln.get("text")
        ]
        if not rows:
            return
        with self.transaction() as conn:
            # Insert lines and capture their rowids via last_insert_rowid().
            conn.executemany(
                """
                INSERT INTO transcript_lines
                    (session_id, start_sec, end_sec, text, type)
                VALUES (?, ?, ?, ?, ?)
                """,
                rows,
            )
            last_id = conn.execute("SELECT last_insert_rowid()").fetchone()[0]
            first_id = last_id - len(rows) + 1
            # Mirror into FTS — rowid == lines.id so search() can join cleanly.
            fts_rows = [
                (row_id, t)
                for row_id, t in zip(range(first_id, last_id + 1),
                                      (rows[i][3] for i in range(len(rows))))
            ]
            conn.executemany(
                "INSERT INTO transcript_fts(rowid, text) VALUES (?, ?)",
                fts_rows,
            )

    def get_transcript(self, session_id: str) -> list[dict]:
        conn = self._conn()
        rows = conn.execute(
            """
            SELECT id, start_sec, end_sec, text, type
            FROM transcript_lines
            WHERE session_id = ?
            ORDER BY id ASC
            """,
            (session_id,),
        ).fetchall()
        return [dict(r) for r in rows]

    def search(self, query: str, limit: int = 50) -> list[SessionSummary]:
        """Full-text search over all transcript lines; grouped by session.

        For each matching session we attach the *earliest* matching line's
        text (truncated) as the preview. ``snippet()`` is unreliable across
        contexts so we read the actual row instead.
        """
        if not query.strip():
            return self.list_sessions(limit=limit)
        fts_q = _sanitize_fts5(query)
        if not fts_q:
            return []
        conn = self._conn()
        rows = conn.execute(
            """
            SELECT s.*,
                   COUNT(DISTINCT tl.id) AS hit_count,
                   MIN(tl.id) AS first_hit_id
            FROM transcript_fts
            JOIN transcript_lines tl ON tl.id = transcript_fts.rowid
            JOIN sessions s         ON s.id = tl.session_id
            WHERE transcript_fts MATCH ?
            GROUP BY s.id
            ORDER BY hit_count DESC, s.started_at DESC
            LIMIT ?
            """,
            (fts_q, limit),
        ).fetchall()
        summaries: list[SessionSummary] = []
        for r in rows:
            preview_row = conn.execute(
                "SELECT text FROM transcript_lines WHERE id = ?",
                (r["first_hit_id"],),
            ).fetchone()
            preview = (preview_row["text"] if preview_row else "")[:80]
            summaries.append(
                SessionSummary(
                    row=_row_to_session(r),
                    preview=preview,
                    line_count=r["hit_count"],
                )
            )
        return summaries

    # ------------------------------------------------------------------
    # Preferences
    # ------------------------------------------------------------------

    def get_pref(self, key: str, default: str | None = None) -> str | None:
        row = self._conn().execute(
            "SELECT value FROM prefs WHERE key = ?", (key,)
        ).fetchone()
        return row["value"] if row else default

    def set_pref(self, key: str, value: str) -> None:
        with self.transaction() as conn:
            conn.execute(
                """
                INSERT INTO prefs(key, value) VALUES (?, ?)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value
                """,
                (key, value),
            )

    def get_all_prefs(self) -> dict[str, str]:
        rows = self._conn().execute("SELECT key, value FROM prefs").fetchall()
        return {r["key"]: r["value"] for r in rows}

    # ------------------------------------------------------------------
    # Stats
    # ------------------------------------------------------------------

    def stats(self) -> dict:
        """Quick overview — useful for an info command."""
        conn = self._conn()
        return {
            "sessions": conn.execute("SELECT COUNT(*) AS n FROM sessions").fetchone()["n"],
            "lines":    conn.execute("SELECT COUNT(*) AS n FROM transcript_lines").fetchone()["n"],
            "db_size_bytes": self.db_path.stat().st_size if self.db_path.exists() else 0,
            "schema_version": conn.execute("SELECT version FROM schema_version").fetchone()["version"],
        }


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _row_to_session(row: sqlite3.Row) -> SessionRow:
    return SessionRow(
        id=row["id"],
        started_at=row["started_at"],
        ended_at=row["ended_at"],
        model=row["model"],
        device=row["device"],
        word_count=row["word_count"],
        duration_sec=row["duration_sec"],
        title=row["title"],
        md_path=row["md_path"],
        notes=row["notes"],
        enhanced=row["enhanced"],
        elapsed_sec=row["elapsed_sec"] if row["elapsed_sec"] is not None else 0.0,
        capture_active=bool(row["capture_active"]),
    )


# FTS5 reserved operators we strip from user input. Anything else, including
# common punctuation, is preserved so users can paste phrases naturally.
_FTS5_RESERVED = {
    'AND', 'OR', 'NOT', 'NEAR',
}


def _sanitize_fts5(query: str) -> str:
    """Turn a user query into something FTS5 MATCH will accept without error.

    - Wraps each token in double quotes
    - Drops FTS5 reserved words (``AND``, ``OR``, ``NOT``, ``NEAR``)
    - Joins with ``OR`` so *any* term can match (best for recall in a
      transcript search across many lines — a query like "Argentina kickoff"
      should find both words even if they appear in different lines)

    Examples:

        >>> _sanitize_fts5('kafka error')
        '"kafka" OR "error"'

        >>> _sanitize_fts5('fix auth bug')
        '"fix" OR "auth" OR "bug"'

        >>> _sanitize_fts5('hello AND')
        '"hello"'
    """
    tokens: list[str] = []
    for raw in query.replace('"', " ").split():
        if raw.upper() in _FTS5_RESERVED:
            continue
        if not raw:
            continue
        tokens.append(f'"{raw}"')
    return " OR ".join(tokens) if tokens else ""
