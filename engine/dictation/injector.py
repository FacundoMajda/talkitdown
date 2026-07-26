"""Real text injection into whatever window currently has OS focus.

Uses SendInput with KEYEVENTF_UNICODE — the same low-level Win32 approach
tools like AutoHotkey/PowerToys use to type Unicode text as synthetic
keyboard input, working in effectively any focused text control without
needing per-app accessibility hooks or the clipboard.

``build_inputs_for_text`` is a pure function (text -> INPUT structs) kept
separate from the actual SendInput call so injection logic is unit-testable
without touching the real Win32 API.
"""
from __future__ import annotations

import ctypes

_PUL = ctypes.POINTER(ctypes.c_ulong)


class _KEYBDINPUT(ctypes.Structure):
    _fields_ = [
        ("wVk", ctypes.c_ushort),
        ("wScan", ctypes.c_ushort),
        ("dwFlags", ctypes.c_ulong),
        ("time", ctypes.c_ulong),
        ("dwExtraInfo", _PUL),
    ]


class _INPUT_UNION(ctypes.Union):
    _fields_ = [("ki", _KEYBDINPUT)]


class INPUT(ctypes.Structure):
    _fields_ = [("type", ctypes.c_ulong), ("union", _INPUT_UNION)]


_INPUT_KEYBOARD = 1
_KEYEVENTF_UNICODE = 0x0004
_KEYEVENTF_KEYUP = 0x0002
_VK_RETURN = 0x0D

_extra_info = ctypes.c_ulong(0)


def _keybd_input(vk: int, scan: int, flags: int) -> INPUT:
    ki = _KEYBDINPUT(vk, scan, flags, 0, ctypes.pointer(_extra_info))
    return INPUT(_INPUT_KEYBOARD, _INPUT_UNION(ki=ki))


def _char_inputs(ch: str) -> list[INPUT]:
    """Unicode keydown+keyup pair for one character (wVk=0, wScan=codepoint)."""
    code = ord(ch)
    return [
        _keybd_input(0, code, _KEYEVENTF_UNICODE),
        _keybd_input(0, code, _KEYEVENTF_UNICODE | _KEYEVENTF_KEYUP),
    ]


def _vk_inputs(vk: int) -> list[INPUT]:
    """Virtual-key keydown+keyup pair — used for Enter, which most text
    controls don't treat as a literal Unicode character."""
    return [
        _keybd_input(vk, 0, 0),
        _keybd_input(vk, 0, _KEYEVENTF_KEYUP),
    ]


def build_inputs_for_text(text: str) -> list[INPUT]:
    """Pure: text -> the flat list of INPUT structs SendInput needs, in order."""
    inputs: list[INPUT] = []
    for ch in text:
        if ch == "\n":
            inputs.extend(_vk_inputs(_VK_RETURN))
        elif ch == "\r":
            continue
        else:
            inputs.extend(_char_inputs(ch))
    return inputs


def _send_input_batch(inputs: list[INPUT]) -> int:
    """The one real Win32 call — kept tiny and separate so tests can
    monkeypatch just this function without faking the whole ctypes surface."""
    if not inputs:
        return 0
    array = (INPUT * len(inputs))(*inputs)
    return ctypes.windll.user32.SendInput(len(inputs), array, ctypes.sizeof(INPUT))


def type_text(text: str) -> None:
    """Type ``text`` into whichever window currently has keyboard focus.

    Raises RuntimeError if Windows reports fewer events delivered than sent
    (SendInput can be partially blocked by UIPI on elevated foreground
    windows) rather than silently pretending it worked.
    """
    if not text:
        return
    inputs = build_inputs_for_text(text)
    sent = _send_input_batch(inputs)
    if sent != len(inputs):
        raise RuntimeError(
            f"SendInput delivered {sent}/{len(inputs)} events — the focused "
            "window may be running elevated (UIPI blocks synthetic input "
            "from a non-elevated process into a higher-privilege one)"
        )
