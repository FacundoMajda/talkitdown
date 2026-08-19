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


def test_get_transcript_preserves_source_per_line(monkeypatch, tmp_path):
    """Storage-layer proof of "no perder el origen" -- source travels
    through append_lines -> SQLite -> get_transcript unchanged, per line,
    even when a session mixes both."""
    _isolate_app_data(monkeypatch, tmp_path)
    api = EngineAPI()
    api.db.create_session(session_id="s-mixed")
    api.db.append_lines("s-mixed", [
        {"start": 0.0, "text": "what I heard", "source": "system"},
        {"start": 1.0, "text": "what I said", "source": "microphone"},
    ])

    lines = api.get_transcript("s-mixed")

    assert [line["source"] for line in lines] == ["system", "microphone"]


def test_get_transcript_source_is_none_for_legacy_lines_without_it(monkeypatch, tmp_path):
    """Rows written before this column existed (or by a caller that never
    set source) must not error or silently become an unrelated value."""
    _isolate_app_data(monkeypatch, tmp_path)
    api = EngineAPI()
    api.db.create_session(session_id="s-legacy")
    api.db.append_lines("s-legacy", [{"start": 0.0, "text": "no source given"}])

    lines = api.get_transcript("s-legacy")

    assert lines[0]["source"] is None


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


def test_export_session_marks_microphone_lines_only_when_sources_are_mixed(monkeypatch, tmp_path):
    """A single-source export (pure Dictate/Transcribe) stays exactly as
    before -- no source-marker noise. A mixed Transcribe+Mic session marks
    which lines came from the mic, so the exported file preserves "did I
    say this or did I hear it" too, not just the live UI."""
    _isolate_app_data(monkeypatch, tmp_path)
    api = EngineAPI()

    api.db.create_session(session_id="s-single")
    api.db.append_lines("s-single", [{"start": 0.0, "text": "just system audio", "source": "system"}])
    api.db.end_session("s-single", duration_sec=1.0, word_count=3)
    single_path = Path(api.export_session("s-single"))
    assert "[You]" not in single_path.read_text(encoding="utf-8")

    api.db.create_session(session_id="s-mixed")
    api.db.append_lines("s-mixed", [
        {"start": 0.0, "text": "what I heard", "source": "system"},
        {"start": 5.0, "text": "what I said", "source": "microphone"},
    ])
    api.db.end_session("s-mixed", duration_sec=10.0, word_count=6)
    mixed_text = Path(api.export_session("s-mixed")).read_text(encoding="utf-8")
    assert "[You]" in mixed_text
    assert "**[You]** what I said" in mixed_text
    assert "what I heard" in mixed_text and "**[You]** what I heard" not in mixed_text


def test_export_session_raises_for_unknown_session(monkeypatch, tmp_path):
    _isolate_app_data(monkeypatch, tmp_path)
    api = EngineAPI()

    try:
        api.export_session("nope")
        assert False, "expected ValueError"
    except ValueError as exc:
        assert "nope" in str(exc)


def test_delete_session_removes_it_from_search(monkeypatch, tmp_path):
    _isolate_app_data(monkeypatch, tmp_path)
    api = EngineAPI()
    api.db.create_session(session_id="s3")
    api.db.append_lines("s3", [{"start": 0.0, "text": "delete_me_probe"}])
    assert api.db.search("delete_me_probe")

    api.delete_session("s3")

    assert api.db.search("delete_me_probe") == []


def test_rename_session_updates_the_title(monkeypatch, tmp_path):
    _isolate_app_data(monkeypatch, tmp_path)
    api = EngineAPI()
    api.db.create_session(session_id="s4")

    api.rename_session("s4", "My renamed session")

    assert api.db.get_session("s4").title == "My renamed session"


def test_list_devices_delegates_to_audio_capture(monkeypatch, tmp_path):
    """list_devices() must expose the real WASAPI loopback list, not a stub."""
    _isolate_app_data(monkeypatch, tmp_path)
    fake_devices = [{"index": 3, "name": "Speakers", "channels": 2, "sample_rate": 48000}]
    monkeypatch.setattr(
        "engine.audio.capture.list_loopback_devices", lambda: fake_devices
    )
    api = EngineAPI()

    assert api.list_devices() == fake_devices


def test_export_session_srt_writes_file_and_returns_its_path(monkeypatch, tmp_path):
    _isolate_app_data(monkeypatch, tmp_path)
    api = EngineAPI()
    api.db.create_session(session_id="srt-1")
    api.db.append_lines(
        "srt-1",
        [
            {"start": 0.0, "end": 3.2, "text": "hello srt"},
            {"start": 3.5, "end": 7.1, "text": "second line"},
        ],
    )
    api.db.end_session("srt-1", duration_sec=10.0, word_count=5)

    path_str = api.export_session_srt("srt-1")

    path = Path(path_str)
    assert path.exists()
    assert path.suffix == ".srt"
    text = path.read_text(encoding="utf-8")
    assert "1\n00:00:00,000 --> 00:00:03,200\nhello srt" in text
    assert "2\n00:00:03,500 --> 00:00:07,100\nsecond line" in text


def test_export_session_srt_names_file_after_session_title(monkeypatch, tmp_path):
    _isolate_app_data(monkeypatch, tmp_path)
    api = EngineAPI()
    api.db.create_session(session_id="srt-2")
    api.db.append_lines("srt-2", [{"start": 0.0, "end": 1.0, "text": "hi"}])
    api.db.end_session("srt-2", duration_sec=1.0, word_count=1)
    api.db.update_session_meta("srt-2", title="My Talk")

    path_str = api.export_session_srt("srt-2")

    assert Path(path_str).name == "My Talk.srt"
    assert Path(path_str).exists()


def test_export_session_srt_falls_back_to_session_id_when_untitled(monkeypatch, tmp_path):
    _isolate_app_data(monkeypatch, tmp_path)
    api = EngineAPI()
    api.db.create_session(session_id="srt-3")
    api.db.append_lines("srt-3", [{"start": 0.0, "end": 1.0, "text": "hi"}])

    path_str = api.export_session_srt("srt-3")

    assert Path(path_str).name == "srt-3.srt"


def test_export_session_srt_raises_for_unknown_session(monkeypatch, tmp_path):
    _isolate_app_data(monkeypatch, tmp_path)
    api = EngineAPI()

    try:
        api.export_session_srt("nope")
        assert False, "expected ValueError"
    except ValueError as exc:
        assert "nope" in str(exc)


def test_export_session_srt_raises_when_no_timestamps(monkeypatch, tmp_path):
    """A session whose lines have no start_sec can't become subtitles -- the
    engine must refuse loudly so the UI can show a clear 'no timestamps'
    message instead of writing a useless 00:00:00 cue."""
    _isolate_app_data(monkeypatch, tmp_path)
    api = EngineAPI()
    api.db.create_session(session_id="srt-4")
    api.db.append_lines("srt-4", [{"text": "no timings here"}])
    api.db.end_session("srt-4", duration_sec=5.0, word_count=3)

    try:
        api.export_session_srt("srt-4")
        assert False, "expected ValueError"
    except ValueError as exc:
        assert "timed" in str(exc).lower()

