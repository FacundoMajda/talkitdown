"""Title suggester: short, fast LLM call after _finalize() to give a session
a human-readable title. Best-effort: on any failure (no provider, timeout,
bad key, empty transcript) returns None and the session keeps title=None
(behaves as today -- "Untitled session").

Constraints driven by UX:
- Truncates the transcript to the first N lines to keep this fast and cheap.
- max_output_tokens = 20 (titles are short).
- Timeout = min(llm_timeout, 5.0) so it never blocks the stop flow.
- Respects the `llm_suggest_titles` setting (skip entirely when false).
"""
from __future__ import annotations

import logging
from typing import Iterable

import httpx

from engine.settings.config import get_settings

logger = logging.getLogger(__name__)

_TITLE_SYSTEM = (
    "You generate short, descriptive titles for transcripts. "
    "Output a JSON object: {\"title\": \"...\"}. "
    "Rules: 3-7 words, Title Case, no trailing punctuation, no quotes, "
    "no preamble or markdown fences. The title must reflect the main topic "
    "or outcome of the transcript."
)


def suggest_title(
    lines: Iterable[str],
    *,
    max_lines: int = 30,
    max_chars: int = 1500,
) -> str | None:
    """Return a suggested title string, or None on any failure.

    `lines` is the ordered list of transcript line texts. Only the first
    `max_lines` are used, and the resulting transcript is capped at
    `max_chars` to keep the prompt small.
    """
    try:
        settings = get_settings()
        if not settings.get("llm_suggest_titles", True):
            return None

        buf: list[str] = []
        total = 0
        for line in lines:
            if not line or not line.strip():
                continue
            if len(buf) >= max_lines:
                break
            stripped = line.strip()
            # Reserve a slot for the line but don't blow the char budget:
            # if adding it would exceed max_chars, truncate the contribution
            # and stop. Titles don't need the full line, they need a sense of it.
            remaining = max_chars - total
            if remaining <= 0:
                break
            if len(stripped) > remaining:
                stripped = stripped[:remaining]
            buf.append(stripped)
            total += len(stripped)
        if not buf:
            return None
        transcript = "\n".join(buf)

        timeout = min(float(settings.get("llm_timeout", 15.0)), 5.0)

        # Reuse the same provider abstraction the regular enhancer uses --
        # keeps the BYOK + safeStorage wiring in one place. The factory in
        # enhancer.get_provider() reads llm_provider/model/base_url/api_key
        # the same way for both.
        from engine.summaries.enhancer import get_provider

        provider = get_provider()
        try:
            messages = [
                {"role": "system", "content": _TITLE_SYSTEM},
                {"role": "user", "content": transcript},
            ]
            # OpenAICompatProvider.enhance() is the only public surface, but
            # it has a hardcoded prompt and returns the cleaned transcript.
            # We hit the underlying HTTP client directly to keep the title
            # call lean and JSON-shaped.
            from engine.summaries.enhancer import OpenAICompatProvider

            if not isinstance(provider, OpenAICompatProvider):
                # Ollama or other custom provider -- skip silently. Title
                # suggestion only ships for OpenAI-compat in 0.5.4.
                return None

            import httpx

            headers = {"Content-Type": "application/json"}
            if provider.api_key:
                headers["Authorization"] = f"Bearer {provider.api_key}"

            with httpx.Client(timeout=timeout) as client:
                resp = client.post(
                    f"{provider.base_url}/chat/completions",
                    json={
                        "model": provider.model,
                        "messages": messages,
                        "temperature": 0.2,
                        "max_tokens": 20,
                        "response_format": {"type": "json_object"},
                    },
                    headers=headers,
                )
                resp.raise_for_status()
                data = resp.json()
                raw = data["choices"][0]["message"]["content"].strip()
        except Exception as e:  # noqa: BLE001 -- best-effort, never raise
            logger.info("title suggester failed (silently ignored): %s", e)
            return None
        finally:
            try:
                provider.close()
            except Exception:  # noqa: BLE001
                pass

        title = _parse_title_json(raw)
        if not title:
            return None
        return title[:80]  # hard cap; titles are short by definition
    except Exception as e:  # noqa: BLE001
        logger.info("title suggester top-level failure (silently ignored): %s", e)
        return None


def _parse_title_json(raw: str) -> str | None:
    import json
    import re

    # Models sometimes wrap JSON in ```json fences despite the instruction.
    # Strip them; also handle a leading "Here is the title:" line.
    s = raw.strip()
    s = re.sub(r"^```(?:json)?\s*", "", s)
    s = re.sub(r"\s*```$", "", s)
    try:
        obj = json.loads(s)
        title = obj.get("title") if isinstance(obj, dict) else None
    except (ValueError, TypeError):
        # Last-ditch: take the first short line and use it.
        for line in raw.splitlines():
            line = line.strip().strip("`").strip('"').strip("'")
            line = re.sub(r"^[-*]\s*", "", line)
            if 3 <= len(line) and "\n" not in line:
                return line[:80]
        return None
    if not isinstance(title, str):
        return None
    title = title.strip().strip("`").strip('"').strip("'")
    if not title:
        return None
    return title[:80]  # truncate, never reject for being too long
