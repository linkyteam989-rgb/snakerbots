// Linky, builder 01 — drawn entirely in code as flat vector shapes.
//
// Anatomical structure follows the user's corrected sketch
// (.yundou/inputs/88ff50145e98-1.jpg), Rayman-style with detached parts:
//   TOP     big oval cat head, two pointed ears, dark scarf across the LOWER
//           part of the head with its tail leaving on the LEFT.
//   MIDDLE  compact rounded-rectangle torso, diagonal orange harness and a
//           large circular buckle at its centre.
//   SIDES   two floating mitten hands, thumbs facing INWARD.
//   BOTTOM  two floating mitten-shaped shoes side by side.
// Cat design from the visual guide: grey fur, yellow inner ears, beige visible
// muzzle, blue elongated eyes/visor, dark scarf, orange harness, dark gloves
// and shoes.
//
// Art rules: thin dark outlines, flat fills only — no gradients, no filters,
// no shadows. Both pieces are plain SVG strings cached in this module, so the
// menu inserts them once (no per-frame drawing) and the browser rasterises the
// vector art at display resolution (never pixelated).
//
// Colour references: assets/characters/linky/linky-concept.png and
// assets/characters/linky/linky-face.png.

export const LINKY = {
  fur: '#90959a',
  ear: '#f0c04a',
  skin: '#f2d9b3',
  scarf: '#2b2f37',
  eye: '#7ec9f0',
  eyeDeep: '#2f6f9f',
  suit: '#4a4f58',
  harness: '#ef8a2c',
  buckle: '#b95f18',
  glove: '#5b3d46',
  shoe: '#4c343d',
  strap: '#2f1f26',
  ink: '#141619',
};

// Reusable mitten silhouette (local box ~x 4..48, y -3..51). The lobe on the
// right side is the thumb; mirroring the group turns both hands' thumbs inward
// toward the torso, and turns the shoes' ankle notches inward as in the sketch.
const MITTEN =
  'M 8 10 C 12 0 24 -4 32 1 C 37 4 39 10 38 16 C 44 14 49 20 48 27 ' +
  'C 47 33 41 37 35 35 C 35 44 29 51 21 51 C 11 51 4 43 4 33 L 4 22 ' +
  'C 4 17 5 13 8 10 Z';

