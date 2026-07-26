"""Tests for engine/logging_config.py — the unified logger setup that
replaced ad-hoc print(..., file=sys.stderr) calls across engine/."""
from __future__ import annotations

import logging
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from engine.logging_config import configure_logging  # noqa: E402


def _reset_root_logger():
    root = logging.getLogger()
    for handler in list(root.handlers):
        root.removeHandler(handler)


def test_configure_logging_adds_a_stderr_handler():
    _reset_root_logger()
    try:
        configure_logging()
        root = logging.getLogger()
        assert len(root.handlers) == 1
        assert root.handlers[0].stream is sys.stderr
    finally:
        _reset_root_logger()


def test_configure_logging_is_idempotent():
    _reset_root_logger()
    try:
        configure_logging()
        configure_logging()
        configure_logging()
        assert len(logging.getLogger().handlers) == 1
    finally:
        _reset_root_logger()


def test_log_records_include_timestamp_level_and_logger_name(capsys):
    _reset_root_logger()
    try:
        configure_logging()
        logger = logging.getLogger("engine.audio.capture")
        logger.warning("device disconnected")

        err = capsys.readouterr().err
        assert "WARNING" in err
        assert "engine.audio.capture" in err
        assert "device disconnected" in err
        # A timestamp of the form YYYY-MM-DD HH:MM:SS should be present.
        import re
        assert re.search(r"\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}", err)
    finally:
        _reset_root_logger()
