#!/usr/bin/env python3
"""Rebuild the Cobra Robot's contact shadow as a flat cartoon blob.

The shadow reads like the rest of the hand-drawn art: one clean, opaque, flat
tone (COLORS.shadow) with a crisp antialiased edge and a simple, slightly
uneven silhouette drawn by hand, never a mathematical ellipse. It is a little
wider than the old soft wash and clearly visible on the grass.

The blob is sized so that, drawn as a plain untextured sprite (no mask, no
stencil, no clipping), it fits completely inside the island's grass band - the
strip between the surface curve and the band's lower edge - for the whole
robot travel range. The island band is not uniform (hand-made thickness clumps
and a hilly surface), so the script precomputes, for every few design px of
robot x, the blob centre height and tilt that keep the entire silhouette at
least SHADOW_CLEARANCE design px inside both contour lines. That table is
written to src/robot/shadowTrack.js, so at runtime the shadow is only ever
repositioned and rotated: no per-frame curve sampling, no masking, no redraw.

Outputs:
  assets/characters/cobra/cobra_shadow.png - 400 x 72 RGBA, 2 tex px per design
      px, drawn at SHADOW_SCALE 0.5 in the 1440 x 810 design space (a 200 x 36
      design px box). The blob is ~178 x 20 design px around the texture centre;
      the transparent margin keeps the edge off the texture border.
  src/robot/shadowTrack.js - SHADOW_TRACK { xMin, xMax, step, y[], tilt[] }.

Usage: python3 -I tools/generate_cobra_shadow.py
"""

from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT_PNG = ROOT / "assets" / "characters" / "cobra" / "cobra_shadow.png"
OUT_TRACK = ROOT / "src" / "robot" / "shadowTrack.js"

# ---------- island curves (mirror of src/config.js and src/scene/island.js) ---

ISLAND_LEFT = 118
ISLAND_RIGHT = 1322
SURFACE = [
    (118, 585),
    (220, 555),
    (345, 548),
    (470, 557),
    (600, 545),
    (720, 553),
    (860, 543),
    (985, 551),
    (1105, 542),
    (1230, 561),
    (1322, 592),
]
GRASS_LEFT = ISLAND_LEFT + 8
GRASS_RIGHT = ISLAND_RIGHT - 8


def surface_y(x):
    if x <= SURFACE[0][0]:
        return SURFACE[0][1]
    if x >= SURFACE[-1][0]:
        return SURFACE[-1][1]
    for i in range(len(SURFACE) - 1):
        x1, y1 = SURFACE[i]
        x2, y2 = SURFACE[i + 1]
        if x <= x2:
            t = (x - x1) / (x2 - x1)
            s = t * t * (3.0 - 2.0 * t)
            return y1 + (y2 - y1) * s
    return SURFACE[-1][1]


def _mulberry32(seed):
    state = seed & 0xFFFFFFFF

    def rnd():
        nonlocal state
        state = (state + 0x6D2B79F5) & 0xFFFFFFFF
        r = state
        r = ((r ^ (r >> 15)) * (1 | r)) & 0xFFFFFFFF
        r = (r + (((r ^ (r >> 7)) * (61 | r)) & 0xFFFFFFFF)) & 0xFFFFFFFF
        r ^= r >> 14
        return r / 4294967296.0

    return rnd


def _turf_clumps():
    rnd = _mulberry32(48151)
    clumps = []
    x = ISLAND_LEFT + 40
    while x < ISLAND_RIGHT - 30:
        clumps.append((x, 24 + rnd() * 46, 2 + rnd() * 8))
        x += 70 + rnd() * 110
    return clumps


TURF_CLUMPS = _turf_clumps()


def band_thickness(x):
    extra = 0.0
    for cx, cw, ca in TURF_CLUMPS:
        d = (x - cx) / cw
        if abs(d) < 3:
            extra += ca * np.exp(-d * d)
    return 24.0 + extra


# ---------- shadow blob silhouette (design px, relative to its centre) ------

# Hand-wobbled lens: flat-ish pointed ends (p < 2) with slow, uneven waves
# along the top and bottom edges. Total size ~178 x 20 design px.
RX_LEFT = 88.0
RX_RIGHT = 90.0
RY = 10.0
LENS_POWER = 1.35
WOBBLE_TOP = 0.08
WOBBLE_BOTTOM = 0.10


def silhouette(n=1440):
    """Closed outline as (u, ty) design-px points around the blob centre."""
    t = np.linspace(-1.0, 1.0, n + 1)
    u = np.where(t < 0.0, t * RX_LEFT, t * RX_RIGHT)
    shape = np.clip(1.0 - np.abs(t) ** LENS_POWER, 0.0, None) ** (1.0 / LENS_POWER)
    top = -RY * shape * (
        1.0 + WOBBLE_TOP * (0.80 * np.sin(u / 16.5 + 0.7) + 0.50 * np.sin(u / 6.4 + 2.2))
    )
    bot = RY * shape * (
        1.0 + WOBBLE_BOTTOM * (0.80 * np.sin(u / 18.0 + 3.6) + 0.50 * np.sin(u / 7.1 + 0.4))
    )
    # Top edge left -> right, then bottom edge right -> left (closed polygon).
    return np.concatenate([u, u[::-1]]), np.concatenate([top, bot[::-1]])


