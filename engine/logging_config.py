"""Unified logging setup — call configure_logging() once per entrypoint.

Always logs to stderr, never stdout: engine/main.py's stdout is the JSON
wire protocol (shared/protocol/README.md) and must never be polluted with
anything else, including log lines.

Also writes a rotating file under the app-data dir so a session's full
lifecycle (start -> capture -> transcription -> stop, or a crash and its
recovery) survives after the terminal/Electron log pane is gone -- the
stderr stream alone disappears the moment the window closes, which is no
good for debugging something that happened five relaunches ago.
"""
from __future__ import annotations

import logging
import sys
from logging.handlers import RotatingFileHandler
from pathlib import Path

_FORMAT = "%(asctime)s.%(msecs)03d %(levelname)-8s %(threadName)-16s %(name)s: %(message)s"
_DATEFMT = "%Y-%m-%d %H:%M:%S"

_MAX_BYTES = 5 * 1024 * 1024
_BACKUP_COUNT = 5


def log_file_path() -> Path:
    """Where the rotating engine log lives -- surfaced so callers (and
    support instructions) can point at an exact file, not "check the
    terminal"."""
    from engine.locations import app_data_dir

    return app_data_dir() / "logs" / "engine.log"


def configure_logging(level: int = logging.INFO) -> None:
    """Idempotent — safe to call more than once (e.g. once per client)."""
    root = logging.getLogger()
    if root.handlers:
        return

    formatter = logging.Formatter(fmt=_FORMAT, datefmt=_DATEFMT)

    stream_handler = logging.StreamHandler(stream=sys.stderr)
    stream_handler.setFormatter(formatter)
    root.addHandler(stream_handler)

    # A broken log file (disk full, permissions) must never take the
    # pipeline down with it -- delay=True avoids touching disk until the
    # first real record, and any handler-internal error is swallowed by
    # Python's own logging.raiseExceptions=False fallback rather than
    # propagating into application code.
    try:
        path = log_file_path()
        path.parent.mkdir(parents=True, exist_ok=True)
        file_handler = RotatingFileHandler(
            path, maxBytes=_MAX_BYTES, backupCount=_BACKUP_COUNT, encoding="utf-8", delay=True,
        )
        file_handler.setFormatter(formatter)
        root.addHandler(file_handler)
    except OSError:
        logging.getLogger(__name__).warning("Could not open log file — file logging disabled", exc_info=True)

    root.setLevel(level)
