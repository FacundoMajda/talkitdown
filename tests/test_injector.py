"""Unit tests for engine/dictation/injector.py's text-injection logic.

build_inputs_for_text is pure (no Win32 calls) so it's tested directly.
type_text's error handling is tested by monkeypatching the one real Win32
call (_send_input_batch) rather than actually injecting keystrokes.
"""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from engine.dictation import injector  # noqa: E402


def test_build_inputs_for_plain_text_is_two_events_per_character():
    inputs = injector.build_inputs_for_text("hi")
    assert len(inputs) == 4  # keydown+keyup for 'h', keydown+keyup for 'i'


def test_build_inputs_for_empty_text_is_empty():
    assert injector.build_inputs_for_text("") == []


def test_build_inputs_uses_unicode_flag_for_regular_characters():
    inputs = injector.build_inputs_for_text("a")
    down, up = inputs
    assert down.union.ki.wVk == 0
    assert down.union.ki.wScan == ord("a")
    assert down.union.ki.dwFlags & injector._KEYEVENTF_UNICODE
    assert up.union.ki.dwFlags & injector._KEYEVENTF_KEYUP


def test_build_inputs_uses_vk_return_for_newline_not_unicode():
    inputs = injector.build_inputs_for_text("\n")
    assert len(inputs) == 2
    down, up = inputs
    assert down.union.ki.wVk == injector._VK_RETURN
    assert not (down.union.ki.dwFlags & injector._KEYEVENTF_UNICODE)
    assert up.union.ki.dwFlags & injector._KEYEVENTF_KEYUP


def test_build_inputs_skips_carriage_return():
    # "\r\n" should behave identically to "\n" — no double Enter.
    assert len(injector.build_inputs_for_text("\r\n")) == len(injector.build_inputs_for_text("\n"))


def test_type_text_empty_string_never_calls_send_input(monkeypatch):
    calls = []
    monkeypatch.setattr(injector, "_send_input_batch", lambda inputs: calls.append(inputs) or 0)

    injector.type_text("")

    assert calls == []


def test_type_text_sends_every_built_input(monkeypatch):
    monkeypatch.setattr(injector, "_send_input_batch", lambda inputs: len(inputs))

    injector.type_text("ok")  # must not raise


def test_type_text_falls_back_to_clipboard_when_windows_reports_partial_delivery(monkeypatch):
    """Partial/zero delivery is UIPI blocking synthetic input into an
    elevated window -- rather than a dead end, the text still reaches the
    user via the clipboard, since their own Ctrl+V is real hardware input
    that UIPI doesn't block."""
    monkeypatch.setattr(injector, "_send_input_batch", lambda inputs: len(inputs) - 1)
    copied = []
    monkeypatch.setattr(injector, "_copy_to_clipboard", lambda text: copied.append(text))

    try:
        injector.type_text("blocked")
        assert False, "expected ClipboardFallbackUsed"
    except injector.ClipboardFallbackUsed as exc:
        assert "Ctrl+V" in str(exc)

    assert copied == ["blocked"]


def test_type_text_does_not_touch_clipboard_when_delivery_succeeds(monkeypatch):
    monkeypatch.setattr(injector, "_send_input_batch", lambda inputs: len(inputs))
    copied = []
    monkeypatch.setattr(injector, "_copy_to_clipboard", lambda text: copied.append(text))

    injector.type_text("ok")  # must not raise

    assert copied == []


def test_type_text_clipboard_only_never_calls_send_input(monkeypatch):
    """clipboard_only=True must skip the SendInput attempt entirely -- not
    call it and then discard the result, but never call it at all, so
    dictating into a known-elevated window isn't wasted latency."""
    calls = []
    monkeypatch.setattr(injector, "_send_input_batch", lambda inputs: calls.append(inputs) or 0)
    copied = []
    monkeypatch.setattr(injector, "_copy_to_clipboard", lambda text: copied.append(text))

    try:
        injector.type_text("always clipboard", clipboard_only=True)
        assert False, "expected ClipboardFallbackUsed"
    except injector.ClipboardFallbackUsed:
        pass

    assert calls == []
    assert copied == ["always clipboard"]