CLEARANCE = 1.0  # min design px between blob edge and both contour lines
TILT_SPAN = 8.0  # same local-slope sample the rig always used
TRACK_X_MIN = 252
TRACK_X_MAX = 1208
TRACK_STEP = 4

# 2 texture px per design px; sprite drawn at SHADOW_SCALE 0.5.
TEX_PER_DESIGN = 2.0
SHADOW_SCALE = 0.5
WIDTH = 400
HEIGHT = 72
SUPERSAMPLE = 4

# Flat cartoon tone: COLORS.shadow, a dark green from the island palette that
# stays clearly readable on the turf under the multiply grade.
TINT = (44, 77, 29)
ALPHA = 1.0


# ---------- placement fit ---------------------------------------------------


class Curve:
    """Dense table of surfaceY and bandThickness for fast vectorised lookups."""

    def __init__(self, x0=60.0, x1=1380.0, step=0.1):
        self.x0 = x0
        self.step = step
        self.s = np.array([surface_y(float(x)) for x in np.arange(x0, x1 + step, step)])
        self.t = np.array([band_thickness(float(x)) for x in np.arange(x0, x1 + step, step)])

    def at(self, x):
        f = (x - self.x0) / self.step
        i = f.astype(np.int64)
        w = f - i
        return self.s[i] + (self.s[i + 1] - self.s[i]) * w, self.t[i] + (self.t[i + 1] - self.t[i]) * w


def tilt_at(x):
    return float(np.arctan2(surface_y(x + TILT_SPAN) - surface_y(x - TILT_SPAN), 2.0 * TILT_SPAN))


def allowed_drop(curve, xs, pts_u, pts_ty, tilt):
    """Allowed centre-drop interval [lo, hi] (relative to surfaceY(xs)) per x."""
    ca, sa = np.cos(tilt)[:, None], np.sin(tilt)[:, None]
    wx = pts_u[None, :] * ca - pts_ty[None, :] * sa
    wy = pts_u[None, :] * sa + pts_ty[None, :] * ca
    s, t = curve.at(xs[:, None] + wx)
    rel = s - np.array([surface_y(float(x)) for x in xs])[:, None]
    lo = np.max(rel - wy, axis=1)
    hi = np.min(rel + t - wy, axis=1)
    return lo, hi


def build_track(curve, pts_u, pts_ty):
    nodes = np.arange(TRACK_X_MIN, TRACK_X_MAX + 1, TRACK_STEP, dtype=np.float64)
    tilt_nodes = np.array([tilt_at(float(x)) for x in nodes])
    lo, hi = allowed_drop(curve, nodes, pts_u, pts_ty, tilt_nodes)
    drop = (lo + hi) / 2.0
    slack = hi - lo
    y_nodes = np.round(np.array([surface_y(float(x)) for x in nodes]) + drop, 2)
    tilt_r = np.round(tilt_nodes, 4)
    return nodes, y_nodes, tilt_r, slack


def validate_track(curve, pts_u, pts_ty, nodes, y_nodes, tilt_r):
    """Check the emitted (rounded) table with linear interpolation, fine grid."""
    xs = np.arange(TRACK_X_MIN, TRACK_X_MAX + 1e-9, 0.25)
    pos = (xs - TRACK_X_MIN) / TRACK_STEP
    i = np.minimum(pos.astype(int), len(nodes) - 1)
    j = np.minimum(i + 1, len(nodes) - 1)
    f = pos - i
    y = y_nodes[i] + (y_nodes[j] - y_nodes[i]) * f
    tilt = tilt_r[i] + (tilt_r[j] - tilt_r[i]) * f
    lo, hi = allowed_drop(curve, xs, pts_u, pts_ty, tilt)
    drop = y - np.array([surface_y(float(x)) for x in xs])
    gap = np.minimum(hi - drop, drop - lo)
    return gap


