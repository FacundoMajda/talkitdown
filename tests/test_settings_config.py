"""Unit tests for engine/settings/config.py's file > env > defaults resolution."""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from engine.settings import config  # noqa: E402


def _isolate_settings_file(monkeypatch, tmp_path):
    """Redirect config._settings_file() to a throwaway path for this test only."""
    target = tmp_path / "settings.json"
    monkeypatch.setattr(config, "_settings_file", lambda: target)
    return target


def test_defaults_when_no_file_and_no_env(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)
    for var in config._ENV_VARS.values():
        monkeypatch.delenv(var, raising=False)

    settings = config.get_settings()

    assert settings["llm_provider"] == "ollama"
    assert settings["llm_model"] == "llama3.2"
    assert settings["llm_base_url"] == ""
    assert settings["llm_api_key"] == ""
    assert settings["llm_timeout"] == 15.0


def test_non_ollama_provider_has_no_hardcoded_model_default(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)
    monkeypatch.setenv("TALKITDOWN_LLM_PROVIDER", "openai")
    monkeypatch.delenv("TALKITDOWN_LLM_MODEL", raising=False)

    settings = config.get_settings()

    assert settings["llm_provider"] == "openai"
    assert settings["llm_model"] is None


def test_settings_file_with_utf8_bom_loads_cleanly(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)
    for var in config._ENV_VARS.values():
        monkeypatch.delenv(var, raising=False)
    target = tmp_path / "settings.json"
    target.write_bytes(b"\xef\xbb\xbf" + b'{"llm_provider": "groq"}')

    settings = config.get_settings()

    assert settings["llm_provider"] == "groq"


def test_transcription_language_accepts_auto_and_iso_codes(monkeypatch, tmp_path):
    target = _isolate_settings_file(monkeypatch, tmp_path)
    target.write_text('{"transcription_language": "ES"}', encoding="utf-8")
    assert config.get_settings()["transcription_language"] == "es"

    target.write_text('{"transcription_language": "auto"}', encoding="utf-8")
    assert config.get_settings()["transcription_language"] == "auto"

    target.write_text('{"transcription_language": "not a language"}', encoding="utf-8")
    assert config.get_settings()["transcription_language"] == "auto"


def test_env_var_overrides_default(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)
    monkeypatch.setenv("TALKITDOWN_LLM_PROVIDER", "groq")
    monkeypatch.setenv("TALKITDOWN_LLM_MODEL", "llama-3.3-70b-versatile")

    settings = config.get_settings()

    assert settings["llm_provider"] == "groq"
    assert settings["llm_model"] == "llama-3.3-70b-versatile"


def test_settings_file_overrides_env_var(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)
    monkeypatch.setenv("TALKITDOWN_LLM_PROVIDER", "groq")

    config.set_settings(llm_provider="openai_compat")

    assert config.get_settings()["llm_provider"] == "openai_compat"


def test_set_settings_persists_and_returns_merged_view(monkeypatch, tmp_path):
    target = _isolate_settings_file(monkeypatch, tmp_path)

    result = config.set_settings(llm_model="gpt-4o-mini")

    assert target.exists()
    assert result["llm_model"] == "gpt-4o-mini"
    # A fresh read must see the same persisted value.
    assert config.get_settings()["llm_model"] == "gpt-4o-mini"


def test_set_settings_rejects_unknown_keys(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)

    try:
        config.set_settings(not_a_real_setting="x")
        assert False, "expected ValueError"
    except ValueError as exc:
        assert "not_a_real_setting" in str(exc)


def test_missing_settings_file_is_treated_as_empty_not_an_error(monkeypatch, tmp_path):
    target = _isolate_settings_file(monkeypatch, tmp_path)
    assert not target.exists()

    settings = config.get_settings()  # must not raise, must not create the file

    assert not target.exists()
    assert settings["llm_provider"] == "ollama"


def test_dictation_paste_mode_defaults_to_auto(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)

    assert config.get_settings()["dictation_paste_mode"] == "auto"


def test_dictation_paste_mode_can_be_set_to_clipboard_only(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)

    config.set_settings(dictation_paste_mode="clipboard_only")

    assert config.get_settings()["dictation_paste_mode"] == "clipboard_only"


def test_dictation_paste_mode_rejects_invalid_values(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)

    try:
        config.set_settings(dictation_paste_mode="type_directly_always")
        assert False, "expected ValueError"
    except ValueError as exc:
        assert "type_directly_always" in str(exc)


def test_dictation_audio_feedback_defaults_to_true(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)

    assert config.get_settings()["dictation_audio_feedback"] is True


def test_dictation_audio_feedback_can_be_disabled(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)

    config.set_settings(dictation_audio_feedback=False)

    assert config.get_settings()["dictation_audio_feedback"] is False


def test_dictation_activation_mode_defaults_to_toggle(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)

    assert config.get_settings()["dictation_activation_mode"] == "toggle"


