"""LLM enhancement providers — OpenAI-compatible endpoint + Ollama native.

Streams are exposed via `enhance_stream()` for the AI Elements path. The
legacy `enhance()` is kept for the non-streaming call (engine_api.summarize
still uses it; the streaming version is summoned via a new command in
0.5.4).
"""
import json
import logging
import os
import re
import socket
from abc import ABC, abstractmethod
from typing import AsyncIterator, Iterable
from urllib.parse import urlparse

import httpx

from engine.settings.config import DEFAULT_OLLAMA_MODEL
from engine.summaries.templates import (
    BUILTIN_TEMPLATES,
    CustomTemplate,
    BuiltinTemplate,
    build_messages,
    resolve_template,
)

logger = logging.getLogger(__name__)


def _safe_parse_json(raw: str) -> dict | None:
    """Best-effort JSON parse: handles ```json fences, leading prose,
    trailing commas. Returns None on failure so callers can fall back."""
    s = (raw or "").strip()
    if not s:
        return None
    # Strip leading ```json / ``` fences.
    fence = re.match(r"^```(?:json)?\s*", s)
    if fence:
        s = s[fence.end():]
    s = re.sub(r"\s*```\s*$", "", s)
    # Find the first { and the last } and slice in between.
    start = s.find("{")
    end = s.rfind("}")
    if start == -1 or end == -1 or end <= start:
        return None
    candidate = s[start : end + 1]
    # Drop trailing commas before } or ] (some models do this).
    candidate = re.sub(r",\s*([}\]])", r"\1", candidate)
    try:
        return json.loads(candidate)
    except (ValueError, TypeError):
        return None


class LLMProvider(ABC):
    """Abstract interface for LLM transcript enhancement."""

    @abstractmethod
    def enhance(self, transcript: str, notes: str = "") -> str:
        """Clean and enhance a transcript. Must never raise — falls back to original."""

    def enhance_structured(
        self,
        transcript: str,
        notes: str = "",
        template_id: str = "clean",
        custom_template: dict | None = None,
    ) -> dict:
        """Like enhance() but returns a structured result compatible with the
        AI Elements renderer: {"text": str, "json": dict|None, "format": str,
        "template_id": str}. Falls back to {"text": transcript, "json": None,
        "format": "markdown", "template_id": template_id} on any failure."""
        template = resolve_template(template_id, custom_template)
        messages, max_tokens = build_messages(template, transcript, notes)
        # OpenAICompatProvider path uses ._chat_raw; Ollama path returns
        # plain text only. We try raw, then format-aware parse.
        raw = self._chat_raw(messages, max_tokens=max_tokens, temperature=0.1)
        if template.output_format == "json":
            parsed = _safe_parse_json(raw)
            if parsed is None:
                # Fallback: treat as markdown.
                return {
                    "text": raw if raw else transcript,
                    "json": None,
                    "format": "markdown",
                    "template_id": template.id,
                }
            return {
                "text": raw,
                "json": parsed,
                "format": "json",
                "template_id": template.id,
            }
        return {
            "text": raw if raw else transcript,
            "json": None,
            "format": "markdown",
            "template_id": template.id,
        }

    def enhance_stream(
        self,
        transcript: str,
        notes: str = "",
        template_id: str = "clean",
        custom_template: dict | None = None,
    ) -> AsyncIterator[str]:
        """Async generator yielding text chunks. Falls back to a single
        chunk with the full enhance() result if the provider doesn't stream.

        Each yield is a string (a piece of the response). For JSON
        templates the caller is responsible for assembling + parsing the
        final string -- chunks are just deltas."""
        # Default: no-op fallback that yields the full text in one chunk.
        structured = self.enhance_structured(transcript, notes, template_id, custom_template)
        yield structured["text"]

    def _chat_raw(
        self,
        messages: list[dict],
        *,
        max_tokens: int = 2000,
        temperature: float = 0.1,
    ) -> str:
        """Internal: send a chat completion request, return the content
        string. Subclasses override with their own transport. Must never
        raise -- returns "" on failure so the caller can fallback."""
        try:
            return self._chat_raw_unsafe(messages, max_tokens=max_tokens, temperature=temperature)
        except Exception as e:  # noqa: BLE001
            logger.warning("LLM chat failed: %s", e)
            return ""

    def _chat_raw_unsafe(
        self,
        messages: list[dict],
        *,
        max_tokens: int,
        temperature: float,
    ) -> str:
        raise NotImplementedError

    def _chat_stream_unsafe(
        self,
        messages: list[dict],
        *,
        max_tokens: int,
        temperature: float,
    ) -> Iterable[str]:
        raise NotImplementedError

    def close(self) -> None:
        """Release HTTP resources. Override if needed."""


