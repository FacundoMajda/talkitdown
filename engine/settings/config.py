"""LLM settings — settings.json (app-data) overrides env vars overrides defaults.

Single-process local desktop app, so no caching layer and no file locking:
every call re-reads the file (cheap, tiny JSON) so external edits are picked
up immediately.
"""
from __future__ import annotations

import json
import os
import re
from pathlib import Path

from engine.locations import app_data_dir

_ENV_VARS = {
    "llm_provider": "TALKITDOWN_LLM_PROVIDER",
    "llm_model": "TALKITDOWN_LLM_MODEL",
    "llm_base_url": "TALKITDOWN_LLM_BASE_URL",
    "llm_api_key": "TALKITDOWN_LLM_API_KEY",
    "llm_timeout": "TALKITDOWN_LLM_TIMEOUT",
    "llm_templates": "TALKITDOWN_LLM_TEMPLATES",
    "llm_suggest_titles": "TALKITDOWN_LLM_SUGGEST_TITLES",
    "llm_stream": "TALKITDOWN_LLM_STREAM",
    "obsidian_enabled": "TALKITDOWN_OBSIDIAN_ENABLED",
    "obsidian_vault_path": "TALKITDOWN_OBSIDIAN_VAULT_PATH",
    "obsidian_output_folder": "TALKITDOWN_OBSIDIAN_OUTPUT_FOLDER",
    "dictation_paste_mode": "TALKITDOWN_DICTATION_PASTE_MODE",
    "dictation_audio_feedback": "TALKITDOWN_DICTATION_AUDIO_FEEDBACK",
    "dictation_activation_mode": "TALKITDOWN_DICTATION_ACTIVATION_MODE",
    "active_mode": "TALKITDOWN_ACTIVE_MODE",
    "transcription_language": "TALKITDOWN_TRANSCRIPTION_LANGUAGE",
    "toggle_hotkey": "TALKITDOWN_TOGGLE_HOTKEY",
    "push_to_talk_key": "TALKITDOWN_PUSH_TO_TALK_KEY",
    "vad_energy_threshold": "TALKITDOWN_VAD_ENERGY_THRESHOLD",
    "transcribe_device_index": "TALKITDOWN_TRANSCRIBE_DEVICE_INDEX",
    # Not "dictate_device_index" -- this is *the* preferred microphone,
    # used by Dictate always and by Transcribe when transcribe_include_
    # microphone is on. One setting for one concept, not two names for the
    # same preference depending on which feature happens to be asking.
    "mic_device_index": "TALKITDOWN_MIC_DEVICE_INDEX",
    "transcribe_include_microphone": "TALKITDOWN_TRANSCRIBE_INCLUDE_MICROPHONE",
    "language": "TALKITDOWN_LANGUAGE",
}

# The one place "llama3.2" is defined -- enhancer.py's OllamaProvider default
# and get_provider()'s own fallback both import this instead of repeating the
# literal independently.
DEFAULT_OLLAMA_MODEL = "llama3.2"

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

_LANGUAGE_RE = re.compile(r"^(auto|[a-z]{2,3})$")


def _validate_language(value) -> str:
    """A language hint for transcription: "auto" (model self-detects) or an
    ISO 639 code. Anything else falls back to "auto" -- callers that need the
    real supported set validate against the loaded model's vocab."""
    text = str(value or "").strip().lower()
    return text if _LANGUAGE_RE.match(text) else "auto"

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


# push_to_talk_key is a single physical key to hold, not a modifier+key combo
# like toggle_hotkey -- PTT's whole point is holding a modifier itself, and
# the low-level keyboard hook it's read through (see
# engine/dictation/push_to_talk.py) can tell left/right apart, unlike
# RegisterHotKey. Small, deliberately physical-key-only vocabulary.
_PUSH_TO_TALK_KEYS = ("rctrl", "lctrl", "ralt", "lalt", "rshift", "lshift", "capslock")
DEFAULT_PUSH_TO_TALK_KEY = "rctrl"

# RMS energy of raw float32 audio in [-1, 1] -- 0.0001 picks up near-silence
# background noise/hum, 0.05 would require near-shouting. Bounds are a sanity
# fence against a stray settings.json edit, not a precisely tuned range.
_VAD_ENERGY_THRESHOLD_MIN = 0.0001
_VAD_ENERGY_THRESHOLD_MAX = 0.05
# Raised from 0.0005 (v0.5.1) after beta feedback: that threshold let quiet
# room tone/hum through to the model, which -- having no explicit "silence"
# class -- would occasionally decode it as English filler phrases ("I mean
# no.", "All right.", "Next we go."). 0.0015 matches the existing "Less
# sensitive" preset in SettingsSheet.tsx (already a vetted, exposed value,
# not a new untested number) and keeps real quiet speech well above it.
DEFAULT_VAD_ENERGY_THRESHOLD = 0.0015


