#!/usr/bin/env python3
"""
Generates the character sprites for all three themes:

  * Kiro      -- the Kiro ghost icon (white rounded ghost, wavy hem, two tall
                 oval eyes, purple outline) with a small themed accessory.
                 4 frames: gentle hover bob + hem wave. Drawn facing right;
                 the renderer mirrors it for "left" and never rotates it.
  * Enemies   -- evil Pac-Man variations (round body with a wedge mouth,
                 angry eye, fangs) in the classic colours with a themed accent.
                 4 frames: mouth open, half, nearly closed, half (a chomp
                 cycle). Drawn facing right;
                 the renderer rotates/mirrors them to face their direction.

Output follows the Sprite_Strip convention: 64x64 frames laid out left to
right, viewBox equal to width/height.

Usage:  python3 scripts/generate-character-skins.py
Writes into web/public/assets/<theme>/ (overwrites kiro + enemy sprites only).
"""

import math
import os

ROOT = os.path.join(os.path.dirname(__file__), "..", "web", "public", "assets")
F = 64  # frame size

KIRO_PURPLE = "#790ECB"
KIRO_EYE = "#1d0b33"

ENEMY_COLORS = {
    "blinky": ("#ff2e2e", "#9e0f0f"),
    "pinky": ("#ff8fd0", "#b24585"),
    "inky": ("#2fe0ff", "#13839a"),
    "clyde": ("#ffa31a", "#a85d00"),
}

# File names differ between themes (kept from the existing theme files).
ENEMY_FILES = {
    "halloween": {i: f"{i}.svg" for i in ENEMY_COLORS},
    "thanksgiving": {i: f"enemy-{i}.svg" for i in ENEMY_COLORS},
    "christmas": {i: f"enemy-{i}.svg" for i in ENEMY_COLORS},
}


def svg(frames, body):
    w = F * frames
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{F}" '
        f'viewBox="0 0 {w} {F}">\n{body}</svg>\n'
    )


def g(i, content):
    # Scale 0.9 and shift down so hats/accents above the body stay in frame.
    return (f'  <g transform="translate({i * F} 0) translate(3.2 6.4) scale(0.9)">\n'
            f'{content}  </g>\n')


# ---------------------------------------------------------------------------
# Kiro ghost
# ---------------------------------------------------------------------------

def ghost_path(bob, phase):
    """Rounded ghost body: dome top, straight sides, 3-bump wavy hem."""
    left, right = 13.0, 51.0
    top = 7.0 + bob
    hem = 52.0 + bob
    r = (right - left) / 2
    cx = left + r
    d = [f"M {left:.1f} {top + r:.1f}",
         f"A {r:.1f} {r:.1f} 0 0 1 {right:.1f} {top + r:.1f}",
         f"L {right:.1f} {hem:.1f}"]
    bumps = 3
    bw = (right - left) / bumps
    for i in range(bumps):
        x0 = right - i * bw
        # Alternate bump depth with the animation phase for a gentle wave.
        depth = 5.5 + 2.0 * math.sin(phase + i * 2.1)
        d.append(f"Q {x0 - bw * 0.25:.1f} {hem + depth:.1f} {x0 - bw * 0.5:.1f} {hem:.1f}")
        d.append(f"Q {x0 - bw * 0.75:.1f} {hem - depth * 0.6:.1f} {x0 - bw:.1f} {hem:.1f}")
    d.append("Z")
    return " ".join(d), cx, top


