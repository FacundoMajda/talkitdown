"""LLM enhancement providers — OpenAI-compatible endpoint + Ollama native."""
import logging
import os
from abc import ABC, abstractmethod

import httpx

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
        model: str = "llama3.2",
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


def get_provider() -> LLMProvider:
    """Build an LLM provider from environment variables.

    Env: TALKITDOWN_LLM_PROVIDER, TALKITDOWN_LLM_MODEL,
         TALKITDOWN_LLM_BASE_URL, TALKITDOWN_LLM_API_KEY, TALKITDOWN_LLM_TIMEOUT
    """
    name = os.environ.get("TALKITDOWN_LLM_PROVIDER", "ollama").lower()
    timeout = float(os.environ.get("TALKITDOWN_LLM_TIMEOUT", "15.0"))

    if name == "ollama":
        model = os.environ.get("TALKITDOWN_LLM_MODEL", "llama3.2")
        base_url = os.environ.get("TALKITDOWN_LLM_BASE_URL")
        return OllamaProvider(model=model, base_url=base_url, timeout=timeout)

    model = os.environ.get("TALKITDOWN_LLM_MODEL")
    if not model:
        raise ValueError(
            f"TALKITDOWN_LLM_MODEL is required for provider '{name}' "
            "(e.g. 'gpt-4o-mini', 'llama-3.3-70b-versatile', ...)"
        )

    base_url = os.environ.get("TALKITDOWN_LLM_BASE_URL") or _KNOWN_BASE_URLS.get(name)
    if not base_url:
        raise ValueError(
            f"Unknown provider '{name}' and no TALKITDOWN_LLM_BASE_URL set. "
            f"Known aliases: {', '.join(_KNOWN_BASE_URLS)}, or use "
            "'openai_compat' with TALKITDOWN_LLM_BASE_URL for a custom endpoint."
        )

    api_key = (
        os.environ.get("TALKITDOWN_LLM_API_KEY")
        or os.environ.get("OPENAI_API_KEY", "")
    )
    if name != "openai_compat" and not api_key and name != "ollama":
        logger.warning("No API key set for provider '%s'; requests may be rejected.", name)

    return OpenAICompatProvider(model=model, base_url=base_url, api_key=api_key, timeout=timeout)
