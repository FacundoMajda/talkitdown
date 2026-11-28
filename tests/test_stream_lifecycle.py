"""Lifecycle tests for the LLM stream emitters (T1, spec S1 of
meetily-grade-rebuild).

The historical engine.log spam -- `asyncio: Task was destroyed but it is
pending!` (516 error lines) -- came from stream runner threads that were
daemon-killed at interpreter shutdown with their event loops still running,
plus cancel events that were only checked *between* provider chunks, so a
provider that stalled mid-stream hung the stream unkillably.

These tests pin the three rules that fix it:
1. cancel_summarize() must terminate even a provider that never yields again.
2. a provider that stalls longer than STREAM_STALL_TIMEOUT self-terminates
   with a "stalled" error event instead of hanging forever.
3. shutdown_streams() must join every stream runner thread (no pending
   tasks left for the interpreter to destroy at exit).
"""
from __future__ import annotations

import asyncio
import sys
import threading
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import engine.locations as locations  # noqa: E402
from engine.api import engine_api  # noqa: E402
from engine.api.engine_api import EngineAPI  # noqa: E402
from engine.events import bus, event_types  # noqa: E402


def _isolate_app_data(monkeypatch, tmp_path):
    monkeypatch.setattr(locations, "app_data_dir", lambda: tmp_path)


class _StalledProvider:
    """Yields one chunk, then never yields again -- the pathological LLM.

    Mirrors what a hung HTTP connection behind `enhance_stream_async` looks
    like from the emitter's point of view: one chunk lands, then nothing,
    forever."""

    def __init__(self):
        self.closed = False

    async def enhance_stream_async(self, messages, max_tokens=2000):
        yield "hello "
        await asyncio.Event().wait()  # never set -> stalled forever

    def close(self):
        self.closed = True


def _collect():
    """Subscribe to SUMMARIZE_STREAM; returns (events, done_event, subscriber)."""
    received = []
    done = threading.Event()

    def _on_event(data):
        received.append(data)
        if data.get("done"):
            done.set()

    bus.subscribe(event_types.SUMMARIZE_STREAM, _on_event)
    return received, done, _on_event


def _stream_threads():
    return [
        t
        for t in threading.enumerate()
        if t.name.startswith(("summarize-stream-", "chat-stream-")) and t.is_alive()
    ]


def test_cancel_terminates_a_stalled_summarize_stream(monkeypatch, tmp_path):
    _isolate_app_data(monkeypatch, tmp_path)
    provider = _StalledProvider()
    monkeypatch.setattr("engine.summaries.enhancer.get_provider", lambda: provider)
    api = EngineAPI()

    received, done, sub = _collect()
    try:
        ack = api.summarize_stream("sv-test-1", "some transcript")
        assert ack.get("started") is True

        # Let the first chunk land, then cancel while the provider hangs.
        time.sleep(0.4)
        result = api.cancel_summarize("sv-test-1")
        assert result.get("cancelled") is True

        assert done.wait(3.0), "stream never published its final done event after cancel"
        last = received[-1]
        assert last.get("error") == "cancelled"
        assert provider.closed, "cancelled stream must close its provider"
    finally:
        bus.unsubscribe(event_types.SUMMARIZE_STREAM, sub)


def test_stalled_chat_stream_self_terminates_after_timeout(monkeypatch, tmp_path):
    _isolate_app_data(monkeypatch, tmp_path)
    provider = _StalledProvider()
    monkeypatch.setattr("engine.summaries.enhancer.get_provider", lambda: provider)
    monkeypatch.setattr(engine_api, "STREAM_STALL_TIMEOUT", 0.5)
    api = EngineAPI()

    received, done, sub = _collect()
    try:
        ack = api.chat_stream("chat-test-1", "transcript text", "what is this about?")
        assert ack.get("started") is True

        assert done.wait(5.0), "stalled chat stream never self-terminated"
        last = received[-1]
        assert "stall" in str(last.get("error", "")).lower()
        assert provider.closed, "stalled stream must close its provider"
    finally:
        bus.unsubscribe(event_types.SUMMARIZE_STREAM, sub)


def test_shutdown_streams_joins_runner_threads(monkeypatch, tmp_path):
    _isolate_app_data(monkeypatch, tmp_path)
    monkeypatch.setattr("engine.summaries.enhancer.get_provider", lambda: _StalledProvider())
    api = EngineAPI()

    received, done, sub = _collect()
    try:
        ack = api.summarize_stream("sv-test-2", "some transcript")
        assert ack.get("started") is True
        time.sleep(0.4)
        assert _stream_threads(), "runner thread was not started"

        exited = api.shutdown_streams(timeout=3.0)
        assert exited >= 1, "shutdown_streams did not wait for any runner thread"

        deadline = time.time() + 2.0
        while _stream_threads() and time.time() < deadline:
            time.sleep(0.02)
        alive = _stream_threads()
        assert not alive, f"stream runner threads survived shutdown: {[t.name for t in alive]}"
        assert done.wait(1.0), "shutdown did not publish the stream's final done event"
    finally:
        bus.unsubscribe(event_types.SUMMARIZE_STREAM, sub)
