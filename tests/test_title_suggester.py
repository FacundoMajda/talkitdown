"""Tests for the auto-title suggester (LLM call, JSON parse, failure modes)."""
from __future__ import annotations

import sys
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from engine.settings import config as settings_config  # noqa: E402
from engine.summaries import title_suggester  # noqa: E402


def _isolate_settings_file(monkeypatch, tmp_path):
    monkeypatch.setattr(settings_config, "_settings_file", lambda: tmp_path / "settings.json")


def test_suggest_title_returns_none_when_disabled(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)
    settings_config.set_settings(llm_provider="openai_compat", llm_suggest_titles=False)
    assert title_suggester.suggest_title(["hello", "world"]) is None


def test_suggest_title_returns_none_for_empty(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)
    settings_config.set_settings(llm_provider="openai_compat")
    assert title_suggester.suggest_title([]) is None
    assert title_suggester.suggest_title(["", "  "]) is None


def test_suggest_title_uses_ollama_skips(monkeypatch, tmp_path):
    """Ollama is not wired for title suggestion in 0.5.4 -- returns None
    so the call doesn't block and we don't try to reshape its API."""
    _isolate_settings_file(monkeypatch, tmp_path)
    settings_config.set_settings(llm_provider="ollama", llm_model="llama3.2")
    assert title_suggester.suggest_title(["some line"]) is None


def test_suggest_title_happy_path(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)
    settings_config.set_settings(
        llm_provider="openai_compat",
        llm_model="m",
        llm_base_url="http://x.invalid",
        llm_api_key="k",
        llm_timeout=2.0,
    )
    fake_resp = '{"title": "Q3 Roadmap Sync"}'
    with patch.object(
        title_suggester.httpx, "Client"
    ) as MockClient:
        ctx = MockClient.return_value.__enter__.return_value
        ctx.post.return_value.raise_for_status.return_value = None
        ctx.post.return_value.json.return_value = {
            "choices": [{"message": {"content": fake_resp}}]
        }
        result = title_suggester.suggest_title(
            ["we discussed the Q3 roadmap and decided to ship the new flow"]
        )
    assert result == "Q3 Roadmap Sync"


def test_suggest_title_handles_fenced_json(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)
    settings_config.set_settings(
        llm_provider="openai_compat",
        llm_model="m",
        llm_base_url="http://x.invalid",
        llm_api_key="k",
    )
    fake_resp = '```json\n{"title": "Fenced Title"}\n```'
    with patch.object(title_suggester.httpx, "Client") as MockClient:
        ctx = MockClient.return_value.__enter__.return_value
        ctx.post.return_value.raise_for_status.return_value = None
        ctx.post.return_value.json.return_value = {
            "choices": [{"message": {"content": fake_resp}}]
        }
        result = title_suggester.suggest_title(["anything"])
    assert result == "Fenced Title"


def test_suggest_title_handles_http_failure(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)
    settings_config.set_settings(
        llm_provider="openai_compat",
        llm_model="m",
        llm_base_url="http://x.invalid",
        llm_api_key="k",
    )
    with patch.object(title_suggester.httpx, "Client") as MockClient:
        ctx = MockClient.return_value.__enter__.return_value
        ctx.post.side_effect = title_suggester.httpx.ConnectError("nope")
    assert title_suggester.suggest_title(["x"]) is None


def test_suggest_title_caps_long_input(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)
    settings_config.set_settings(
        llm_provider="openai_compat",
        llm_model="m",
        llm_base_url="http://x.invalid",
        llm_api_key="k",
    )
    long_lines = [f"line {i} " + "word " * 50 for i in range(200)]
    with patch.object(title_suggester.httpx, "Client") as MockClient:
        ctx = MockClient.return_value.__enter__.return_value
        ctx.post.return_value.raise_for_status.return_value = None
        ctx.post.return_value.json.return_value = {
            "choices": [{"message": {"content": '{"title": "Capped"}'}}]
        }
        result = title_suggester.suggest_title(long_lines, max_lines=5, max_chars=100)
    assert result == "Capped"
    # Verify the prompt sent was small.
    sent = ctx.post.call_args.kwargs["json"]
    sent_text = sent["messages"][1]["content"]
    assert len(sent_text) < 200


def test_suggest_title_hard_caps_to_80_chars(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)
    settings_config.set_settings(
        llm_provider="openai_compat",
        llm_model="m",
        llm_base_url="http://x.invalid",
        llm_api_key="k",
    )
    long = "A" * 200
    with patch.object(title_suggester.httpx, "Client") as MockClient:
        ctx = MockClient.return_value.__enter__.return_value
        ctx.post.return_value.raise_for_status.return_value = None
        ctx.post.return_value.json.return_value = {
            "choices": [{"message": {"content": f'{{"title": "{long}"}}'}}]
        }
        result = title_suggester.suggest_title(["x"])
    assert result is not None
    assert len(result) == 80
