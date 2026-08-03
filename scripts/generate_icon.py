"""Generates talkitdown's app icon: a dark rounded-square mark with three
voice-waveform bars inside a containing ring -- the ring reads as "local /
contained", the bars read as "voice", deliberately not a literal microphone
glyph. Drawn once at high resolution, then downsampled per size so the small
sizes stay legible (a hairline-detail icon falls apart at 16px; this one is
three fat bars and a ring, which survives downscaling).

Run via `python scripts/generate_icon.py`. Not part of the app's runtime --
Pillow is a dev-only tool for this script, not a project dependency.
"""
from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "build"
SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256]
CANVAS = 1024


def _draw_master() -> Image.Image:
    img = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Rounded-square dark background -- matches the app's own dark
    # gradient button (see RecordingButton.tsx's idle-state gradient).
    pad = 24
    draw.rounded_rectangle(
        [pad, pad, CANVAS - pad, CANVAS - pad],
        radius=210,
        fill=(17, 17, 20, 255),
    )

    # Containing ring: "local / on this device", not cloud, not a network glyph.
    ring_pad = 150
    ring_width = 34
    draw.ellipse(
        [ring_pad, ring_pad, CANVAS - ring_pad, CANVAS - ring_pad],
        outline=(235, 235, 240, 255),
        width=ring_width,
    )

    # Three voice-waveform bars, center bar tallest -- abstract, not a mic.
    bar_width = 84
    gap = 56
    heights = [260, 420, 260]
    center_x = CANVAS // 2
    total_width = bar_width * 3 + gap * 2
    start_x = center_x - total_width // 2
    center_y = CANVAS // 2

    for i, h in enumerate(heights):
        x0 = start_x + i * (bar_width + gap)
        x1 = x0 + bar_width
        y0 = center_y - h // 2
        y1 = center_y + h // 2
        draw.rounded_rectangle([x0, y0, x1, y1], radius=bar_width // 2, fill=(235, 235, 240, 255))

    return img


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    master = _draw_master()

    master.resize((256, 256), Image.LANCZOS).save(OUT_DIR / "icon.png")

    sized = [master.resize((s, s), Image.LANCZOS) for s in SIZES]
    sized[-1].save(
        OUT_DIR / "icon.ico",
        format="ICO",
        sizes=[(s, s) for s in SIZES],
    )
    print(f"Wrote {OUT_DIR / 'icon.ico'} ({SIZES}) and {OUT_DIR / 'icon.png'} (256)")


if __name__ == "__main__":
    main()
