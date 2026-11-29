"""Minimal thread-safe in-process pub/sub. No wildcard subscriptions, no
priorities, no async dispatch — callers that need more should reach for a
real message queue instead of growing this module.
"""
from __future__ import annotations

import logging
import threading
from typing import Callable

_logger = logging.getLogger(__name__)

_subscribers: dict[str, list[Callable[[dict], None]]] = {}
_lock = threading.Lock()


def subscribe(event_name: str, callback: Callable[[dict], None]) -> None:
    """Register callback to be invoked on every publish() of event_name."""
    with _lock:
        _subscribers.setdefault(event_name, []).append(callback)


def unsubscribe(event_name: str, callback: Callable[[dict], None]) -> None:
    """Remove a previously registered callback, if present."""
    with _lock:
        callbacks = _subscribers.get(event_name)
        if callbacks and callback in callbacks:
            callbacks.remove(callback)


def publish(event_name: str, data: dict | None = None) -> None:
    """Call every subscriber of event_name with data (default {}).

    Copies the callback list under the lock so a subscriber added/removed
    mid-publish can't corrupt bus state, then calls callbacks outside the
    lock. Each callback runs in its own try/except so one bad subscriber
    can't break the publish for the rest.
    """
    with _lock:
        callbacks = list(_subscribers.get(event_name, ()))

    payload = data if data is not None else {}
    for callback in callbacks:
        try:
            callback(payload)
        except Exception:
            _logger.exception("bus subscriber for %r raised", event_name)
