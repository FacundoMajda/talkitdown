"""Entry point for ``python -m app`` — CLI parser, launches Textual TUI."""
import argparse
import sys

from core.audio_capture import list_devices


def _parse_args(argv=None):
    parser = argparse.ArgumentParser(
        description="talkitdown - Textual TUI for Real-time Transcription",
    )

    device_group = parser.add_argument_group("Device")
    device_group.add_argument(
        "--device",
        type=int,
        default=None,
        help="WASAPI loopback device index (default: system default)",
    )
    device_group.add_argument(
        "--list-devices",
        action="store_true",
        help="List available WASAPI loopback devices and exit",
    )

    buf_group = parser.add_argument_group("Audio Buffer")
    buf_group.add_argument(
        "--buffer-duration",
        type=float,
        default=5.0,
        help="Sliding window duration in seconds (default: 5.0)",
    )
    buf_group.add_argument(
        "--overlap-duration",
        type=float,
        default=2.0,
        help="Overlap between consecutive windows in seconds (default: 2.0)",
    )

    model_group = parser.add_argument_group("Model")
    model_group.add_argument(
        "--model-dir",
        type=str,
        default=None,
        help=(
            "Local model directory "
            "(default: models/parakeet-v3 in project root)"
        ),
    )

    return parser.parse_args(argv)


def main(argv=None):
    """CLI entry point."""
    args = _parse_args(argv)

    if args.list_devices:
        list_devices()
        return

    from app.tui import TalkitdownApp

    app = TalkitdownApp(args=args)
    app.run()


def list_devices_main(argv=None):
    """Entry point for `talkitdown-devices` script."""
    list_devices()


if __name__ == "__main__":
    main()
