"""Builds assets/scene/tree-mid.png from assets/scene/tree.png.

The tree texture has three branches at the canopy junction: left, middle
(vertical) and right. This script erases the middle branch like an eraser:
it paints the branch and its dark outlines with the canopy green that sits
right next to it (row by row, blended between the left and right green
neighbours), so the two green wedges on each side become one canopy area.
The canopy scallop line above the branch stays untouched. The trunk top
between the two side branches gets a new dark outline that joins the two
existing inner outlines, so the cartoon contour stays closed.

Usage:
    python tools/erase_tree_middle_branch.py [path/to/python-with-pillow]
"""

from PIL import Image, ImageDraw

SRC = "assets/scene/tree.png"
OUT = "assets/scene/tree-mid.png"

# Region of the middle branch in the 600 x 600 texture.
BRANCH_CX = 282          # centre column of the vertical branch
TOP_SCAN_Y = 317         # first row where the branch shows under the scallop line
BOTTOM_Y = 384           # last row that can be erased
TOP_X0, TOP_X1 = 268, 296  # horizontal reach of the branch under the scallop line

# New trunk top outline between the two side branches: a deep curve from the
# bottom of the left green wedge to the bottom of the right green wedge. It
# dips low enough to erase the whole base of the middle branch (the wide brown
# mass between the two wedges, down to y ~380 in the centre).
CURVE_P0 = (266.0, 372.0)
CURVE_P1 = (282.0, 390.0)   # control point (dips down)
CURVE_P2 = (299.0, 370.0)
OUTLINE_W = 3.6

# Canopy green used when a row has no clean green sample (near the fork).
FLAT_GREEN = (73, 135, 65, 255)


def is_dark(c):
    return c[3] > 40 and c[0] < 80 and c[1] < 80 and c[2] < 80


def is_green(c):
    return c[3] > 40 and c[1] > c[0] + 15 and c[1] > c[2] + 15


def is_brown(c):
    return c[3] > 40 and c[0] > c[1] + 15 and c[1] > c[2]


def curve_y(x):
    """Y of the quadratic Bezier trunk-top curve at column x."""
    x0, y0 = CURVE_P0
    x1, y1 = CURVE_P1
    x2, y2 = CURVE_P2
    lo, hi = 0.0, 1.0
    for _ in range(40):
        t = (lo + hi) / 2
        xt = (1 - t) ** 2 * x0 + 2 * (1 - t) * t * x1 + t * t * x2
        if xt < x:
            lo = t
        else:
            hi = t
    t = (lo + hi) / 2
    return (1 - t) ** 2 * y0 + 2 * (1 - t) * t * y1 + t * t * y2


