"""Append-only schema migrations for the session SQLite index.

Why this shape (and why not Alembic / Flyway / sqlite-utils):

  - Alembic is tightly coupled to SQLAlchemy + ships 30+ files for a desktop
    app that needs ~5 lines of bookkeeping. Overkill.
  - Flyway is Java + SQL-first; great for polyglot teams, wrong tool for
    a single-process Python sidecar.
  - sqlite-utils is the closest fit, but pulls a new dep into a frozen
    env. The pattern it implements is ~30 lines; we just inline it.

Why `PRAGMA user_version` instead of a custom `schema_version` table
(the convention in this file before this commit):

  - `user_version` is a 32-bit integer in the SQLite file header. It's
    set with `PRAGMA user_version = N` and read with `PRAGMA user_version`.
    Atomic with the DDL in the same transaction, no table scan to read.
  - A custom table works too, but adds a round trip and a second
    migration surface that can itself drift.
  - The gotcha: `user_version` does not appear in `.dump` output. We
    don't rely on `.dump` (the engine owns the file), so this is fine.

The three rules (enforced by review, not by code):

  1. NEVER edit a migration that has shipped to a user. Add a new one.
  2. NEVER reorder migrations. The list order is the contract.
  3. ONLY append. CURRENT_SCHEMA_VERSION in engine.storage.sqlite
     tracks `len(MIGRATIONS) + 1` (the baseline SCHEMA is MIGRATIONS[0]).

The runtime contract:

  - MIGRATIONS[0] is the v0 → v1 baseline: it runs SCHEMA (CREATE IF
    NOT EXISTS, idempotent) and the runner stamps user_version = 1
    when it returns.
  - MIGRATIONS[i] for i >= 1 walks from version i to version (i+1):
    MIGRATIONS[1] -> v1->v2, MIGRATIONS[2] -> v2->v3, etc.
  - Each migration runs inside its own `BEGIN IMMEDIATE` transaction,
    with `PRAGMA user_version = N` as the LAST statement before COMMIT.
  - On a legacy DB that predates versioning (no user_version stamp, but
    already has the current tables AND all v2 columns), we adopt it
    as fully-migrated rather than running every migration from scratch.
  - Migrations MUST be idempotent — run_migrations()'s "duplicate
    column" catch handles the case where a previous run got partway
    through and crashed before the PRAGMA bump committed.
"""
from __future__ import annotations

import sqlite3
from typing import Callable

Migration = Callable[[sqlite3.Connection], None]

# The baseline schema (the v1 shape) — the foundation every other
# migration extends. Stored as a list of single statements rather than
# one big multi-statement string because Python's sqlite3.executescript()
# issues a COMMIT before running its script (documented behavior),
# which would silently close the BEGIN IMMEDIATE wrapper run_migrations
# opens. Per-statement db.execute() inside the transaction is atomic.
SCHEMA_BASELINE: list[str] = [
    """CREATE TABLE IF NOT EXISTS sessions (
        id              TEXT PRIMARY KEY,
        started_at      REAL NOT NULL,
        ended_at        REAL,
        model           TEXT,
        device          TEXT,
        word_count      INTEGER NOT NULL DEFAULT 0,
        duration_sec    REAL NOT NULL DEFAULT 0,
        title           TEXT,
        md_path         TEXT
    )""",
    "CREATE INDEX IF NOT EXISTS idx_sessions_started ON sessions(started_at DESC)",
    "CREATE INDEX IF NOT EXISTS idx_sessions_ended   ON sessions(ended_at DESC)",
    """CREATE TABLE IF NOT EXISTS transcript_lines (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id  TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
        start_sec   REAL,
        end_sec     REAL,
        text        TEXT NOT NULL,
        type        TEXT NOT NULL DEFAULT 'final',
        created_at  REAL NOT NULL DEFAULT (julianday('now'))
    )""",
    "CREATE INDEX IF NOT EXISTS idx_lines_session ON transcript_lines(session_id, id)",
    """CREATE VIRTUAL TABLE IF NOT EXISTS transcript_fts USING fts5(
        text,
        tokenize='unicode61 remove_diacritics 2'
    )""",
    """CREATE TABLE IF NOT EXISTS prefs (
        key   TEXT PRIMARY KEY,
        value TEXT NOT NULL
    )""",
]

