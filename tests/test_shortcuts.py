"""Unit tests for engine/dictation/shortcuts.py's pure hotkey-combo parsing --
the actual Win32 RegisterHotKey/message-pump mechanics aren't unit-testable
without mocking win32gui wholesale, so only parse_hotkey() is covered here."""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import win32con  # noqa: E402

from engine.dictation.shortcuts import DEFAULT_HOTKEY, parse_hotkey  # noqa: E402


def test_parse_hotkey_default_combo():
    assert parse_hotkey(DEFAULT_HOTKEY) == (
        win32con.MOD_CONTROL | win32con.MOD_SHIFT | win32con.MOD_NOREPEAT,
        win32con.VK_SPACE,
    )


def test_parse_hotkey_single_modifier_and_function_key():
    assert parse_hotkey("alt+f9") == (win32con.MOD_ALT | win32con.MOD_NOREPEAT, win32con.VK_F9)


def test_parse_hotkey_letter_key():
    assert parse_hotkey("ctrl+alt+d") == (
        win32con.MOD_CONTROL | win32con.MOD_ALT | win32con.MOD_NOREPEAT,
        ord("D"),
    )


def test_parse_hotkey_digit_key():
    assert parse_hotkey("ctrl+1") == (win32con.MOD_CONTROL | win32con.MOD_NOREPEAT, ord("1"))


def test_parse_hotkey_is_case_insensitive():
    assert parse_hotkey("CTRL+SHIFT+SPACE") == parse_hotkey("ctrl+shift+space")


def test_parse_hotkey_named_keys():
    assert parse_hotkey("ctrl+up") == (win32con.MOD_CONTROL | win32con.MOD_NOREPEAT, win32con.VK_UP)
    assert parse_hotkey("ctrl+enter") == (win32con.MOD_CONTROL | win32con.MOD_NOREPEAT, win32con.VK_RETURN)


def test_parse_hotkey_rejects_no_modifier():
    """A modifier-less global hotkey would fire on every ordinary keypress
    of that key system-wide -- must be rejected, not silently accepted."""
    assert parse_hotkey("space") is None


def test_parse_hotkey_rejects_unknown_modifier():
    assert parse_hotkey("meta+space") is None


def test_parse_hotkey_rejects_unknown_key():
    assert parse_hotkey("ctrl+banana") is None


def test_parse_hotkey_rejects_empty_string():
    assert parse_hotkey("") is None