def kiro_accessory(theme, bob):
    if theme == "halloween":
        # Small witch hat tilted back, orange band.
        return (
            f'    <g transform="translate(0 {bob:.1f}) rotate(-12 30 9)">\n'
            '      <ellipse cx="30" cy="10" rx="14" ry="3.2" fill="#2b1140" stroke="#ff7a1a" stroke-width="1"/>\n'
            '      <path d="M 21 10 L 31 -6 L 39 10 Z" fill="#2b1140"/>\n'
            '      <rect x="22.5" y="6.5" width="15" height="3" fill="#ff7a1a"/>\n'
            '    </g>\n'
        )
    if theme == "thanksgiving":
        # Pilgrim hat with gold buckle.
        return (
            f'    <g transform="translate(0 {bob:.1f}) rotate(-8 32 8)">\n'
            '      <ellipse cx="32" cy="10" rx="15" ry="3" fill="#2a1d14"/>\n'
            '      <path d="M 23 10 L 25 -3 L 39 -3 L 41 10 Z" fill="#2a1d14"/>\n'
            '      <rect x="24.2" y="4" width="15.6" height="3.5" fill="#7a4a20"/>\n'
            '      <rect x="29" y="3.3" width="6" height="5" fill="none" stroke="#f2c12e" stroke-width="1.6"/>\n'
            '    </g>\n'
        )
    # Christmas: Santa hat flopping backwards (to the left, since Kiro faces right).
    return (
        f'    <g transform="translate(0 {bob:.1f})">\n'
        '      <path d="M 18 11 Q 26 -6 44 9 Z" fill="#e0262b"/>\n'
        '      <path d="M 24 3 Q 16 -1 11 6" fill="none" stroke="#e0262b" stroke-width="5" stroke-linecap="round"/>\n'
        '      <circle cx="10.5" cy="7" r="3.6" fill="#fff"/>\n'
        '      <rect x="16" y="8.5" width="30" height="5" rx="2.5" fill="#fff"/>\n'
        '    </g>\n'
    )


def kiro_sheet(theme):
    out = (
        '  <defs>\n'
        '    <filter id="glow" x="-30%" y="-30%" width="160%" height="160%">\n'
        '      <feGaussianBlur stdDeviation="2.2"/>\n'
        '    </filter>\n'
        '  </defs>\n'
    )
    bobs = [0.0, -1.5, -3.0, -1.5]
    for i in range(4):
        bob = bobs[i]
        d, cx, top = ghost_path(bob, i * math.pi / 2)
        eye_y = top + 22
        body = (
            # Purple glow: a blurred, thicker copy of the outline underneath.
            f'    <path d="{d}" fill="{KIRO_PURPLE}" stroke="{KIRO_PURPLE}" stroke-width="5" '
            'opacity="0.85" filter="url(#glow)"/>\n'
            f'    <path d="{d}" fill="#ffffff" stroke="{KIRO_PURPLE}" stroke-width="3" '
            'stroke-linejoin="round"/>\n'
            # Two tall oval eyes, set toward the facing side (right).
            f'    <ellipse cx="{cx + 2:.1f}" cy="{eye_y:.1f}" rx="3.6" ry="6.5" fill="{KIRO_EYE}"/>\n'
            f'    <ellipse cx="{cx + 12:.1f}" cy="{eye_y:.1f}" rx="3.6" ry="6.5" fill="{KIRO_EYE}"/>\n'
            f'    <ellipse cx="{cx + 3.2:.1f}" cy="{eye_y - 2.5:.1f}" rx="1.2" ry="1.8" fill="#fff"/>\n'
            f'    <ellipse cx="{cx + 13.2:.1f}" cy="{eye_y - 2.5:.1f}" rx="1.2" ry="1.8" fill="#fff"/>\n'
        )
        out += g(i, body + kiro_accessory(theme, bob))
    return svg(4, out)


# ---------------------------------------------------------------------------
# Evil Pac-Man enemies
# ---------------------------------------------------------------------------

CX, CY, R = 32.0, 33.0, 25.0

# Mouth half-angle per chomp frame, in degrees.
CHOMP_ANGLES = (40, 24, 6, 24)


def pac_body(a_deg):
    a = math.radians(a_deg)
    x1, y1 = CX + R * math.cos(a), CY - R * math.sin(a)
    x2, y2 = CX + R * math.cos(a), CY + R * math.sin(a)
    return (f"M {CX:.1f} {CY:.1f} L {x1:.2f} {y1:.2f} "
            f"A {R} {R} 0 1 0 {x2:.2f} {y2:.2f} Z")


