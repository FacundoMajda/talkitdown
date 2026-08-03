"""Regression test for the first-run model download UX.

Before this, `_ensure_downloaded`'s ~670MB blocking HuggingFace download ran
with zero signal to any client -- the UI looked exactly like a frozen
"Starting..." with no way to tell a slow first run from a hung engine.
"""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from engine.events import bus, event_types  # noqa: E402
from engine.transcription.providers import parakeet  # noqa: E402


def test_ensure_downloaded_publishes_downloading_then_downloaded_around_the_fetch(monkeypatch, tmp_path):
    events = []
    bus.subscribe(event_types.MODEL_DOWNLOADING, lambda data: events.append(("downloading", data)))
    bus.subscribe(event_types.MODEL_DOWNLOADED, lambda data: events.append(("downloaded", data)))

    def _fake_snapshot_download(**kwargs):
        # The download hasn't "completed" yet from the caller's perspective --
        # ModelDownloading must already have been published by this point.
        assert events == [("downloading", {"repo_id": parakeet.HF_REPO_ID})]

    monkeypatch.setattr("huggingface_hub.snapshot_download", _fake_snapshot_download)

    parakeet._ensure_downloaded(str(tmp_path / "model"))

    assert events == [
        ("downloading", {"repo_id": parakeet.HF_REPO_ID}),
        ("downloaded", {"repo_id": parakeet.HF_REPO_ID}),
    ]


def test_ensure_downloaded_still_publishes_downloaded_if_the_fetch_raises(monkeypatch, tmp_path):
    events = []
    bus.subscribe(event_types.MODEL_DOWNLOADING, lambda data: events.append("downloading"))
    bus.subscribe(event_types.MODEL_DOWNLOADED, lambda data: events.append("downloaded"))

    def _boom(**kwargs):
        raise RuntimeError("network gone")

    monkeypatch.setattr("huggingface_hub.snapshot_download", _boom)

    try:
        parakeet._ensure_downloaded(str(tmp_path / "model"))
    except RuntimeError:
        pass
    else:
        raise AssertionError("expected the fetch failure to propagate")

    # Downloaded fires even on failure -- otherwise the UI's "preparing your
    # local speech engine" banner would stay up forever after a failed fetch.
    assert events == ["downloading", "downloaded"]


def test_ensure_downloaded_is_a_no_op_and_publishes_nothing_when_already_cached(monkeypatch, tmp_path):
    model_dir = tmp_path / "model"
    model_dir.mkdir()
    (model_dir / "weights.onnx").touch()

    events = []
    bus.subscribe(event_types.MODEL_DOWNLOADING, lambda data: events.append("downloading"))

    parakeet._ensure_downloaded(str(model_dir))

    assert events == []
