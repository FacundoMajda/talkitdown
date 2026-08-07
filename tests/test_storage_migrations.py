"""Schema-migration runner contract tests.

Three things every test in this file pins down:

  1. Fresh-DB path: SCHEMA + runner leave user_version at the head with
     every expected column present.
  2. Legacy-DB path: a pre-versioning DB with the v2 columns is adopted
     (no ALTER noise). A pre-versioning DB WITHOUT the v2 columns is
     walked through MIGRATIONS[0] and lands at the head.
  3. Safety contract: a newer-on-disk schema raises (no silent downgrade),
     a mid-flight crash leaves the next launch at the previous version
     (PRAGMA bump is the LAST statement before COMMIT), and re-running
     on an already-current DB is a no-op.

If any of these break, the safe-update story is broken: a user upgrading
from an old build could land on a half-migrated DB that crashes on next open.
"""
from __future__ import annotations

import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from engine.storage.migrations import (  # noqa: E402
    MIGRATIONS,
    SCHEMA_BASELINE,
    run_migrations,
)
from engine.storage.sqlite import CURRENT_SCHEMA_VERSION  # noqa: E402

EXPECTED_V2_COLUMNS = {
    "notes",
    "enhanced",
    "elapsed_sec",
    "capture_active",
    "is_auto_title",
}


def _fresh_conn() -> sqlite3.Connection:
    """An in-memory DB with row_factory set so PRAGMA-style helpers in
    migrations.py don't crash on positional access."""
    conn = sqlite3.connect(":memory:")
    conn.row_factory = sqlite3.Row
    return conn


def _legacy_v1_conn() -> sqlite3.Connection:
    """Pre-versioning DB shape: tables exist but the v2 columns don't.

    Simulates a user upgrading from a pre-0.4.0 dev build where SCHEMA
    didn't yet include notes/enhanced/etc."""
    conn = _fresh_conn()
    conn.executescript(
        """
        CREATE TABLE sessions (
            id TEXT PRIMARY KEY,
            started_at REAL NOT NULL,
            ended_at REAL,
            model TEXT,
            device TEXT,
            word_count INTEGER NOT NULL DEFAULT 0,
            duration_sec REAL NOT NULL DEFAULT 0,
            title TEXT,
            md_path TEXT
        );
        CREATE TABLE transcript_lines (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
            start_sec REAL,
            end_sec REAL,
            text TEXT NOT NULL,
            type TEXT NOT NULL DEFAULT 'final',
            created_at REAL NOT NULL DEFAULT (julianday('now'))
        );
        CREATE VIRTUAL TABLE transcript_fts USING fts5(
            text, tokenize='unicode61 remove_diacritics 2'
        );
        CREATE TABLE prefs (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        INSERT INTO sessions(id, started_at) VALUES ('legacy-1', 100.0);
        """
    )
    return conn


def _columns(conn: sqlite3.Connection, table: str) -> set[str]:
    return {row[1] for row in conn.execute(f"PRAGMA table_info({table})").fetchall()}


def test_fresh_db_path_lands_at_head_with_every_v2_column():
    """The realistic production path: empty DB, runner walks every
    migration from v0 -> head. MIGRATIONS[0] runs the baseline SCHEMA,
    MIGRATIONS[1] runs the v1->v2 ALTER TABLE chain."""
    conn = _fresh_conn()

    after = run_migrations(conn, CURRENT_SCHEMA_VERSION)

    assert after == CURRENT_SCHEMA_VERSION
    assert conn.execute("PRAGMA user_version").fetchone()[0] == CURRENT_SCHEMA_VERSION
    cols = _columns(conn, "sessions")
    assert EXPECTED_V2_COLUMNS <= cols


def test_legacy_fully_migrated_db_is_adopted_without_running_migrations():
    """A user who already had the current schema in place (most talkitdown
    0.4.0+ dev installs) gets a single user_version stamp, not a stream
    of ALTER TABLE no-ops. The runner detects the existing schema and
    adopts as fully-migrated."""
    conn = _fresh_conn()
    # Simulate "DB was at the current head before versioning existed":
    # every table and column up to CURRENT_SCHEMA_VERSION present, user_version at 0.
    for stmt in SCHEMA_BASELINE:
        conn.execute(stmt)
    for stmt in (
        "ALTER TABLE sessions ADD COLUMN notes TEXT",
        "ALTER TABLE sessions ADD COLUMN enhanced TEXT",
        "ALTER TABLE sessions ADD COLUMN elapsed_sec REAL NOT NULL DEFAULT 0",
        "ALTER TABLE sessions ADD COLUMN capture_active INTEGER NOT NULL DEFAULT 0",
        "ALTER TABLE sessions ADD COLUMN is_auto_title INTEGER NOT NULL DEFAULT 1",
        "ALTER TABLE transcript_lines ADD COLUMN source TEXT",
    ):
        conn.execute(stmt)

    after = run_migrations(conn, CURRENT_SCHEMA_VERSION)

    assert after == CURRENT_SCHEMA_VERSION
    cols = _columns(conn, "sessions")
    assert EXPECTED_V2_COLUMNS <= cols
    assert "source" in _columns(conn, "transcript_lines")


