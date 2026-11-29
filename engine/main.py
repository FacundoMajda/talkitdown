"""Standalone engine entrypoint — stdin commands in, event-bus JSON lines out.

Run via `python -m engine` (see engine/__main__.py) or `python engine/main.py`
directly.
"""
from __future__ import annotations

import dataclasses
import json
import logging
import queue
import sys
import threading
from pathlib import Path

# Windows picks stdio encoding from the OS ANSI codepage (often cp1252 on a
# Spanish/Latin-American install) unless told otherwise -- json.dumps()
# itself is ASCII-safe (ensure_ascii defaults to True), but a non-ASCII
# stdin *argument* (a set_settings call carrying an accented obsidian vault
# path, say) would still mis-decode on read without this. Reconfigure both
# explicitly rather than relying on PYTHONIOENCODING being set by whatever
# spawns this process -- this is the one place that's guaranteed to run
# however main() is launched (dev, packaged exe, or standalone).
# hasattr guard: pytest replaces sys.stdin with a DontReadFromInput object
# (no .reconfigure()) during test collection, since this module is imported
# there too, not just run standalone.
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
if hasattr(sys.stdin, "reconfigure"):
    sys.stdin.reconfigure(encoding="utf-8")

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

# Pin the HuggingFace cache to user-data BEFORE anything that might import
# huggingface_hub transitively (engine_api pulls in the parakeet provider,
# which imports onnx_asr, which imports huggingface_hub at module load).
# See engine.locations.setup_hf_env for the why.
from engine.locations import setup_hf_env  # noqa: E402
setup_hf_env()

from engine.api.engine_api import EngineAPI  # noqa: E402
from engine.dictation.push_to_talk import start_push_to_talk_listener  # noqa: E402
from engine.dictation.shortcuts import start_hotkey_listener  # noqa: E402
from engine.events import bus, event_types  # noqa: E402
from engine.logging_config import configure_logging  # noqa: E402

logger = logging.getLogger(__name__)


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


def _start_active_mode(api: EngineAPI) -> None:
    from engine.settings.config import get_settings

    if get_settings().get("active_mode") == "dictate":
        api.start_dictation(mic=True)
    else:
        api.start_transcription()


def _stop_active_mode(api: EngineAPI) -> None:
    from engine.settings.config import get_settings

    if get_settings().get("active_mode") == "dictate":
        api.stop_dictation()
    else:
        api.stop_transcription()


def make_hotkey_toggle(api: EngineAPI):
    """Build the standalone hotkey callback: toggle the active_mode session
    on/off (dictation -- transcription + live text injection + auto-save --
    or plain transcription, whichever the active_mode setting currently
    holds; see engine/settings/config.py). Read live on every press, same as
    make_ptt_callbacks, so switching modes from the overlay/main window
    takes effect on the very next hotkey press with no engine restart.

    apps/tui binds its own in-window Space key to plain
    start_transcription/stop_transcription instead, since injecting into
    whatever has focus makes no sense while the TUI's own terminal is the
    focused window.

    Factored out (rather than an inline lambda in main()) so it's testable
    against a fake EngineAPI without needing a real Win32 hotkey thread.
    """
    def _toggle() -> None:
        if api.is_running:
            _stop_active_mode(api)
        else:
            _start_active_mode(api)
    return _toggle


def make_ptt_callbacks(api: EngineAPI):
    """Build the push-to-talk press/release callbacks: hold to record
    whichever mode active_mode currently holds, release to stop it.

    The dictation_activation_mode setting is read live on every press (not
    just once at startup) so flipping it in Settings takes effect
    immediately, matching how dictation_paste_mode/dictation_audio_feedback
    already behave -- no engine restart needed. `active` remembers whether
    *this* press is the one that started a session, so a mid-hold settings
    change can't leave a recording stuck on with release now silently
    ignored.

    Factored out for the same reason as make_hotkey_toggle: testable
    against a fake EngineAPI without a real Win32 keyboard hook.
    """
    state = {"active": False}

    def _press() -> None:
        from engine.settings.config import get_settings

        if get_settings().get("dictation_activation_mode") != "push_to_talk":
            return
        if api.is_running:
            # Something else (the toggle hotkey, the UI) already has a
            # session running -- this press didn't start it, so it must
            # not claim credit for it. Marking active=True here anyway was
            # a real bug: the eventual release would then stop a session
            # this press never started.
            return
        state["active"] = True
        _start_active_mode(api)

    def _release() -> None:
        if not state["active"]:
            return
        state["active"] = False
        if api.is_running:
            _stop_active_mode(api)

    return _press, _release


