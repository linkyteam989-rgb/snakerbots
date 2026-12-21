#!/usr/bin/env python3
"""Build the rig parts for the new cat character and the menu idle strip.

The character (grey cat-ninja robot with blue eyes and a sword) is drawn in
code as separate vector-like parts on a 600 x 600 canvas, then cut into rig
sprites in assets/characters/cat/. The same rig is written to
src/character/catRigData.js (part files, crop offsets, pivots, bone tree) so
the game can animate it (idle, walk, run, attack, jump).

Also writes assets/characters/cat/cat_menu.png: 8 idle frames, 300 x 300
cells, used by the main menu as a CSS sprite animation.

Usage:
    python tools/make_cat_rig.py [--preview /tmp/cat_preview.png]   (needs Pillow)
"""

import argparse
import json
import math
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "assets" / "characters" / "cat"
DATA_JS = ROOT / "src" / "character" / "catRigData.js"

W = H = 600
SS = 3

OUTLINE = (22, 22, 24, 255)
GRAY = (140, 141, 142, 255)
GRAY_L = (157, 158, 159, 255)
GRAY_D = (116, 117, 119, 255)
BROWN = (126, 75, 44, 255)
BROWN_L = (146, 91, 55, 255)
BROWN_D = (100, 58, 33, 255)
PEACH = (246, 209, 158, 255)
MASK = (31, 31, 34, 255)
BLUE = (40, 150, 238, 255)
BLUE_L = (118, 196, 255, 255)
BLADE = (216, 217, 219, 255)
BLADE_L = (244, 245, 245, 255)
GUARD = (92, 95, 101, 255)

OUT = 5.5  # outline width in canvas px

# ---- bones and sprites ----------------------------------------------------
# Pivots are in canvas coordinates (600 x 600, y down). Angles in the game
# are relative to this rest pose.
BONES = {
    "root": {"parent": None, "pivot": (270, 562)},
    "body": {"parent": "root", "pivot": (264, 402)},
    "head": {"parent": "body", "pivot": (264, 254)},
    "earL": {"parent": "head", "pivot": (214, 116)},
    "earR": {"parent": "head", "pivot": (310, 116)},
    "armLUpper": {"parent": "body", "pivot": (224, 296)},
    "armLLower": {"parent": "armLUpper", "pivot": (192, 352)},
    "armRUpper": {"parent": "body", "pivot": (304, 296)},
    "armRLower": {"parent": "armRUpper", "pivot": (356, 326)},
    "sword": {"parent": "armRLower", "pivot": (414, 344)},
    "legLUpper": {"parent": "root", "pivot": (246, 398)},
    "legLLower": {"parent": "legLUpper", "pivot": (235, 460)},
    "legRUpper": {"parent": "root", "pivot": (286, 398)},
    "legRLower": {"parent": "legRUpper", "pivot": (292, 460)},
}

# Back to front. (sprite name, bone, origin override). The origin is the
# canvas point that stays fixed at the sprite's position in its bone.
SPRITES = [
    ("thighR", "legRUpper", None),
    ("shinR", "legRLower", None),
    ("thighL", "legLUpper", None),
    ("shinL", "legLLower", None),
    ("torso", "body", None),
    ("armUpperL", "armLUpper", None),
    ("forearmL", "armLLower", None),
    ("armUpperR", "armRUpper", None),
    ("sword", "sword", None),
    ("forearmR", "armRLower", None),
    ("earL", "earL", None),
    ("earR", "earR", None),
    ("head", "head", None),
    ("eyeL", "head", (266, 180)),
    ("eyeR", "head", (308, 182)),
    ("mask", "head", None),
]


# ---- drawing helpers ------------------------------------------------------
def new_layer():
    return Image.new("RGBA", (W * SS, H * SS), (0, 0, 0, 0))


def _stroke_line(layer, pts, color, width, closed=False):
    d = ImageDraw.Draw(layer)
    sp = [(x * SS, y * SS) for x, y in pts]
    if closed:
        sp = sp + [sp[0]]
    lw = max(1, round(width * SS))
    d.line(sp, fill=color, width=lw, joint="curve")
    r = lw / 2
    for x, y in sp:
        d.ellipse([x - r, y - r, x + r, y + r], fill=color)


def poly(layer, pts, fill, outline=OUTLINE, w=OUT, closed=True):
    ImageDraw.Draw(layer).polygon([(x * SS, y * SS) for x, y in pts], fill=fill)
    if outline and w:
        _stroke_line(layer, pts, outline, w, closed=closed)