# Append-only. The head version is `len(MIGRATIONS)` — see
# current_schema_version() below.
MIGRATIONS: list[Migration] = [
    # v0 -> v1: baseline schema. CREATE IF NOT EXISTS makes this a no-op
    # on legacy DBs that already have the tables, which is the whole
    # point of putting it in the migration list rather than calling
    # it directly from _init_schema().
    lambda db: tuple(db.execute(stmt) for stmt in SCHEMA_BASELINE),

    # v1 -> v2: session-level notes, LLM-enhanced transcript, in-progress
    # capture state, and the "is the title user-edited" flag.
    #
    # Idempotency: ALTER TABLE ADD COLUMN has no IF NOT EXISTS in
    # SQLite. run_migrations()'s "duplicate column" catch handles a
    # mid-flight crash that left some columns added and the PRAGMA
    # bump uncommitted; the next launch replays this lambda, hits
    # duplicate on the already-added columns, and moves on.
    lambda db: (
        db.execute("ALTER TABLE sessions ADD COLUMN notes TEXT"),
        db.execute("ALTER TABLE sessions ADD COLUMN enhanced TEXT"),
        db.execute("ALTER TABLE sessions ADD COLUMN elapsed_sec REAL NOT NULL DEFAULT 0"),
        db.execute("ALTER TABLE sessions ADD COLUMN capture_active INTEGER NOT NULL DEFAULT 0"),
        db.execute("ALTER TABLE sessions ADD COLUMN is_auto_title INTEGER NOT NULL DEFAULT 1"),
    ),
    # v2 -> v3: which audio source produced each transcript line. NULL on
    # rows written before this migration (single-source sessions from
    # before Transcribe+Mic existed) -- callers treat NULL as "unknown
    # source", not as an error.
    lambda db: db.execute("ALTER TABLE transcript_lines ADD COLUMN source TEXT"),
    # Future migrations go here, e.g.:
    # lambda db: db.execute("ALTER TABLE sessions ADD COLUMN language TEXT DEFAULT 'auto'"),
]


def current_schema_version() -> int:
    """Head version = len(MIGRATIONS).

    MIGRATIONS[i] walks from version i to version (i+1):
    MIGRATIONS[0] -> 0 -> 1, MIGRATIONS[1] -> 1 -> 2, ... so after
    applying all of them, the head is len(MIGRATIONS). Exposed as a
    function so engine.storage.sqlite doesn't need to hardcode the
    number — adding a new migration bumps it automatically.
    """
    return len(MIGRATIONS)


def _table_exists(db: sqlite3.Connection, table: str) -> bool:
    row = db.execute(
        "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", (table,)
    ).fetchone()
    return row is not None


def _has_v2_columns(db: sqlite3.Connection) -> bool:
    """The columns MIGRATIONS[1] adds — their presence means the DB is
    already at the post-v2 shape and can be adopted without running
    any migration. Kept here (not in sqlite.py) so MIGRATIONS[1] stays
    the single source of truth for what v2 looks like."""
    cols = {row[1] for row in db.execute("PRAGMA table_info(sessions)").fetchall()}
    return {"notes", "enhanced", "elapsed_sec", "capture_active", "is_auto_title"} <= cols


def _has_v3_columns(db: sqlite3.Connection) -> bool:
    """The column MIGRATIONS[2] adds — same rationale as _has_v2_columns.
    Every legacy-adoption check must verify EVERY migration up to
    target_version, not just the last one this function was written for —
    that's exactly the trap the comment at this check's call site warns
    about, and adding MIGRATIONS[2] without extending this check would
    have fallen right into it."""
    cols = {row[1] for row in db.execute("PRAGMA table_info(transcript_lines)").fetchall()}
    return "source" in cols


