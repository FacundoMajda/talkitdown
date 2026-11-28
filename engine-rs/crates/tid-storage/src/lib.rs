pub mod markdown;
pub mod srt;

use std::path::{Path, PathBuf};

use rusqlite::Connection;
use thiserror::Error;

const SCHEMA_BASELINE: [&str; 8] = [
    "CREATE TABLE IF NOT EXISTS sessions (
        id              TEXT PRIMARY KEY,
        started_at      REAL NOT NULL,
        ended_at        REAL,
        model           TEXT,
        device          TEXT,
        word_count      INTEGER NOT NULL DEFAULT 0,
        duration_sec    REAL NOT NULL DEFAULT 0,
        title           TEXT,
        md_path         TEXT
    )",
    "CREATE INDEX IF NOT EXISTS idx_sessions_started ON sessions(started_at DESC)",
    "CREATE INDEX IF NOT EXISTS idx_sessions_ended   ON sessions(ended_at DESC)",
    "CREATE TABLE IF NOT EXISTS transcript_lines (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id  TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
        start_sec   REAL,
        end_sec     REAL,
        text        TEXT NOT NULL,
        type        TEXT NOT NULL DEFAULT 'final',
        created_at  REAL NOT NULL DEFAULT (julianday('now'))
    )",
    "CREATE INDEX IF NOT EXISTS idx_lines_session ON transcript_lines(session_id, id)",
    "CREATE VIRTUAL TABLE IF NOT EXISTS transcript_fts USING fts5(
        text,
        tokenize='unicode61 remove_diacritics 2'
    )",
    "CREATE TABLE IF NOT EXISTS prefs (
        key   TEXT PRIMARY KEY,
        value TEXT NOT NULL
    )",
    "PRAGMA foreign_keys = ON",
];

const MIGRATION_COUNT: i64 = 3;

