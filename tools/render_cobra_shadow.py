#!/usr/bin/env python3
"""Export the hand-drawn SVG shadow to the PNG the game loads.

The artwork lives in assets/characters/cobra/cobra_shadow.svg (hand-drawn
paths, flat translucent plum fill, no outline). This script only rasterises that SVG
to a 480 x 120 RGBA PNG (2 tex px per design px, drawn at scale 0.5 in the
1440 x 810 design space): it parses the M/C/Z paths, flattens the curves,
draws fill and stroke at 4x and box-filters down. It does not invent any shape.

Usage: python3 tools/render_cobra_shadow.py   (needs Pillow)
"""

import re
import sys
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SVG = ROOT / "assets" / "characters" / "cobra" / "cobra_shadow.svg"
OUT = SVG.with_suffix(".png")
SS = 4
W, H = 480, 120


def hex_rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i : i + 2], 16) for i in (0, 2, 4))


def flatten(d):
    toks = re.findall(r"[MCZ]|-?\d+(?:\.\d+)?", d)
    pts, i, cur, start = [], 0, None, None
    while i < len(toks):
        t = toks[i]
        if t == "M":
            cur = (float(toks[i + 1]), float(toks[i + 2]))
            start = cur
            pts.append(cur)
            i += 3
        elif t == "C":
            x1, y1, x2, y2, x3, y3 = map(float, toks[i + 1 : i + 7])
            x0, y0 = cur
            n = 48
            for k in range(1, n + 1):
                u = k / n
                a = (1 - u) ** 3
                b = 3 * (1 - u) ** 2 * u
                c = 3 * (1 - u) * u * u
                e = u ** 3
                pts.append((a * x0 + b * x1 + c * x2 + e * x3, a * y0 + b * y1 + c * y2 + e * y3))
            cur = (x3, y3)
            i += 7
        elif t == "Z":
            if cur != start:
                pts.append(start)
            cur = start
            i += 1
        else:
            raise SystemExit("unsupported path token " + t)
    return pts


def main():
    xml = SVG.read_text(encoding="utf-8")
    d_list = re.findall(r'<path\s+d="([^"]+)"', xml, re.S)
    sw = re.search(r'stroke-width="([\d.]+)"', xml)
    stroke_w = float(sw.group(1)) if sw else 0.0
    fill_hex = re.search(r'fill="(#[0-9a-fA-F]{6})"', xml).group(1)
    sh = re.search(r'stroke="(#[0-9a-fA-F]{6})"', xml)
    stroke_hex = sh.group(1) if sh else fill_hex
    fill_op = float(re.search(r'fill-opacity="([\d.]+)"', xml).group(1))
    so = re.search(r'stroke-opacity="([\d.]+)"', xml)
    stroke_op = float(so.group(1)) if (so and stroke_w > 0) else 0.0
    # Only one group transform is used in the artwork: a plain translate.
    m = re.search(r'transform="translate\((-?[\d.]+)[ ,]+(-?[\d.]+)\)"', xml)
    dx, dy = (float(m.group(1)), float(m.group(2))) if m else (0.0, 0.0)

    fill = Image.new("L", (W * SS, H * SS), 0)
    stroke = Image.new("L", (W * SS, H * SS), 0)
    fd, sd = ImageDraw.Draw(fill), ImageDraw.Draw(stroke)
    lw = max(1, round(stroke_w * SS))
    for d in d_list:
        sp = [((x + dx) * SS, (y + dy) * SS) for x, y in flatten(d)]
        fd.polygon(sp, fill=255)
        if stroke_op > 0:
            sd.line(sp, fill=255, width=lw, joint="curve")
            r = lw / 2
            for x, y in (sp[0], sp[-1]):
                sd.ellipse([x - r, y - r, x + r, y + r], fill=255)

    fill = fill.resize((W, H), Image.LANCZOS).load()
    stroke = stroke.resize((W, H), Image.LANCZOS).load()
    fc, sc = hex_rgb(fill_hex), hex_rgb(stroke_hex)
    out = Image.new("RGBA", (W, H))
    po = out.load()
    for y in range(H):
        for x in range(W):
            af = fill[x, y] / 255.0 * fill_op
            as_ = stroke[x, y] / 255.0 * stroke_op
            a = as_ + af * (1 - as_)
            if a <= 0.0001:
                po[x, y] = (0, 0, 0, 0)
                continue
            r = round((sc[0] * as_ + fc[0] * af * (1 - as_)) / a)
            g = round((sc[1] * as_ + fc[1] * af * (1 - as_)) / a)
            b = round((sc[2] * as_ + fc[2] * af * (1 - as_)) / a)
            po[x, y] = (r, g, b, round(a * 255))
    out.save(OUT, optimize=True)
    bbox = out.getbbox()
    print(
        f"wrote {OUT.relative_to(ROOT)} {W}x{H} bbox={bbox} "
        f"blob={(bbox[2] - bbox[0]) / 2:.1f}x{(bbox[3] - bbox[1]) / 2:.1f} design px "
        f"centre=({(bbox[0] + bbox[2]) / 4:.1f},{(bbox[1] + bbox[3]) / 4:.1f}) design px"
    )


if __name__ == "__main__":
    main()
