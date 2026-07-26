"""Unit tests for the in-process pub/sub event bus (engine/events/bus.py)."""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from engine.events import bus  # noqa: E402


def _unique_event_name(tag: str) -> str:
    # Avoid cross-test interference on the shared, process-wide bus state.
    return f"TestEvent__{tag}"


def test_publish_calls_all_subscribers_with_payload():
    name = _unique_event_name("multi")
    received = []
    bus.subscribe(name, lambda data: received.append(("a", data)))
    bus.subscribe(name, lambda data: received.append(("b", data)))

    bus.publish(name, {"text": "hello"})

    assert ("a", {"text": "hello"}) in received
    assert ("b", {"text": "hello"}) in received


def test_publish_with_no_data_defaults_to_empty_dict():
    name = _unique_event_name("nodata")
    received = []
    bus.subscribe(name, received.append)

    bus.publish(name)

    assert received == [{}]


def test_publish_with_no_subscribers_does_not_raise():
    bus.publish(_unique_event_name("nobody-listening"), {"x": 1})


def test_unsubscribe_stops_future_calls():
    name = _unique_event_name("unsub")
    received = []

    def _handler(data):
        received.append(data)

    bus.subscribe(name, _handler)
    bus.publish(name, {"n": 1})
    bus.unsubscribe(name, _handler)
    bus.publish(name, {"n": 2})

    assert received == [{"n": 1}]


def test_unsubscribe_unknown_callback_is_a_safe_no_op():
    bus.unsubscribe(_unique_event_name("never-subscribed"), lambda data: None)


def test_one_bad_subscriber_does_not_block_the_others():
    name = _unique_event_name("bad-subscriber")
    received = []

    def _raises(_data):
        raise RuntimeError("boom")

    bus.subscribe(name, _raises)
    bus.subscribe(name, lambda data: received.append(data))

    bus.publish(name, {"ok": True})  # must not raise

    assert received == [{"ok": True}]


if __name__ == "__main__":
    test_publish_calls_all_subscribers_with_payload()
    test_publish_with_no_data_defaults_to_empty_dict()
    test_publish_with_no_subscribers_does_not_raise()
    test_unsubscribe_stops_future_calls()
    test_unsubscribe_unknown_callback_is_a_safe_no_op()
    test_one_bad_subscriber_does_not_block_the_others()
    print("All event bus checks passed.")
