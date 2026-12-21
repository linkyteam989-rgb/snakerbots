// Shared stage configuration. Every coordinate is expressed in the
// 1440 x 810 design space; StageScene scales that space to the viewport.

export const DESIGN = { width: 1440, height: 810 };

// Initial menu roster. Linky (builder 01) is the first finished character,
// drawn in code by src/ui/linkyArt.js; artKey 'linky' makes the selection
// screen swap its placeholder doll for that vector figure and its roster row
// for a matching mini portrait. The remaining builders are still flat
// silhouette placeholders. tint and silhouette are plain CSS colours consumed
// by the menu stylesheet; className / art / tone fill the info panel.
export const BUILDERS = [
  {
    id: 'linky',
    name: 'Linky',
    tint: '#90959a',
    silhouette: '#4a4f58',
    artKey: 'linky',
    ready: true,
    className: 'Gato acróbata',
    art: 'Vectorial',
    tone: 'Gris / naranja',
  },
  { id: 'builder-02', name: 'Builder 02', tint: '#5AA6B8', silhouette: '#163F48' },
  { id: 'builder-03', name: 'Builder 03', tint: '#DCEBE9', silhouette: '#4B6B66' },
  { id: 'builder-04', name: 'Builder 04', tint: '#C5E2E9', silhouette: '#35606B' },
  { id: 'builder-05', name: 'Builder 05', tint: '#B3D6DF', silhouette: '#2D5965' },
  { id: 'builder-06', name: 'Builder 06', tint: '#E6F2F0', silhouette: '#55706B' },
];

export const COLORS = {
  outline: 0x171a12,
  turf: 0x74b845,
  turfLight: 0x9adc66,
  turfDark: 0x4f8c33,
  turfDeep: 0x3b6a25,
  grassAccent: 0x5da838,
  dirt: 0x86512c,
  dirtLight: 0xa2683a,
  dirtDark: 0x6b3f22,
  dirtDeep: 0x53301a,
  shadow: 0x2b1f3a,
  rock: 0x8b8f8a,
  rockDark: 0x6c716b,
  rockLight: 0xa8aca6,
};

// Floating platform silhouette. The top edge is a smooth cartoon hill line;
// the underside (drawn in island.js) tapers into a rounded floating rock.
export const ISLAND = {
  left: 118,
  right: 1322,
  turfThickness: 34,
  surface: [
    [118, 585],
    [220, 555],
    [345, 548],
    [470, 557],
    [600, 545],
    [720, 553],
    [860, 543],
    [985, 551],
    [1105, 542],
    [1230, 561],
    [1322, 592],
  ],
};

// Scenery layout: final sprite values in design space. x/y is the sprite
// anchor. Trees and rocks are placed exactly; bushes are re-seated by
// scenery.js so their lower outline tucks just under the local turf.
// depth: back (smaller, further) / mid / front (largest, lowest).
// scaleX / scaleY give each prop its own silhouette proportions; rotation is in
// degrees around the anchor (a small lean); flip mirrors the texture. Trees and
// bushes keep these as their resting pose and the motion layers on top.
export const SCENERY = [
  // The far-left shrub sits on the flatter part of the left turf, mirrored so
  // its raised outer lobe points into the neighbouring rock instead of hanging
  // over the steep island edge.
  { type: 'bush', x: 234, y: 560, scaleX: 0.22, scaleY: 0.27, depth: 'back', flip: true, rotation: 2.5 },

  { type: 'rock', x: 328.3, y: 566.6, scale: 0.22, depth: 'mid', flip: false },
  { type: 'tree', x: 354, y: 556, scaleX: 0.655, scaleY: 0.56, depth: 'mid', flip: true, rotation: -2.8 },
  { type: 'bush', x: 530, y: 580.8, scaleX: 0.35, scaleY: 0.44, depth: 'mid', flip: true, rotation: 2.5 },
  { type: 'rock', x: 722.7, y: 564.5, scale: 0.194, depth: 'mid', flip: true },
  // Centre tree: uses the variant texture without the middle branch, so it
  // forks into two branches instead of three at the canopy junction.
  { type: 'tree', texture: 'treeMid', x: 841.7, y: 557.3, scaleX: 0.585, scaleY: 0.475, depth: 'mid', flip: false, rotation: 2 },
  { type: 'bush', x: 941.4, y: 573, scaleX: 0.39, scaleY: 0.36, depth: 'mid', flip: true, rotation: 2.5 },
  { type: 'tree', x: 1135.6, y: 558.8, scaleX: 0.53, scaleY: 0.6, depth: 'mid', flip: true, rotation: 1.5 },
  { type: 'bush', x: 1213.6, y: 577, scaleX: 0.18, scaleY: 0.24, depth: 'mid', flip: false, rotation: -2.5 },
];

// Texture metadata: anchor sits on the opaque content so props stand exactly
// on the turf line (the PNGs carry transparent padding). The tree anchor is
// centred on the trunk, not the canopy, so every trunk meets the ground.
// contact is the fraction of the texture width that actually touches the turf;
// ground level is measured across it, so wide props follow the slope.
// bounds are the opaque content edges (x fractions) inside the transparent PNG.
export const TEXTURES = {
  tree: {
    url: 'assets/scene/tree.png',
    anchor: [0.476, 0.997],
    contact: 0.16,
    bounds: [0.147, 0.855],
  },
  // Same tree with the middle branch erased (tools/erase_tree_middle_branch.py:
  // the branch and its junction are painted over with the canopy green). Only
  // the centre tree uses it.
  treeMid: {
    url: 'assets/scene/tree-mid.png',
    anchor: [0.476, 0.997],
    contact: 0.16,
    bounds: [0.147, 0.855],
  },
  rock: {
    url: 'assets/scene/rock.png',
    anchor: [0.502, 0.815],
    contact: 0.42,
    bounds: [0.007, 0.998],
  },
  bush: {
    url: 'assets/scene/bush.png',
    // The anchor is the centre of the bush's bottom edge (its base), not the
    // sprite centre, so tilt and squash pivot where the shrub meets the soil.
    anchor: [0.509, 0.753],
    contact: 0.46,
    bounds: [0.058, 0.963],
    // Lower silhouette of the texture, sampled once from its alpha channel as
    // [x, y] fractions. scenery.js uses it to sink each bush far enough that no
    // part of its bottom edge can float above the turf under any tilt/animation.
    baseProfile: [
      [0.0583, 0.5833],
      [0.1033, 0.6267],
      [0.1483, 0.6383],
      [0.1933, 0.645],
      [0.2383, 0.6633],
      [0.2833, 0.6867],
      [0.3283, 0.7067],
      [0.3733, 0.7167],
      [0.4183, 0.725],
      [0.4633, 0.7367],
      [0.5083, 0.7433],
      [0.5533, 0.75],
      [0.5983, 0.745],
      [0.6433, 0.7433],
      [0.6883, 0.74],
      [0.7333, 0.7417],
      [0.7783, 0.745],
      [0.8233, 0.745],
      [0.8683, 0.7417],
      [0.9133, 0.7483],
      [0.9583, 0.7367],
    ],
  },
};