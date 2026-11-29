#!/usr/bin/env python3
"""
Generates the Android app icon and splash screen from the Kiro ghost
(Requirement 20.14), replacing Capacitor's template images in
android/app/src/main/res/.

  * ic_launcher.png / ic_launcher_round.png: square-with-rounded-corners and
    round legacy icons (ghost on a dark purple background).
  * ic_launcher_foreground.png: adaptive-icon foreground (ghost only, inside
    the 66% safe zone); the background colour is values/ic_launcher_background.xml.
  * splash.png: ghost centred on black, for every density and orientation.

Requires Inkscape (SVG to PNG) and ImageMagick (`magick`).
Usage: python3 scripts/generate-android-icons.py
"""

import os
import subprocess
import tempfile

ROOT = os.path.join(os.path.dirname(__file__), "..")
RES = os.path.join(ROOT, "android", "app", "src", "main", "res")

PURPLE = "#790ECB"
BG = "#1d0b33"
EYE = "#1d0b33"

# Kiro ghost body in a 64x64 box (same shape as the in-game sprite).
GHOST = (
    "M 13 26 A 19 19 0 0 1 51 26 L 51 52 "
    "Q 47.8 57.5 44.7 52 Q 41.5 48.7 38.3 52 Q 35.2 59.2 32 52 "
    "Q 28.8 47.7 25.7 52 Q 22.5 55.8 19.3 52 Q 16.2 49.7 13 52 Z"
)


def ghost(scale, cx, cy):
    """The ghost, `scale` times its 64-unit size, centred at (cx, cy)."""
    s = scale
    return (
        f'<g transform="translate({cx - 32 * s} {cy - 33 * s}) scale({s})">'
        '<filter id="glow" x="-30%" y="-30%" width="160%" height="160%">'
        '<feGaussianBlur stdDeviation="2.2"/></filter>'
        f'<path d="{GHOST}" fill="{PURPLE}" stroke="{PURPLE}" stroke-width="5" '
        'opacity="0.85" filter="url(#glow)"/>'
        f'<path d="{GHOST}" fill="#fff" stroke="{PURPLE}" stroke-width="3" stroke-linejoin="round"/>'
        f'<ellipse cx="26" cy="29" rx="3.6" ry="6.5" fill="{EYE}"/>'
        f'<ellipse cx="38" cy="29" rx="3.6" ry="6.5" fill="{EYE}"/>'
        '<ellipse cx="27.2" cy="26.5" rx="1.2" ry="1.8" fill="#fff"/>'
        '<ellipse cx="39.2" cy="26.5" rx="1.2" ry="1.8" fill="#fff"/>'
        "</g>"
    )


def svg(w, h, body):
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" '
        f'viewBox="0 0 {w} {h}">{body}</svg>'
    )


ICONS = {
    # Square legacy icon: rounded square background, ghost at ~70%.
    "ic_launcher": svg(
        108, 108,
        f'<rect x="4" y="4" width="100" height="100" rx="22" fill="{BG}"/>' + ghost(1.2, 54, 54),
    ),
    # Round legacy icon.
    "ic_launcher_round": svg(108, 108, f'<circle cx="54" cy="54" r="50" fill="{BG}"/>' + ghost(1.2, 54, 54)),
    # Adaptive foreground: 108dp canvas, keep the ghost within the 66dp safe zone.
    "ic_launcher_foreground": svg(108, 108, ghost(0.95, 54, 54)),
}

DENSITIES = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}


def render(svg_text, out_png, width, height):
    with tempfile.NamedTemporaryFile("w", suffix=".svg", delete=False) as f:
        f.write(svg_text)
        path = f.name
    try:
        subprocess.run(
            ["inkscape", path, "--export-type=png", f"--export-width={width}",
             f"--export-height={height}", f"--export-filename={out_png}"],
            check=True, capture_output=True,
        )
    finally:
        os.unlink(path)


def main():
    for name, text in ICONS.items():
        for density, mult in DENSITIES.items():
            # Legacy icons are 48dp; the adaptive foreground is 108dp.
            size = round((108 if name == "ic_launcher_foreground" else 48) * mult)
            out = os.path.join(RES, f"mipmap-{density}", f"{name}.png")
            render(text, out, size, size)
            print("wrote", os.path.relpath(out, ROOT))

    # Splash: ghost on black, sized to the existing template images.
    with tempfile.TemporaryDirectory() as tmp:
        ghost_png = os.path.join(tmp, "ghost.png")
        render(svg(64, 64, ghost(1, 32, 33)), ghost_png, 512, 512)
        for d in sorted(os.listdir(RES)):
            out = os.path.join(RES, d, "splash.png")
            if not (d.startswith("drawable") and os.path.exists(out)):
                continue
            w, h = subprocess.run(
                ["magick", "identify", "-format", "%w %h", out],
                check=True, capture_output=True, text=True,
            ).stdout.split()
            side = round(min(int(w), int(h)) * 0.35)
            subprocess.run(
                ["magick", "-size", f"{w}x{h}", "xc:black", "(", ghost_png, "-resize", f"{side}x{side}", ")",
                 "-gravity", "center", "-composite", out],
                check=True,
            )
            print("wrote", os.path.relpath(out, ROOT))

    colors = os.path.join(RES, "values", "ic_launcher_background.xml")
    with open(colors, "w") as f:
        f.write(
            '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n'
            f'    <color name="ic_launcher_background">{BG}</color>\n</resources>\n'
        )
    print("wrote", os.path.relpath(colors, ROOT))


if __name__ == "__main__":
    main()
