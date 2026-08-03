"""Smoke test for the PyInstaller-compiled engine binary.

A successful PyInstaller build only proves the packager didn't error out --
it does not prove the frozen exe actually runs. Twice already, a clean build
produced a binary that crashed on the very first real command (missing
package metadata, then missing package data) purely because a build log
has no way to catch a runtime-only failure. This test is the real check
those regressions needed: launch the compiled exe exactly as Electron does
(spawn + stdin/stdout JSON lines), send a real command, and assert on the
actual reply.

Skipped (not failed) when the exe hasn't been built -- this test depends on
`scripts/package_engine.ps1` (a slow, separate build step), not on anything
`pytest tests/` builds itself. Wire this in after `npm run package:engine`
in CI/local verification, not as part of the fast everyday suite.
"""
from __future__ import annotations

import json
import subprocess
import sys
import time
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
ENGINE_EXE = ROOT / "apps" / "desktop" / "resources" / "talkitdown-engine" / "talkitdown-engine.exe"

pytestmark = pytest.mark.skipif(
    sys.platform != "win32" or not ENGINE_EXE.exists(),
    reason=f"compiled engine not found at {ENGINE_EXE} -- run scripts/package_engine.ps1 first",
)


def _send_and_read(proc: subprocess.Popen, message: dict, timeout: float = 20.0) -> dict:
    proc.stdin.write(json.dumps(message) + "\n")
    proc.stdin.flush()
    deadline = time.time() + timeout
    while time.time() < deadline:
        line = proc.stdout.readline()
        if not line:
            continue
        reply = json.loads(line)
        if reply.get("id") == message.get("id"):
            return reply
    raise TimeoutError(f"no reply to {message!r} within {timeout}s")


@pytest.fixture
def engine_process():
    proc = subprocess.Popen(
        [str(ENGINE_EXE)],
        stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
        text=True, bufsize=1,
    )
    try:
        yield proc
    finally:
        proc.terminate()
        try:
            proc.communicate(timeout=5)
        except Exception:
            proc.kill()
            proc.communicate()


def test_compiled_engine_responds_to_get_settings(engine_process):
    reply = _send_and_read(engine_process, {"cmd": "get_settings", "id": 1})
    assert "result" in reply
    assert "llm_provider" in reply["result"]


def test_compiled_engine_lists_devices_without_metadata_or_data_errors(engine_process):
    """Regression check for both PyInstaller bugs found while packaging this
    engine: a bare `list_devices` call already exercises pyaudiowpatch's
    native binding, and any stderr output here means a hidden-import or
    missing-binary problem slipped back in."""
    reply = _send_and_read(engine_process, {"cmd": "list_devices", "id": 1})
    assert "result" in reply
    assert isinstance(reply["result"], list)


def test_compiled_engine_shuts_down_cleanly_on_stdin_close(engine_process):
    engine_process.stdin.close()
    code = engine_process.wait(timeout=10)
    assert code == 0