def fangs(a_deg):
    """Two white fangs on the upper lip and one on the lower lip."""
    a = math.radians(a_deg)
    out = ""
    for t, lip in ((0.62, 1), (0.86, 1), (0.74, -1)):
        d = t * R
        # Point on the lip.
        px = CX + d * math.cos(a)
        py = CY - lip * d * math.sin(a)
        # Unit vector along the lip and the normal pointing into the mouth.
        ux, uy = math.cos(a), -lip * math.sin(a)
        nx, ny = lip * math.sin(a), lip * math.cos(a)
        tip = min(6.0, max(1.5, d * math.sin(a) * 0.9))
        b = 2.4
        pts = [(px - ux * b, py - uy * b), (px + ux * b, py + uy * b),
               (px + nx * tip, py + ny * tip)]
        out += ('    <polygon points="' +
                " ".join(f"{x:.2f},{y:.2f}" for x, y in pts) +
                '" fill="#fff" stroke="#333" stroke-width="0.6"/>\n')
    return out


def evil_eye():
    return (
        '    <circle cx="35" cy="19" r="5.2" fill="#fff" stroke="#222" stroke-width="1"/>\n'
        '    <circle cx="36.8" cy="19.6" r="2.6" fill="#111"/>\n'
        # Angry brow slanting down toward the front (right).
        '    <path d="M 27.5 11.5 L 42 15.5" stroke="#111" stroke-width="3" stroke-linecap="round"/>\n'
    )


def accent(theme, enemy, dark):
    a = {
        "halloween": {
            "blinky": (  # devil horns
                '    <path d="M 22 13 Q 16 2 20 -1 Q 22 6 28 9 Z" fill="#7a0000"/>\n'
                '    <path d="M 38 9 Q 42 2 47 1 Q 47 8 43 13 Z" fill="#7a0000"/>\n'),
            "pinky": (  # witch hat
                '    <ellipse cx="29" cy="9.5" rx="14" ry="3" fill="#2b1140"/>\n'
                '    <path d="M 20 9.5 L 24 -6 L 38 9.5 Z" fill="#2b1140"/>\n'
                '    <rect x="21.5" y="5.5" width="14" height="3" fill="#a24bff"/>\n'),
            "inky": (  # Frankenstein stitches + neck bolt
                '    <path d="M 14 26 L 24 26 M 16 23 L 16 29 M 20 23 L 20 29" stroke="#123" stroke-width="1.6"/>\n'
                '    <rect x="4" y="38" width="6" height="5" rx="1" fill="#9aa"/>\n'),
            "clyde": (  # pumpkin stem + ribs
                '    <path d="M 30 9 Q 29 2 33 -1 L 35 1 Q 32 4 34 9 Z" fill="#3f7a1e"/>\n'
                f'    <path d="M 22 12 Q 16 33 22 54 M 32 8 Q 26 33 30 58" fill="none" stroke="{dark}" stroke-width="1.6" opacity="0.7"/>\n'),
        },
        "thanksgiving": {
            "blinky": (  # pilgrim hat
                '    <ellipse cx="30" cy="10" rx="14" ry="3" fill="#2a1d14"/>\n'
                '    <path d="M 21 10 L 23 -3 L 37 -3 L 39 10 Z" fill="#2a1d14"/>\n'
                '    <rect x="27" y="3" width="6" height="5" fill="none" stroke="#f2c12e" stroke-width="1.6"/>\n'),
            "pinky": (  # bonnet ribbon
                '    <path d="M 12 22 Q 30 0 50 16 L 46 20 Q 30 8 16 26 Z" fill="#fff6e8" stroke="#d9b48a" stroke-width="1"/>\n'),
            "inky": (  # feathers
                '    <path d="M 24 10 Q 18 -4 24 -6 Q 28 2 27 10 Z" fill="#c0392b"/>\n'
                '    <path d="M 29 9 Q 28 -6 33 -7 Q 34 2 32 9 Z" fill="#e67e22"/>\n'
                '    <path d="M 34 10 Q 38 -4 43 -3 Q 39 4 37 11 Z" fill="#f1c40f"/>\n'),
            "clyde": (  # chef hat
                '    <rect x="22" y="5" width="16" height="6" fill="#fff" stroke="#ccc" stroke-width="0.8"/>\n'
                '    <circle cx="24" cy="2" r="5" fill="#fff"/><circle cx="30" cy="0" r="5.5" fill="#fff"/>'
                '<circle cx="36" cy="2" r="5" fill="#fff"/>\n'),
        },
        "christmas": {
            "blinky": (  # Santa hat
                '    <path d="M 18 11 Q 26 -6 42 8 Z" fill="#c8102e"/>\n'
                '    <circle cx="17" cy="4" r="3.4" fill="#fff"/>\n'
                '    <rect x="15" y="8.5" width="29" height="4.5" rx="2.2" fill="#fff"/>\n'),
            "pinky": (  # reindeer antlers
                '    <path d="M 24 11 L 20 -2 M 21 3 L 15 1 M 38 10 L 43 -2 M 42 3 L 48 2" '
                'stroke="#7b4a24" stroke-width="2.6" stroke-linecap="round" fill="none"/>\n'),
            "inky": (  # elf hat
                '    <path d="M 18 12 Q 30 -10 50 2 Q 38 2 44 10 Z" fill="#1e8b3a"/>\n'
                '    <circle cx="50" cy="2" r="3" fill="#f2c12e"/>\n'
                '    <rect x="17" y="9" width="28" height="4" rx="2" fill="#c8102e"/>\n'),
            "clyde": (  # holly sprig
                '    <path d="M 24 8 Q 18 2 14 8 Q 19 8 24 11 Z" fill="#1e8b3a"/>\n'
                '    <path d="M 28 8 Q 32 0 38 4 Q 33 6 29 11 Z" fill="#1e8b3a"/>\n'
                '    <circle cx="25" cy="9" r="2.4" fill="#d0021b"/><circle cx="28.5" cy="10" r="2.4" fill="#d0021b"/>\n'),
        },
    }
    return a[theme][enemy]


