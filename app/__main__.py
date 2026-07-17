"""Entry point for ``python -m app`` and the ``talkitdown`` console script.

The whole UX is one command:

    talkitdown          # open the TUI — first Space downloads the model
    talkitdown stats    # quick diagnostic (sessions, lines, db size)
    talkitdown doctor   # verify the install is healthy (Python, VC++, audio, model)
    talkitdown-devices  # list WASAPI loopback devices (separate entry point)

The model (~670 MB Parakeet-TDT) is downloaded on demand the first time
the user presses Space; it caches to ``%APPDATA%\\talkitdown\\models\\``.
"""
import sys
import typer

from core.audio_capture import list_devices
from core.locations import sessions_dir
from app.db import SessionDB

cli = typer.Typer(
    help="talkitdown - Real-time system audio transcription (WASAPI + Parakeet)",
    add_completion=False,
    no_args_is_help=False,
)


@cli.command()
def doctor() -> None:
    """Check the install is healthy: Python, native runtime, audio, model.

    Runs 5 quick checks and prints OK / WARN / FAIL with a one-line fix
    for each. Exits 0 if everything is healthy, 1 otherwise.
    """
    import os
    import platform
    from pathlib import Path

    ok = True

    def _check(name: str, passed: bool, fix: str = "") -> None:
        nonlocal ok
        marker = "[OK]  " if passed else "[FAIL]"
        typer.echo(f"{marker} {name}")
        if not passed:
            ok = False
            if fix:
                typer.echo(f"        -> {fix}")

    # 1. Python version
    py_ver = platform.python_version_tuple()
    py_major, py_minor = int(py_ver[0]), int(py_ver[1])
    _check(
        f"Python {platform.python_version()}",
        py_major >= 3 and (py_major > 3 or py_minor >= 10),
        "Install Python 3.10+ from https://python.org/downloads/",
    )

    # 2. onnxruntime + native runtime (VC++ Redist on Windows)
    try:
        import onnxruntime  # noqa: F401
        ort_ver = onnxruntime.__version__
        _check(f"onnxruntime {ort_ver}", True)
    except ImportError:
        _check("onnxruntime", False, "Run: uv tool install . --force")

    if sys.platform == "win32":
        # Heuristic check: Visual C++ Redist DLLs live in System32.
        vc_paths = [
            Path(os.environ.get("SystemRoot", r"C:\Windows")) / "System32" / "vcruntime140.dll",
            Path(os.environ.get("SystemRoot", r"C:\Windows")) / "System32" / "msvcp140.dll",
        ]
        vc_present = any(p.exists() for p in vc_paths)
        _check(
            "Visual C++ Redistributable",
            vc_present,
            "Install from https://aka.ms/vs/17/release/vc_redist.x64.exe",
        )

    # 3. WASAPI loopback devices
    try:
        devs = list_devices  # not called yet, just ensure import works
        from core.audio_capture import list_loopback_devices
        loopbacks = list_loopback_devices()
        if loopbacks:
            names = ", ".join(d["name"][:30] for d in loopbacks[:3])
            _check(f"WASAPI loopback ({len(loopbacks)} found): {names}", True)
        else:
            _check(
                "WASAPI loopback devices",
                False,
                "Enable a Stereo Mix or output device in Windows Sound settings",
            )
    except Exception as exc:
        _check("WASAPI loopback", False, f"Audio subsystem error: {exc}")

    # 4. Model cached
    try:
        from core.locations import model_dir
        mp = Path(model_dir())
        onnx_files = list(mp.glob("*.onnx")) if mp.exists() else []
        if onnx_files:
            _check(f"Parakeet-TDT model cached at {mp}", True)
        else:
            _check(
                "Parakeet-TDT model",
                False,
                "Will auto-download on first Space (~670 MB, ~60s)",
            )
    except Exception as exc:
        _check("Model location", False, str(exc))

    # 5. Writable app-data dir
    try:
        from core.locations import app_data_dir
        d = app_data_dir()
        probe = d / ".doctor_probe"
        probe.write_text("ok", encoding="utf-8")
        probe.unlink()
        _check(f"App data dir writable ({d})", True)
    except Exception as exc:
        _check(
            "App data dir writable",
            False,
            f"Check permissions on %APPDATA%: {exc}",
        )

    typer.echo("")
    if ok:
        typer.echo("All checks passed. Run `talkitdown` to start.")
        raise typer.Exit(code=0)
    else:
        typer.echo("Some checks failed. Fix the items above, then re-run.")
        raise typer.Exit(code=1)


@cli.command()
def stats() -> None:
    """Show sessions count, transcript lines, db size and model presence."""
    from core.locations import model_dir

    try:
        db = SessionDB(sessions_dir() / "index.db")
        s = db.stats()
        db.close()
    except Exception as exc:  # pylint: disable=broad-except
        typer.echo(f"[stats] DB error: {exc}")
        raise typer.Exit(code=1)

    typer.echo(f"sessions       : {s['sessions']}")
    typer.echo(f"transcript lines: {s['lines']}")
    typer.echo(f"db size        : {s['db_size_bytes'] / 1024:.1f} KB")
    typer.echo(f"schema version : {s['schema_version']}")

    from pathlib import Path
    mp = Path(model_dir())
    if (mp / "model.onnx").exists() or any(mp.glob("*.onnx")):
        typer.echo(f"model          : cached at {mp}")
    else:
        typer.echo(f"model          : not downloaded yet (first Space will fetch it)")


def list_devices_main(argv=None):
    """Entry point for ``talkitdown-devices`` console script."""
    list_devices()


def _cli_entry() -> None:
    """Dispatch for the ``talkitdown`` console script.

    - ``talkitdown``             -> open the Textual TUI
    - ``talkitdown stats``       -> quick diagnostic
    - ``talkitdown --help|-h``   -> Typer help (lists available commands)

    The Parakeet-TDT model (~670 MB) is downloaded automatically the first
    time the user presses Space; it caches to
    ``%APPDATA%\\talkitdown\\models\\parakeet-v3`` and subsequent runs use
    the cached copy instantly.
    """
    import sys

    args = sys.argv[1:]
    # Typer-managed invocations: help + known subcommands.
    # NOTE: ``cli()`` exposes the Typer app as a leaf command in newer
    # Typer versions, dropping registered subcommands. ``get_group(cli)``
    # returns the underlying Click Group that actually carries them.
    if args and (args[0] in ("stats", "doctor", "--help", "-h")):
        from typer.main import get_group

        get_group(cli)()
        return
    # Bare `talkitdown` (no args) or unknown args -> TUI.
    import argparse
    from app.tui import TalkitdownApp

    parser = argparse.ArgumentParser(add_help=False)
    parser.add_argument("--device", type=int, default=None,
                        help="WASAPI loopback device index (auto-detected if omitted)")
    parser.add_argument("--model-dir", type=str, default=None,
                        help="Local model directory override")
    parser.add_argument("--buffer-duration", type=float, default=5.0,
                        help="Sliding window duration in seconds (default: 5.0)")
    parser.add_argument("--overlap-duration", type=float, default=2.0,
                        help="Overlap between consecutive windows in seconds (default: 2.0)")
    args_ns, _unknown = parser.parse_known_args(args)
    app = TalkitdownApp(args=args_ns)
    app.run()


if __name__ == "__main__":
    _cli_entry()