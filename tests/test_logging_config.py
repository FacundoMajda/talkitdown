"""Tests for engine/logging_config.py — the unified logger setup that
replaced ad-hoc print(..., file=sys.stderr) calls across engine/, plus the
rotating file handler that lets a session's lifecycle be inspected after
the terminal/Electron window is long gone."""
from __future__ import annotations

import logging
import sys
from logging.handlers import RotatingFileHandler
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import engine.locations as locations  # noqa: E402
from engine.logging_config import configure_logging, log_file_path  # noqa: E402


def _reset_root_logger():
    root = logging.getLogger()
    for handler in list(root.handlers):
        root.removeHandler(handler)


def _isolate_app_data(monkeypatch, tmp_path):
    monkeypatch.setattr(locations, "app_data_dir", lambda: tmp_path)


def test_configure_logging_adds_a_stderr_and_a_rotating_file_handler(monkeypatch, tmp_path):
    _isolate_app_data(monkeypatch, tmp_path)
    _reset_root_logger()
    try:
        configure_logging()
        root = logging.getLogger()
        assert len(root.handlers) == 2
        stream_handlers = [h for h in root.handlers if isinstance(h, logging.StreamHandler)
                            and not isinstance(h, RotatingFileHandler)]
        file_handlers = [h for h in root.handlers if isinstance(h, RotatingFileHandler)]
        assert len(stream_handlers) == 1
        assert stream_handlers[0].stream is sys.stderr
        assert len(file_handlers) == 1
        assert Path(file_handlers[0].baseFilename) == log_file_path()
    finally:
        _reset_root_logger()


def test_configure_logging_is_idempotent(monkeypatch, tmp_path):
    _isolate_app_data(monkeypatch, tmp_path)
    _reset_root_logger()
    try:
        configure_logging()
        configure_logging()
        configure_logging()
        assert len(logging.getLogger().handlers) == 2
    finally:
        _reset_root_logger()


def test_log_file_survives_after_logging_and_contains_the_message(monkeypatch, tmp_path):
    """The whole point of the file handler: a record written now must be
    readable from disk later, independent of the terminal/process being
    long gone."""
    _isolate_app_data(monkeypatch, tmp_path)
    _reset_root_logger()
    try:
        configure_logging()
        logging.getLogger("engine.api.engine_api").error("SESSION_FAILED session_id=test-123")

        content = log_file_path().read_text(encoding="utf-8")
        assert "SESSION_FAILED session_id=test-123" in content
        assert "ERROR" in content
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
