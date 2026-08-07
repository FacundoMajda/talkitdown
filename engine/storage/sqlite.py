"""SQLite session index — durable, queryable history for every session.

MD files are the human-readable export; this DB is the source of truth.
WAL mode, per-thread connections, retry with jitter on lock contention.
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

from engine.storage.migrations import MIGRATIONS, run_migrations

logger = logging.getLogger(__name__)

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
    capture_active  INTEGER NOT NULL DEFAULT 0,
    is_auto_title   INTEGER NOT NULL DEFAULT 1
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

CREATE VIRTUAL TABLE IF NOT EXISTS transcript_fts USING fts5(
    text,
    tokenize='unicode61 remove_diacritics 2'
);

CREATE TABLE IF NOT EXISTS prefs (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
"""

CURRENT_SCHEMA_VERSION = 3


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
    is_auto_title: bool = True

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
    """Session row joined with a content preview."""

    row: SessionRow
    preview: str
    line_count: int


class SessionDB:
    """Thread-safe SQLite session index. One instance per process."""

    def __init__(self, db_path: Path | str = Path("sessions") / "index.db"):
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._local = threading.local()
        self._all_conns: list[sqlite3.Connection] = []
        self._all_conns_lock = threading.Lock()
        conn = self._conn()
        try:
            self._init_schema(conn)
            conn.commit()
        finally:
            conn.close()
        self._local.conn = None

    def _conn(self) -> sqlite3.Connection:
        conn = getattr(self._local, "conn", None)
        if conn is None:
            conn = sqlite3.connect(
                str(self.db_path),
                isolation_level=None,
                check_same_thread=False,
                timeout=1.0,
            )
            conn.execute("PRAGMA journal_mode=WAL")
            conn.execute("PRAGMA foreign_keys=ON")
            conn.row_factory = sqlite3.Row
            self._local.conn = conn
            with self._all_conns_lock:
                self._all_conns.append(conn)
        return conn

    def close(self) -> None:
        """Close the current thread's connection."""
        conn = getattr(self._local, "conn", None)
        if conn is not None:
            try:
                conn.close()
            except sqlite3.Error:
                pass
            with self._all_conns_lock:
                try:
                    self._all_conns.remove(conn)
                except ValueError:
                    pass
        self._local.conn = None

    def close_all(self) -> None:
        """Close every connection opened by any thread. Call at process shutdown."""
        with self._all_conns_lock:
            for conn in self._all_conns:
                try:
                    conn.close()
                except sqlite3.Error:
                    pass
            self._all_conns.clear()
        self._local.conn = None

    @contextmanager
    def transaction(self):
        """Atomic write with retries on lock contention (up to 15 attempts)."""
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
                    time.sleep(0.02 + random.random() * 0.13)
                    continue
                raise
        raise RuntimeError(
            f"DB lock contention after 15 attempts: {last_error}"
        ) from last_error

    def _init_schema(self, conn: sqlite3.Connection) -> None:
        conn.executescript(SCHEMA)
        row = conn.execute("SELECT version FROM schema_version").fetchone()
        if row is None:
            # Fresh DB or legacy DB predating the schema_version table.
            # The SCHEMA block above CREATE IF NOT EXISTS's every column
            # we know about today (including the ones that used to need
            # ALTER TABLE), so a fresh install lands directly at
            # CURRENT_SCHEMA_VERSION with no migrations to run.
            conn.execute(
                "INSERT INTO schema_version(version) VALUES (?)",
                (CURRENT_SCHEMA_VERSION,),
            )
            return
        # Existing DB: replay any migrations that post-date its recorded
        # version. Each migration is append-only and runs in its own
        # implicit transaction (see engine.storage.migrations).
        if int(row["version"]) < CURRENT_SCHEMA_VERSION:
            run_migrations(conn)

    # Session lifecycle

    def create_session(
        self,
        *,
        session_id: str,
        model: str | None = None,
        device: str | None = None,
        title: str | None = None,
    ) -> SessionRow:
        """Insert a new session row (idempotent via INSERT OR IGNORE)."""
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
            if conn.execute("SELECT changes()").fetchone()[0] == 0:
                logger.debug("Session %s already exists — reusing row", session_id)
        return self.get_session(session_id)

    def end_session(self, session_id: str, *, duration_sec: float = 0.0, word_count: int = 0) -> None:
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
        """Hard-delete a session, transcript lines, FTS index, and MD file.

        SQL deletes run first (source of truth). MD file is removed after
        so a failed SQL delete doesn't orphan a deleted file."""
        row = self.get_session(session_id)
        md_path = Path(row.md_path) if (row is not None and row.md_path) else None
        with self.transaction() as conn:
            conn.execute("DELETE FROM transcript_fts WHERE rowid IN "
                         "(SELECT id FROM transcript_lines WHERE session_id = ?)", (session_id,))
            conn.execute("DELETE FROM transcript_lines WHERE session_id = ?", (session_id,))
            conn.execute("DELETE FROM sessions WHERE id = ?", (session_id,))
        if md_path is not None:
            try:
                md_path.unlink(missing_ok=True)
            except OSError:
                logger.debug("Could not remove MD file %s after session delete", md_path)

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
        is_auto_title: bool | None = None,
    ) -> None:
        """Patch session metadata (only non-None fields are written)."""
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
        if is_auto_title is not None:
            fields["is_auto_title"] = 1 if is_auto_title else 0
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

    # Transcript lines

    def append_lines(
        self,
        session_id: str,
        lines: Iterable[dict],
    ) -> None:
        """Bulk insert transcript lines + auto-update FTS index."""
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
        """FTS5 search across all transcript lines, grouped by session."""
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

    # Preferences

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

    # Stats

    def stats(self) -> dict:
        conn = self._conn()
        return {
            "sessions": conn.execute("SELECT COUNT(*) AS n FROM sessions").fetchone()["n"],
            "lines":    conn.execute("SELECT COUNT(*) AS n FROM transcript_lines").fetchone()["n"],
            "db_size_bytes": self.db_path.stat().st_size if self.db_path.exists() else 0,
            "schema_version": conn.execute("SELECT version FROM schema_version").fetchone()["version"],
        }

    # Maintenance

    _VACUUM_INTERVAL_DAYS = 7

    def maybe_vacuum(self) -> bool:
        """Run VACUUM if last run was more than 7 days ago. Returns True if vacuumed."""
        last_raw = self.get_pref("last_vacuum_epoch")
        now = time.time()
        if last_raw is not None:
            try:
                if now - float(last_raw) < self._VACUUM_INTERVAL_DAYS * 86400:
                    return False
            except (ValueError, TypeError):
                pass
        try:
            self._conn().execute("VACUUM")
            self.set_pref("last_vacuum_epoch", str(now))
            logger.debug("VACUUM completed")
            return True
        except sqlite3.Error as exc:
            logger.debug("VACUUM failed: %s", exc)
            return False


# Helpers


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
        is_auto_title=bool(row["is_auto_title"]) if row["is_auto_title"] is not None else True,
    )


_FTS5_RESERVED = {
    'AND', 'OR', 'NOT', 'NEAR',
}


def _sanitize_fts5(query: str) -> str:
    """Tokenize user query for FTS5 MATCH — wraps each term in quotes joined by OR."""
    tokens: list[str] = []
    for raw in query.replace('"', " ").split():
        if raw.upper() in _FTS5_RESERVED:
            continue
        if not raw:
            continue
        tokens.append(f'"{raw}"')
    return " OR ".join(tokens) if tokens else ""
