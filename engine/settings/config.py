"""LLM settings — settings.json (app-data) overrides env vars overrides defaults.

Single-process local desktop app, so no caching layer and no file locking:
every call re-reads the file (cheap, tiny JSON) so external edits are picked
up immediately.
"""
from __future__ import annotations

import json
import os
from pathlib import Path

from engine.locations import app_data_dir

_ENV_VARS = {
    "llm_provider": "TALKITDOWN_LLM_PROVIDER",
    "llm_model": "TALKITDOWN_LLM_MODEL",
    "llm_base_url": "TALKITDOWN_LLM_BASE_URL",
    "llm_api_key": "TALKITDOWN_LLM_API_KEY",
    "llm_timeout": "TALKITDOWN_LLM_TIMEOUT",
    "obsidian_enabled": "TALKITDOWN_OBSIDIAN_ENABLED",
    "obsidian_vault_path": "TALKITDOWN_OBSIDIAN_VAULT_PATH",
    "obsidian_output_folder": "TALKITDOWN_OBSIDIAN_OUTPUT_FOLDER",
    "dictation_paste_mode": "TALKITDOWN_DICTATION_PASTE_MODE",
    "dictation_audio_feedback": "TALKITDOWN_DICTATION_AUDIO_FEEDBACK",
}

# "auto" (default): try SendInput, fall back to clipboard if Windows reports
# blocked delivery (typically UIPI + an elevated foreground window).
# "clipboard_only": skip the SendInput attempt entirely and always copy --
# for anyone who dictates into elevated windows/terminals often enough that
# the auto attempt is pure wasted latency every single time. Modeled after
# Handy's own choice to expose paste-method as an explicit setting rather
# than only a silent automatic fallback (see docs/v0.5.0-dictation-mode-spec.md).
_DICTATION_PASTE_MODES = ("auto", "clipboard_only")

def _coerce_bool(value) -> bool:
    if isinstance(value, bool):
        return value
    return str(value).strip().lower() in ("1", "true", "yes", "on")


def _settings_file() -> Path:
    return app_data_dir() / "settings.json"


def _read_file() -> dict:
    """Read settings.json, treating a missing file as {} (never auto-created)."""
    path = _settings_file()
    if not path.exists():
        return {}
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def get_settings() -> dict:
    """Resolve llm_provider/model/base_url/api_key/timeout: file > env > defaults."""
    overrides = _read_file()

    def _resolve(key: str, default):
        if key in overrides:
            return overrides[key]
        env_val = os.environ.get(_ENV_VARS[key])
        return env_val if env_val is not None else default

    provider = _resolve("llm_provider", "ollama")
    # "llama3.2" is only a sensible default for the ollama provider — matches
    # today's enhancer.py, which never defaults a model for other providers.
    model_default = "llama3.2" if str(provider).lower() == "ollama" else None

    return {
        "llm_provider": provider,
        "llm_model": _resolve("llm_model", model_default),
        "llm_base_url": _resolve("llm_base_url", ""),
        "llm_api_key": _resolve("llm_api_key", ""),
        "llm_timeout": float(_resolve("llm_timeout", 15.0)),
        # Old settings.json files predate these keys entirely -- _resolve's
        # env/default fallback already covers that case, nothing to migrate.
        "obsidian_enabled": _coerce_bool(_resolve("obsidian_enabled", False)),
        "obsidian_vault_path": _resolve("obsidian_vault_path", ""),
        "obsidian_output_folder": _resolve("obsidian_output_folder", "Inbox/talkitdown"),
        "dictation_paste_mode": _resolve("dictation_paste_mode", "auto"),
        # Matches Handy's own default (audio feedback on) -- a short cue on
        # recording start/stop, since the app has no persistent visible
        # "recording" chrome once the surface shrinks to its compact pill.
        "dictation_audio_feedback": _coerce_bool(_resolve("dictation_audio_feedback", True)),
    }


def set_settings(**kwargs) -> dict:
    """Persist only known settings keys to settings.json; returns the fresh merged view."""
    unknown = set(kwargs) - set(_ENV_VARS)
    if unknown:
        raise ValueError(f"Unknown setting(s): {', '.join(sorted(unknown))}")
    if "dictation_paste_mode" in kwargs and kwargs["dictation_paste_mode"] not in _DICTATION_PASTE_MODES:
        raise ValueError(
            f"Invalid dictation_paste_mode: {kwargs['dictation_paste_mode']!r} "
            f"(expected one of {_DICTATION_PASTE_MODES})"
        )

    current = _read_file()
    current.update(kwargs)
    _settings_file().write_text(json.dumps(current, indent=2), encoding="utf-8")
    return get_settings()
