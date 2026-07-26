"""Global hotkey listener (Ctrl+Shift+Space) — toggles capture even when the terminal isn't focused."""
import logging
import threading

import pywintypes
import win32con
import win32gui

from engine.events import bus, event_types

logger = logging.getLogger(__name__)

_HOTKEY_ID = 1
_MODIFIERS = win32con.MOD_CONTROL | win32con.MOD_SHIFT | win32con.MOD_NOREPEAT
_VK = win32con.VK_SPACE


def start_hotkey_listener(callback, shutdown_event) -> threading.Thread:
    """Spawn a daemon thread that listens for the global hotkey and calls callback() on press."""

    def _run():
        # RegisterHotKey(None, ...) binds WM_HOTKEY to the calling thread's
        # message queue (no hidden window needed) — so registration and the
        # message pump below must both run on this same thread.
        # RegisterHotKey raises pywintypes.error (not a falsy return) when the
        # combo is already bound elsewhere — confirmed by hitting error 1409
        # ("hot key already registered") in practice.
        try:
            win32gui.RegisterHotKey(None, _HOTKEY_ID, _MODIFIERS, _VK)
        except pywintypes.error as exc:
            logger.warning(
                "Could not register global hotkey (Ctrl+Shift+Space) — already bound by another app? (%s)",
                exc,
            )
            return
        try:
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
                shutdown_event.wait(0.04)
        finally:
            win32gui.UnregisterHotKey(None, _HOTKEY_ID)

    thread = threading.Thread(target=_run, daemon=True)
    thread.start()
    return thread
