"""Global hotkey listener (any modifier+key combo) — toggles capture even when the terminal isn't focused."""
import logging
import threading

import pywintypes
import win32con
import win32gui

from engine.events import bus, event_types

logger = logging.getLogger(__name__)

_HOTKEY_ID = 1
DEFAULT_HOTKEY = "ctrl+shift+space"

_MODIFIER_FLAGS = {
    "ctrl": win32con.MOD_CONTROL,
    "alt": win32con.MOD_ALT,
    "shift": win32con.MOD_SHIFT,
    "win": win32con.MOD_WIN,
}
# A-Z/0-9's VK code IS their ASCII value (Win32 spec) -- no lookup table
# needed for those. Named/function keys still need their own VK_* constant.
_NAMED_KEYS = {
    "space": win32con.VK_SPACE,
    "tab": win32con.VK_TAB,
    "enter": win32con.VK_RETURN,
    "backspace": win32con.VK_BACK,
    "delete": win32con.VK_DELETE,
    "insert": win32con.VK_INSERT,
    "home": win32con.VK_HOME,
    "end": win32con.VK_END,
    "pageup": win32con.VK_PRIOR,
    "pagedown": win32con.VK_NEXT,
    "up": win32con.VK_UP,
    "down": win32con.VK_DOWN,
    "left": win32con.VK_LEFT,
    "right": win32con.VK_RIGHT,
    **{f"f{n}": getattr(win32con, f"VK_F{n}") for n in range(1, 13)},
}


def _key_vk(key_name: str) -> int | None:
    if key_name in _NAMED_KEYS:
        return _NAMED_KEYS[key_name]
    if len(key_name) == 1 and (key_name.isalpha() or key_name.isdigit()):
        return ord(key_name.upper())
    return None


def parse_hotkey(combo: str) -> tuple[int, int] | None:
    """Pure: "ctrl+shift+space" -> (MOD_CONTROL | MOD_SHIFT | MOD_NOREPEAT,
    VK_SPACE). Requires at least one modifier -- a modifier-less global
    hotkey would fire on every ordinary keypress of that key anywhere in
    Windows. Returns None for anything that doesn't parse (an unknown
    modifier/key name, no modifier, no key), so callers can fall back to
    DEFAULT_HOTKEY rather than crash on a bad settings.json value."""
    parts = combo.lower().split("+")
    if len(parts) < 2:
        return None
    *mod_names, key_name = parts
    vk = _key_vk(key_name)
    if vk is None:
        return None
    modifiers = 0
    for name in mod_names:
        flag = _MODIFIER_FLAGS.get(name)
        if flag is None:
            return None
        modifiers |= flag
    if modifiers == 0:
        return None
    return modifiers | win32con.MOD_NOREPEAT, vk


def _resolve(combo: str) -> tuple[int, int]:
    return parse_hotkey(combo) or parse_hotkey(DEFAULT_HOTKEY)


# Re-checking the setting on every ~40ms poll tick would mean a JSON file
# read+parse 25x/second for the app's entire runtime, whether or not the
# hotkey ever changes -- this throttles that to roughly twice a second,
# which is still "changes take effect basically immediately" from a human's
# perspective.
_RECHECK_EVERY_N_TICKS = 12


def start_hotkey_listener(callback, shutdown_event) -> threading.Thread:
    """Spawn a daemon thread that listens for the global hotkey and calls
    callback() on press. The combo is read live from settings.toggle_hotkey
    (re-registered in place on change, no engine restart needed) — same
    live-read philosophy as dictation_activation_mode elsewhere in this
    module's sibling, push_to_talk.py."""

    def _run():
        from engine.settings.config import get_settings

        # RegisterHotKey(None, ...) binds WM_HOTKEY to the calling thread's
        # message queue (no hidden window needed) — so registration and the
        # message pump below must both run on this same thread.
        # RegisterHotKey raises pywintypes.error (not a falsy return) when the
        # combo is already bound elsewhere — confirmed by hitting error 1409
        # ("hot key already registered") in practice.
        current_combo = get_settings().get("toggle_hotkey", DEFAULT_HOTKEY)
        modifiers, vk = _resolve(current_combo)
        try:
            win32gui.RegisterHotKey(None, _HOTKEY_ID, modifiers, vk)
        except pywintypes.error as exc:
            logger.warning(
                "Could not register global hotkey (%s) — already bound by another app? (%s)",
                current_combo,
                exc,
            )
            return
        try:
            tick = 0
            while not shutdown_event.is_set():
                # PeekMessage, not GetMessage: GetMessage blocks until a
                # message arrives, which would prevent shutdown_event from
                # ever being checked. Same polling pattern as
                # capture_thread/buffer_loop/inference_loop.
                # PeekMessage returns [found, (hwnd, message, wParam, lParam, time, pt)] —
                # the message id is msg[1], not msg itself.
                found, msg = win32gui.PeekMessage(None, 0, 0, win32con.PM_REMOVE)
                if found and msg[1] == win32con.WM_HOTKEY:
                    callback()
                    bus.publish(event_types.DICTATION_TOGGLE, {})

                tick += 1
                if tick % _RECHECK_EVERY_N_TICKS == 0:
                    new_combo = get_settings().get("toggle_hotkey", DEFAULT_HOTKEY)
                    if new_combo != current_combo:
                        win32gui.UnregisterHotKey(None, _HOTKEY_ID)
                        new_modifiers, new_vk = _resolve(new_combo)
                        try:
                            win32gui.RegisterHotKey(None, _HOTKEY_ID, new_modifiers, new_vk)
                            current_combo = new_combo
                        except pywintypes.error as exc:
                            logger.warning(
                                "Could not switch global hotkey to %s, keeping %s (%s)",
                                new_combo,
                                current_combo,
                                exc,
                            )
                            fallback_modifiers, fallback_vk = _resolve(current_combo)
                            win32gui.RegisterHotKey(None, _HOTKEY_ID, fallback_modifiers, fallback_vk)

                shutdown_event.wait(0.04)
        finally:
            win32gui.UnregisterHotKey(None, _HOTKEY_ID)

    thread = threading.Thread(target=_run, daemon=True)
    thread.start()
    return thread
