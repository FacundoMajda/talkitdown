"""Portable filesystem paths — never write into install dir or CWD.

Windows: %APPDATA%\\talkitdown
Other:   $XDG_DATA_HOME/talkitdown or ~/.local/share/talkitdown
"""
from __future__ import annotations

import os
import sys
from pathlib import Path


def app_data_dir() -> Path:
    """Stable per-user data directory (created if missing)."""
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
    """Model cache path (without creating leaf subdir — onnx_asr needs it missing)."""
    d = app_data_dir() / "models"
    d.mkdir(parents=True, exist_ok=True)
    return str(d / "parakeet-v3")


def config_file() -> Path:
    """Path to config.yaml inside app-data dir."""
    return app_data_dir() / "config.yaml"


def sessions_dir() -> Path:
    """Directory for session Markdown files and SQLite index."""
    d = app_data_dir() / "sessions"
    d.mkdir(parents=True, exist_ok=True)
    return d


def setup_hf_env() -> None:
    """Pin huggingface_hub's cache to the user-data dir BEFORE any HF import.

    huggingface_hub resolves its cache via HF_HOME (or ~/.cache/huggingface
    on Linux / %USERPROFILE%\\.cache\\huggingface on Windows) at first
    import. If we let it default, the model snapshot the user already paid
    to download lands in a location the auto-updater doesn't touch, so the
    next launch of a newer build silently re-downloads hundreds of MB.

    setdefault() respects an externally-forced HF_HOME (CI, dev override)
    while still pinning the default. Call from engine/main.py's top-level,
    before any `from huggingface_hub import ...`.
    """
    os.environ.setdefault("HF_HOME", str(app_data_dir() / "huggingface"))
