"""Unified logging setup — call configure_logging() once per entrypoint.

Always logs to stderr, never stdout: engine/main.py's stdout is the JSON
wire protocol (shared/protocol/README.md) and must never be polluted with
anything else, including log lines.
"""
from __future__ import annotations

import logging
import sys


def configure_logging(level: int = logging.INFO) -> None:
    """Idempotent — safe to call more than once (e.g. once per client)."""
    root = logging.getLogger()
    if root.handlers:
        return
    handler = logging.StreamHandler(stream=sys.stderr)
    handler.setFormatter(
        logging.Formatter(
            fmt="%(asctime)s %(levelname)-8s %(name)s: %(message)s",
            datefmt="%Y-%m-%d %H:%M:%S",
        )
    )
    root.addHandler(handler)
    root.setLevel(level)
