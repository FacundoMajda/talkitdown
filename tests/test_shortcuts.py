"""Unit tests for engine/dictation/shortcuts.py's pure key-name resolution --
the actual Win32 RegisterHotKey/message-pump mechanics aren't unit-testable
without mocking win32gui wholesale, so only resolve_vk() is covered here."""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import win32con  # noqa: E402

from engine.dictation.shortcuts import resolve_vk  # noqa: E402


def test_resolve_vk_maps_space_to_the_vk_space_constant():
    assert resolve_vk("space") == win32con.VK_SPACE


def test_resolve_vk_maps_every_function_key():
    for n in range(1, 13):
        assert resolve_vk(f"f{n}") == getattr(win32con, f"VK_F{n}")


def test_resolve_vk_falls_back_to_space_for_an_unknown_key():
    assert resolve_vk("banana") == win32con.VK_SPACE