def test_dictation_activation_mode_can_be_set_to_push_to_talk(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)

    config.set_settings(dictation_activation_mode="push_to_talk")

    assert config.get_settings()["dictation_activation_mode"] == "push_to_talk"


def test_dictation_activation_mode_rejects_invalid_values(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)

    try:
        config.set_settings(dictation_activation_mode="always_on")
        assert False, "expected ValueError"
    except ValueError as exc:
        assert "always_on" in str(exc)


def test_active_mode_defaults_to_transcribe(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)

    assert config.get_settings()["active_mode"] == "transcribe"


def test_active_mode_can_be_set_to_dictate(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)

    config.set_settings(active_mode="dictate")

    assert config.get_settings()["active_mode"] == "dictate"


def test_active_mode_rejects_invalid_values(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)

    try:
        config.set_settings(active_mode="both")
        assert False, "expected ValueError"
    except ValueError as exc:
        assert "both" in str(exc)


def test_toggle_hotkey_defaults_to_ctrl_shift_space(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)

    assert config.get_settings()["toggle_hotkey"] == "ctrl+shift+space"


def test_toggle_hotkey_can_be_set_to_any_valid_combo(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)

    config.set_settings(toggle_hotkey="alt+f9")

    assert config.get_settings()["toggle_hotkey"] == "alt+f9"


def test_toggle_hotkey_rejects_a_combo_with_no_modifier(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)

    try:
        config.set_settings(toggle_hotkey="space")
        assert False, "expected ValueError"
    except ValueError as exc:
        assert "space" in str(exc)


def test_toggle_hotkey_rejects_an_unknown_key_name(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)

    try:
        config.set_settings(toggle_hotkey="ctrl+banana")
        assert False, "expected ValueError"
    except ValueError as exc:
        assert "banana" in str(exc)


# set_settings() only ever writes a validated value -- these cover a
# settings.json hand-edited (or from an older build) with something that
# predates or bypasses that validation. get_settings() must clamp back to
# the default rather than pass the bad value through.

def test_get_settings_clamps_an_invalid_dictation_paste_mode_from_disk(monkeypatch, tmp_path):
    target = _isolate_settings_file(monkeypatch, tmp_path)
    target.write_text('{"dictation_paste_mode": "type_directly_always"}', encoding="utf-8")

    assert config.get_settings()["dictation_paste_mode"] == "auto"


def test_get_settings_clamps_an_invalid_dictation_activation_mode_from_disk(monkeypatch, tmp_path):
    target = _isolate_settings_file(monkeypatch, tmp_path)
    target.write_text('{"dictation_activation_mode": "always_on"}', encoding="utf-8")

    assert config.get_settings()["dictation_activation_mode"] == "toggle"


def test_get_settings_clamps_an_invalid_active_mode_from_disk(monkeypatch, tmp_path):
    target = _isolate_settings_file(monkeypatch, tmp_path)
    target.write_text('{"active_mode": "both"}', encoding="utf-8")

    assert config.get_settings()["active_mode"] == "transcribe"


def test_get_settings_clamps_an_invalid_toggle_hotkey_from_disk(monkeypatch, tmp_path):
    target = _isolate_settings_file(monkeypatch, tmp_path)
    target.write_text('{"toggle_hotkey": "just-a-plain-string"}', encoding="utf-8")

    assert config.get_settings()["toggle_hotkey"] == config.DEFAULT_TOGGLE_HOTKEY


def test_push_to_talk_key_defaults_to_rctrl(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)

    assert config.get_settings()["push_to_talk_key"] == "rctrl"


def test_push_to_talk_key_can_be_set_to_any_valid_key(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)

    config.set_settings(push_to_talk_key="lshift")

    assert config.get_settings()["push_to_talk_key"] == "lshift"


def test_push_to_talk_key_rejects_invalid_values(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)

    try:
        config.set_settings(push_to_talk_key="spacebar")
        assert False, "expected ValueError"
    except ValueError as exc:
        assert "spacebar" in str(exc)


def test_get_settings_clamps_an_invalid_push_to_talk_key_from_disk(monkeypatch, tmp_path):
    target = _isolate_settings_file(monkeypatch, tmp_path)
    target.write_text('{"push_to_talk_key": "spacebar"}', encoding="utf-8")

    assert config.get_settings()["push_to_talk_key"] == "rctrl"


def test_vad_energy_threshold_defaults_to_0_0015(monkeypatch, tmp_path):
    """Raised from 0.0005 in v0.5.2 after beta reports of English
    hallucinations transcribed from near-silence -- see
    DEFAULT_VAD_ENERGY_THRESHOLD's own comment."""
    _isolate_settings_file(monkeypatch, tmp_path)

    assert config.get_settings()["vad_energy_threshold"] == 0.0015
    assert config.get_settings()["vad_energy_threshold"] == config.DEFAULT_VAD_ENERGY_THRESHOLD


def test_vad_energy_threshold_can_be_set_within_bounds(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)

    config.set_settings(vad_energy_threshold=0.0015)

    assert config.get_settings()["vad_energy_threshold"] == 0.0015


