import * as PIXI from '../../vendor/pixi/pixi.min.mjs';
import { COLORS, SCENERY, TEXTURES } from '../config.js';
import { createTreeMotion } from './treeMotion.js';
import { createBushMotion } from './bushMotion.js';
import { loadTextureMap } from './textureLoader.js';
import { surfaceY } from './island.js';

const DEPTH_ORDER = { back: 0, mid: 1, front: 2 };

// Per-depth look: further props are slightly muted.
const DEPTH_STYLE = {
  back: { alpha: 0.94 },
  mid: { alpha: 1 },
  front: { alpha: 1 },
};

const DEG = Math.PI / 180;

// Bushes only tilt a little: with a wide base, a big angle lifts one corner of
// the bottom edge out of the soil even when the pivot is correct.
const MAX_BUSH_TILT_DEG = 2.5;

// How far the bush's lowest edge must sit below the local grass line after
// planting. A couple of pixels keeps it tucked under the island's contour
// without pushing the whole silhouette into the soil.
const BASE_CLEARANCE = 2.5;

// widest / tallest pose reachable by bushMotion, used to stay planted even at
// the animation's extremes.
const BUSH_ANIM_WIDTH = 1.3;
const BUSH_ANIM_HEIGHT = 1.18;

// Every prop texture is 600 x 600. Using that size at build time lets the whole
// layout (including the ground planting) exist before any texture arrives; the
// real sprite is swapped into the same anchor point later with no reflow.
const TEXTURE_SIZE = 600;

function clampTilt(degrees) {
  return Math.min(MAX_BUSH_TILT_DEG, Math.max(-MAX_BUSH_TILT_DEG, degrees ?? 0));
}

// Rotate the lower silhouette around the base anchor and push the whole bush
// down until every point of that edge is at least BASE_CLEARANCE below the turf
// line at the same screen x. Accounting for the sloped island and for the
// animation's widest/tallest pose means no corner can ever lift into the air.
function plantedBushY(prop, info, texture) {
  const scaleX = prop.scaleX ?? prop.scale ?? 1;
  const scaleY = prop.scaleY ?? prop.scale ?? 1;
  const rotation = clampTilt(prop.rotation) * DEG;
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  const mirror = prop.flip ? -1 : 1;
  const anchorX = info.anchor[0] * texture.width;
  const anchorY = info.anchor[1] * texture.height;

  let plantedY = prop.baseY;
  for (let i = 0; i < info.baseProfile.length; i += 1) {
    const [xFrac, yFrac] = info.baseProfile[i];
    const dx = (xFrac * texture.width - anchorX) * scaleX * BUSH_ANIM_WIDTH * mirror;
    const dy = (yFrac * texture.height - anchorY) * scaleY * BUSH_ANIM_HEIGHT;
    const worldX = prop.x + dx * cos - dy * sin;
    const worldYOffset = dx * sin + dy * cos;
    const requiredY = surfaceY(worldX) + BASE_CLEARANCE - worldYOffset;
    if (requiredY > plantedY) plantedY = requiredY;
  }
  return plantedY;
}

// Cheap vector stand-ins drawn in texture pixels around the anchor point, so
// every prop is visible at its final layout from the very first frame. They are
// replaced in place (same node, same transform) as soon as their texture lands.
function createPlaceholder(type) {
  const g = new PIXI.Graphics();
  if (type === 'bush') {
    g.ellipse(0, -150, 272, 152).fill({ color: 0x2c3a20, alpha: 0.55 });
    g.ellipse(0, -160, 254, 135).fill({ color: COLORS.turf, alpha: 0.95 });
    g.ellipse(-16, -178, 205, 100).fill({ color: COLORS.turfLight, alpha: 0.5 });
  } else if (type === 'tree') {
    g.roundRect(-16, -176, 32, 176, 6).fill({ color: COLORS.dirtDark, alpha: 0.9 });
    g.ellipse(0, -340, 280, 215).fill({ color: 0x2c3a20, alpha: 0.55 });
    g.ellipse(0, -348, 258, 192).fill({ color: COLORS.turf, alpha: 0.95 });
    g.ellipse(-26, -382, 190, 128).fill({ color: COLORS.turfLight, alpha: 0.42 });
  } else {
    g.ellipse(0, -92, 292, 100).fill({ color: 0x2c3a20, alpha: 0.5 });
    g.ellipse(0, -100, 272, 83).fill({ color: COLORS.rock, alpha: 0.95 });
    g.ellipse(-34, -118, 150, 46).fill({ color: COLORS.rockLight, alpha: 0.55 });
  }
  return g;
}