def _is_valid_vad_threshold(value) -> bool:
    try:
        value = float(value)
    except (TypeError, ValueError):
        return False
    return _VAD_ENERGY_THRESHOLD_MIN <= value <= _VAD_ENERGY_THRESHOLD_MAX


# "auto" (default): engine/transcription/providers/parakeet.py's model
# (parakeet-tdt-0.6b-v3, a NeMo TDT transducer) is multilingual but has NO
# language-conditioning input at all -- unlike Whisper/Canary's prompt-token
# models, its ONNX decode loop takes no language kwarg (verified directly
# against the installed onnx_asr package: NemoConformerTdt's _decoding never
# reads one). So this setting cannot literally steer what language the model
# hears -- "language" is still threaded through to transcribe() for forward
# compatibility (a future model/library upgrade may add real conditioning),
# but today its only real effect is which convention
# engine/transcription/number_normalizer.py applies to the transcript
# afterward. See resolve_effective_language() below.
_LANGUAGES = ("auto", "es", "en")
DEFAULT_LANGUAGE = "auto"


def resolve_effective_language(language: str) -> str:
    """"auto" resolves to "es" -- this app's actual default audience (see
    v0.5.2 beta feedback), not a neutral/undefined choice. Anything else
    (an explicit "en") passes through unchanged."""
    return "es" if language == "auto" else language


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
        return json.loads(path.read_text(encoding="utf-8-sig"))
    except (OSError, ValueError):
        return {}


def _clamp(value, allowed, default):
    """Fall back to `default` if `value` isn't one of `allowed`. set_settings()
    only ever writes a validated value, but can't stop someone from hand-editing
    settings.json with something stale or just wrong -- reads should be as
    defensive about that as writes already are."""
    return value if value in allowed else default


def _is_valid_device_index(value) -> bool:
    return value is None or (isinstance(value, int) and not isinstance(value, bool) and value >= 0)