def mix(c1, c2, t):
    a = [int(c1[i:i + 2], 16) for i in (1, 3, 5)]
    b = [int(c2[i:i + 2], 16) for i in (1, 3, 5)]
    return "#" + "".join(f"{round(x + (y - x) * t):02x}" for x, y in zip(a, b))


def enemy_sheet(theme, enemy):
    color, dark = ENEMY_COLORS[enemy]
    light = mix(color, "#ffffff", 0.45)
    gid = f"shade-{enemy}"
    out = (
        '  <defs>\n'
        f'    <radialGradient id="{gid}" cx="40%" cy="35%" r="70%">\n'
        f'      <stop offset="0%" stop-color="{light}"/>\n'
        f'      <stop offset="40%" stop-color="{color}"/>\n'
        f'      <stop offset="100%" stop-color="{dark}"/>\n'
        '    </radialGradient>\n'
        '  </defs>\n'
    )
    # Mouth half-angle per frame (degrees): open, half, nearly closed, half.
    for i, a in enumerate(CHOMP_ANGLES):
        body = (
            f'    <path d="{pac_body(a)}" fill="url(#{gid})" stroke="{dark}" '
            'stroke-width="1.5" stroke-linejoin="round"/>\n'
        )
        out += g(i, body + accent(theme, enemy, dark) + fangs(a) + evil_eye())
    return svg(len(CHOMP_ANGLES), out)


def main():
    for theme in ("halloween", "thanksgiving", "christmas"):
        d = os.path.join(ROOT, theme)
        os.makedirs(d, exist_ok=True)
        with open(os.path.join(d, "kiro.svg"), "w") as f:
            f.write(kiro_sheet(theme))
        for enemy, name in ENEMY_FILES[theme].items():
            with open(os.path.join(d, name), "w") as f:
                f.write(enemy_sheet(theme, enemy))
        print(f"wrote {theme}: kiro.svg + {', '.join(ENEMY_FILES[theme].values())}")


if __name__ == "__main__":
    main()
