"""Regression tests for the session-persistence bug fixes.

Run: pytest tests/test_session_persistence.py
"""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from engine.storage.markdown_export import SessionData, SessionStore  # noqa: E402


def test_load_round_trips_device_fields(tmp_path):
    """SessionStore.load() must only pass fields SessionData actually has.

    Regression: load() used to pass device=/audio_device= kwargs that don't
    exist on SessionData, raising TypeError on every call.
    """
    store = SessionStore(session_dir=tmp_path)
    data = SessionData(
        date="2026-07-25 10:00",
        duration_sec=61.0,
        word_count=5,
        model="parakeet-tdt-0.6b-v3",
        device_index=3,
        device_name="Speakers (Realtek Audio)",
        transcript=[{"start": 1.0, "text": "hello world"}],
        notes="some notes",
        enhanced="cleaned transcript",
    )
    path = store.save(data, session_id="test-session")

    loaded = store.load(path)

    assert loaded.device_index == 3
    assert loaded.device_name == "Speakers (Realtek Audio)"
    assert loaded.notes == "some notes"
    assert loaded.enhanced == "cleaned transcript"


def test_rebuild_index_recovers_sessions_from_md(tmp_path):
    """rebuild_index() must not silently drop every session via a broken load()."""
    store = SessionStore(session_dir=tmp_path)
    data = SessionData(
        date="2026-07-25 10:00",
        duration_sec=10.0,
        word_count=2,
        transcript=[{"start": 0.0, "text": "hi there"}],
    )
    store.save(data, session_id="rebuild-me")

    count = store.rebuild_index()

    assert count == 1


def test_delete_session_removes_fts_rows(tmp_path):
    """delete_session() must fully remove FTS rows, not just transcript_lines.

    Regression: the FTS delete ran its subquery against transcript_lines
    AFTER transcript_lines was already cleared, so it matched nothing and
    deleted sessions stayed searchable forever.
    """
    store = SessionStore(session_dir=tmp_path)
    data = SessionData(
        date="2026-07-25 10:00",
        duration_sec=5.0,
        word_count=2,
        transcript=[{"start": 0.0, "text": "unique_marker_text"}],
    )
    store.save(data, session_id="delete-me")
    db = store.db

    assert db.search("unique_marker_text")

    db.delete_session("delete-me")

    assert db.search("unique_marker_text") == []


if __name__ == "__main__":
    import tempfile

    with tempfile.TemporaryDirectory() as tmp:
        test_load_round_trips_device_fields(Path(tmp) / "a")
        test_rebuild_index_recovers_sessions_from_md(Path(tmp) / "b")
        test_delete_session_removes_fts_rows(Path(tmp) / "c")
    print("All session persistence regression checks passed.")