def build_commands(api: EngineAPI) -> dict:
    """Map stdin `cmd` names to bound EngineAPI methods."""
    return {
        "start_transcription": api.start_transcription,
        "stop_transcription": api.stop_transcription,
        "search": api.search,
        "get_transcript": api.get_transcript,
        "export_session": api.export_session,
        "export_session_srt": api.export_session_srt,
        "delete_session": api.delete_session,
        "rename_session": api.rename_session,
        "list_devices": api.list_devices,
        "list_input_devices": api.list_input_devices,
        "summarize": api.summarize,
        "summarize_structured": api.summarize_structured,
        "summarize_stream": api.summarize_stream,
        "cancel_summarize": api.cancel_summarize,
        "chat_stream": api.chat_stream,
        "list_templates": api.list_templates,
        "list_llm_models": api.list_llm_models,
        "set_llm_api_key": api.set_llm_api_key,
        "check_llm_provider": api.check_llm_provider,
        "check_llm_health": api.check_llm_health,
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
        # Never log the raw line -- it can carry a set_settings call's own
        # args, including llm_api_key. cmd/id are enough to find the right
        # request without also writing secrets into engine.log.
        cmd = msg.get("cmd") if isinstance(msg, dict) else None
        req_id = msg.get("id") if isinstance(msg, dict) else None
        logger.exception("ERROR_DISPATCH cmd=%s id=%s", cmd, req_id)
        bus.publish(event_types.ERROR, {"message": str(exc)})
        if req_id is not None:
            print(json.dumps({"id": req_id, "error": str(exc)}), flush=True)


def _warm_up_transcription_imports() -> None:
    """Import the transcription stack once, before any thread blocks on stdin.

    onnxruntime/onnx_asr's first import hangs indefinitely if it happens
    while another thread in the process is concurrently blocked in a raw
    stdin read — reproduced directly under a Node child_process.spawn
    parent (the exact way Electron launches this process); a plain
    subprocess pipe into the same interpreter never hangs, and neither does
    a bare `python -m engine` run from a shell. Moving dispatch back onto
    the main thread (see _stdin_reader below) wasn't enough on its own,
    because the *reader* thread is itself blocked on stdin by the time a
    real start_transcription call would trigger this import. Doing the
    import here, before the reader thread exists, sidesteps the race
    entirely — Python only runs a module's top-level code once per
    process, so start_transcription's own `from ... import ...` lines
    later are then just a cheap already-imported lookup.
    """
    import engine.transcription.pipeline  # noqa: F401


def _prewarm_model() -> None:
    """Load the transcription model in the background, before the user's
    first Start click, not in response to it.

    parakeet.load_model() now caches its result for the process's lifetime
    (see engine/transcription/providers/parakeet.py), so whichever call
    happens first -- this one, or a real start_transcription() -- pays the
    ~5s ONNX Runtime session load; every call after that is instant. Doing
    it here means that cost lands during app launch (while the window is
    still opening) instead of the first time someone actually wants to
    talk. Best-effort only: any failure (offline on a first-run download,
    a bad model dir) is left for the real start_transcription() call to
    hit and report properly -- this thread's only job is to be a head
    start when things go right.
    """
    import time as _time

    from engine.transcription.providers.parakeet import load_model

    # A couple seconds' head start for the Electron window itself: this
    # process starts at the same moment the renderer does, and the model
    # load is real CPU work (ONNX Runtime session init) that would otherwise
    # compete with the window's first paint and its opening animation right
    # when both matter most. The 5s reload this saves only pays off once
    # the user actually clicks Start anyway, which is never this fast.
    _time.sleep(2.0)

    try:
        load_model()
    except Exception:
        logger.info(
            "PREWARM_MODEL_FAILED — will retry on first real start_transcription() call",
            exc_info=True,
        )


def _stdin_reader(line_queue: "queue.Queue[str | None]") -> None:
    """Reads stdin on its own thread and queues each line for the main thread.

    Command *execution* (dispatch_line) must stay on the process's real main
    thread — start_transcription's first onnxruntime/onnx_asr import hangs
    indefinitely if it happens on a non-main thread while this process was
    spawned via Node's child_process.spawn (reproduced directly: identical
    code run via a plain bash pipe into the same interpreter never hangs;
    only the Node-spawned path does). An earlier fix moved dispatch onto a
    background worker thread to stop a slow command from blocking the NEXT
    stdin read (e.g. "Stop doesn't respond") — that requirement is preserved
    here by moving the *reading* to its own thread instead, while dispatch
    now runs in main()'s own loop.
    """
    for line in sys.stdin:
        line = line.strip()
        if line:
            line_queue.put(line)
    line_queue.put(None)  # sentinel: stdin closed


def main() -> None:
    """Subscribe stdout emitters to the bus, register the global hotkey, then
    dispatch stdin commands until EOF."""
    configure_logging()
    api = EngineAPI()
    _warm_up_transcription_imports()

    for name in (
        event_types.AUDIO_STARTED,
        event_types.PARTIAL_TRANSCRIPT,
        event_types.FINAL_TRANSCRIPT,
        event_types.RECORDING_STOPPED,
        event_types.DICTATION_TOGGLE,
        event_types.ERROR,
        event_types.MODEL_DOWNLOADING,
        event_types.MODEL_DOWNLOADED,
        event_types.SETTINGS_CHANGED,
        # 0.5.4: new events — title auto-suggestion, GPU backend badge,
        # and streaming summary chunks all publish on the bus but were
        # never subscribed here, so they died silently.
        event_types.TITLE_UPDATED,
        event_types.BACKEND_REPORTED,
        event_types.SUMMARIZE_STREAM,
    ):
        bus.subscribe(name, _make_emitter(name))

    commands = build_commands(api)

    # Fire-and-forget: gets the ~5s ONNX Runtime session load out of the way
    # while the app is still launching, so it's not the user's own first
    # Start click that eats it. Daemon thread so it never blocks stdin
    # dispatch or shutdown.
    threading.Thread(target=_prewarm_model, daemon=True).start()

    # The engine must be usable standalone (no client attached) — the global
    # hotkey toggles transcription directly rather than relying on a client
    # to supply its own callback, as apps/tui does in-process.
    hotkey_shutdown = threading.Event()
    start_hotkey_listener(callback=make_hotkey_toggle(api), shutdown_event=hotkey_shutdown)

    # Always installed (regardless of dictation_activation_mode) so toggling
    # the setting takes effect without an engine restart -- make_ptt_callbacks
    # itself checks the live setting before acting on a press.
    ptt_shutdown = threading.Event()
    ptt_press, ptt_release = make_ptt_callbacks(api)
    start_push_to_talk_listener(on_press=ptt_press, on_release=ptt_release, shutdown_event=ptt_shutdown)

    line_queue: "queue.Queue[str | None]" = queue.Queue()
    reader = threading.Thread(target=_stdin_reader, args=(line_queue,), daemon=True)
    reader.start()

    while True:
        line = line_queue.get()
        if line is None:  # sentinel: stdin closed
            break
        dispatch_line(line, commands)

    hotkey_shutdown.set()
    ptt_shutdown.set()
    api.shutdown_streams()
    api.stop_transcription()


if __name__ == "__main__":
    main()