def capsule(layer, p0, p1, width, fill, outline=OUTLINE, ow=OUT):
    if outline and ow:
        _stroke_line(layer, [p0, p1], outline, width + 2 * ow)
    _stroke_line(layer, [p0, p1], fill, width)


def ellipse(layer, cx, cy, rx, ry, fill, outline=OUTLINE, w=OUT):
    d = ImageDraw.Draw(layer)
    if outline and w:
        d.ellipse(
            [(cx - rx - w) * SS, (cy - ry - w) * SS, (cx + rx + w) * SS, (cy + ry + w) * SS],
            fill=outline,
        )
    d.ellipse([(cx - rx) * SS, (cy - ry) * SS, (cx + rx) * SS, (cy + ry) * SS], fill=fill)


def rrect(layer, x0, y0, x1, y1, r, fill, outline=OUTLINE, w=OUT, ss=SS):
    d = ImageDraw.Draw(layer)
    if outline and w:
        d.rounded_rectangle(
            [(x0 - w) * ss, (y0 - w) * ss, (x1 + w) * ss, (y1 + w) * ss],
            radius=(r + w) * ss,
            fill=outline,
        )
    d.rounded_rectangle([x0 * ss, y0 * ss, x1 * ss, y1 * ss], radius=r * ss, fill=fill)


def stroke_curve(layer, pts, color, width):
    _stroke_line(layer, pts, color, width, closed=False)


def clip_to(layer, mask_draw_fn):
    """Keep layer pixels only where mask_draw_fn(draw, ss) painted alpha."""
    mask = Image.new("L", layer.size, 0)
    mask_draw_fn(ImageDraw.Draw(mask), SS)
    r, g, b, a = layer.split()
    a = ImageChops.multiply(a, mask)
    return Image.merge("RGBA", (r, g, b, a))


def ellipse_mask(cx, cy, rx, ry):
    def fn(d, ss):
        d.ellipse(
            [(cx - rx) * ss, (cy - ry) * ss, (cx + rx) * ss, (cy + ry) * ss], fill=255
        )

    return fn


def rrect_mask(x0, y0, x1, y1, r):
    def fn(d, ss):
        d.rounded_rectangle([x0 * ss, y0 * ss, x1 * ss, y1 * ss], radius=r * ss, fill=255)

    return fn


# ---- sword geometry (rest pose, pointing up-right) ------------------------
G = (414.0, 344.0)  # grip centre
_ang = math.radians(-60.0)
_D = (math.cos(_ang), math.sin(_ang))  # along the blade, toward the tip
_N = (-_D[1], _D[0])  # across the blade


def sw(t, s=0.0):
    return (G[0] + _D[0] * t + _N[0] * s, G[1] + _D[1] * t + _N[1] * s)


