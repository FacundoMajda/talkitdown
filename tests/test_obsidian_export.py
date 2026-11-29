"""Optional Obsidian vault export -- KISS/YAGNI per spec:

Session -> Markdown (existing exporter) -> optional copy into a configured
Obsidian vault folder. SQLite stays the source of truth; Obsidian is a
secondary, best-effort destination that can never affect the local session.
"""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from engine.api.engine_api import EngineAPI  # noqa: E402
from engine.events import bus, event_types  # noqa: E402
from engine.settings import config as settings_config  # noqa: E402
from engine.storage.markdown_export import export_to_obsidian  # noqa: E402


def _isolate_app_data(monkeypatch, tmp_path):
    import engine.locations as locations

    monkeypatch.setattr(locations, "app_data_dir", lambda: tmp_path)
    # config.py did `from engine.locations import app_data_dir` -- a direct
    # name import binds its own local reference at import time, so patching
    # engine.locations.app_data_dir alone does NOT affect it (a real bug an
    # earlier version of this file had: it wrote obsidian settings straight
    # into the real %APPDATA%/talkitdown/settings.json). Redirect
    # config._settings_file() directly instead, matching the established,
    # already-correct pattern in tests/test_settings_config.py.
    monkeypatch.setattr(settings_config, "_settings_file", lambda: tmp_path / "settings.json")


def _make_session_with_a_line(api: EngineAPI, session_id: str = "transcribe_1") -> None:
    api.session_store.db.create_session(session_id=session_id)
    api.session_store.db.append_lines(session_id, [{"start": 0.0, "text": "hello vault"}])


def test_disabled_by_default_does_not_write_to_any_vault(monkeypatch, tmp_path):
    _isolate_app_data(monkeypatch, tmp_path)
    vault = tmp_path / "vault"
    vault.mkdir()
    api = EngineAPI()
    _make_session_with_a_line(api)

    api.export_session("transcribe_1")

    assert list(vault.rglob("*.md")) == []


def test_enabled_writes_the_markdown_into_the_configured_vault_folder(monkeypatch, tmp_path):
    _isolate_app_data(monkeypatch, tmp_path)
    vault = tmp_path / "vault"
    vault.mkdir()
    settings_config.set_settings(
        obsidian_enabled=True, obsidian_vault_path=str(vault), obsidian_output_folder="Inbox/talkitdown",
    )
    api = EngineAPI()
    _make_session_with_a_line(api)

    md_path = Path(api.export_session("transcribe_1"))

    vault_file = vault / "Inbox" / "talkitdown" / md_path.name
    assert vault_file.exists()
    assert vault_file.read_text(encoding="utf-8") == md_path.read_text(encoding="utf-8")


def test_missing_output_subfolder_is_created_automatically(monkeypatch, tmp_path):
    _isolate_app_data(monkeypatch, tmp_path)
    vault = tmp_path / "vault"  # exists; Inbox/talkitdown under it does not
    vault.mkdir()
    settings_config.set_settings(
        obsidian_enabled=True, obsidian_vault_path=str(vault), obsidian_output_folder="Deeply/Nested/Folder",
    )
    api = EngineAPI()
    _make_session_with_a_line(api)

    api.export_session("transcribe_1")

    assert list((vault / "Deeply" / "Nested" / "Folder").glob("*.md"))


def test_invalid_vault_fails_without_raising_and_local_session_stays_intact(monkeypatch, tmp_path):
    """A vault path under a file (not a directory) can never be mkdir'd into --
    a stand-in for "vault moved/disconnected". export_session() must still
    return successfully; the local session must be completely unaffected."""
    _isolate_app_data(monkeypatch, tmp_path)
    not_a_directory = tmp_path / "not_a_directory"
    not_a_directory.write_text("blocking file", encoding="utf-8")
    settings_config.set_settings(
        obsidian_enabled=True,
        obsidian_vault_path=str(not_a_directory / "vault"),
        obsidian_output_folder="Inbox/talkitdown",
    )
    api = EngineAPI()
    _make_session_with_a_line(api)

    errors = []

    def on_error(data):
        errors.append(data)

    bus.subscribe(event_types.ERROR, on_error)

    try:
        md_path_str = api.export_session("transcribe_1")  # must not raise

        assert Path(md_path_str).exists()
        saved = api.session_store.db.get_session("transcribe_1")
        assert saved is not None
        assert errors and "Obsidian" in errors[0]["message"]
    finally:
        bus.unsubscribe(event_types.ERROR, on_error)


def test_old_settings_without_obsidian_keys_load_with_defaults(monkeypatch, tmp_path):
    import json

    _isolate_app_data(monkeypatch, tmp_path)
    (tmp_path / "settings.json").write_text(
        json.dumps({"llm_provider": "ollama"}), encoding="utf-8",
    )

    settings = settings_config.get_settings()

    assert settings["obsidian_enabled"] is False
    assert settings["obsidian_vault_path"] == ""
    assert settings["obsidian_output_folder"] == "Inbox/talkitdown"


def test_exported_vault_content_matches_the_existing_markdown_exporter_exactly(monkeypatch, tmp_path):
    """No second serialization format -- the vault copy is byte-identical to
    what export_session() already writes locally."""
    _isolate_app_data(monkeypatch, tmp_path)
    vault = tmp_path / "vault"
    vault.mkdir()
    settings_config.set_settings(
        obsidian_enabled=True, obsidian_vault_path=str(vault), obsidian_output_folder="Inbox/talkitdown",
    )
    api = EngineAPI()
    _make_session_with_a_line(api)

    md_path = Path(api.export_session("transcribe_1"))
    vault_file = vault / "Inbox" / "talkitdown" / md_path.name

    assert vault_file.read_bytes() == md_path.read_bytes()


def test_export_to_obsidian_helper_creates_nested_dirs_directly(tmp_path):
    """Direct unit test of the storage-layer helper, independent of EngineAPI."""
    md_path = tmp_path / "source" / "2026-08-02_22-15.md"
    md_path.parent.mkdir(parents=True)
    md_path.write_text("---\ntitle: x\n---\n## Transcript\n", encoding="utf-8")

    dest = export_to_obsidian(md_path, str(tmp_path / "vault"), "Inbox/talkitdown")

    assert dest.exists()
    assert dest.read_text(encoding="utf-8") == md_path.read_text(encoding="utf-8")
