"""Standalone engine entrypoint — stdin commands in, event-bus JSON lines out.

Run via `python -m engine` (see engine/__main__.py) or `python engine/main.py`
directly.
"""
from __future__ import annotations

import dataclasses
import json
import queue
import sys
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from engine.api.engine_api import EngineAPI
from engine.dictation.shortcuts import start_hotkey_listener
from engine.events import bus, event_types
from engine.logging_config import configure_logging


def _make_emitter(name: str):
    """Build a bus subscriber that prints one {"event", "data"} JSON line to stdout."""
    def _emit(data):
        print(json.dumps({"event": name, "data": data or {}}), flush=True)
    return _emit


def to_jsonable(value):
    """Recursively convert dataclasses (e.g. SessionSummary/SessionRow) to plain
    JSON-serializable dicts/lists so command results can be echoed to stdout."""
    if dataclasses.is_dataclass(value) and not isinstance(value, type):
        return {k: to_jsonable(v) for k, v in dataclasses.asdict(value).items()}
    if isinstance(value, dict):
        return {k: to_jsonable(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [to_jsonable(v) for v in value]
    return value


def make_hotkey_toggle(api: EngineAPI):
    """Build the standalone hotkey callback: toggle dictation on/off.

    This is the flagship "Win+Space, speak, text appears at the cursor"
    flow — dictation (transcription + live text injection + auto-save),
    not bare transcription. apps/tui binds its own in-window Space key to
    plain start_transcription/stop_transcription instead, since injecting
    into whatever has focus makes no sense while the TUI's own terminal is
    the focused window.

    Factored out (rather than an inline lambda in main()) so it's testable
    against a fake EngineAPI without needing a real Win32 hotkey thread.
    """
    def _toggle() -> None:
        if api.is_running:
            api.stop_dictation()
        else:
            api.start_dictation()
    return _toggle


def build_commands(api: EngineAPI) -> dict:
    """Map stdin `cmd` names to bound EngineAPI methods."""
    return {
        "start_transcription": api.start_transcription,
        "stop_transcription": api.stop_transcription,
        "search": api.search,
        "get_transcript": api.get_transcript,
        "export_session": api.export_session,
        "delete_session": api.delete_session,
        "rename_session": api.rename_session,
        "list_devices": api.list_devices,
        "summarize": api.summarize,
        "get_settings": api.get_settings,
        "set_settings": api.set_settings,
        "list_models": api.list_models,
        "download_model": api.download_model,
        "start_dictation": api.start_dictation,
        "stop_dictation": api.stop_dictation,
        "transcribe_file": api.transcribe_file,
    }


def dispatch_line(line: str, commands: dict) -> None:
    """Parse and run one stdin command line; reply/error via stdout + the bus.

    On success, if the message carried an "id", echoes back
    {"id": ..., "result": ...} so out-of-process clients can correlate a
    reply to their request (bus events alone don't carry command return
    values). On failure, always publishes an Error event, and additionally
    echoes {"id": ..., "error": ...} when an id was present.
    """
    msg = None
    try:
        msg = json.loads(line)
        handler = commands[msg["cmd"]]
        result = handler(**(msg.get("args") or {}))
        req_id = msg.get("id")
        if req_id is not None:
            print(json.dumps({"id": req_id, "result": to_jsonable(result)}), flush=True)
    except Exception as exc:
        bus.publish(event_types.ERROR, {"message": str(exc)})
        req_id = msg.get("id") if isinstance(msg, dict) else None
        if req_id is not None:
            print(json.dumps({"id": req_id, "error": str(exc)}), flush=True)


def _command_worker(line_queue: "queue.Queue[str | None]", commands: dict) -> None:
    """Runs dispatch_line serially, off the stdin-reading thread.

    Commands still execute one at a time (in submission order — this avoids
    two concurrent calls into EngineAPI's non-locked start/stop state), but
    a slow one (e.g. stop_dictation's pipeline_thread.join(timeout=5.0)) no
    longer blocks reading the NEXT line off stdin. Before this fix, the main
    loop called dispatch_line directly inline, so every other button press
    that arrived while a slow command was running just sat unprocessed in
    the pipe until it finished — from the UI's side that reads as "nothing
    responds after I hit Stop."
    """
    while True:
        line = line_queue.get()
        if line is None:  # sentinel: stdin closed, stop the worker
            return
        dispatch_line(line, commands)


def main() -> None:
    """Subscribe stdout emitters to the bus, register the global hotkey, then
    dispatch stdin commands until EOF."""
    configure_logging()
    api = EngineAPI()

    for name in (
        event_types.AUDIO_STARTED,
        event_types.PARTIAL_TRANSCRIPT,
        event_types.FINAL_TRANSCRIPT,
        event_types.RECORDING_STOPPED,
        event_types.DICTATION_TOGGLE,
        event_types.ERROR,
    ):
        bus.subscribe(name, _make_emitter(name))

    commands = build_commands(api)

    # The engine must be usable standalone (no client attached) — the global
    # hotkey toggles transcription directly rather than relying on a client
    # to supply its own callback, as apps/tui does in-process.
    hotkey_shutdown = threading.Event()
    start_hotkey_listener(callback=make_hotkey_toggle(api), shutdown_event=hotkey_shutdown)

    line_queue: "queue.Queue[str | None]" = queue.Queue()
    worker = threading.Thread(target=_command_worker, args=(line_queue, commands), daemon=True)
    worker.start()

    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        line_queue.put(line)

    # EOF on stdin: let the worker drain, then stop everything cleanly.
    line_queue.put(None)
    worker.join(timeout=10.0)
    hotkey_shutdown.set()
    api.stop_transcription()


if __name__ == "__main__":
    main()
