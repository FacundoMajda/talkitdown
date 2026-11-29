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


class ClipboardFallbackUsed(RuntimeError):
    """Raised when SendInput was blocked (fully or partially) and the text
    was copied to the clipboard instead of typed directly.

    This is not a dead end: UIPI blocks *synthetic* input (SendInput,
    PostMessage) from a lower-integrity process into a higher one -- the
    usual cause is dictating into a window running elevated (Task Manager,
    an admin terminal, etc.) while this app runs normally. It does not
    block real hardware input, so the user's own Ctrl+V still works even
    when our own SendInput call into that same window doesn't. Running
    this app elevated too would avoid the fallback entirely (matches the
    target's integrity level) -- that's a real option worth telling
    someone who hits this constantly, just not one this function forces
    silently by default.
    """


def _copy_to_clipboard(text: str) -> None:
    import win32clipboard

    win32clipboard.OpenClipboard()
    try:
        win32clipboard.EmptyClipboard()
        win32clipboard.SetClipboardData(win32clipboard.CF_UNICODETEXT, text)
    finally:
        win32clipboard.CloseClipboard()


def type_text(text: str, clipboard_only: bool = False) -> None:
    """Type ``text`` into whichever window currently has keyboard focus.

    Falls back to the clipboard (raising ClipboardFallbackUsed) if Windows
    reports fewer events delivered than sent -- typically UIPI blocking
    synthetic input into an elevated foreground window -- rather than
    silently pretending it worked, or leaving the user with nothing at all.

    ``clipboard_only=True`` skips the SendInput attempt entirely (see
    engine.settings.config's dictation_paste_mode) -- for anyone who
    dictates into elevated windows/terminals often enough that the auto
    attempt is pure wasted latency every time, mirroring Handy's choice to
    expose paste method as an explicit setting rather than only ever an
    automatic fallback.
    """
    if not text:
        return
    if clipboard_only:
        _copy_to_clipboard(text)
        raise ClipboardFallbackUsed(
            "Copied to clipboard — press Ctrl+V to paste it. "
            "(\"Always copy to clipboard\" is on in Settings.)"
        )
    inputs = build_inputs_for_text(text)
    sent = _send_input_batch(inputs)
    if sent != len(inputs):
        _copy_to_clipboard(text)
        raise ClipboardFallbackUsed(
            f"Typing was blocked ({sent}/{len(inputs)} keys delivered) — copied to "
            "clipboard instead. Press Ctrl+V to paste it, or run talkitdown as "
            "administrator to type directly into elevated windows."
        )