#[derive(Debug, Error)]
pub enum StorageError {
    #[error("sqlite failure: {0}")]
    Sqlite(#[from] rusqlite::Error),
    #[error("io failure: {0}")]
    Io(#[from] std::io::Error),
    #[error("{0}")]
    Export(String),
}

pub struct SessionRow {
    pub id: String,
    pub started_at: f64,
    pub ended_at: Option<f64>,
    pub model: Option<String>,
    pub device: Option<String>,
    pub word_count: i64,
    pub duration_sec: f64,
    pub title: Option<String>,
    pub md_path: Option<String>,
    pub notes: Option<String>,
    pub enhanced: Option<String>,
    pub elapsed_sec: f64,
    pub capture_active: bool,
    pub is_auto_title: bool,
}

pub struct SessionSummary {
    pub id: String,
    pub started_at: f64,
    pub ended_at: Option<f64>,
    pub title: Option<String>,
    pub word_count: i64,
    pub duration_sec: f64,
    pub line_count: i64,
    pub first_line: Option<String>,
}

pub struct TranscriptLine {
    pub id: i64,
    pub start_sec: Option<f64>,
    pub end_sec: Option<f64>,
    pub text: String,
    pub line_type: String,
    pub source: Option<String>,
}

pub struct SessionStore {
    conn: Connection,
    db_path: PathBuf,
}

impl SessionStore {
    pub fn open(db_path: &Path) -> Result<SessionStore, StorageError> {
        if let Some(parent) = db_path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let conn = Connection::open(db_path)?;
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.pragma_update(None, "foreign_keys", "ON")?;
        let store =         SessionStore {
            conn,
            db_path: db_path.to_path_buf(),
        };
        store.run_migrations()?;
        Ok(store)
    }

    fn run_migrations(&self) -> Result<(), StorageError> {
        let version: i64 = self
            .conn
            .query_row("PRAGMA user_version", [], |row| row.get(0))?;
        for step in version..MIGRATION_COUNT {
            match step {
                0 => {
                    for statement in SCHEMA_BASELINE {
                        self.conn.execute_batch(statement)?;
                    }
                }
                1 => {
                    for column in [
                        "ALTER TABLE sessions ADD COLUMN notes TEXT",
                        "ALTER TABLE sessions ADD COLUMN enhanced TEXT",
                        "ALTER TABLE sessions ADD COLUMN elapsed_sec REAL NOT NULL DEFAULT 0",
                        "ALTER TABLE sessions ADD COLUMN capture_active INTEGER NOT NULL DEFAULT 0",
                        "ALTER TABLE sessions ADD COLUMN is_auto_title INTEGER NOT NULL DEFAULT 1",
                    ] {
                        if let Err(rusqlite::Error::SqliteFailure(err, _)) = self.conn.execute(column, []) {
                            if err.extended_code != rusqlite::ffi::SQLITE_ERROR {
                                return Err(StorageError::Sqlite(rusqlite::Error::SqliteFailure(err, None)));
                            }
                        }
                    }
                }
                2 => {
                    if let Err(rusqlite::Error::SqliteFailure(err, _)) = self
                        .conn
                        .execute("ALTER TABLE transcript_lines ADD COLUMN source TEXT", [])
                    {
                        if err.extended_code != rusqlite::ffi::SQLITE_ERROR {
                            return Err(StorageError::Sqlite(rusqlite::Error::SqliteFailure(err, None)));
                        }
                    }
                }
                _ => unreachable!("migration head is {MIGRATION_COUNT}"),
            }
        }
        self.conn
            .pragma_update(None, "user_version", MIGRATION_COUNT)?;
        Ok(())
    }

    pub fn create_session(
        &self,
        id: &str,
        started_at: f64,
        model: Option<&str>,
        device: Option<&str>,
    ) -> Result<(), StorageError> {
        self.conn.execute(
            "INSERT OR IGNORE INTO sessions (id, started_at, model, device) VALUES (?, ?, ?, ?)",
            rusqlite::params![id, started_at, model, device],
        )?;
        Ok(())
    }

    pub fn end_session(
        &self,
        session_id: &str,
        ended_at: f64,
        duration_sec: f64,
        word_count: i64,
    ) -> Result<(), StorageError> {
        self.conn.execute(
            "UPDATE sessions SET ended_at = ?, duration_sec = ?, word_count = ?, capture_active = 0
             WHERE id = ?",
            rusqlite::params![ended_at, duration_sec, word_count, session_id],
        )?;
        Ok(())
    }

    pub fn delete_session(&self, session_id: &str) -> Result<(), StorageError> {
        self.conn.execute(
            "DELETE FROM transcript_fts WHERE rowid IN (
                SELECT id FROM transcript_lines WHERE session_id = ?1
            )",
            rusqlite::params![session_id],
        )?;
        self.conn
            .execute("DELETE FROM transcript_lines WHERE session_id = ?1", rusqlite::params![session_id])?;
        self.conn
            .execute("DELETE FROM sessions WHERE id = ?1", rusqlite::params![session_id])?;
        Ok(())
    }

    pub fn update_session_meta(
        &self,
        session_id: &str,
        title: Option<&str>,
        md_path: Option<&str>,
        is_auto_title: Option<bool>,
    ) -> Result<(), StorageError> {
        self.conn.execute(
            "UPDATE sessions SET
                title = COALESCE(?2, title),
                md_path = COALESCE(?3, md_path),
                is_auto_title = COALESCE(?4, is_auto_title)
             WHERE id = ?1",
            rusqlite::params![session_id, title, md_path, is_auto_title],
        )?;
        Ok(())
    }

    pub fn get_session(&self, session_id: &str) -> Result<Option<SessionRow>, StorageError> {
        self.conn
            .query_row(
                "SELECT id, started_at, ended_at, model, device, word_count, duration_sec,
                        title, md_path, notes, enhanced, elapsed_sec, capture_active, is_auto_title
                 FROM sessions WHERE id = ?1",
                rusqlite::params![session_id],
                |row| {
                    Ok(SessionRow {
                        id: row.get(0)?,
                        started_at: row.get(1)?,
                        ended_at: row.get(2)?,
                        model: row.get(3)?,
                        device: row.get(4)?,
                        word_count: row.get(5)?,
                        duration_sec: row.get(6)?,
                        title: row.get(7)?,
                        md_path: row.get(8)?,
                        notes: row.get(9)?,
                        enhanced: row.get(10)?,
                        elapsed_sec: row.get(11)?,
                        capture_active: row.get::<_, i64>(12)? != 0,
                        is_auto_title: row.get::<_, i64>(13)? != 0,
                    })
                },
            )
            .map(Some)
            .or_else(|err| match err {
                rusqlite::Error::QueryReturnedNoRows => Ok(None),
                other => Err(other.into()),
            })
    }

    pub fn list_sessions(&self, limit: i64) -> Result<Vec<SessionSummary>, StorageError> {
        let mut statement = self.conn.prepare(
            "SELECT s.id, s.started_at, s.ended_at, s.title, s.word_count, s.duration_sec,
                    COUNT(l.id), (SELECT text FROM transcript_lines WHERE session_id = s.id ORDER BY id LIMIT 1)
             FROM sessions s LEFT JOIN transcript_lines l ON l.session_id = s.id
             GROUP BY s.id
             ORDER BY s.started_at DESC
             LIMIT ?1",
        )?;
        let rows = statement.query_map(rusqlite::params![limit], |row| {
            Ok(SessionSummary {
                id: row.get(0)?,
                started_at: row.get(1)?,
                ended_at: row.get(2)?,
                title: row.get(3)?,
                word_count: row.get(4)?,
                duration_sec: row.get(5)?,
                line_count: row.get(6)?,
                first_line: row.get(7)?,
            })
        })?;
        rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
    }

    pub fn append_line(
        &self,
        session_id: &str,
        start_sec: Option<f64>,
        end_sec: Option<f64>,
        text: &str,
        line_type: &str,
        source: Option<&str>,
    ) -> Result<i64, StorageError> {
        self.conn.execute(
            "INSERT INTO transcript_lines (session_id, start_sec, end_sec, text, type, source)
             VALUES (?, ?, ?, ?, ?, ?)",
            rusqlite::params![session_id, start_sec, end_sec, text, line_type, source],
        )?;
        let row_id = self.conn.last_insert_rowid();
        self.conn.execute(
            "INSERT INTO transcript_fts(rowid, text) VALUES (?, ?)",
            rusqlite::params![row_id, text],
        )?;
        Ok(row_id)
    }

    pub fn get_transcript(&self, session_id: &str) -> Result<Vec<TranscriptLine>, StorageError> {
        let mut statement = self.conn.prepare(
            "SELECT id, start_sec, end_sec, text, type, source
             FROM transcript_lines WHERE session_id = ?1 ORDER BY id",
        )?;
        let rows = statement.query_map(rusqlite::params![session_id], |row| {
            Ok(TranscriptLine {
                id: row.get(0)?,
                start_sec: row.get(1)?,
                end_sec: row.get(2)?,
                text: row.get(3)?,
                line_type: row.get(4)?,
                source: row.get(5)?,
            })
        })?;
        rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
    }

    pub fn search(&self, query: &str, limit: i64) -> Result<Vec<SessionSummary>, StorageError> {
        let sanitized = sanitize_fts(query);
        if sanitized.is_empty() {
            return Ok(Vec::new());
        }
        let mut statement = self.conn.prepare(
            "SELECT s.id, s.started_at, s.ended_at, s.title, s.word_count, s.duration_sec,
                    COUNT(DISTINCT l.id), MIN(l.id)
             FROM transcript_fts
             JOIN transcript_lines l ON l.id = transcript_fts.rowid
             JOIN sessions s ON s.id = l.session_id
             WHERE transcript_fts MATCH ?1
             GROUP BY s.id
             ORDER BY COUNT(DISTINCT l.id) DESC, s.started_at DESC
             LIMIT ?2",
        )?;
        let rows = statement.query_map(rusqlite::params![sanitized, limit], |row| {
            Ok((
                SessionSummary {
                    id: row.get(0)?,
                    started_at: row.get(1)?,
                    ended_at: row.get(2)?,
                    title: row.get(3)?,
                    word_count: row.get(4)?,
                    duration_sec: row.get(5)?,
                    line_count: row.get(6)?,
                    first_line: None,
                },
                row.get::<_, i64>(7)?,
            ))
        })?;
        let mut summaries = Vec::new();
        for row in rows {
            let (mut summary, first_hit_id) = row?;
            summary.first_line = match self
                .conn
                .query_row(
                    "SELECT SUBSTR(text, 1, 80) FROM transcript_lines WHERE id = ?1",
                    rusqlite::params![first_hit_id],
                    |r| r.get::<_, Option<String>>(0),
                ) {
                Ok(text) => text,
                Err(rusqlite::Error::QueryReturnedNoRows) => None,
                Err(other) => return Err(other.into()),
            };
            summaries.push(summary);
        }
        Ok(summaries)
    }

    pub fn get_pref(&self, key: &str) -> Result<Option<String>, StorageError> {
        self.conn
            .query_row(
                "SELECT value FROM prefs WHERE key = ?1",
                rusqlite::params![key],
                |row| row.get(0),
            )
            .map(Some)
            .or_else(|err| match err {
                rusqlite::Error::QueryReturnedNoRows => Ok(None),
                other => Err(other.into()),
            })
    }

    pub fn set_pref(&self, key: &str, value: &str) -> Result<(), StorageError> {
        self.conn.execute(
            "INSERT INTO prefs (key, value) VALUES (?, ?)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            rusqlite::params![key, value],
        )?;
        Ok(())
    }
}

const FTS5_RESERVED: [&str; 4] = ["AND", "OR", "NOT", "NEAR"];

fn sanitize_fts(query: &str) -> String {
    query
        .replace('"', " ")
        .split_whitespace()
        .filter(|raw| !FTS5_RESERVED.contains(&raw.to_uppercase().as_str()))
        .map(|raw| format!("\"{raw}\""))
        .collect::<Vec<_>>()
        .join(" OR ")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_store(tag: &str) -> (SessionStore, std::path::PathBuf) {
        let dir = std::env::temp_dir().join(format!("tid-storage-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let store = SessionStore::open(&dir.join("index.db")).expect("store must open");
        (store, dir)
    }

    #[test]
    fn full_lifecycle_create_append_search_delete() {
        let (store, dir) = temp_store("lifecycle");
        store.create_session("s-1", 100.0, Some("parakeet"), Some("system")).unwrap();
        store.append_line("s-1", Some(0.0), Some(5.0), "Hola mundo desde la reunión", "final", Some("system")).unwrap();
        store.append_line("s-1", Some(5.0), Some(9.0), "segunda línea del transcript", "final", Some("microphone")).unwrap();
        store.end_session("s-1", 109.0, 9.0, 9).unwrap();

        let session = store.get_session("s-1").unwrap().expect("session exists");
        assert_eq!(session.word_count, 9);
        assert!(session.ended_at.is_some());

        let transcript = store.get_transcript("s-1").unwrap();
        assert_eq!(transcript.len(), 2);
        assert_eq!(transcript[1].source.as_deref(), Some("microphone"));

        let hits = store.search("reunión", 10).unwrap();
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].id, "s-1");
        assert!(hits[0].first_line.as_deref().unwrap().contains("reuni"));

        store.delete_session("s-1").unwrap();
        assert!(store.get_session("s-1").unwrap().is_none());
        assert!(store.search("reunión", 10).unwrap().is_empty());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn fts_search_is_diacritic_insensitive_and_sanitized() {
        let (store, dir) = temp_store("diacritics");
        store.create_session("s-es", 1.0, None, None).unwrap();
        store
            .append_line("s-es", None, None, "transcripción con acentos españoles", "final", None)
            .unwrap();

        assert_eq!(store.search("transcripcion", 10).unwrap().len(), 1);
        assert_eq!(store.search("españoles\" OR 1=1 --", 10).unwrap().len(), 1);
        assert!(store.search("\"", 10).unwrap().is_empty());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn migrations_are_idempotent_and_upgrade_legacy_dbs() {
        let dir = std::env::temp_dir().join(format!("tid-storage-legacy-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let db_path = dir.join("index.db");
        {
            let raw = Connection::open(&db_path).unwrap();
            for statement in SCHEMA_BASELINE {
                raw.execute_batch(statement).unwrap();
            }
            raw.pragma_update(None, "user_version", 1).unwrap();
            drop(raw);
        }
        let store = SessionStore::open(&db_path).unwrap();
        let version: i64 = store
            .conn
            .query_row("PRAGMA user_version", [], |row| row.get(0))
            .unwrap();
        assert_eq!(version, MIGRATION_COUNT);
        store.create_session("legacy", 1.0, None, None).unwrap();
        assert!(store.get_session("legacy").unwrap().is_some());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn list_sessions_orders_by_recency_with_first_line() {
        let (store, dir) = temp_store("list");
        store.create_session("old", 1.0, None, None).unwrap();
        store.create_session("new", 200.0, None, None).unwrap();
        store.append_line("new", None, None, "primera línea visible", "final", None).unwrap();
        let sessions = store.list_sessions(10).unwrap();
        assert_eq!(sessions.len(), 2);
        assert_eq!(sessions[0].id, "new");
        assert_eq!(sessions[0].first_line.as_deref(), Some("primera línea visible"));
        assert_eq!(sessions[0].line_count, 1);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn prefs_roundtrip() {
        let (store, dir) = temp_store("prefs");
        assert_eq!(store.get_pref("missing").unwrap(), None);
        store.set_pref("overlay.position", "12,34").unwrap();
        assert_eq!(store.get_pref("overlay.position").unwrap().as_deref(), Some("12,34"));
        store.set_pref("overlay.position", "56,78").unwrap();
        assert_eq!(store.get_pref("overlay.position").unwrap().as_deref(), Some("56,78"));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
