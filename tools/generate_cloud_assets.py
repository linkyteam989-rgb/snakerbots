#!/usr/bin/env python3
"""Rebuild the cloud sprites as clean flat-art shapes.

The painted source is a white cloud with a pale blue shadow on a flat white
page. Keying it per pixel left a salt-and-pepper matte, a faint page-coloured
fringe and a thin noisy outline that read like crayon at game size. This script
recovers the cloud silhouette and its shadow, rebuilds both as smooth flat
colour regions with a uniform anti-aliased edge, draws a flat dark-grey contour
(visible but not black, so it sits with the stage's soft palette), and pastes
scaled copies at the original sprite placements, so the composition in the game
stays identical.

Usage: python3 -I tools/generate_cloud_assets.py
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets" / "scene"
SOURCE = ROOT / ".yundou" / "inputs" / "92c5af2b39fc-1.png"

TEXTURE_WIDTH = 4096
TEXTURE_HEIGHT = 512
HALF_WIDTH = TEXTURE_WIDTH // 2

# One cloud strip, 2048 px period, in source-texture pixels. Every cloud keeps
# the source sprite's natural proportion: width / height is the canonical 1.875
# (never stretched or squashed). Cloud sizes and vertical offsets are unchanged
# here; sky.js draws this whole strip CLOUD_ZOOM (1.22) larger on screen.
#
# So that the 22% screen enlargement does not open the gaps, every gap below is
# pre-divided by that zoom (then nudged by ~2 px to keep the period filled
# exactly). On screen the gaps therefore come out at the same tight 4-8 CSS px
# as before, while every cloud is 22% bigger. The layout order and x positions
# stay essentially identical to the previous strip.
#
# The clouds follow a continuous zigzag: heights alternate high / low / high /
# low in one uninterrupted sequence. Each cloud sits entirely inside its own
# band (high bottoms <=152, low tops >=170), so neighbours never overlap. The
# sequence has an even number of clouds, so the seam continues the alternation
# (the last low cloud meets the first high one). The whole chain lives in a
# single texture, so one drift keeps the zigzag intact along the entire loop.
# Flips are mixed for variety.
ZIGZAG_PLACEMENTS = [
    (0.0, 2, 281, 150, False),       # high
    (292.02, 170, 248, 132, True),   # low
    (552.68, 10, 266, 142, True),    # high
    (828.06, 172, 259, 138, False),  # low
    (1101.36, 4, 274, 146, False),   # high
    (1385.56, 180, 240, 128, True),  # low
    (1637.40, 6, 200, 107, True),    # high
    (1845.96, 176, 190, 101, False),  # low, seam joins it to the first high
]

INK_THRESHOLD = 9
# Heavy blur before re-thresholding irons out the source's pixel-level contour
# wobble; the clouds' lobes are far larger, so the shape survives.
CONTOUR_SIGMA = 4.0
# Width of the uniform alpha ramp at the silhouette, in source pixels.
EDGE_SOFTNESS = 1.2

BODY_COLOR = np.array([1.0, 1.0, 1.0], dtype=np.float32)
SHADOW_COLOR = np.array([203, 220, 223], dtype=np.float32) / 255.0
# Flat contour: a slightly dark, slightly cool grey. Never black, and close
# enough to the shadow's blue-grey that it reads as part of the stage palette.
OUTLINE_COLOR = np.array([94, 100, 110], dtype=np.float32) / 255.0
# Contour weight in final sprite pixels. All clouds share it, so the strip's one
# uniform game scale renders the same line on screen for every cloud, matching
# the props' dark contour (their 600 px art is drawn at ~3 px there).
OUTLINE_WIDTH = 3.4
OUTLINE_RAMP = 1.0
# Each copy is rasterised at this factor and box-averaged down to its final
# size: the stroke is drawn at full resolution, never upscaled, so its edge is
# genuinely anti-aliased and free of stair-stepping.
SUPERSAMPLE = 3


def smooth_mask(mask, sigma, ramp):
    """Return a smooth anti-aliased alpha for a binary mask."""
    filled = ndimage.gaussian_filter(mask.astype(np.float32), sigma=sigma) >= 0.5
    inside = ndimage.distance_transform_edt(filled)
    outside = ndimage.distance_transform_edt(~filled)
    alpha = np.clip(0.5 + (inside - outside) / ramp, 0.0, 1.0)
    alpha[alpha < 0.02] = 0.0
    alpha[alpha > 0.98] = 1.0
    return alpha


def build_canonical():
    """One flat cloud: white body over its pale blue shadow, smooth matte."""
    rgb = np.asarray(Image.open(SOURCE).convert("RGB"), dtype=np.float32)
    deviation = np.max(255.0 - rgb, axis=2)
    ink = deviation >= INK_THRESHOLD

    labels, count = ndimage.label(ink)
    if count:
        sizes = ndimage.sum(ink, labels, range(1, count + 1))
        ink = np.isin(labels, np.nonzero(sizes >= 20)[0] + 1)
    silhouette = ndimage.binary_fill_holes(ink)

    # The shadow is the only bluish part of the drawing; everything else in the
    # silhouette is the white body.
    blueness = rgb[:, :, 2] - rgb[:, :, 0]
    shadow = (blueness > 8) & silhouette
    labels, count = ndimage.label(shadow)
    if count:
        sizes = ndimage.sum(shadow, labels, range(1, count + 1))
        shadow = np.isin(labels, np.nonzero(sizes >= 40)[0] + 1)
    # The source draws a pale outline between the shadow and the sky. It is not
    # bluish, but it belongs to the shadow, so absorb the thin outline band that
    # hugs the shadow; otherwise it would become a white rim against the sky.
    outline_band = (deviation > 6) & silhouette
    shadow = shadow | (ndimage.binary_dilation(shadow, iterations=3) & outline_band)

    alpha = smooth_mask(silhouette, CONTOUR_SIGMA, EDGE_SOFTNESS)
    # Internal colour split only: multiplying this by the silhouette alpha would
    # fade the shadow toward white at the outer edge and leave a pale rim.
    shadow_alpha = smooth_mask(shadow, CONTOUR_SIGMA, EDGE_SOFTNESS)

    ys, xs = np.nonzero(silhouette)
    pad = 3
    box = (xs.min() - pad, ys.min() - pad, xs.max() + pad + 1, ys.max() + pad + 1)
    return alpha[box[1]:box[3], box[0]:box[2]], shadow_alpha[box[1]:box[3], box[0]:box[2]]


def resize_cloud(canonical, width, height):
    """Resize the two scalar fields, then paint the flat colours.

    Colour channels are never resampled: the cloud is just two flat tones, so
    filtering the silhouette and shadow coverage keeps every edge crisp and
    uniform, with no bright ringing line where blue meets the sky.
    """
    height, width = int(round(height)), int(round(width))
    alpha_field, shadow_field = canonical
    big_width, big_height = width * SUPERSAMPLE, height * SUPERSAMPLE

    def resize_plane(plane, size):
        image = Image.fromarray(plane.astype(np.float32), mode="F")
        return np.asarray(image.resize(size, Image.LANCZOS))

    def downsample(plane):
        image = Image.fromarray(plane.astype(np.float32), mode="F")
        return np.asarray(image.resize((width, height), Image.BOX))

    alpha_big = np.clip(resize_plane(alpha_field, (big_width, big_height)), 0.0, 1.0)
    shadow_big = np.clip(resize_plane(shadow_field, (big_width, big_height)), 0.0, 1.0)

    # Contour is measured on this cloud's own supersampled raster: same final
    # width for every placement, and enough pixels to be smooth before the box
    # filter turns it into baked anti-aliasing.
    inside = ndimage.distance_transform_edt(alpha_big >= 0.5)
    stroke = OUTLINE_WIDTH * SUPERSAMPLE
    outline_big = np.clip(0.5 + (stroke - inside) / (OUTLINE_RAMP * SUPERSAMPLE), 0.0, 1.0)

    alpha = np.clip(downsample(alpha_big), 0.0, 1.0)
    shadow = np.clip(downsample(shadow_big), 0.0, 1.0)
    outline = np.clip(downsample(outline_big), 0.0, 1.0)
    # Discard the faint dust left at the tile edges so no near-transparent veil
    # (or its rectangular footprint) remains.
    alpha[alpha < 0.035] = 0.0
    outline[alpha <= 0.0] = 0.0
    shadow[alpha <= 0.0] = 0.0

    out = np.zeros((height, width, 4), dtype=np.float32)
    fill = (
        SHADOW_COLOR * shadow[:, :, None]
        + BODY_COLOR * (1.0 - shadow[:, :, None])
    )
    out[:, :, :3] = (
        fill * (1.0 - outline[:, :, None])
        + OUTLINE_COLOR * outline[:, :, None]
    )
    out[:, :, 3] = alpha
    out[out[:, :, 3] == 0, :3] = 0.0
    return out


def paste(canvas, sprite, x, y):
    h, w = sprite.shape[:2]
    x, y = int(round(x)), int(round(y))
    sx0, sy0 = max(0, -x), max(0, -y)
    dx0, dy0 = max(0, x), max(0, y)
    cw = min(w - sx0, canvas.shape[1] - dx0)
    ch = min(h - sy0, canvas.shape[0] - dy0)
    if cw <= 0 or ch <= 0:
        return
    patch = sprite[sy0:sy0 + ch, sx0:sx0 + cw]
    region = canvas[dy0:dy0 + ch, dx0:dx0 + cw]
    out_a = patch[:, :, 3:4] + region[:, :, 3:4] * (1.0 - patch[:, :, 3:4])
    safe_a = np.maximum(out_a, 1e-4)
    region[:, :, :3] = (
        patch[:, :, :3] * patch[:, :, 3:4]
        + region[:, :, :3] * region[:, :, 3:4] * (1.0 - patch[:, :, 3:4])
    ) / safe_a
    region[:, :, 3:4] = out_a


def clean_specks(rgba, min_area=20):
    """Drop stray sub-pixel islands left by resampling; keep only the clouds."""
    labels, count = ndimage.label(rgba[:, :, 3] > 0)
    if not count:
        return rgba
    sizes = ndimage.sum(rgba[:, :, 3] > 0, labels, range(1, count + 1))
    drop = np.isin(labels, np.nonzero(sizes < min_area)[0] + 1)
    rgba[drop] = 0.0
    return rgba


def build_strip(canonical, placements):
    """One 2048 px period repeated to 4096, ready for the game's half wrap."""
    period = np.zeros((TEXTURE_HEIGHT, HALF_WIDTH, 4), dtype=np.float32)
    for x, y, w, h, flip in placements:
        sprite = resize_cloud(canonical, w, h)
        # Mirror the finished sprite (body, baked contour and shadow together),
        # so the flipped cloud keeps one clean outline and a coherent underside
        # shadow, with exactly the same footprint and position.
        if flip:
            sprite = sprite[:, ::-1]
        # Wrap-aware paste: a cloud crossing the period boundary lands as two
        # complementary halves at opposite ends, so the repeated texture joins
        # them back into one complete, unbroken cloud.
        for shift in (-HALF_WIDTH, 0, HALF_WIDTH):
            paste(period, sprite, x + shift, y)
    strip = np.concatenate([period, period], axis=1)
    return clean_specks(strip)


def main():
    canonical = build_canonical()

    _write(ASSETS / "clouds.png", build_strip(canonical, ZIGZAG_PLACEMENTS))

    # Standalone single cloud, kept for authored content and previews.
    height, width = 384, 724
    single = np.zeros((height, width, 4), dtype=np.float32)
    canonical_h, canonical_w = canonical[0].shape
    scale = min((width - 12) / canonical_w, (height - 12) / canonical_h)
    w = canonical_w * scale
    h = canonical_h * scale
    paste(single, resize_cloud(canonical, w, h), (width - w) / 2, (height - h) / 2)
    _write(ASSETS / "cloud.png", clean_specks(single))


def _write(path, rgba):
    data = np.clip(np.round(rgba * 255.0), 0, 255).astype(np.uint8)
    data[data[:, :, 3] == 0, :3] = 0
    Image.fromarray(data, "RGBA").save(path, optimize=True)
    print("wrote", path, (data.shape[1], data.shape[0]))


if __name__ == "__main__":
    sys.exit(main())