_THINK_RE = re.compile(r"<think>.*?</think>", re.DOTALL | re.IGNORECASE)


def _strip_reasoning(text: str) -> tuple[str, bool]:
    if not text:
        return text, False
    stripped, count = _THINK_RE.subn("", text)
    if count:
        return stripped.strip(), True
    return text, False


def _post_with_retry(
    client: httpx.Client,
    url: str,
    *,
    json: dict,
    headers: dict | None = None,
    max_retries: int = 2,
) -> httpx.Response | None:
    """POST with retries on transient errors. Returns None on final failure."""
    last_error: Exception | None = None
    for attempt in range(max_retries + 1):
        try:
            response = client.post(url, json=json, headers=headers)
            response.raise_for_status()
            return response
        except (httpx.TimeoutException, httpx.ConnectError) as e:
            last_error = e
            logger.warning("LLM request attempt %d/%d failed: %s", attempt + 1, max_retries + 1, e)
        except httpx.HTTPStatusError as e:
            if e.response.status_code == 429 or e.response.status_code >= 500:
                last_error = e
                logger.warning("LLM request attempt %d/%d failed: %s", attempt + 1, max_retries + 1, e)
            else:
                logger.error("LLM request failed with non-retryable status: %s", e)
                return None
    logger.error("LLM request failed after %d attempts: %s", max_retries + 1, last_error)
    return None


