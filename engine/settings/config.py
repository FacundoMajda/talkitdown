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
    "dictation_activation_mode": "TALKITDOWN_DICTATION_ACTIVATION_MODE",
    "active_mode": "TALKITDOWN_ACTIVE_MODE",
    "toggle_hotkey": "TALKITDOWN_TOGGLE_HOTKEY",
}

# "auto" (default): try SendInput, fall back to clipboard if Windows reports
# blocked delivery (typically UIPI + an elevated foreground window).
# "clipboard_only": skip the SendInput attempt entirely and always copy --
# for anyone who dictates into elevated windows/terminals often enough that
# the auto attempt is pure wasted latency every single time. Modeled after
# Handy's own choice to expose paste-method as an explicit setting rather
# than only a silent automatic fallback (see docs/v0.5.0-dictation-mode-spec.md).
_DICTATION_PASTE_MODES = ("auto", "clipboard_only")

# "toggle" (default): Ctrl+Shift+Space starts/stops, matching today's
# behavior for every existing user. "push_to_talk": hold Right Ctrl to
# record, release to stop -- this is Handy's own default (see
# docs/v0.5.0-dictation-mode-spec.md), but it requires a WH_KEYBOARD_LL
# global keyboard hook (see engine/dictation/push_to_talk.py's docstring for
# why), a materially bigger trust surface than a single registered hotkey.
# Defaulting to "toggle" keeps that hook opt-in rather than silently
# changing what every existing install does. The toggle hotkey stays active
# in either mode.
_DICTATION_ACTIVATION_MODES = ("toggle", "push_to_talk")

# "transcribe" (default): the global toggle hotkey and push-to-talk hold
# start/stop transcription (system audio, no text injection) rather than
# dictation -- text injection is the one part of this app that's fragile
# on Windows (UIPI-blocked elevated windows, etc.), so a hotkey that "just
# breaks" on a random target window is a worse first impression than one
# that only ever produces a saved transcript. Whichever mode the user last
# picked (overlay click, or the main window's own Dictate/Transcribe
# toggle) persists here as the single source of truth all three surfaces
# read from.
_ACTIVE_MODES = ("dictate", "transcribe")

# toggle_hotkey is a free-form "mod+mod+...+key" combo the user records in
# Settings (see SettingsSheet.tsx's HotkeyRecorder) -- e.g. "ctrl+shift+space"
# or "alt+f9". Validated here by name only (no win32 import in this module,
# by design -- see engine/dictation/shortcuts.py's parse_hotkey() for the
# VK-code side of this same vocabulary, kept in sync by hand since it's a
# short, stable list).
_HOTKEY_MODIFIERS = ("ctrl", "alt", "shift", "win")
_HOTKEY_KEYS = (
    tuple("abcdefghijklmnopqrstuvwxyz")
    + tuple("0123456789")
    + (
        "space", "tab", "enter", "backspace", "delete", "insert",
        "home", "end", "pageup", "pagedown", "up", "down", "left", "right",
    )
    + tuple(f"f{n}" for n in range(1, 13))
)
DEFAULT_TOGGLE_HOTKEY = "ctrl+shift+space"


def _is_valid_hotkey(combo: str) -> bool:
    parts = combo.lower().split("+")
    if len(parts) < 2:
        return False
    *mods, key = parts
    return bool(mods) and all(m in _HOTKEY_MODIFIERS for m in mods) and key in _HOTKEY_KEYS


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


def _clamp(value, allowed, default):
    """Fall back to `default` if `value` isn't one of `allowed`. set_settings()
    only ever writes a validated value, but can't stop someone from hand-editing
    settings.json with something stale or just wrong -- reads should be as
    defensive about that as writes already are."""
    return value if value in allowed else default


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
    toggle_hotkey = _resolve("toggle_hotkey", DEFAULT_TOGGLE_HOTKEY)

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
        "dictation_paste_mode": _clamp(_resolve("dictation_paste_mode", "auto"), _DICTATION_PASTE_MODES, "auto"),
        # Matches Handy's own default (audio feedback on) -- a short cue on
        # recording start/stop, since the app has no persistent visible
        # "recording" chrome once the surface shrinks to its compact pill.
        "dictation_audio_feedback": _coerce_bool(_resolve("dictation_audio_feedback", True)),
        "dictation_activation_mode": _clamp(
            _resolve("dictation_activation_mode", "toggle"), _DICTATION_ACTIVATION_MODES, "toggle"
        ),
        "active_mode": _clamp(_resolve("active_mode", "transcribe"), _ACTIVE_MODES, "transcribe"),
        "toggle_hotkey": toggle_hotkey if _is_valid_hotkey(toggle_hotkey) else DEFAULT_TOGGLE_HOTKEY,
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
    if (
        "dictation_activation_mode" in kwargs
        and kwargs["dictation_activation_mode"] not in _DICTATION_ACTIVATION_MODES
    ):
        raise ValueError(
            f"Invalid dictation_activation_mode: {kwargs['dictation_activation_mode']!r} "
            f"(expected one of {_DICTATION_ACTIVATION_MODES})"
        )
    if "active_mode" in kwargs and kwargs["active_mode"] not in _ACTIVE_MODES:
        raise ValueError(f"Invalid active_mode: {kwargs['active_mode']!r} (expected one of {_ACTIVE_MODES})")
    if "toggle_hotkey" in kwargs and not _is_valid_hotkey(kwargs["toggle_hotkey"]):
        raise ValueError(
            f"Invalid toggle_hotkey: {kwargs['toggle_hotkey']!r} "
            f"(expected \"mod+mod+...+key\", e.g. \"ctrl+shift+space\")"
        )

    current = _read_file()
    current.update(kwargs)
    _settings_file().write_text(json.dumps(current, indent=2), encoding="utf-8")
    return get_settings()