def _coerce_device_index(value) -> int | None:
    """None (unset/auto-detect) stays None; anything that doesn't cleanly
    parse as an int (a stray env var string, a hand-edited settings.json
    value) also falls back to None rather than raising."""
    if value is None:
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def get_settings() -> dict:
    """Resolve llm_provider/model/base_url/api_key/timeout: file > env > defaults."""
    overrides = _read_file()

    def _resolve(key: str, default):
        override = overrides.get(key)
        # An explicit EMPTY-STRING file value must not shadow an injected env
        # var. settings.json stores "llm_api_key": "" by design (never plain);
        # the real key arrives via TALKITDOWN_LLM_API_KEY, which the desktop
        # app injects into the engine process env at spawn. Without this,
        # the file's "" wins and every provider request goes out keyless
        # (401) even though the app has the key safely stored.
        if (
            isinstance(override, str)
            and not override.strip()
            and os.environ.get(_ENV_VARS[key]) is not None
        ):
            override = None
        if override is not None:
            return override
        env_val = os.environ.get(_ENV_VARS[key])
        return env_val if env_val is not None else default

    provider = _resolve("llm_provider", "ollama")
    # DEFAULT_OLLAMA_MODEL is only a sensible default for the ollama provider
    # — matches today's enhancer.py, which never defaults a model for other
    # providers.
    model_default = DEFAULT_OLLAMA_MODEL if str(provider).lower() == "ollama" else None
    toggle_hotkey = _resolve("toggle_hotkey", DEFAULT_TOGGLE_HOTKEY)
    push_to_talk_key = _resolve("push_to_talk_key", DEFAULT_PUSH_TO_TALK_KEY)
    vad_threshold = _resolve("vad_energy_threshold", DEFAULT_VAD_ENERGY_THRESHOLD)
    transcribe_device_index = _resolve("transcribe_device_index", None)
    mic_device_index = _resolve("mic_device_index", None)

    # llm_templates may be a JSON string in env; coerce safely.
    raw_templates = _resolve("llm_templates", [])
    if isinstance(raw_templates, str):
        try:
            import json
            raw_templates = json.loads(raw_templates)
        except (ValueError, TypeError):
            raw_templates = []
    if not isinstance(raw_templates, list):
        raw_templates = []

    return {
        "llm_provider": provider,
        "llm_model": _resolve("llm_model", model_default),
        "llm_base_url": _resolve("llm_base_url", ""),
        "llm_api_key": _resolve("llm_api_key", ""),
        "llm_timeout": float(_resolve("llm_timeout", 15.0)),
        "llm_templates": raw_templates,
        "llm_suggest_titles": _coerce_bool(_resolve("llm_suggest_titles", True)),
        "llm_stream": _coerce_bool(_resolve("llm_stream", True)),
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
        "transcription_language": _validate_language(_resolve("transcription_language", "auto")),
        "transcription_language": _validate_language(_resolve("transcription_language", "auto")),
        "toggle_hotkey": toggle_hotkey if _is_valid_hotkey(toggle_hotkey) else DEFAULT_TOGGLE_HOTKEY,
        "push_to_talk_key": _clamp(push_to_talk_key, _PUSH_TO_TALK_KEYS, DEFAULT_PUSH_TO_TALK_KEY),
        "vad_energy_threshold": (
            float(vad_threshold) if _is_valid_vad_threshold(vad_threshold) else DEFAULT_VAD_ENERGY_THRESHOLD
        ),
        # None = auto-detect / Windows' own default device (the engine's own
        # default when no device is passed) -- also the fallback for a
        # corrupt/non-integer override.
        "transcribe_device_index": _coerce_device_index(transcribe_device_index),
        "mic_device_index": _coerce_device_index(mic_device_index),
        # The real, single source of truth for whether Transcribe opens a
        # mic stream at all -- False here (not a hardcoded `mic=False` deep
        # in some call site) is what makes "off by default" actually true.
        "transcribe_include_microphone": _coerce_bool(_resolve("transcribe_include_microphone", False)),
        "language": _clamp(_resolve("language", DEFAULT_LANGUAGE), _LANGUAGES, DEFAULT_LANGUAGE),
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
    if "language" in kwargs and kwargs["language"] not in _LANGUAGES:
        raise ValueError(f"Invalid language: {kwargs['language']!r} (expected one of {_LANGUAGES})")
    if "toggle_hotkey" in kwargs and not _is_valid_hotkey(kwargs["toggle_hotkey"]):
        raise ValueError(
            f"Invalid toggle_hotkey: {kwargs['toggle_hotkey']!r} "
            f"(expected \"mod+mod+...+key\", e.g. \"ctrl+shift+space\")"
        )
    if "push_to_talk_key" in kwargs and kwargs["push_to_talk_key"] not in _PUSH_TO_TALK_KEYS:
        raise ValueError(
            f"Invalid push_to_talk_key: {kwargs['push_to_talk_key']!r} (expected one of {_PUSH_TO_TALK_KEYS})"
        )
    if "vad_energy_threshold" in kwargs and not _is_valid_vad_threshold(kwargs["vad_energy_threshold"]):
        raise ValueError(
            f"Invalid vad_energy_threshold: {kwargs['vad_energy_threshold']!r} "
            f"(expected a number between {_VAD_ENERGY_THRESHOLD_MIN} and {_VAD_ENERGY_THRESHOLD_MAX})"
        )
    for key in ("transcribe_device_index", "mic_device_index"):
        if key in kwargs and not _is_valid_device_index(kwargs[key]):
            raise ValueError(f"Invalid {key}: {kwargs[key]!r} (expected a non-negative integer or null)")

    if "llm_templates" in kwargs:
        raw = kwargs["llm_templates"]
        if not isinstance(raw, list):
            raise ValueError("llm_templates must be a list")
        # Light validation: each item must be a dict with at least id, label,
        # system_prompt. The deep parse happens in engine.summaries.templates.
        for i, t in enumerate(raw):
            if not isinstance(t, dict):
                raise ValueError(f"llm_templates[{i}] must be a dict")
            for k in ("id", "label", "system_prompt"):
                if not isinstance(t.get(k), str) or not t.get(k, "").strip():
                    raise ValueError(f"llm_templates[{i}].{k} must be a non-empty string")
            fmt = t.get("output_format", "markdown")
            if fmt not in ("markdown", "json"):
                raise ValueError(f"llm_templates[{i}].output_format must be 'markdown' or 'json'")

    current = _read_file()
    # llm_api_key MUST NOT be persisted to settings.json in plain text --
    # the desktop app uses safeStorage + a separate secrets file, and the
    # engine's own set_llm_api_key command sets the in-memory env var.
    # Merge everything first, then strip AFTER so an llm_api_key passed in
    # kwargs can't leak through current.update(kwargs) (the previous order
    # wrote "" first and then overwrote it with the caller's plaintext --
    # exactly the plaintext-at-rest bug TDK-005 flagged).
    current.update(kwargs)
    if kwargs.get("llm_api_key"):
        current["llm_api_key"] = ""
    _settings_file().write_text(json.dumps(current, indent=2), encoding="utf-8")
    return get_settings()