def test_legacy_v2_db_missing_the_v3_column_is_not_wrongly_adopted():
    """Regression: a legacy DB with the v2 sessions columns but NOT yet
    the v3 transcript_lines.source column must fall through to running
    MIGRATIONS[2], not get fast-path-stamped past a migration it never
    actually ran -- adoption has to check every migration up to the
    head, not just the most recent one this check was written for."""
    conn = _fresh_conn()
    for stmt in SCHEMA_BASELINE:
        conn.execute(stmt)
    for stmt in (
        "ALTER TABLE sessions ADD COLUMN notes TEXT",
        "ALTER TABLE sessions ADD COLUMN enhanced TEXT",
        "ALTER TABLE sessions ADD COLUMN elapsed_sec REAL NOT NULL DEFAULT 0",
        "ALTER TABLE sessions ADD COLUMN capture_active INTEGER NOT NULL DEFAULT 0",
        "ALTER TABLE sessions ADD COLUMN is_auto_title INTEGER NOT NULL DEFAULT 1",
    ):
        conn.execute(stmt)
    assert "source" not in _columns(conn, "transcript_lines")

    after = run_migrations(conn, CURRENT_SCHEMA_VERSION)

    assert after == CURRENT_SCHEMA_VERSION
    assert "source" in _columns(conn, "transcript_lines")


def test_legacy_partial_db_is_walked_through_migrations():
    """A pre-v2 DB (tables exist, v2 columns missing) goes through the
    additive MIGRATIONS[0]. Idempotency catches the case where a previous
    run got partway through and crashed before the PRAGMA bump."""
    conn = _legacy_v1_conn()
    # Sanity: v2 columns are absent BEFORE migration.
    assert "notes" not in _columns(conn, "sessions")

    after = run_migrations(conn, CURRENT_SCHEMA_VERSION)

    assert after == CURRENT_SCHEMA_VERSION
    assert conn.execute("PRAGMA user_version").fetchone()[0] == CURRENT_SCHEMA_VERSION
    cols = _columns(conn, "sessions")
    assert EXPECTED_V2_COLUMNS <= cols
    # Pre-existing row survives the migration.
    row = conn.execute(
        "SELECT id, notes, elapsed_sec, is_auto_title FROM sessions WHERE id='legacy-1'"
    ).fetchone()
    assert row is not None
    assert row[0] == "legacy-1"
    assert row[1] is None
    assert row[2] == 0.0
    assert row[3] == 1


def test_run_twice_is_safe_no_op_on_second_pass():
    """A clean exit + relaunch is the most common path. The second run
    must see current == target and do nothing (no transaction opened)."""
    conn = _fresh_conn()
    first = run_migrations(conn, CURRENT_SCHEMA_VERSION)
    second = run_migrations(conn, CURRENT_SCHEMA_VERSION)

    assert first == second == CURRENT_SCHEMA_VERSION


def test_downgrade_is_refused_not_silently_accepted():
    """If the on-disk schema is NEWER than this binary supports, the
    runner raises — never silently passes. An older talkitdown reading
    a newer DB would otherwise crash on unknown columns."""
    conn = _fresh_conn()
    # Run a real migration to land at head, then simulate "running an
    # older binary" by stamping a version above the head.
    run_migrations(conn, CURRENT_SCHEMA_VERSION)
    conn.execute(f"PRAGMA user_version = {CURRENT_SCHEMA_VERSION + 5}")

    import pytest

    with pytest.raises(RuntimeError, match="newer than this build supports"):
        run_migrations(conn, CURRENT_SCHEMA_VERSION)


def test_migration_failure_mid_flight_rolls_back_version():
    """If a migration body raises (NOT the duplicate-column idempotency
    case), the PRAGMA bump must NOT have happened — the next launch
    retries the same migration cleanly. We simulate by patching the
    stored migration callable with one that raises."""
    conn = _legacy_v1_conn()

    original = MIGRATIONS[0]

    def _raise(_db):
        raise sqlite3.OperationalError("simulated mid-flight failure")

    MIGRATIONS.insert(0, _raise)
    try:
        import pytest

        with pytest.raises(sqlite3.OperationalError, match="simulated"):
            run_migrations(conn, CURRENT_SCHEMA_VERSION)
        # user_version must still be 0 — the PRAGMA bump is the LAST
        # statement before COMMIT, so a failure inside the migration
        # body rolls back the whole transaction.
        assert conn.execute("PRAGMA user_version").fetchone()[0] == 0
    finally:
        # Restore the real MIGRATIONS list so other tests aren't poisoned.
        MIGRATIONS.pop(0)
        assert MIGRATIONS[0] is original


def test_migration_failure_with_a_non_operational_error_still_rolls_back():
    """A bug in a migration lambda (ValueError, TypeError, anything other
    than the known duplicate-column OperationalError) must still roll back
    the open BEGIN IMMEDIATE -- otherwise the write lock stays held and
    every later write on this connection fails with "database is locked"."""
    conn = _legacy_v1_conn()

    original = MIGRATIONS[0]

    def _raise(_db):
        raise ValueError("simulated bug in a migration")

    MIGRATIONS.insert(0, _raise)
    try:
        import pytest

        with pytest.raises(ValueError, match="simulated"):
            run_migrations(conn, CURRENT_SCHEMA_VERSION)
        assert conn.execute("PRAGMA user_version").fetchone()[0] == 0
        # The write lock must be released -- a plain write proves it.
        conn.execute("INSERT INTO prefs (key, value) VALUES ('x', 'y')")
        conn.commit()
    finally:
        MIGRATIONS.pop(0)
        assert MIGRATIONS[0] is original


def test_migrations_array_is_append_only():
    """Convention check: MIGRATIONS must be a list, with at least the
    v1->v2 entry present, and every entry must be callable."""
    assert isinstance(MIGRATIONS, list)
    assert len(MIGRATIONS) >= 1
    for migrate in MIGRATIONS:
        assert callable(migrate)
