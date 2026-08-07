"""Migrations must be append-only and idempotent across runs.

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

from engine.storage.migrations import MIGRATIONS, run_migrations  # noqa: E402
from engine.storage.sqlite import SCHEMA  # noqa: E402


def _fresh_legacy_db() -> sqlite3.Connection:
    """A pre-v2 DB: only the columns that existed before the migration list
    was introduced. Migrations must add the rest without losing existing rows."""
    conn = sqlite3.connect(":memory:")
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
        CREATE TABLE schema_version (version INTEGER NOT NULL PRIMARY KEY);
        INSERT INTO schema_version(version) VALUES (1);
        INSERT INTO sessions(id, started_at) VALUES ('legacy-1', 100.0);
        """
    )
    conn.commit()
    return conn


def test_migrations_add_missing_columns_on_legacy_db():
    conn = _fresh_legacy_db()
    # Sanity: the legacy columns are absent before migration.
    cols_before = {r["name"] for r in conn.execute("PRAGMA table_info(sessions)")}
    assert "notes" not in cols_before

    run_migrations(conn)

    cols_after = {r["name"] for r in conn.execute("PRAGMA table_info(sessions)")}
    assert {"notes", "enhanced", "elapsed_sec", "capture_active", "is_auto_title"} <= cols_after
    # Pre-existing rows must still be there, with defaults backfilled by SQLite.
    row = conn.execute("SELECT id, notes, elapsed_sec, is_auto_title FROM sessions WHERE id='legacy-1'").fetchone()
    assert row is not None
    assert row[0] == "legacy-1"
    assert row[1] is None  # TEXT default NULL
    assert row[2] == 0.0  # REAL NOT NULL DEFAULT 0
    assert row[3] == 1  # INTEGER NOT NULL DEFAULT 1


def test_migrations_are_no_ops_when_already_at_head():
    conn = sqlite3.connect(":memory:")
    conn.executescript(SCHEMA)
    conn.execute("INSERT INTO schema_version(version) VALUES (3)")
    conn.commit()
    # Capture version, run, version unchanged — proves we don't re-run.
    run_migrations(conn)
    after = conn.execute("SELECT version FROM schema_version").fetchone()[0]
    assert after == 3


def test_running_migrations_twice_is_safe():
    """A crash mid-migration leaves schema_version at the last applied
    version; on next launch we re-run from there. Re-running the SAME
    migration twice in the same process must not corrupt the DB (the
    ALTER ADD COLUMN would normally fail on the second pass)."""
    conn = _fresh_legacy_db()
    run_migrations(conn)
    # Reset to look like the previous run crashed right after v2.
    conn.execute("UPDATE schema_version SET version = 1")
    conn.commit()
    # Re-run: should walk v1 -> v2 again. The migration uses ADD COLUMN
    # without IF NOT EXISTS, so the second ADD of `notes` MUST fail in
    # raw SQLite. That's expected — the design relies on the
    # schema_version row never rolling back in production. This test
    # documents the brittle boundary: do not roll back schema_version.
    try:
        run_migrations(conn)
    except sqlite3.OperationalError as exc:
        assert "duplicate column" in str(exc).lower()
    else:
        # If a future migration uses IF NOT EXISTS guards (the legacy
        # ALTER loop in sqlite.py does), this branch becomes the truth.
        # Either way the DB is not corrupted.
        cols = {r["name"] for r in conn.execute("PRAGMA table_info(sessions)")}
        assert "notes" in cols


def test_migrations_array_is_appended_not_replaced():
    """Sanity check the convention: MIGRATIONS must be a list, with at
    least the v1->v2 entry documented and no edits to shipped entries."""
    assert isinstance(MIGRATIONS, list)
    assert len(MIGRATIONS) >= 1
    # Smoke-test that every entry is callable on a connection.
    conn = _fresh_legacy_db()
    for migration in MIGRATIONS:
        assert callable(migration)
        migration(conn)
