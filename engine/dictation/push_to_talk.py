"""Push-to-talk: hold Right Ctrl to record, release to stop.

engine/dictation/shortcuts.py's toggle hotkey uses RegisterHotKey/WM_HOTKEY,
which Windows only ever fires on key-DOWN -- there is no WM_HOTKEY-release
event, confirmed against Microsoft's own docs. Detecting a key *release* at
all requires a lower-level mechanism: a WH_KEYBOARD_LL hook, which sees every
keyboard event system-wide rather than one registered combo.

That's a bigger trust surface than RegisterHotKey, so this module is scoped
as narrowly as possible: `edge()` only ever inspects vkCode for a match
against VK_RCONTROL, never logs or stores any other key, and the hook
callback always calls CallNextHookEx -- every keystroke still reaches
whatever application actually has focus, unmodified. This can't swallow or
block any other app's own keyboard shortcuts.
"""
from __future__ import annotations

import ctypes
import ctypes.wintypes as wintypes
import logging
import threading

logger = logging.getLogger(__name__)

_WH_KEYBOARD_LL = 13
_WM_KEYDOWN = 0x0100
_WM_KEYUP = 0x0101
_WM_SYSKEYDOWN = 0x0104
_WM_SYSKEYUP = 0x0105
VK_RCONTROL = 0xA3

# Matches engine/settings/config.py's _PUSH_TO_TALK_KEYS vocabulary exactly --
# the physical keys this hook can tell apart by VK code (left/right variants
# have distinct VK codes in the Win32 low-level keyboard hook, unlike
# RegisterHotKey's MOD_CONTROL/MOD_ALT/MOD_SHIFT, which can't).
_PUSH_TO_TALK_KEY_VKS = {
    "rctrl": 0xA3,
    "lctrl": 0xA2,
    "ralt": 0xA5,
    "lalt": 0xA4,
    "rshift": 0xA1,
    "lshift": 0xA0,
    "capslock": 0x14,
}
DEFAULT_PUSH_TO_TALK_KEY = "rctrl"


def _resolve_ptt_vk(key_name: str) -> int:
    return _PUSH_TO_TALK_KEY_VKS.get(key_name, VK_RCONTROL)

_user32 = ctypes.windll.user32
_kernel32 = ctypes.windll.kernel32


class _KBDLLHOOKSTRUCT(ctypes.Structure):
    _fields_ = [
        ("vkCode", wintypes.DWORD),
        ("scanCode", wintypes.DWORD),
        ("flags", wintypes.DWORD),
        ("time", wintypes.DWORD),
        # Win32's KBDLLHOOKSTRUCT.dwExtraInfo is ULONG_PTR -- an unsigned,
        # pointer-sized integer, not a pointer. c_size_t matches that on
        # both 32- and 64-bit. Unused today (edge() never reads it), but a
        # wrong type here would misread real values if that ever changes.
        ("dwExtraInfo", ctypes.c_size_t),
    ]


_HOOKPROC = ctypes.WINFUNCTYPE(ctypes.c_long, ctypes.c_int, wintypes.WPARAM, ctypes.POINTER(_KBDLLHOOKSTRUCT))

# Explicit argtypes/restype -- without these, ctypes assumes 32-bit ints for
# these pointer-sized (HHOOK/HMODULE) return values on 64-bit Python, which
# silently corrupts the handle and crashes or no-ops the hook.
_user32.SetWindowsHookExW.restype = wintypes.HHOOK
_user32.SetWindowsHookExW.argtypes = (ctypes.c_int, _HOOKPROC, wintypes.HMODULE, wintypes.DWORD)
_user32.CallNextHookEx.restype = ctypes.c_long
_user32.CallNextHookEx.argtypes = (wintypes.HHOOK, ctypes.c_int, wintypes.WPARAM, ctypes.POINTER(_KBDLLHOOKSTRUCT))
_user32.UnhookWindowsHookEx.argtypes = (wintypes.HHOOK,)
_kernel32.GetModuleHandleW.restype = wintypes.HMODULE
_kernel32.GetModuleHandleW.argtypes = (wintypes.LPCWSTR,)