# ---- parts ----------------------------------------------------------------
def build_parts():
    parts = {}

    # Ear left (behind the head).
    L = new_layer()
    poly(L, [(186, 134), (171, 70), (170, 54), (176, 44), (190, 42), (202, 50), (248, 84), (240, 104)], GRAY_L)
    poly(L, [(200, 118), (190, 78), (194, 64), (204, 66), (232, 92)], PEACH, w=4.2)
    parts["earL"] = L

    # Ear right.
    L = new_layer()
    poly(L, [(284, 90), (324, 56), (338, 44), (348, 42), (356, 48), (361, 66), (360, 126), (348, 136), (300, 112)], GRAY_L)
    poly(L, [(302, 98), (334, 70), (342, 66), (346, 74), (346, 116)], PEACH, w=4.2)
    parts["earR"] = L

    # Head: grey skull with a soft shade on the right and a forehead mark.
    L = new_layer()
    ellipse(L, 264, 170, 92, 82, GRAY)
    shade = new_layer()
    ImageDraw.Draw(shade).ellipse(
        [(296 - 66) * SS, (186 - 76) * SS, (296 + 66) * SS, (186 + 76) * SS], fill=GRAY_D
    )
    shade = clip_to(shade, ellipse_mask(264, 170, 92, 82))
    L.alpha_composite(shade)
    stroke_curve(L, [(284, 126), (298, 118), (312, 124), (321, 140)], OUTLINE, 4.5)
    parts["head"] = L

    # Eyes.
    L = new_layer()
    rrect(L, 250, 146, 282, 214, 11, BLUE)
    rrect(L, 255, 152, 262, 178, 3, BLUE_L, outline=None)
    parts["eyeL"] = L
    L = new_layer()
    rrect(L, 292, 150, 324, 216, 11, BLUE)
    rrect(L, 297, 156, 304, 182, 3, BLUE_L, outline=None)
    parts["eyeR"] = L

    # Mask: dark band across the lower face, knot and two ribbon tails.
    L = new_layer()
    poly(L, [(160, 202), (140, 184), (118, 182), (106, 192), (112, 204), (140, 210), (164, 214)], MASK)
    poly(L, [(162, 210), (160, 232), (146, 254), (124, 272), (130, 282), (152, 266), (172, 238), (178, 216)], MASK)
    top = [(166, 204), (264, 208), (362, 190)]
    arc = []
    for i in range(45):
        a = math.radians(6 + 168 * i / 44)
        arc.append((264 + 96 * math.cos(a), 170 + 86 * math.sin(a)))
    poly(L, top + arc, MASK)
    ellipse(L, 166, 206, 17, 20, MASK)
    parts["mask"] = L

    # Torso: neck, grey body, peach belly, diagonal leather strap.
    L = new_layer()
    rrect(L, 250, 240, 278, 274, 10, GRAY_D)
    rrect(L, 208, 266, 322, 408, 34, GRAY)
    shade = new_layer()
    ImageDraw.Draw(shade).ellipse(
        [(300 - 70) * SS, (344 - 74) * SS, (300 + 70) * SS, (344 + 74) * SS], fill=GRAY_D
    )
    shade = clip_to(shade, rrect_mask(208, 266, 322, 408, 34))
    L.alpha_composite(shade)
    ellipse(L, 264, 348, 29, 54, PEACH, w=4.5)
    strap = new_layer()
    poly(strap, [(224, 248), (328, 376), (308, 392), (205, 264)], BROWN)
    strap = clip_to(strap, rrect_mask(208, 266, 322, 408, 34))
    L.alpha_composite(strap)
    parts["torso"] = L

    # Left arm (screen left): upper arm, forearm and mitten glove.
    L = new_layer()
    capsule(L, (226, 300), (196, 350), 28, GRAY)
    parts["armUpperL"] = L

    L = new_layer()
    capsule(L, (194, 352), (186, 386), 24, GRAY)
    rrect(L, 196, 392, 217, 418, 9, BROWN, w=5)
    rrect(L, 163, 378, 207, 396, 8, BROWN_L, w=4.5)
    rrect(L, 160, 386, 208, 440, 17, BROWN)
    for x in (173, 185, 197):
        stroke_curve(L, [(x, 420), (x, 436)], BROWN_D, 3.5)
    parts["forearmL"] = L

    # Right arm: upper arm, sword and gripping glove on top.
    L = new_layer()
    capsule(L, (302, 300), (356, 326), 28, GRAY)
    parts["armUpperR"] = L

    L = new_layer()
    # handle + pommel
    capsule(L, sw(-46), sw(18), 11, BROWN_D)
    ellipse(L, sw(-48)[0], sw(-48)[1], 8, 8, BROWN_D, w=4.5)
    stroke_curve(L, [sw(-22, -7), sw(-22, 7)], OUTLINE, 3)
    # guard
    capsule(L, sw(18, -34), sw(18, 34), 11, GUARD)
    # blade: two facets, ridge line, outline
    A, B = sw(24, -17), sw(24, 17)
    C, D, E = sw(200, 17), sw(240, -5), sw(188, -17)
    poly(L, [A, sw(24, 0), D, E], BLADE_L)
    poly(L, [sw(24, 0), B, C, D], BLADE)
    poly(L, [A, B, C, D, E], None, outline=OUTLINE, w=OUT)
    stroke_curve(L, [sw(26, 0), D], OUTLINE, 3.2)
    parts["sword"] = L

    L = new_layer()
    capsule(L, (360, 328), (396, 334), 24, GRAY)
    rrect(L, 386, 320, 400, 354, 7, BROWN_L, w=4.5)
    rrect(L, 392, 316, 436, 372, 18, BROWN)
    rrect(L, 392, 318, 420, 338, 10, BROWN, w=4.5)
    for x in (406, 416, 426):
        stroke_curve(L, [(x, 342), (x, 364)], BROWN_D, 3.5)
    parts["forearmR"] = L

    # Legs.
    L = new_layer()
    capsule(L, (288, 398), (292, 456), 29, GRAY)
    parts["thighR"] = L
    L = new_layer()
    capsule(L, (292, 458), (292, 502), 25, GRAY)
    rrect(L, 290, 492, 336, 514, 9, BROWN_L)
    poly(L, [(292, 514), (366, 514), (374, 534), (364, 556), (330, 562), (300, 561), (286, 550), (284, 524)], BROWN)
    stroke_curve(L, [(356, 524), (362, 540), (354, 552)], BROWN_D, 3.5)
    parts["shinR"] = L

    L = new_layer()
    capsule(L, (248, 398), (236, 456), 29, GRAY)
    parts["thighL"] = L
    L = new_layer()
    capsule(L, (236, 458), (240, 502), 25, GRAY)
    rrect(L, 218, 490, 264, 512, 9, BROWN_L)
    poly(L, [(212, 514), (298, 510), (304, 532), (294, 554), (262, 561), (238, 561), (220, 552), (210, 536), (209, 522)], BROWN)
    stroke_curve(L, [(226, 522), (222, 540), (232, 552)], BROWN_D, 3.5)
    parts["shinL"] = L

    return parts


