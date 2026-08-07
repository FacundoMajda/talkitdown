"""Global hotkey listener (Ctrl+Shift+<key>) — toggles capture even when the terminal isn't focused."""
import logging
import threading

import pywintypes
import win32con
import win32gui

from engine.events import bus, event_types

logger = logging.getLogger(__name__)

_HOTKEY_ID = 1
_MODIFIERS = win32con.MOD_CONTROL | win32con.MOD_SHIFT | win32con.MOD_NOREPEAT
_DEFAULT_KEY = "space"
# Only the trailing key is configurable (see settings.toggle_hotkey) --
# modifiers stay fixed at Ctrl+Shift so there's no risk of picking a combo
# that collides with something else system-wide.
_KEY_VKS = {
    "space": win32con.VK_SPACE,
    "f1": win32con.VK_F1,
    "f2": win32con.VK_F2,
    "f3": win32con.VK_F3,
    "f4": win32con.VK_F4,
    "f5": win32con.VK_F5,
    "f6": win32con.VK_F6,
    "f7": win32con.VK_F7,
    "f8": win32con.VK_F8,
    "f9": win32con.VK_F9,
    "f10": win32con.VK_F10,
    "f11": win32con.VK_F11,
    "f12": win32con.VK_F12,
}
# Re-checking the setting on every ~40ms poll tick would mean a JSON file
# read+parse 25x/second for the app's entire runtime, whether or not the
# hotkey ever changes -- this throttles that to roughly twice a second,
# which is still "changes take effect basically immediately" from a human's
# perspective.
_RECHECK_EVERY_N_TICKS = 12


def resolve_vk(key_name: str) -> int:
    """Pure: hotkey key name -> Win32 VK code, falling back to the default
    key for anything unrecognized (an old settings.json from before a given
    key existed, or a future build's key name this one doesn't know yet)."""
    return _KEY_VKS.get(key_name, _KEY_VKS[_DEFAULT_KEY])


def start_hotkey_listener(callback, shutdown_event) -> threading.Thread:
    """Spawn a daemon thread that listens for the global hotkey and calls
    callback() on press. The key is read live from settings.toggle_hotkey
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
        current_key = get_settings().get("toggle_hotkey", _DEFAULT_KEY)
        try:
            win32gui.RegisterHotKey(None, _HOTKEY_ID, _MODIFIERS, resolve_vk(current_key))
        except pywintypes.error as exc:
            logger.warning(
                "Could not register global hotkey (Ctrl+Shift+%s) — already bound by another app? (%s)",
                current_key,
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
                    new_key = get_settings().get("toggle_hotkey", _DEFAULT_KEY)
                    if new_key != current_key:
                        win32gui.UnregisterHotKey(None, _HOTKEY_ID)
                        try:
                            win32gui.RegisterHotKey(None, _HOTKEY_ID, _MODIFIERS, resolve_vk(new_key))
                            current_key = new_key
                        except pywintypes.error as exc:
                            logger.warning(
                                "Could not switch global hotkey to Ctrl+Shift+%s, keeping %s (%s)",
                                new_key,
                                current_key,
                                exc,
                            )
                            win32gui.RegisterHotKey(None, _HOTKEY_ID, _MODIFIERS, resolve_vk(current_key))

                shutdown_event.wait(0.04)
        finally:
            win32gui.UnregisterHotKey(None, _HOTKEY_ID)

    thread = threading.Thread(target=_run, daemon=True)
    thread.start()
    return thread