// Builds the entire prop layout synchronously. Returns the scenery container,
// its shared animation update and a progressive texture applier. Nothing here
// awaits: the caller can mount and paint immediately.
export function createSceneryPlaceholders() {
  const container = new PIXI.Container();
  const nodes = [];

  const props = SCENERY.map((item, index) => {
    // `texture` selects a variant texture (e.g. treeMid) while `type` keeps
    // the prop behaviour (motion, placeholder, depth).
    const info = TEXTURES[item.texture ?? item.type];
    return {
      ...item,
      index,
      info,
      baseY: item.y,
    };
  }).sort((a, b) => DEPTH_ORDER[a.depth] - DEPTH_ORDER[b.depth] || a.baseY - b.baseY);

  // Url -> nodes that will receive it. Swapping then touches only the props
  // for the texture that just arrived instead of rescanning the whole layout.
  const nodesByUrl = new Map();

  for (const prop of props) {
    const info = prop.info;
    const isBush = prop.type === 'bush';
    const y = isBush && info?.baseProfile
      ? plantedBushY(prop, info, { width: TEXTURE_SIZE, height: TEXTURE_SIZE })
      : prop.baseY;

    const node = new PIXI.Container();
    node.position.set(prop.x, y);
    const scaleX = prop.scaleX ?? prop.scale ?? 1;
    const scaleY = prop.scaleY ?? prop.scale ?? 1;
    node.scale.set(prop.flip ? -scaleX : scaleX, scaleY);
    node.rotation = (isBush ? clampTilt(prop.rotation) : prop.rotation ?? 0) * DEG;
    node.alpha = DEPTH_STYLE[prop.depth].alpha;

    const placeholder = createPlaceholder(prop.type);
    node.addChild(placeholder);
    container.addChild(node);

    const entry = { node, placeholder, info, applied: false, isBush, type: prop.type };
    nodes.push(entry);
    if (info?.url) {
      const list = nodesByUrl.get(info.url);
      if (list) list.push(entry);
      else nodesByUrl.set(info.url, [entry]);
    }
  }

  // Trees breathe and sway; bushes get a softer, much cheaper swell/settle.
  // Boulders stay static. The motion targets the prop node, so swapping the
  // placeholder for the real sprite can never disturb the layout or animation.
  const trees = nodes.filter((n) => n.type === 'tree').map((n) => n.node);
  const bushes = nodes.filter((n) => n.type === 'bush').map((n) => n.node);
  const updateTrees = createTreeMotion(trees);
  const updateBushes = createBushMotion(bushes);

  // Replace the placeholder of every matching prop in place. Called as each
  // texture settles; safe to call again later for a retry.
  function applyTexture(url, texture) {
    if (!texture) return;
    const list = nodesByUrl.get(url);
    if (!list) return;
    for (let i = 0; i < list.length; i += 1) {
      const entry = list[i];
      if (entry.applied) continue;
      const sprite = new PIXI.Sprite(texture);
      sprite.anchor.set(entry.info.anchor[0], entry.info.anchor[1]);
      entry.node.addChild(sprite);
      const placeholder = entry.placeholder;
      entry.placeholder = null;
      if (placeholder) {
        entry.node.removeChild(placeholder);
        // The vector stand-in never returns; release its geometry instead of
        // keeping every prop's placeholder alive for the whole session.
        placeholder.destroy();
      }
      entry.applied = true;
    }
  }

  // Load every prop texture on its own. Resolves to the list of urls that never
  // arrived; it never rejects and never removes a prop from the scene.
  const urls = [...new Set(Object.values(TEXTURES).map((t) => t.url))];

  async function load() {
    const textures = await loadTextureMap(urls, (url, texture) => {
      if (texture) applyTexture(url, texture);
    });
    return urls.filter((url) => !textures.has(url));
  }

  return {
    container,
    update(t) {
      if (updateTrees) updateTrees(t);
      if (updateBushes) updateBushes(t);
    },
    applyTexture,
    load,
  };
}