# ---- rig math (Python side, for the menu strip and preview) ---------------
def comp(m, n):
    a1, b1, c1, d1, e1, f1 = m
    a2, b2, c2, d2, e2, f2 = n
    return (
        a1 * a2 + b1 * d2,
        a1 * b2 + b1 * e2,
        a1 * c2 + b1 * f2 + c1,
        d1 * a2 + e1 * d2,
        d1 * b2 + e1 * e2,
        d1 * c2 + e1 * f2 + f1,
    )


def transl(x, y):
    return (1, 0, x, 0, 1, y)


def rot(deg):
    r = math.radians(deg)
    c, s = math.cos(r), math.sin(r)
    return (c, -s, 0, s, c, 0)


def scal(sx, sy):
    return (sx, 0, 0, 0, sy, 0)


def invert(m):
    a, b, c, d, e, f = m
    det = a * e - b * d
    ia, ib, id_, ie = e / det, -b / det, -d / det, a / det
    return (ia, ib, -(ia * c + ib * f), id_, ie, -(id_ * c + ie * f))


def bone_matrices(anim):
    order = ["root", "body", "head", "earL", "earR", "armLUpper", "armLLower",
             "armRUpper", "armRLower", "sword", "legLUpper", "legLLower",
             "legRUpper", "legRLower"]
    mats = {}
    for name in order:
        b = BONES[name]
        p = b["pivot"]
        if b["parent"] is None:
            base = transl(*p)
        else:
            pp = BONES[b["parent"]]["pivot"]
            base = comp(mats[b["parent"]], transl(p[0] - pp[0], p[1] - pp[1]))
        dx, dy, ang, sx, sy = anim.get(name, (0, 0, 0, 1, 1))
        local = comp(comp(transl(dx, dy), rot(ang)), scal(sx, sy))
        mats[name] = comp(base, local)
    return mats


def render_frame(part_imgs, anim, size=600, res=1.0):
    """Render the rig pose to an RGBA image (size x size, res = px per canvas)."""
    mats = bone_matrices(anim)
    out = Image.new("RGBA", (round(size * res), round(size * res)), (0, 0, 0, 0))
    for name, bone, origin in SPRITES:
        img, cx, cy = part_imgs[name]
        p = BONES[bone]["pivot"]
        ox, oy = origin if origin else p
        # point in part pixels -> bone-local = (u + cx - ox, v + cy - oy)
        # -> canvas = mats[bone] applied to bone-local + pivot
        a, b, c, d, e, f = mats[bone]
        A = a
        B = b
        C = a * (cx - p[0]) + b * (cy - p[1]) + c
        D = d
        E = e
        F = d * (cx - p[0]) + e * (cy - p[1]) + f
        # scale to output pixels
        M = (A * res, B * res, C * res, D * res, E * res, F * res)
        w, h = img.size
        xs, ys = [], []
        for u, v in ((0, 0), (w, 0), (0, h), (w, h)):
            xs.append(M[0] * u + M[1] * v + M[2])
            ys.append(M[3] * u + M[4] * v + M[5])
        x0, y0 = max(0, int(math.floor(min(xs)))), max(0, int(math.floor(min(ys))))
        x1, y1 = min(out.width, int(math.ceil(max(xs)))), min(out.height, int(math.ceil(max(ys))))
        if x1 <= x0 or y1 <= y0:
            continue
        inv = invert(M)
        ia, ib, ic, id_, ie, if_ = inv
        coeffs = (ia, ib, ia * x0 + ib * y0 + ic, id_, ie, id_ * x0 + ie * y0 + if_)
        piece = img.transform((x1 - x0, y1 - y0), Image.AFFINE, coeffs, resample=Image.BICUBIC)
        out.alpha_composite(piece, (x0, y0))
    return out