def edge(vk_code: int, message: int, held: bool, target_vk: int = VK_RCONTROL) -> str | None:
    """Pure: given the intercepted key/message and whether it's currently
    held, return "press" / "release" / None.

    Debounces two things a raw hook would otherwise report as presses:
    Windows' own key-repeat (a held key fires WM_KEYDOWN repeatedly) and
    any key other than `target_vk` (the push_to_talk_key setting, resolved
    to a VK code by the caller). Only a real down->up or up->down
    *transition* on that one key counts.
    """
    if vk_code != target_vk:
        return None
    if message in (_WM_KEYDOWN, _WM_SYSKEYDOWN):
        return None if held else "press"
    if message in (_WM_KEYUP, _WM_SYSKEYUP):
        return "release" if held else None
    return None


# Rechecking push_to_talk_key on every ~10ms poll tick would mean a
# settings.json read+parse ~100x/second for the app's entire runtime --
# throttled to roughly twice a second, same rationale as shortcuts.py's
# _RECHECK_EVERY_N_TICKS.
_RECHECK_EVERY_N_TICKS = 50


def start_push_to_talk_listener(on_press, on_release, shutdown_event) -> threading.Thread:
    """Spawn a daemon thread that holds a WH_KEYBOARD_LL hook: the configured
    push_to_talk_key down -> on_press(), up -> on_release(). Runs its own
    Win32 message loop on that same thread, since a low-level hook's callback
    only fires while its installing thread is pumping messages. The key is
    read live from settings.push_to_talk_key (re-resolved in place on change,
    no engine restart needed) -- same live-read philosophy as
    shortcuts.py's toggle_hotkey.
    """

    def _run():
        from engine.settings.config import DEFAULT_PUSH_TO_TALK_KEY as _DEFAULT_KEY
        from engine.settings.config import get_settings

        held = False
        current_key = get_settings().get("push_to_talk_key", _DEFAULT_KEY)
        target_vk = _resolve_ptt_vk(current_key)

        def _hook_proc(code, wparam, lparam):
            nonlocal held
            if code >= 0:
                info = lparam.contents
                transition = edge(info.vkCode, wparam, held, target_vk=target_vk)
                if transition == "press":
                    held = True
                    on_press()
                elif transition == "release":
                    held = False
                    on_release()
            return _user32.CallNextHookEx(None, code, wparam, lparam)

        callback = _HOOKPROC(_hook_proc)
        h_module = _kernel32.GetModuleHandleW(None)
        hook = _user32.SetWindowsHookExW(_WH_KEYBOARD_LL, callback, h_module, 0)
        if not hook:
            logger.warning("Could not install push-to-talk keyboard hook (SetWindowsHookExW failed)")
            return
        try:
            msg = wintypes.MSG()
            tick = 0
            while not shutdown_event.is_set():
                # PeekMessage, not GetMessage: GetMessage blocks until a
                # message arrives, which would prevent shutdown_event from
                # ever being checked. Same polling pattern as
                # shortcuts.py's toggle-hotkey loop.
                if _user32.PeekMessageW(ctypes.byref(msg), None, 0, 0, 1):
                    _user32.TranslateMessage(ctypes.byref(msg))
                    _user32.DispatchMessageW(ctypes.byref(msg))
                else:
                    shutdown_event.wait(0.01)

                tick += 1
                if tick % _RECHECK_EVERY_N_TICKS == 0:
                    new_key = get_settings().get("push_to_talk_key", _DEFAULT_KEY)
                    if new_key != current_key:
                        current_key = new_key
                        target_vk = _resolve_ptt_vk(current_key)
            if held:
                # Shutting down mid-hold (e.g. app quitting) shouldn't leave
                # a recording running forever with nothing left to stop it.
                on_release()
        finally:
            _user32.UnhookWindowsHookEx(hook)

    thread = threading.Thread(target=_run, daemon=True)
    thread.start()
    return thread