class OpenAICompatProvider(LLMProvider):
    """Provider for any OpenAI-compatible /chat/completions endpoint."""

    def __init__(
        self,
        model: str,
        base_url: str,
        api_key: str = "",
        timeout: float = 15.0,
    ):
        if not model:
            raise ValueError("model is required")
        if not base_url:
            raise ValueError("base_url is required")

        self.model = model
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key
        parsed = urlparse(self.base_url)
        self._is_ollama_host = parsed.port == 11434
        self.reasoning_stripped = False
        self._client = httpx.Client(timeout=timeout)

    def _build_headers(self) -> dict:
        headers = {"Content-Type": "application/json"}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"
        return headers

    def enhance(self, transcript: str, notes: str = "") -> str:
        # Legacy "clean" path: keep the original prompt so existing callers
        # (engine_api.summarize without template_id) behave unchanged.
        if not transcript.strip():
            return transcript
        messages = [
            {
                "role": "system",
                "content": (
                    "You are a helpful assistant that cleans up meeting "
                    "transcripts. Remove filler words and disfluencies "
                    "while preserving all content and meaning."
                ),
            },
            {
                "role": "user",
                "content": (
                    f"Clean up filler words and disfluencies from this meeting transcript. "
                    f"Preserve all content and meaning. Do not add, summarize, or invent anything. "
                    f"Output the cleaned transcript only.\n\nTranscript:\n{transcript}"
                    + (f"\n\nContext notes:\n{notes}" if notes.strip() else "")
                ),
            },
        ]
        raw = self._chat_raw_unsafe(messages, max_tokens=2000, temperature=0.1)
        return raw or transcript

    def _chat_raw_unsafe(
        self,
        messages: list[dict],
        *,
        max_tokens: int,
        temperature: float,
    ) -> str:
        payload = self._chat_completion_payload(messages, max_tokens=max_tokens, temperature=temperature)
        headers = self._build_headers()
        response = self._post_chat_completion(payload, headers)
        if response is None and "reasoning_effort" in payload:
            payload.pop("reasoning_effort", None)
            response = self._post_chat_completion(payload, headers)
        if response is None:
            return ""
        try:
            data = response.json()
            content, stripped = _strip_reasoning((data["choices"][0]["message"]["content"] or ""))
            self.reasoning_stripped = stripped
            return content.strip()
        except (KeyError, IndexError, ValueError) as e:
            logger.error("Unexpected LLM response format: %s", e)
            return ""

    def _chat_completion_payload(self, messages, *, max_tokens, temperature):
        payload = {
            "model": self.model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
        }
        if self._is_ollama_host:
            payload["reasoning_effort"] = "none"
        return payload

    def _post_chat_completion(self, payload, headers):
        return _post_with_retry(
            self._client,
            f"{self.base_url}/chat/completions",
            json=payload,
            headers=headers,
            max_retries=0,
        )

    def _chat_stream_unsafe(
        self,
        messages: list[dict],
        *,
        max_tokens: int,
        temperature: float,
    ) -> Iterable[str]:
        """SSE stream of text deltas via httpx. Yields plain string chunks
        (no SSE envelope -- the caller re-wraps if needed)."""
        with self._client.stream(
            "POST",
            f"{self.base_url}/chat/completions",
            json={
                "model": self.model,
                "messages": messages,
                "temperature": temperature,
                "max_tokens": max_tokens,
                "stream": True,
            },
            headers=self._build_headers(),
        ) as response:
            response.raise_for_status()
            for line in response.iter_lines():
                if not line:
                    continue
                if line.startswith("data:"):
                    payload = line[5:].strip()
                    if payload == "[DONE]":
                        break
                    try:
                        obj = json.loads(payload)
                        delta = obj["choices"][0]["delta"].get("content") or ""
                        if delta:
                            yield delta
                    except (KeyError, IndexError, ValueError):
                        continue

    async def enhance_stream_async(
        self,
        messages: list[dict],
        *,
        max_tokens: int,
        temperature: float = 0.1,
    ) -> AsyncIterator[str]:
        """Async streaming variant for the AI Elements pipeline. Uses
        httpx.AsyncClient + SSE parsing. Cancels cleanly on break."""
        import httpx as _httpx

        async with _httpx.AsyncClient(timeout=self._client.timeout.connect) as client:
            async with client.stream(
                "POST",
                f"{self.base_url}/chat/completions",
                json={
                    "model": self.model,
                    "messages": messages,
                    "temperature": temperature,
                    "max_tokens": max_tokens,
                    "stream": True,
                },
                headers=self._build_headers(),
            ) as response:
                response.raise_for_status()
                async for line in response.aiter_lines():
                    if not line:
                        continue
                    if line.startswith("data:"):
                        payload = line[5:].strip()
                        if payload == "[DONE]":
                            break
                        try:
                            obj = json.loads(payload)
                            delta = obj["choices"][0]["delta"].get("content") or ""
                            if delta:
                                yield delta
                        except (KeyError, IndexError, ValueError):
                            continue

    def close(self) -> None:
        self._client.close()