def bump(t, center, half):
    """Smooth 0..1..0 bump for ear twitches and blinks."""
    d = abs(t - center)
    if d >= half:
        return 0.0
    return 0.5 * (1 + math.cos(math.pi * d / half))


def idle_pose(t):
    """Idle loop pose at phase t in [0, 1): breathing, sway, ear twitch, blink."""
    s = math.sin(2 * math.pi * t)
    s2 = math.sin(2 * math.pi * t + 0.7)
    blink = 1.0 - 0.88 * bump(t, 0.76, 0.055)
    return {
        "body": (0, 2.2 * s, 1.0 * s, 1, 1),
        "head": (0, 0, 2.0 * s2, 1, 1),
        "earL": (0, 0, -7.0 * bump(t, 0.56, 0.09), 1, 1),
        "earR": (0, 0, 6.0 * bump(t, 0.62, 0.09), 1, 1),
        "armLUpper": (0, 0, 2.5 * s, 1, 1),
        "armLLower": (0, 0, 2.0 * s2, 1, 1),
        "armRUpper": (0, 0, -1.6 * s, 1, 1),
        "armRLower": (0, 0, 1.4 * s2, 1, 1),
        "sword": (0, 0, 3.0 * s2, 1, 1),
        "eyeL": (0, 0, 0, 1, blink),
        "eyeR": (0, 0, 0, 1, blink),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--preview", default=None)
    args = ap.parse_args()

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    parts = build_parts()

    # Crop each part to its alpha box (3 px padding) and save the PNG.
    part_imgs = {}
    meta = {}
    for name, layer in parts.items():
        img = layer.resize((W, H), Image.LANCZOS)
        bbox = img.getbbox()
        if bbox is None:
            raise SystemExit(f"part {name} is empty")
        x0, y0 = max(0, bbox[0] - 3), max(0, bbox[1] - 3)
        x1, y1 = min(W, bbox[2] + 3), min(H, bbox[3] + 3)
        crop = img.crop((x0, y0, x1, y1))
        crop.save(OUT_DIR / f"{name}.png", optimize=True)
        part_imgs[name] = (crop, x0, y0)
        origin = None
        for sname, bone, org in SPRITES:
            if sname == name:
                origin = org
                break
        px, py = origin if origin else BONES[next(b for n, b, _ in SPRITES if n == name)]["pivot"]
        meta[name] = {
            "src": f"assets/characters/cat/{name}.png",
            "x": x0, "y": y0, "w": x1 - x0, "h": y1 - y0,
            "px": px, "py": py,
        }

    # Rig data module for the game.
    data = {
        "canvas": [W, H],
        "root": {"x": BONES["root"]["pivot"][0], "y": BONES["root"]["pivot"][1]},
        "bones": {k: v for k, v in BONES.items()},
        "sprites": [{"part": n, "bone": b} for n, b, _ in SPRITES],
        "parts": meta,
    }
    DATA_JS.parent.mkdir(parents=True, exist_ok=True)
    DATA_JS.write_text(
        "// Generated by tools/make_cat_rig.py. Do not edit by hand.\n"
        "// Rig parts, rest-pose offsets and bone tree for the cat character.\n"
        "export const CAT_RIG = " + json.dumps(data, indent=2) + ";\n",
        encoding="utf-8",
    )

    # Menu strip: 8 idle frames, 300 x 300 cells.
    FRAMES = 8
    CELL = 300
    res = 2.0
    strip = Image.new("RGBA", (CELL * FRAMES, CELL), (0, 0, 0, 0))
    for i in range(FRAMES):
        frame = render_frame(part_imgs, idle_pose(i / FRAMES), size=W, res=res)
        frame = frame.resize((CELL, CELL), Image.LANCZOS)
        strip.alpha_composite(frame, (i * CELL, 0))
    strip.save(OUT_DIR / "cat_menu.png", optimize=True)

    # Optional preview of the rest pose for eyeballing the art.
    if args.preview:
        rest = render_frame(part_imgs, {}, size=W, res=2.0)
        bg = Image.new("RGBA", rest.size, (255, 255, 255, 255))
        bg.alpha_composite(rest)
        bg.convert("RGB").save(args.preview)
        print("preview", args.preview)

    total = sum((OUT_DIR / f"{n}.png").stat().st_size for n in parts)
    print(f"parts={len(parts)} total={total} B menu={(OUT_DIR / 'cat_menu.png').stat().st_size} B")


if __name__ == "__main__":
    main()
