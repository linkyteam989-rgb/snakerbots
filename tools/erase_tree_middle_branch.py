"""Builds assets/scene/tree-mid.png from assets/scene/tree.png.

The tree texture has three branches at the canopy junction: left, middle
(vertical) and right. This script erases the middle branch like an eraser:
it paints the area with the canopy green that sits
right next to it and draws the new trunk-top outline.

Usage:
    python tools/erase_tree_middle_branch.py [path/to/python-with-pillow]
"""

from PIL import Image, ImageDraw