def main():
    pts_u, pts_ty = silhouette()

    # ---- texture ----
    # Rasterise at 4x and box-filter down: a crisp, evenly antialiased edge.
    hi_w = WIDTH * SUPERSAMPLE
    hi_h = HEIGHT * SUPERSAMPLE
    to_tex = lambda u, ty: ((u * TEX_PER_DESIGN + WIDTH / 2.0) * SUPERSAMPLE, (ty * TEX_PER_DESIGN + HEIGHT / 2.0) * SUPERSAMPLE)
    poly = [to_tex(float(u), float(ty)) for u, ty in zip(pts_u, pts_ty)]

    mask = Image.new("L", (hi_w, hi_h), 0)
    ImageDraw.Draw(mask).polygon(poly, fill=255)
    coverage = (
        np.asarray(mask, dtype=np.float64).reshape(HEIGHT, SUPERSAMPLE, WIDTH, SUPERSAMPLE).mean(axis=(1, 3)) / 255.0
    )
    alpha = np.where(coverage >= 0.999, ALPHA, coverage * ALPHA)

    rgba = np.zeros((HEIGHT, WIDTH, 4), dtype=np.uint8)
    rgba[..., 0] = TINT[0]
    rgba[..., 1] = TINT[1]
    rgba[..., 2] = TINT[2]
    rgba[..., 3] = np.clip(np.round(alpha * 255.0), 0, 255).astype(np.uint8)

    OUT_PNG.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(rgba, mode="RGBA").save(OUT_PNG, optimize=True)

    solid = rgba[..., 3] > 127
    cols = np.where(solid.any(axis=0))[0]
    rows = np.where(solid.any(axis=1))[0]
    k = 1.0 / TEX_PER_DESIGN
    blob_w = (cols[-1] - cols[0] + 1) * k
    blob_h = (rows[-1] - rows[0] + 1) * k

    # ---- placement table ----
    curve = Curve()
    nodes, y_nodes, tilt_r, slack = build_track(curve, pts_u, pts_ty)
    gap = validate_track(curve, pts_u, pts_ty, nodes, y_nodes, tilt_r)
    min_gap = float(gap.min())
    min_gap_x = float(np.arange(TRACK_X_MIN, TRACK_X_MAX + 1e-9, 0.25)[int(gap.argmin())])

    # The blob must also stay horizontally inside the grass fill (away from the
    # rounded end caps), which holds with room to spare at the clamp ends.
    span_l = TRACK_X_MIN + float(pts_u.min())
    span_r = TRACK_X_MAX + float(pts_u.max())
    if min_gap < CLEARANCE - 1e-6:
        raise SystemExit(f"track fails clearance: min gap {min_gap:.3f} at x={min_gap_x:.2f}")
    if span_l < GRASS_LEFT + 8 or span_r > GRASS_RIGHT - 8:
        raise SystemExit(f"blob leaves the grass band horizontally: {span_l:.1f}..{span_r:.1f}")

    def fmt(values, per_line=10):
        lines = []
        for start in range(0, len(values), per_line):
            lines.append("    " + ", ".join(values[start : start + per_line]) + ",")
        return "\n".join(lines)

    y_text = fmt([f"{v:.2f}" for v in y_nodes])
    tilt_text = fmt([f"{v:.4f}" for v in tilt_r])
    track_js = f"""// Generated by tools/generate_cobra_shadow.py - do not edit by hand.
//
// Precomputed placement of the Cobra Robot's contact shadow blob along the
// island's turf band. At every node x the blob centre sits at y[i] (absolute
// design-space y) and the sprite is tilted by tilt[i] radians, chosen so the
// whole generated silhouette stays at least {CLEARANCE:.1f} design px inside the grass band
// (between the surface curve and the band's lower edge) without any runtime
// clipping or masking. Between nodes both values are linearly interpolated;
// outside [xMin, xMax] the shadow stays clamped to the nearest end.
//
// Runtime use: shadow.position.set(x, y); shadow.rotation = tilt;

export const SHADOW_TRACK = {{
  xMin: {TRACK_X_MIN},
  xMax: {TRACK_X_MAX},
  step: {TRACK_STEP},
  invStep: {1.0 / TRACK_STEP},
  last: {len(nodes) - 1},
  y: Float32Array.from([
{y_text}
  ]),
  tilt: Float32Array.from([
{tilt_text}
  ]),
}};
"""
    OUT_TRACK.parent.mkdir(parents=True, exist_ok=True)
    OUT_TRACK.write_text(track_js)

    drop_abs = y_nodes - np.array([surface_y(float(x)) for x in nodes])
    print(
        f"wrote {OUT_PNG.relative_to(ROOT)} {WIDTH}x{HEIGHT} "
        f"blob={blob_w:.1f}x{blob_h:.1f} design px "
        f"solid={float((rgba[..., 3] == 255).mean()):.2f} "
        f"margin_l={cols[0]} margin_r={WIDTH - 1 - cols[-1]} "
        f"margin_t={rows[0]} margin_b={HEIGHT - 1 - rows[-1]}"
    )
    print(
        f"wrote {OUT_TRACK.relative_to(ROOT)} nodes={len(nodes)} x={TRACK_X_MIN}..{TRACK_X_MAX} step={TRACK_STEP} "
        f"gap_min={min_gap:.2f} at x={min_gap_x:.1f} (node slack min {slack.min():.2f}) "
        f"drop p5/p50/p95={np.quantile(drop_abs, 0.05):.1f}/{np.median(drop_abs):.1f}/{np.quantile(drop_abs, 0.95):.1f} "
        f"tilt {np.degrees(tilt_r.min()):.1f}..{np.degrees(tilt_r.max()):.1f} deg "
        f"span_x={span_l:.1f}..{span_r:.1f}"
    )


if __name__ == "__main__":
    main()