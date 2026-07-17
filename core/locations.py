"""Centralized, portable filesystem locations for talkitdown.

All user-data lives under a single stable directory so the app works no matter
where it is installed (editable venv, ``pipx``, ``uv tool install``, or a
frozen binary). We never write into the install dir or the CWD.

Windows : %APPDATA%\\talkitdown        (e.g. C:\\Users\\me\\AppData\\Roaming\\talkitdown)
Other   : $XDG_DATA_HOME/talkitdown or ~/.local/share/talkitdown
"""
from __future__ import annotations

import os
import sys
from pathlib import Path


def app_data_dir() -> Path:
    """Return the stable per-user data directory, creating it if needed."""
    if sys.platform == "win32":
        base = os.environ.get("APPDATA")
        root = Path(base) if base else Path.home() / "AppData" / "Roaming"
    else:
        xdg = os.environ.get("XDG_DATA_HOME")
        root = Path(xdg) if xdg else Path.home() / ".local" / "share"
    dir_ = root / "talkitdown"
    dir_.mkdir(parents=True, exist_ok=True)
    return dir_


def model_dir() -> str:
    """Directory where the Parakeet-TDT ONNX model is cached (~670 MB).

    Returns the parent path without creating the leaf subdirectory, so that
    ``onnx_asr.load_model`` actually performs the first-time download
    instead of seeing an empty-but-existing directory and skipping.
    """
    d = app_data_dir() / "models"
    d.mkdir(parents=True, exist_ok=True)
    return str(d / "parakeet-v3")


def config_file() -> Path:
    """Path to the YAML config (``config.yaml`` inside app-data dir)."""
    return app_data_dir() / "config.yaml"


def sessions_dir() -> Path:
    """Directory holding session Markdown + SQLite index."""
    d = app_data_dir() / "sessions"
    d.mkdir(parents=True, exist_ok=True)
    return d
