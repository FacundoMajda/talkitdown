from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import httpx  # noqa: E402

from engine.summaries.enhancer import OpenAICompatProvider, OllamaProvider  # noqa: E402


def _client(handler):
    return httpx.Client(transport=httpx.MockTransport(handler), timeout=5.0)


def _think_wrapped(text: str) -> str:
    return f"{chr(60)}think{chr(62)}hidden chain{chr(60)}/think{chr(62)}{text}"


def test_ollama_response_think_blocks_are_stripped():
    body = {"response": _think_wrapped("The summary text.")}
    provider = OllamaProvider(model="qwen3")
    provider._client = _client(lambda req: httpx.Response(200, json=body))

    result = provider._chat_raw_unsafe([], max_tokens=10, temperature=0.1)

    assert result == "The summary text."
    assert provider.reasoning_stripped is True


def test_ollama_response_without_think_blocks_is_untouched():
    body = {"response": "The summary text."}
    provider = OllamaProvider(model="qwen3")
    provider._client = _client(lambda req: httpx.Response(200, json=body))

    result = provider._chat_raw_unsafe([], max_tokens=10, temperature=0.1)

    assert result == "The summary text."
    assert provider.reasoning_stripped is False


def test_openai_compat_think_blocks_inside_content_are_stripped():
    body = {"choices": [{"message": {"content": _think_wrapped("answer")}}]}
    provider = OpenAICompatProvider(model="m", base_url="https://api.example.com/v1", api_key="k")
    provider._client = _client(lambda req: httpx.Response(200, json=body))

    result = provider._chat_raw_unsafe([{"role": "user", "content": "hi"}], max_tokens=10, temperature=0.1)

    assert result == "answer"
    assert provider.reasoning_stripped is True


def test_ollama_compat_gateway_gets_reasoning_effort_none_and_retries_without_it():
    requests = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request.read())
        if len(requests) == 1:
            return httpx.Response(400, json={"error": "reasoning_effort not supported"})
        return httpx.Response(200, json={"choices": [{"message": {"content": "ok"}}]})

    provider = OpenAICompatProvider(model="m", base_url="http://127.0.0.1:11434/v1", api_key="")
    provider._client = _client(handler)

    result = provider._chat_raw_unsafe([{"role": "user", "content": "hi"}], max_tokens=10, temperature=0.1)

    assert result == "ok"
    assert len(requests) == 2
    first_payload = json.loads(requests[0])
    second_payload = json.loads(requests[1])
    assert first_payload.get("reasoning_effort") == "none"
    assert "reasoning_effort" not in second_payload


def test_non_ollama_gateway_never_sends_reasoning_effort():
    requests = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request.read())
        return httpx.Response(200, json={"choices": [{"message": {"content": "ok"}}]})

    provider = OpenAICompatProvider(model="m", base_url="https://api.example.com/v1", api_key="k")
    provider._client = _client(handler)

    provider._chat_raw_unsafe([{"role": "user", "content": "hi"}], max_tokens=10, temperature=0.1)

    assert len(requests) == 1
    assert "reasoning_effort" not in json.loads(requests[0])


def test_llm_failure_logs_never_contain_response_bodies(caplog):
    secret = "SECRET-MARKER-xyz"

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(500, text=f"boom {secret}")

    provider = OpenAICompatProvider(model="m", base_url="https://api.example.com/v1", api_key="k")
    provider._client = _client(handler)

    with caplog.at_level("DEBUG"):
        result = provider._chat_raw_unsafe([{"role": "user", "content": "hi"}], max_tokens=10, temperature=0.1)

    assert result == ""
    assert secret not in caplog.text