def test_vad_energy_threshold_rejects_a_value_outside_bounds(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)

    try:
        config.set_settings(vad_energy_threshold=1.0)
        assert False, "expected ValueError"
    except ValueError as exc:
        assert "1.0" in str(exc)


def test_get_settings_clamps_an_invalid_vad_energy_threshold_from_disk(monkeypatch, tmp_path):
    target = _isolate_settings_file(monkeypatch, tmp_path)
    target.write_text('{"vad_energy_threshold": "not-a-number"}', encoding="utf-8")

    assert config.get_settings()["vad_energy_threshold"] == config.DEFAULT_VAD_ENERGY_THRESHOLD


def test_transcribe_device_index_defaults_to_none(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)

    assert config.get_settings()["transcribe_device_index"] is None


def test_transcribe_device_index_can_be_set_and_cleared(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)

    config.set_settings(transcribe_device_index=3)
    assert config.get_settings()["transcribe_device_index"] == 3

    config.set_settings(transcribe_device_index=None)
    assert config.get_settings()["transcribe_device_index"] is None


def test_transcribe_device_index_rejects_a_negative_value(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)

    try:
        config.set_settings(transcribe_device_index=-1)
        assert False, "expected ValueError"
    except ValueError as exc:
        assert "-1" in str(exc)


def test_get_settings_falls_back_to_none_for_a_non_integer_device_index_from_disk(monkeypatch, tmp_path):
    target = _isolate_settings_file(monkeypatch, tmp_path)
    target.write_text('{"transcribe_device_index": "not-a-number"}', encoding="utf-8")

    assert config.get_settings()["transcribe_device_index"] is None


def test_mic_device_index_defaults_to_none(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)

    assert config.get_settings()["mic_device_index"] is None


def test_mic_device_index_can_be_set_and_cleared(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)

    config.set_settings(mic_device_index=2)
    assert config.get_settings()["mic_device_index"] == 2

    config.set_settings(mic_device_index=None)
    assert config.get_settings()["mic_device_index"] is None


def test_mic_device_index_rejects_a_negative_value(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)

    try:
        config.set_settings(mic_device_index=-1)
        assert False, "expected ValueError"
    except ValueError as exc:
        assert "-1" in str(exc)


def test_transcribe_and_mic_device_index_are_independent(monkeypatch, tmp_path):
    """Regression: these are two different settings for two different
    device lists, not one shared value -- setting one must not affect
    the other."""
    _isolate_settings_file(monkeypatch, tmp_path)

    config.set_settings(transcribe_device_index=5, mic_device_index=1)

    settings = config.get_settings()
    assert settings["transcribe_device_index"] == 5
    assert settings["mic_device_index"] == 1


def test_transcribe_include_microphone_defaults_to_false(monkeypatch, tmp_path):
    """The real default -- nothing hardcodes mic=False deep in a call site,
    this setting IS the source of truth for "off by default"."""
    _isolate_settings_file(monkeypatch, tmp_path)

    assert config.get_settings()["transcribe_include_microphone"] is False


def test_transcribe_include_microphone_can_be_enabled(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)

    config.set_settings(transcribe_include_microphone=True)

    assert config.get_settings()["transcribe_include_microphone"] is True


def test_transcribe_include_microphone_coerces_a_string_env_style_value(monkeypatch, tmp_path):
    target = _isolate_settings_file(monkeypatch, tmp_path)
    target.write_text('{"transcribe_include_microphone": "true"}', encoding="utf-8")

    assert config.get_settings()["transcribe_include_microphone"] is True


def test_language_defaults_to_auto(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)

    assert config.get_settings()["language"] == "auto"


def test_language_can_be_set_to_a_specific_value(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)

    config.set_settings(language="en")

    assert config.get_settings()["language"] == "en"


def test_language_rejects_invalid_values(monkeypatch, tmp_path):
    _isolate_settings_file(monkeypatch, tmp_path)

    try:
        config.set_settings(language="fr")
        assert False, "expected ValueError"
    except ValueError as exc:
        assert "fr" in str(exc)


def test_get_settings_clamps_an_invalid_language_from_disk(monkeypatch, tmp_path):
    target = _isolate_settings_file(monkeypatch, tmp_path)
    target.write_text('{"language": "fr"}', encoding="utf-8")

    assert config.get_settings()["language"] == "auto"


def test_resolve_effective_language_maps_auto_to_spanish():
    assert config.resolve_effective_language("auto") == "es"
    assert config.resolve_effective_language("en") == "en"
    assert config.resolve_effective_language("es") == "es"


def test_default_ollama_model_constant_matches_the_resolved_default(monkeypatch, tmp_path):
    """Regression for the llama3.2 dedup -- config.py and enhancer.py must
    agree on one constant, not two independent literals."""
    _isolate_settings_file(monkeypatch, tmp_path)

    assert config.get_settings()["llm_model"] == config.DEFAULT_OLLAMA_MODEL
