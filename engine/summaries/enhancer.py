"""LLM enhancement providers — OpenAI-compatible endpoint + Ollama native."""
import logging
import os
import socket
from abc import ABC, abstractmethod
from urllib.parse import urlparse

import httpx

from engine.settings.config import DEFAULT_OLLAMA_MODEL

logger = logging.getLogger(__name__)

_DEFAULT_PROMPT_TEMPLATE = (
    "Clean up filler words and disfluencies from this meeting transcript. "
    "Preserve all content and meaning. Do not add, summarize, or invent anything. "
    "Output the cleaned transcript only."
)


def _build_prompt(transcript: str, notes: str) -> str:
    parts = [_DEFAULT_PROMPT_TEMPLATE]
    if transcript.strip():
        parts.append(f"\n\nTranscript:\n{transcript}")
    if notes.strip():
        parts.append(f"\n\nContext notes:\n{notes}")
    return "\n".join(parts)


class LLMProvider(ABC):
    """Abstract interface for LLM transcript enhancement."""

    @abstractmethod
    def enhance(self, transcript: str, notes: str) -> str:
        """Clean and enhance a transcript. Must never raise — falls back to original."""

    def close(self) -> None:
        """Release HTTP resources. Override if needed."""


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
        self._client = httpx.Client(timeout=timeout)

    def enhance(self, transcript: str, notes: str) -> str:
        prompt = _build_prompt(transcript, notes)
        headers = {"Content-Type": "application/json"}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"

        response = _post_with_retry(
            self._client,
            f"{self.base_url}/chat/completions",
            json={
                "model": self.model,
                "messages": [
                    {
                        "role": "system",
                        "content": (
                            "You are a helpful assistant that cleans up meeting "
                            "transcripts. Remove filler words and disfluencies "
                            "while preserving all content and meaning."
                        ),
                    },
                    {"role": "user", "content": prompt},
                ],
                "temperature": 0.1,
            },
            headers=headers,
        )
        if response is None:
            return transcript

        try:
            data = response.json()
            result = data["choices"][0]["message"]["content"].strip()
        except (KeyError, IndexError, ValueError) as e:
            logger.error("Unexpected LLM response format: %s", e)
            return transcript

        return result if result else transcript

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
        self._client = httpx.Client(timeout=timeout)

    def enhance(self, transcript: str, notes: str) -> str:
        prompt = _build_prompt(transcript, notes)
        response = _post_with_retry(
            self._client,
            f"{self.base_url}/api/generate",
            json={
                "model": self.model,
                "prompt": prompt,
                "stream": False,
                "options": {"temperature": 0.1},
            },
        )
        if response is None:
            return transcript

        try:
            data = response.json()
            result = data.get("response", "").strip()
        except ValueError as e:
            logger.error("Unexpected Ollama response format: %s", e)
            return transcript

        return result if result else transcript

    def close(self) -> None:
        self._client.close()


# Factory

_KNOWN_BASE_URLS = {
    "openai": "https://api.openai.com/v1",
    "groq": "https://api.groq.com/openai/v1",
    "together": "https://api.together.xyz/v1",
    "openrouter": "https://openrouter.ai/api/v1",
    "deepseek": "https://api.deepseek.com/v1",
    "anyscale": "https://api.endpoints.anyscale.com/v1",
    "minimax": "https://api.minimax.io/v1",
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
    if name != "openai_compat" and not api_key and name != "ollama":
        logger.warning("No API key set for provider '%s'; requests may be rejected.", name)

    return OpenAICompatProvider(model=model, base_url=base_url, api_key=api_key, timeout=timeout)
