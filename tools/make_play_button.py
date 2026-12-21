"""Draws assets/ui/play-button.png (1280 x 300, transparent margin 22 px).

Flat painted plate in the Cobra Robot colours: dark outline, flat blue body,
flat darker band at the bottom (separated by a hard line) and the word PLAY
in the Luckiest Guy font (yellow fill, dark outline, hard shadow). No
gradient, no gloss, no blur.

Usage:
    python tools/make_play_button.py [path/to/LuckiestGuy-Regular.ttf]

The font defaults to /tmp/fonts/LuckiestGuy-Regular.ttf. Download it from
https://raw.githubusercontent.com/google/fonts/main/apache/luckiestguy/LuckiestGuy-Regular.ttf
"""

import sys
from PIL import Image, ImageChops, ImageDraw, ImageFont

FONT_PATH = sys.argv[1] if len(sys.argv) > 1 else "/tmp/fonts/LuckiestGuy-Regular.ttf"
OUT_PATH = "assets/ui/play-button.png"

# Final image size and supersampling factor (edges are drawn big, then scaled).
W, H = 1280, 300
SS = 4

# Colours from the cobra atlas.
OUTLINE = (27, 29, 38, 255)      # #1b1d26
BODY = (88, 152, 226, 255)       # #5898e2
BAND = (34, 94, 162, 255)        # #225ea2
YELLOW = (255, 208, 58, 255)     # #ffd03a
SHADOW = (27, 29, 38, 115)       # soft hard-edged drop shadow on the body

# Outer rounded rectangle and its outline thickness.
X0, X1, Y0, Y1 = 22, 1258, 22, 278
RADIUS = 92
OUTLINE_W = 7

# Bottom band and the hard line that separates it from the body.
BAND_H = 22
LINE_H = 3

# PLAY lettering.
TEXT = "PLAY"
FONT_SIZE = 176
TEXT_OUTLINE = 9
TEXT_SHADOW = 9
TEXT_CENTER = (640, 143)


def s(v):
    return round(v * SS)


def main():
    img = Image.new("RGBA", (W * SS, H * SS), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Outer outline shape.
    draw.rounded_rectangle([s(X0), s(Y0), s(X1), s(Y1)], radius=s(RADIUS), fill=OUTLINE)

    # Inner body shape.
    ix0, ix1 = X0 + OUTLINE_W, X1 - OUTLINE_W
    iy0, iy1 = Y0 + OUTLINE_W, Y1 - OUTLINE_W
    ir = RADIUS - OUTLINE_W
    draw.rounded_rectangle([s(ix0), s(iy0), s(ix1), s(iy1)], radius=s(ir), fill=BODY)

    # Bottom band + hard line, clipped to the inner rounded rectangle.
    band = Image.new("RGBA", img.size, (0, 0, 0, 0))
    bd = ImageDraw.Draw(band)
    y_band = iy1 - BAND_H
    bd.rectangle([s(ix0), s(y_band - LINE_H), s(ix1), s(iy1)], fill=OUTLINE)
    bd.rectangle([s(ix0), s(y_band), s(ix1), s(iy1)], fill=BAND)
    mask = Image.new("L", img.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([s(ix0), s(iy0), s(ix1), s(iy1)], radius=s(ir), fill=255)
    band.putalpha(ImageChops.multiply(band.getchannel("A"), mask))
    img.alpha_composite(band)

    # PLAY lettering: centre the yellow ink box on TEXT_CENTER.
    font = ImageFont.truetype(FONT_PATH, FONT_SIZE * SS)
    bb = draw.textbbox((0, 0), TEXT, font=font)
    tx = s(TEXT_CENTER[0]) - (bb[0] + bb[2]) / 2
    ty = s(TEXT_CENTER[1]) - (bb[1] + bb[3]) / 2
    sw = s(TEXT_OUTLINE)
    off = s(TEXT_SHADOW)
    draw.text((tx + off, ty + off), TEXT, font=font, fill=SHADOW, stroke_width=sw, stroke_fill=SHADOW)
    draw.text((tx, ty), TEXT, font=font, fill=YELLOW, stroke_width=sw, stroke_fill=OUTLINE)

    out = img.resize((W, H), Image.LANCZOS)
    # Palette PNG (255 colours + alpha): same look, much smaller file.
    out.quantize(colors=255, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).save(OUT_PATH, optimize=True)
    print("saved", OUT_PATH, out.size)


if __name__ == "__main__":
    main()