def run_migrations(
    db: sqlite3.Connection,
    target_version: int,
    *,
    adopt_legacy: bool = True,
) -> int:
    """Advance the DB schema to `target_version` using MIGRATIONS.

    Returns the schema version after the run.

    Behavior:
      - Fresh DB (user_version = 0, no schema yet): walk every migration
        in order. MIGRATIONS[0] creates the baseline tables (CREATE IF
        NOT EXISTS is a no-op on the empty DB), MIGRATIONS[1..] apply
        additive changes, PRAGMA bumps to 1, 2, ... target_version.
      - Existing DB at user_version = N < target: walk MIGRATIONS[N..].
        MIGRATIONS[N] takes version N to (N+1), and so on.
      - Existing DB at user_version = M > target: refuse, with a
        message that names the running code's expected version. The
        user is running an older binary against a newer DB; this
        catches accidental downgrades.
      - Legacy DB (user_version = 0 AND tables already exist AND all
        v2 columns present AND adopt_legacy=True): stamp
        user_version to target_version and return without running any
        migration. This is the production rollout pattern for users
        whose DB already had the v2 schema before versioning existed.

    Each migration runs inside its own `BEGIN IMMEDIATE` transaction
    (IMMEDIATE so two concurrent openers don't both try to write —
    see work-buddy's migration notes). The PRAGMA bump is the LAST
    statement before COMMIT, so a crash mid-migration leaves the DB
    on the previous version and the next launch retries the same
    migration cleanly.
    """
    current = int(db.execute("PRAGMA user_version").fetchone()[0] or 0)

    # Already up to date — no work, no transaction.
    if current == target_version:
        return current

    # Downgrade guard: the on-disk schema is NEWER than this binary
    # knows about. The user is running an older talkitdown against a
    # newer DB. SQLite can't enforce compatibility without a check,
    # and silently doing nothing would leave the engine reading
    # columns/tables it doesn't understand. Loud failure here is
    # the right call — they need to either upgrade talkitdown or
    # restore a matching DB.
    if current > target_version:
        raise RuntimeError(
            f"database schema version {current} is newer than "
            f"this build supports (target {target_version}); "
            f"upgrade talkitdown or restore a matching DB"
        )

    # Legacy adoption: tables already exist, no version stamp yet, AND
    # the on-disk schema already matches the target (the v2 columns are
    # present). Production-safe: stamp and return — running migrations
    # on a DB that's already at target would only hit "duplicate column"
    # on every ADD COLUMN and waste a transaction.
    #
    # If the legacy DB is PARTIAL (tables exist but some columns are
    # missing — older talkitdown dev builds that predate the v2 columns
    # in SCHEMA), we fall through to run the migrations normally, where
    # the duplicate-column catch handles idempotency.
    if (
        adopt_legacy
        and current == 0
        # Restricting adoption to exactly the current head, and checking
        # EVERY migration's columns up to that head (not just the latest
        # one) -- a legacy DB that has v2's columns but not v3's must fall
        # through to running migrations normally, or MIGRATIONS[2] would
        # never run and it'd be wrongly stamped past a migration it never
        # actually applied.
        and target_version == len(MIGRATIONS)
        and _table_exists(db, "sessions")
        and _has_v2_columns(db)
        and _has_v3_columns(db)
    ):
        db.execute(f"PRAGMA user_version = {target_version}")
        return target_version

    # Walk MIGRATIONS[current..target_version). Each entry is one version
    # bump. Slice index mirrors the "MIGRATIONS[i] = i+1 -> i+2" rule:
    # current=N means we need to apply MIGRATIONS[N] to reach N+1,
    # MIGRATIONS[N+1] to reach N+2, ... up to MIGRATIONS[target-1] to
    # reach target. So slice = MIGRATIONS[current : target_version].
    pending = MIGRATIONS[current:target_version]
    for offset, migrate in enumerate(pending):
        target = current + offset + 1
        # BEGIN IMMEDIATE — write lock now, not deferred. Two openers
        # of the same file (engine + Electron IPC handler, briefly)
        # serialize cleanly instead of racing on user_version.
        db.execute("BEGIN IMMEDIATE")
        try:
            migrate(db)
        except sqlite3.OperationalError as exc:
            # Idempotency fallback: ALTER TABLE ADD COLUMN has no
            # IF NOT EXISTS. If a previous run partially completed
            # (some columns added, PRAGMA bump never reached COMMIT
            # because of a crash), the next launch hits
            # "duplicate column name". Treat that as success — the
            # column we wanted exists, so the migration's intent is
            # satisfied; just bump the version and move on.
            if "duplicate column" not in str(exc).lower():
                db.execute("ROLLBACK")
                raise
        except Exception:
            # Any other failure inside a migration (a bug in the lambda,
            # not the known duplicate-column case above) must still roll
            # back -- otherwise this BEGIN IMMEDIATE's write lock is left
            # open for the rest of the connection's life, and every other
            # write on this DB starts failing with "database is locked".
            db.execute("ROLLBACK")
            raise
        db.execute(f"PRAGMA user_version = {target}")
        db.execute("COMMIT")

    return target_version
