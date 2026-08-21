"""Tests for the 4 built-in summary templates and the structured path."""
from __future__ import annotations

import json
import sys
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from engine.settings import config as settings_config  # noqa: E402
from engine.summaries import templates  # noqa: E402
from engine.summaries import enhancer  # noqa: E402
from engine.summaries.enhancer import OpenAICompatProvider  # noqa: E402


def _isolate_settings_file(monkeypatch, tmp_path):
    monkeypatch.setattr(settings_config, "_settings_file", lambda: tmp_path / "settings.json")


def test_builtin_templates_have_unique_ids_and_required_fields():
    ids = list(templates.BUILTIN_TEMPLATES.keys())
    assert ids == ["clean", "meeting", "action_items", "standup"]
    for t in templates.BUILTIN_TEMPLATES.values():
        assert t.label
        assert t.description
        assert t.system_prompt
        assert t.output_format in ("markdown", "json")
        assert t.max_output_tokens > 0


def test_resolve_template_known_id():
    t = templates.resolve_template("meeting")
    assert t.id == "meeting"
    assert t.output_format == "json"


def test_resolve_template_unknown_falls_back_to_clean():
    t = templates.resolve_template("nope")
    assert t.id == "clean"


def test_resolve_template_custom_validates_and_returns():
    raw = {
        "id": "my_custom",
        "label": "My custom",
        "system_prompt": "Be terse.",
        "output_format": "json",
    }
    t = templates.resolve_template(None, raw)
    assert isinstance(t, templates.CustomTemplate)
    assert t.id == "my_custom"


def test_resolve_template_custom_invalid_falls_back_to_clean():
    raw = {"id": "my_custom", "label": "", "system_prompt": "x"}
    t = templates.resolve_template(None, raw)
    # Invalid custom falls back to clean (the safe default).
    assert t.id == "clean"


def test_build_messages_replaces_placeholders():
    t = templates.BUILTIN_TEMPLATES["meeting"]
    msgs, max_tok = templates.build_messages(t, "TRANSCRIPT_HERE", "NOTES_HERE")
    assert msgs[0]["role"] == "system"
    assert msgs[1]["role"] == "user"
    assert "TRANSCRIPT_HERE" in msgs[1]["content"]
    assert "NOTES_HERE" in msgs[1]["content"]
    assert max_tok == t.max_output_tokens


def test_safe_parse_json_strips_fences_and_trailing_commas():
    raw = '```json\n{"a": 1, "b": [1, 2,],}\n```'
    obj = enhancer._safe_parse_json(raw)
    assert obj == {"a": 1, "b": [1, 2]}


def test_safe_parse_json_finds_substring():
    raw = 'Here you go:\n{"a": 1}\nDone.'
    assert enhancer._safe_parse_json(raw) == {"a": 1}


def test_safe_parse_json_returns_none_on_garbage():
    assert enhancer._safe_parse_json("not json") is None
    assert enhancer._safe_parse_json("") is None


def test_enhance_structured_markdown_template(monkeypatch):
    """Markdown template returns text + format=markdown, json=None."""
    provider = OpenAICompatProvider(
        model="m", base_url="http://x.invalid", api_key="", timeout=1.0
    )
    # Patch _chat_raw_unsafe to skip the network.
    monkeypatch.setattr(
        provider, "_chat_raw_unsafe", lambda msgs, **kw: "Hello world."
    )
    out = provider.enhance_structured("t", "", "clean", None)
    assert out["text"] == "Hello world."
    assert out["json"] is None
    assert out["format"] == "markdown"
    assert out["template_id"] == "clean"


def test_enhance_structured_json_template_parses(monkeypatch):
    """JSON template parses; returns the parsed dict in 'json'."""
    provider = OpenAICompatProvider(
        model="m", base_url="http://x.invalid", api_key="", timeout=1.0
    )
    payload = json.dumps(
        {"summary": "S.", "decisions": ["d1"], "action_items": ["- [ ] a"]}
    )
    monkeypatch.setattr(provider, "_chat_raw_unsafe", lambda msgs, **kw: payload)
    out = provider.enhance_structured("t", "", "meeting", None)
    assert out["format"] == "json"
    assert out["json"]["summary"] == "S."
    assert out["json"]["action_items"] == ["- [ ] a"]


def test_enhance_structured_falls_back_to_markdown_on_bad_json(monkeypatch):
    provider = OpenAICompatProvider(
        model="m", base_url="http://x.invalid", api_key="", timeout=1.0
    )
    monkeypatch.setattr(
        provider, "_chat_raw_unsafe", lambda msgs, **kw: "not valid json"
    )
    out = provider.enhance_structured("t", "", "meeting", None)
    assert out["format"] == "markdown"
    assert out["json"] is None


def test_enhance_structured_empty_transcript_falls_back():
    """No transcript in + markdown template → returns the empty input as-is
    so the renderer shows the original transcript (no LLM call)."""
    provider = OpenAICompatProvider(
        model="m", base_url="http://x.invalid", api_key="", timeout=1.0
    )
    out = provider.enhance_structured("", "", "clean", None)
    assert out["text"] == ""


def test_check_provider_health_ollama_unreachable(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)
    settings_config.set_settings(llm_provider="ollama", llm_base_url="http://127.0.0.1:1")
    out = enhancer.check_provider_health(timeout=1.0)
    assert out["available"] is False
    assert "not running" in out["hint"].lower()


def test_check_provider_health_404_endpoint(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)
    # Spin up a real local server that returns 404 on any path.
    from http.server import BaseHTTPRequestHandler, HTTPServer
    from threading import Thread

    class H(BaseHTTPRequestHandler):
        def do_POST(self):  # noqa: N802
            self.send_response(404)
            self.end_headers()
            self.wfile.write(b"not found")

        def log_message(self, *args, **kwargs):  # silence
            return

    srv = HTTPServer(("127.0.0.1", 0), H)
    port = srv.server_address[1]
    Thread(target=srv.serve_forever, daemon=True).start()
    try:
        settings_config.set_settings(
            llm_provider="openai_compat",
            llm_model="m",
            llm_base_url=f"http://127.0.0.1:{port}",
        )
        out = enhancer.check_provider_health(timeout=2.0)
        assert out["available"] is False
        assert out["status_code"] == 404
        assert "not found" in out["hint"].lower() or "endpoint" in out["hint"].lower()
    finally:
        srv.shutdown()


def test_check_provider_health_401_bad_key(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)
    from http.server import BaseHTTPRequestHandler, HTTPServer
    from threading import Thread

    class H(BaseHTTPRequestHandler):
        def do_POST(self):  # noqa: N802
            self.send_response(401)
            self.end_headers()
            self.wfile.write(b'{"error":{"message":"bad key"}}')

        def log_message(self, *args, **kwargs):  # silence
            return

    srv = HTTPServer(("127.0.0.1", 0), H)
    port = srv.server_address[1]
    Thread(target=srv.serve_forever, daemon=True).start()
    try:
        settings_config.set_settings(
            llm_provider="openai_compat",
            llm_model="m",
            llm_base_url=f"http://127.0.0.1:{port}",
            llm_api_key="k",
        )
        out = enhancer.check_provider_health(timeout=2.0)
        assert out["available"] is False
        assert out["status_code"] == 401
        assert "key" in out["hint"].lower()
    finally:
        srv.shutdown()
