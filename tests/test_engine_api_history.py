"""Tests for EngineAPI.get_transcript()/export_session() — the two commands
needed for a history UI to "open" and "export" a past session."""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import engine.locations as locations  # noqa: E402
from engine.api.engine_api import EngineAPI  # noqa: E402


def _isolate_app_data(monkeypatch, tmp_path):
    monkeypatch.setattr(locations, "app_data_dir", lambda: tmp_path)


def test_get_transcript_returns_full_lines_not_just_a_preview(monkeypatch, tmp_path):
    _isolate_app_data(monkeypatch, tmp_path)
    api = EngineAPI()
    api.db.create_session(session_id="s1")
    api.db.append_lines("s1", [
        {"start": 0.0, "text": "first line"},
        {"start": 5.0, "text": "second line"},
    ])

    lines = api.get_transcript("s1")

    assert [line["text"] for line in lines] == ["first line", "second line"]


def test_get_transcript_for_unknown_session_is_empty_not_an_error(monkeypatch, tmp_path):
    _isolate_app_data(monkeypatch, tmp_path)
    api = EngineAPI()

    assert api.get_transcript("does-not-exist") == []


def test_export_session_writes_markdown_and_returns_its_path(monkeypatch, tmp_path):
    _isolate_app_data(monkeypatch, tmp_path)
    api = EngineAPI()
    api.db.create_session(session_id="s2")
    api.db.append_lines("s2", [{"start": 0.0, "text": "hello from export test"}])
    api.db.end_session("s2", duration_sec=12.0, word_count=4)

    path_str = api.export_session("s2")

    path = Path(path_str)
    assert path.exists()
    assert "hello from export test" in path.read_text(encoding="utf-8")


def test_export_session_raises_for_unknown_session(monkeypatch, tmp_path):
    _isolate_app_data(monkeypatch, tmp_path)
    api = EngineAPI()

    try:
        api.export_session("nope")
        assert False, "expected ValueError"
    except ValueError as exc:
        assert "nope" in str(exc)