// Full-body figure, sketch proportions: big head, compact torso, small hands
// and feet with clear floating gaps. View box 260 x 360.
const FIGURE_SVG = `
  <svg class="character-svg character-svg--linky" viewBox="0 0 260 360" role="img"
       aria-label="Linky, gato gris con visera azul, pañuelo oscuro y arnés naranja">
    <g fill="none" stroke="${LINKY.ink}" stroke-width="2.2"
       stroke-linecap="round" stroke-linejoin="round">
      <!-- pointed ears behind the head, yellow interiors -->
      <path d="M84 76 L58 12 L116 48 Z" fill="${LINKY.fur}" />
      <path d="M176 76 L202 12 L144 48 Z" fill="${LINKY.fur}" />
      <path d="M88 64 L71 28 L106 51 Z" fill="${LINKY.ear}" stroke-width="1.8" />
      <path d="M172 64 L189 28 L154 51 Z" fill="${LINKY.ear}" stroke-width="1.8" />

      <!-- big oval head with a soft centre dip between the ears -->
      <path d="M64 96 C64 76 78 62 98 56 C108 53 120 54 130 60
               C140 54 152 53 162 56 C182 62 196 76 196 96 L196 128
               C196 152 172 166 130 166 C88 166 64 152 64 128 Z"
            fill="${LINKY.fur}" />

      <!-- visible-skin muzzle patch on the face, above the scarf -->
      <path d="M113 108 C123 101 151 101 159 108 C165 114 164 124 157 128
               C147 133 126 132 117 127 C111 122 109 113 113 108 Z"
            fill="${LINKY.skin}" />

      <!-- dark scarf crossing the LOWER part of the head -->
      <path d="M58 130 C94 128 166 132 202 138 L200 154 C166 150 94 146 60 148 Z"
            fill="${LINKY.scarf}" />

      <!-- elongated blue eyes/visor above the scarf -->
      <rect x="102" y="78" width="18" height="30" rx="9" fill="${LINKY.eye}" />
      <rect x="140" y="78" width="18" height="30" rx="9" fill="${LINKY.eye}" />
      <rect x="110" y="86" width="4.5" height="15" rx="2.25" fill="${LINKY.eyeDeep}" stroke="none" />
      <rect x="148" y="86" width="4.5" height="15" rx="2.25" fill="${LINKY.eyeDeep}" stroke="none" />

      <!-- scarf knot and its two tails leaving on the LEFT -->
      <path d="M67 130 C52 121 34 121 22 130 C34 136 48 137 60 135
               C55 140 51 146 48 152 C58 146 65 140 70 136 Z"
            fill="${LINKY.scarf}" />
      <path d="M68 141 C55 146 45 155 40 167 L50 163
               C52 168 55 172 59 175 C61 163 65 152 72 146 Z"
            fill="${LINKY.scarf}" />
      <circle cx="69" cy="138" r="9" fill="${LINKY.scarf}" />

      <!-- compact rounded-rectangle floating torso -->
      <rect x="82" y="190" width="96" height="86" rx="24" fill="${LINKY.suit}" />

      <!-- diagonal harness: dark underlay + orange band -->
      <path d="M92 200 L168 266" stroke="${LINKY.ink}" stroke-width="15" />
      <path d="M92 200 L168 266" stroke="${LINKY.harness}" stroke-width="11" />
      <!-- large circular buckle centred on the torso -->
      <circle cx="130" cy="233" r="20" fill="${LINKY.harness}" />
      <circle cx="130" cy="233" r="10" fill="${LINKY.suit}" />
      <circle cx="130" cy="233" r="4" fill="${LINKY.buckle}" stroke="none" />

      <!-- floating mitten hands at the sides, thumbs facing inward -->
      <g transform="translate(22 206)">
        <path d="${MITTEN}" fill="${LINKY.glove}" />
        <path d="M38 17 C33 22 33 29 35 34" stroke-width="1.8" />
      </g>
      <g transform="translate(238 206) scale(-1 1)">
        <path d="${MITTEN}" fill="${LINKY.glove}" />
        <path d="M38 17 C33 22 33 29 35 34" stroke-width="1.8" />
      </g>

      <!-- two floating shoes side by side, same mitten silhouette -->
      <g transform="translate(70 292) scale(1.08)">
        <path d="${MITTEN}" fill="${LINKY.shoe}" />
        <path d="M9 34 C20 38 32 36 39 31" stroke="${LINKY.strap}" stroke-width="4" />
      </g>
      <g transform="translate(190 292) scale(-1.08 1)">
        <path d="${MITTEN}" fill="${LINKY.shoe}" />
        <path d="M9 34 C20 38 32 36 39 31" stroke="${LINKY.strap}" stroke-width="4" />
      </g>
    </g>
  </svg>`;

// Compact head-only portrait for the roster row: same lower scarf, pointed
// ears, yellow interiors and blue eyes, simplified for ~28 px avatars.
const AVATAR_SVG = `
  <svg class="linky-avatar" viewBox="0 0 48 48" role="img" aria-label="Linky">
    <g fill="none" stroke="${LINKY.ink}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">
      <path d="M14 22 L9 5 L23 14 Z" fill="${LINKY.fur}" />
      <path d="M34 22 L39 5 L25 14 Z" fill="${LINKY.fur}" />
      <path d="M15 19 L12 9 L20 15 Z" fill="${LINKY.ear}" stroke-width="1.1" />
      <path d="M33 19 L36 9 L28 15 Z" fill="${LINKY.ear}" stroke-width="1.1" />
      <path d="M8 26 C8 18 13 13 19 12 C21 11.5 23 12 24 13
               C25 12 27 11.5 29 12 C35 13 40 18 40 26 L40 33
               C40 41 33 45 24 45 C15 45 8 41 8 33 Z" fill="${LINKY.fur}" />
      <path d="M6 32 C12 30 18 31 24 32 C30 31 36 30 42 32 L41 38
               C36 36 30 36 24 37 C18 36 12 36 7 38 Z" fill="${LINKY.scarf}" />
      <rect x="15" y="22" width="6" height="10" rx="3" fill="${LINKY.eye}" />
      <rect x="27" y="22" width="6" height="10" rx="3" fill="${LINKY.eye}" />
      <rect x="17" y="25" width="1.8" height="5" rx="0.9" fill="${LINKY.eyeDeep}" stroke="none" />
      <rect x="29.2" y="25" width="1.8" height="5" rx="0.9" fill="${LINKY.eyeDeep}" stroke="none" />
      <path d="M7 32 C4 30 2 30 0 31 C3 33 5 34 8 34 Z" fill="${LINKY.scarf}" />
    </g>
  </svg>`;

export function linkyFigureSVG() {
  return FIGURE_SVG;
}

export function linkyAvatarSVG() {
  return AVATAR_SVG;
}