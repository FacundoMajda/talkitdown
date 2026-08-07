"""Append-only schema migrations for the session SQLite index.

Rules (enforced by review, not by code):
  - NEVER edit a migration that has shipped to a user.
  - NEVER reorder migrations.
  - ONLY append a new migration to MIGRATIONS, bumping CURRENT_SCHEMA_VERSION
    in engine/storage/sqlite.py to match the new tail index.

Why this shape: SQLite has no native schema versioning. A row added to the
`sessions` table in v2 that v1 doesn't know about should be readable by v1
after a downgrade (additive-only design), and a v3-only column should be
backfilled for v2 users by an explicit ALTER in a fresh migration that
runs on next launch. The list below is the single source of truth for both
the additive shape of the schema and the order in which it was grown.
"""
from __future__ import annotations

import sqlite3
from typing import Callable

Migration = Callable[[sqlite3.Connection], None]

# Append-only. Current tail index is CURRENT_SCHEMA_VERSION in sqlite.py
# (kept there because that's where readers of the schema naturally look).
MIGRATIONS: list[Migration] = [
    # v1 -> v2: session-level notes, LLM-enhanced transcript, in-progress
    # capture state, and the "is the title user-edited" flag.
    # Idempotency note: ALTER TABLE ADD COLUMN has no IF NOT EXISTS in SQLite,
    # so the per-column guards in sqlite.py's _init_schema() remain necessary
    # for legacy DBs that bypassed the schema_version table entirely.
    lambda db: db.executescript(
        """
        ALTER TABLE sessions ADD COLUMN notes TEXT;
        ALTER TABLE sessions ADD COLUMN enhanced TEXT;
        ALTER TABLE sessions ADD COLUMN elapsed_sec REAL NOT NULL DEFAULT 0;
        ALTER TABLE sessions ADD COLUMN capture_active INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE sessions ADD COLUMN is_auto_title INTEGER NOT NULL DEFAULT 1;
        """
    ),
    # Future migrations go here, e.g.:
    # lambda db: db.executescript("ALTER TABLE sessions ADD COLUMN language TEXT DEFAULT 'auto'"),
]


def run_migrations(db: sqlite3.Connection) -> None:
    """Run every pending migration, tracked by the schema_version row.

    Each migration runs inside its own implicit transaction via the caller's
    existing connection context — the migration body must be idempotent
    OR safe to re-run, because a crash mid-migration leaves the
    schema_version row at the last successfully-applied version, and the
    next launch will skip already-applied entries cleanly.
    """
    row = db.execute("SELECT version FROM schema_version").fetchone()
    if row is None:
        # Fresh DB or legacy DB without a schema_version row — sqlite.py's
        # _init_schema() handles both cases before calling us.
        return
    current = int(row["version"])
    pending = MIGRATIONS[current:]  # list slicing is safe past end
    for offset, migrate in enumerate(pending):
        target_version = current + offset + 1
        migrate(db)
        db.execute(
            "UPDATE schema_version SET version = ?",
            (target_version,),
        )
