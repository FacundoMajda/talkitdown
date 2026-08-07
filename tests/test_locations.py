"""setup_hf_env() must pin HF_HOME to the user-data dir BEFORE any HF import
runs — otherwise the model snapshot lives in the OS default cache and the
next update silently re-downloads hundreds of MB.
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import engine.locations as locations  # noqa: E402


def test_setup_hf_env_sets_hf_home_to_user_data(monkeypatch, tmp_path):
    monkeypatch.setattr(locations, "app_data_dir", lambda: tmp_path)
    monkeypatch.delenv("HF_HOME", raising=False)

    locations.setup_hf_env()

    assert os.environ["HF_HOME"] == str(tmp_path / "huggingface")


def test_setup_hf_env_does_not_overwrite_explicit_hf_home(monkeypatch, tmp_path):
    """CI/dev may need to point HF_HOME elsewhere (e.g. an offline mirror).
    setdefault is a deliberate choice: respect what the caller already set."""
    monkeypatch.setattr(locations, "app_data_dir", lambda: tmp_path)
    monkeypatch.setenv("HF_HOME", "/some/ci/cache/huggingface")

    locations.setup_hf_env()

    assert os.environ["HF_HOME"] == "/some/ci/cache/huggingface"