def main():
    im = Image.open(SRC).convert("RGBA")
    px = im.load()
    W, H = im.size
    # Keep the copy alive: a PixelAccess object alone would point at a
    # temporary image that Python may free.
    base = im.copy()
    orig = base.load()

    def branch_span(y):
        """Left and right edges of the branch, including its dark outline."""
        x = BRANCH_CX
        while x > 0 and is_brown(orig[x, y]):
            x -= 1
        while x > 0 and is_dark(orig[x, y]):
            x -= 1
        xl = x + 1
        x = BRANCH_CX
        while x < W - 1 and is_brown(orig[x, y]):
            x += 1
        while x < W - 1 and is_dark(orig[x, y]):
            x += 1
        xr = x - 1
        return xl, xr

    # Underside of the canopy scallop line for every column of the branch top.
    # On the right side the branch outline touches the scallop line, so its
    # dark run would swallow the line; these caps are the real underside of
    # the scallop line there (read from the clean columns next to it).
    ARC_CAP = {288: 317, 289: 317, 290: 316, 291: 316, 292: 316, 293: 316, 294: 315, 295: 315, 296: 314}
    arc_under = {}
    for x in range(TOP_X0, TOP_X1 + 1):
        y = TOP_SCAN_Y - 12
        under = None
        while y <= TOP_SCAN_Y + 8:
            if is_dark(orig[x, y]):
                while y + 1 <= TOP_SCAN_Y + 8 and is_dark(orig[x, y + 1]):
                    y += 1
                under = y
                break
            y += 1
        cap = ARC_CAP.get(x)
        if cap is not None:
            under = cap if under is None else min(under, cap)
        arc_under[x] = under

    # Build the erase mask.
    mask = set()
    for y in range(TOP_SCAN_Y, BOTTOM_Y + 1):
        if y <= 320:
            # Rows where the scallop line still crosses the branch: erase only
            # the brown / outline pixels below the line, inside the branch.
            for x in range(TOP_X0, TOP_X1 + 1):
                under = arc_under.get(x)
                # Start at the last row of the scallop line itself: there its
                # anti-aliased edge was blended with the old brown branch.
                if under is None or y < under:
                    continue
                # Erase every pixel under the scallop line (brown, outline and
                # the anti-aliased seam the outline left on the canopy green).
                if y <= curve_y(x):
                    mask.add((x, y))
        else:
            xl, xr = branch_span(y)
            # Near the fork the outlines curve away from the branch; keep the
            # erase between the two wedge bottoms.
            xl = max(xl - 3, int(CURVE_P0[0]))
            xr = min(xr + 3, int(CURVE_P2[0]))
            for x in range(xl, xr + 1):
                if y <= curve_y(x):
                    mask.add((x, y))

    # Paint the mask with the canopy green by diffusion (harmonic fill): every
    # erased pixel takes the mean of its four neighbours, sweep after sweep.
    # The fixed boundary values are the clean canopy-green pixels just outside
    # the mask; dark outline or brown neighbours are ignored, so no dark or
    # brown bleeds into the canopy and there is no seam or flat patch.
    def clean_green(c):
        return is_green(c) and (c[1] - max(c[0], c[2])) >= 50

    fixed = {}
    for (x, y) in mask:
        for nb in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if nb in mask or nb in fixed:
                continue
            c = orig[nb[0], nb[1]]
            if clean_green(c):
                fixed[nb] = (float(c[0]), float(c[1]), float(c[2]))

    vals = {p: (float(FLAT_GREEN[0]), float(FLAT_GREEN[1]), float(FLAT_GREEN[2])) for p in mask}
    neighbours = {}
    for (x, y) in mask:
        lst = []
        for nb in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if nb in mask:
                lst.append(('v', nb))
            elif nb in fixed:
                lst.append(('f', nb))
        neighbours[(x, y)] = lst

    for _ in range(240):
        for p in sorted(mask, key=lambda q: (q[1], q[0])):
            lst = neighbours[p]
            if not lst:
                continue
            r = g = b = 0.0
            for kind, nb in lst:
                c = vals[nb] if kind == 'v' else fixed[nb]
                r += c[0]
                g += c[1]
                b += c[2]
            n = len(lst)
            vals[p] = (r / n, g / n, b / n)

    for (x, y), c in vals.items():
        px[x, y] = (round(c[0]), round(c[1]), round(c[2]), 255)

    # New dark outline along the trunk top curve, joining the two inner
    # outlines of the side branches. Drawn at 4x and scaled down for smooth
    # edges, then composited over the erased area.
    SS = 4
    line = Image.new("RGBA", (W * SS, H * SS), (0, 0, 0, 0))
    ld = ImageDraw.Draw(line)
    pts = []
    steps = 48
    for i in range(steps + 1):
        t = i / steps
        x = (1 - t) ** 2 * CURVE_P0[0] + 2 * (1 - t) * t * CURVE_P1[0] + t * t * CURVE_P2[0]
        y = (1 - t) ** 2 * CURVE_P0[1] + 2 * (1 - t) * t * CURVE_P1[1] + t * t * CURVE_P2[1]
        pts.append((x * SS, y * SS))
    # Outline colour sampled from the branch's own dark outline.
    oc = orig[270, 340]
    line_col = (oc[0], oc[1], oc[2], 255)
    w = round(OUTLINE_W * SS)
    ld.line(pts, fill=line_col, width=w, joint="curve")
    for p in (pts[0], pts[-1]):
        r = w / 2
        ld.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=line_col)
    line = line.resize((W, H), Image.LANCZOS)
    im.alpha_composite(line)

    # Palette PNG (255 colours + alpha): same look, much smaller file.
    im.quantize(colors=255, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).save(OUT, optimize=True)
    print("saved", OUT, im.size, "erased pixels:", len(mask))


if __name__ == "__main__":
    main()