class OllamaProvider(LLMProvider):
    """Provider for Ollama's native /api/generate endpoint."""

    def __init__(
        self,
        model: str = DEFAULT_OLLAMA_MODEL,
        base_url: str | None = None,
        timeout: float = 15.0,
    ):
        self.model = model
        raw = (base_url or os.environ.get("OLLAMA_HOST", "http://localhost:11434")).rstrip("/")
        self.base_url = raw
        self.reasoning_stripped = False
        self._client = httpx.Client(timeout=timeout)

    def _chat_raw_unsafe(
        self,
        messages: list[dict],
        *,
        max_tokens: int,
        temperature: float,
    ) -> str:
        # Flatten messages into a single prompt for Ollama.
        prompt_parts = []
        for m in messages:
            role = m.get("role", "user")
            content = m.get("content", "")
            prompt_parts.append(f"{role}: {content}")
        prompt = "\n\n".join(prompt_parts)
        response = _post_with_retry(
            self._client,
            f"{self.base_url}/api/generate",
            json={
                "model": self.model,
                "prompt": prompt,
                "stream": False,
                "options": {"temperature": temperature, "num_predict": max_tokens},
            },
        )
        if response is None:
            return ""
        try:
            data = response.json()
            text, stripped = _strip_reasoning(data.get("response") or "")
            self.reasoning_stripped = stripped
            return text.strip()
        except ValueError as e:
            logger.error("Unexpected Ollama response format: %s", e)
            return ""

    def enhance(self, transcript: str, notes: str = "") -> str:
        if not transcript.strip():
            return transcript
        messages = [
            {
                "role": "system",
                "content": (
                    "You are a helpful assistant that cleans up meeting "
                    "transcripts. Remove filler words and disfluencies "
                    "while preserving all content and meaning."
                ),
            },
            {
                "role": "user",
                "content": (
                    f"Clean up filler words and disfluencies from this meeting transcript. "
                    f"Preserve all content and meaning. Do not add, summarize, or invent anything. "
                    f"Output the cleaned transcript only.\n\nTranscript:\n{transcript}"
                    + (f"\n\nContext notes:\n{notes}" if notes.strip() else "")
                ),
            },
        ]
        raw = self._chat_raw_unsafe(messages, max_tokens=2000, temperature=0.1)
        return raw or transcript

    def close(self) -> None:
        self._client.close()


# Factory

# Canonical list. The renderer mirrors this in apps/desktop/src/renderer/lib/llmProviders.ts;
# keep both in sync when adding/removing providers. The "openai_compat" alias is
# preserved for the legacy base_url-override flow.
_KNOWN_BASE_URLS = {
    "openai": "https://api.openai.com/v1",
    "anthropic": "https://api.anthropic.com/v1",
    "groq": "https://api.groq.com/openai/v1",
    "minimax": "https://api.minimax.io/v1",
    "openrouter": "https://openrouter.ai/api/v1",
    "deepseek": "https://api.deepseek.com/v1",
    "together": "https://api.together.xyz/v1",
    "mistral": "https://api.mistral.ai/v1",
    "google": "https://generativelanguage.googleapis.com/v1beta",
    "cohere": "https://api.cohere.com/v1",
    "xai": "https://api.x.ai/v1",
    "ollama": "",  # resolved by OllamaProvider from OLLAMA_HOST / default
    "anyscale": "https://api.endpoints.anyscale.com/v1",
    "openai_compat": "",  # user-supplied base_url required
}


def check_provider_reachable(timeout: float = 1.5) -> dict:
    """Fast reachability probe for the configured provider's base_url --
    a raw TCP connect with a short timeout, not a real request. Lets the
    UI warn immediately ("Ollama isn't running") instead of the user
    waiting through summarize()'s full retry budget (up to 3 attempts *
    llm_timeout, ~45s at the default) only to land on the same answer.

    Never raises: any resolution/connection failure just means "not
    reachable", which is exactly the thing being checked for.
    """
    from engine.settings.config import get_settings

    settings = get_settings()
    name = (settings["llm_provider"] or "ollama").lower()
    base_url = settings["llm_base_url"] or (
        os.environ.get("OLLAMA_HOST", "http://localhost:11434") if name == "ollama" else _KNOWN_BASE_URLS.get(name)
    )
    if not base_url:
        return {"available": False, "provider": name}

    parsed = urlparse(base_url)
    host = parsed.hostname or "localhost"
    port = parsed.port or (443 if parsed.scheme == "https" else 80)
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return {"available": True, "provider": name}
    except OSError:
        return {"available": False, "provider": name}


def check_provider_health(timeout: float = 12.0) -> dict:
    """Real health probe: a minimal chat completion request. Distinguishes:
    - reachable + key ok (200)
    - reachable + key invalid (401)
    - reachable + endpoint wrong (404)
    - rate limited (429)
    - server error (5xx)
    - unreachable (timeout / connect error)

    Default 12s (raised from 6s): routed providers can add multi-second
    cold-start latency before first byte, and reasoning models
    may spend a moment on hidden tokens even for a max_tokens=1 probe --
    at 6s the Test Connection button reported false "broken connection"
    negatives on a perfectly healthy provider.
    """
    from engine.settings.config import get_settings

    settings = get_settings()
    name = (settings["llm_provider"] or "ollama").lower()
    if name == "ollama":
        # Ollama uses its own probe path.
        tcp = check_provider_reachable(timeout=1.5)
        if not tcp.get("available"):
            return {"available": False, "provider": "ollama", "status_code": None, "hint": "Ollama is not running"}
        return {"available": True, "provider": "ollama", "status_code": 200, "hint": "Ollama is running"}

    base_url = settings["llm_base_url"] or _KNOWN_BASE_URLS.get(name)
    if not base_url:
        return {
            "available": False,
            "provider": name,
            "status_code": None,
            "hint": "No base URL configured for this provider",
        }
    model = settings.get("llm_model", "")
    api_key = settings.get("llm_api_key", "") or os.environ.get("OPENAI_API_KEY", "")

    headers = {"Content-Type": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    try:
        with httpx.Client(timeout=timeout) as client:
            resp = client.post(
                f"{base_url.rstrip('/')}/chat/completions",
                json={
                    "model": model or "test",
                    "messages": [{"role": "user", "content": "hi"}],
                    "max_tokens": 1,
                },
                headers=headers,
            )
        sc = resp.status_code
        if 200 <= sc < 300:
            return {"available": True, "provider": name, "status_code": sc, "hint": "OK"}
        if sc == 401:
            return {"available": False, "provider": name, "status_code": sc, "hint": "API key rejected"}
        if sc == 403:
            return {"available": False, "provider": name, "status_code": sc, "hint": "Key lacks permission"}
        if sc == 404:
            return {"available": False, "provider": name, "status_code": sc, "hint": "Endpoint not found (check base URL)"}
        if sc == 429:
            return {"available": True, "provider": name, "status_code": sc, "hint": "Rate limited (provider is up)"}
        if sc >= 500:
            return {"available": False, "provider": name, "status_code": sc, "hint": f"Provider error {sc}"}
        return {"available": False, "provider": name, "status_code": sc, "hint": f"HTTP {sc}"}
    except httpx.TimeoutException:
        return {"available": False, "provider": name, "status_code": None, "hint": "Timeout"}
    except httpx.ConnectError as e:
        return {"available": False, "provider": name, "status_code": None, "hint": f"Connect error: {e}"}
    except Exception as e:  # noqa: BLE001
        return {"available": False, "provider": name, "status_code": None, "hint": f"Error: {e}"}


def get_provider() -> LLMProvider:
    """Build an LLM provider from resolved settings (engine.settings.config.get_settings)."""
    from engine.settings.config import get_settings

    settings = get_settings()
    name = (settings["llm_provider"] or "ollama").lower()
    timeout = settings["llm_timeout"]

    if name == "ollama":
        model = settings["llm_model"] or DEFAULT_OLLAMA_MODEL
        base_url = settings["llm_base_url"]
        return OllamaProvider(model=model, base_url=base_url, timeout=timeout)

    model = settings["llm_model"]
    if not model:
        raise ValueError(
            f"TALKITDOWN_LLM_MODEL is required for provider '{name}' "
            "(e.g. 'gpt-4o-mini', 'llama-3.3-70b-versatile', ...)"
        )

    base_url = settings["llm_base_url"] or _KNOWN_BASE_URLS.get(name)
    if not base_url:
        raise ValueError(
            f"Unknown provider '{name}' and no TALKITDOWN_LLM_BASE_URL set. "
            f"Known aliases: {', '.join(_KNOWN_BASE_URLS)}, or use "
            "'openai_compat' with TALKITDOWN_LLM_BASE_URL for a custom endpoint."
        )

    # OPENAI_API_KEY is a third-party convention, not a talkitdown setting —
    # stays a direct env fallback rather than going through settings.json.
    api_key = settings["llm_api_key"] or os.environ.get("OPENAI_API_KEY", "")
    if name not in ("openai_compat",) and not api_key and name != "ollama":
        logger.warning("No API key set for provider '%s'; requests may be rejected.", name)

    return OpenAICompatProvider(model=model, base_url=base_url, api_key=api_key, timeout=timeout)
