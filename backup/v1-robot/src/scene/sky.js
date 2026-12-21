import * as PIXI from '../../vendor/pixi/pixi.min.mjs';
import { loadTextureMap } from './textureLoader.js';

// Pre-treated once offline (soft blur, pink/lilac tint, reduced saturation and
// contrast, baked vignette), so it reads as a distant backdrop. Loading the
// finished asset means no blur or colour filters run per frame.
const BACKGROUND_URL = 'assets/scene/background-soft.png';
const BACKGROUND_FAR_URL = 'assets/scene/background-far.png';
const BACKGROUND_NEAR_URL = 'assets/scene/background-near.png';
const CLOUDS_URL = 'assets/scene/clouds.png?v=20';

// Slow, continuous horizontal drift, in CSS pixels per second. The whole zigzag
// chain lives in this one strip, so a single drift keeps its rhythm intact.
const CLOUD_DRIFT = 9;

// The cloud strip is drawn 22% larger on screen, so every cloud grows without
// changing the strip's order or its 1.875 natural proportions. The texture's
// gaps were pre-compensated by this same factor, so the on-screen gaps keep
// exactly the same tight spacing instead of opening up.
const CLOUD_ZOOM = 1.22;

// Small, uniform downward offset of the whole cloud layer, in cloud-texture
// pixels (so it scales with the clouds at every viewport). It lifts the top
// clouds off the screen edge without changing their size, spacing or zigzag.
const CLOUD_DROP = 16;

// The same painted backdrop repeated as three depth layers. Each layer has its
// own baked tone/blur and its own cover crop (far shows slightly less zoom, near
// a little more), so their hills sit at different apparent distances. Only the
// horizontal offset animates, very slowly and at a different rhythm per layer.
// The amplitudes stay inside the cover margin at any landscape aspect.
const BACKDROP_LAYERS = [
  { url: BACKGROUND_FAR_URL, zoom: 1.055, alpha: 1, amp: 7, period: 83, phase: 0.0 },
  { url: BACKGROUND_URL, zoom: 1.11, alpha: 0.8, amp: 12, period: 61, phase: 2.1 },
  { url: BACKGROUND_NEAR_URL, zoom: 1.17, alpha: 0.16, amp: 16, period: 47, phase: 4.2 },
];

// Emergency sky used only if every backdrop texture fails to load. It keeps the
// stage visible (soft pink -> lilac gradient) instead of showing a bare canvas.
function createFallbackSky() {
  const canvas = document.createElement('canvas');
  canvas.width = 8;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createLinearGradient(0, 0, 0, 256);
  gradient.addColorStop(0.0, '#ded1d7');
  gradient.addColorStop(0.5, '#e3cad6');
  gradient.addColorStop(1.0, '#b7a2c4');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 8, 256);
  const texture = PIXI.Texture.from(canvas);
  if (texture?.source) texture.source.scaleMode = 'linear';
  const sprite = new PIXI.Sprite(texture);
  sprite.anchor.set(0.5);
  return { sprite, texture };
}

// Immediate, synchronous sky: no textures, no awaits. The stage mounts this on
// the very first frame and swaps it for the painted backdrop when that arrives.
// It exposes the same resize/update surface as the full background.
export function createSkyPlaceholder() {
  const sky = createFallbackSky();
  const container = new PIXI.Container();
  container.addChild(sky.sprite);

  let viewWidth = 1;
  let viewHeight = 1;

  function paint() {
    const scale = Math.max(viewWidth / sky.texture.width, viewHeight / sky.texture.height);
    sky.sprite.scale.set(scale);
    sky.sprite.position.set(viewWidth / 2, viewHeight / 2);
  }

  function resize(width, height) {
    if (!width || !height) return;
    viewWidth = width;
    viewHeight = height;
    paint();
  }

  paint();

  return {
    container,
    resize,
    update() {},
    // Release the placeholder gradient's canvas texture once the painted
    // backdrop replaces it. Never called while the placeholder is on screen.
    destroy() {
      try {
        sky.sprite.destroy({ texture: true, textureSource: true });
      } catch {
        /* already destroyed */
      }
      try {
        container.destroy();
      } catch {
        /* already destroyed */
      }
    },
    layerCount: 0,
    placeholder: true,
  };
}

// Full-screen painted backdrop, drawn in screen space behind everything.
// Cover scaling keeps the artwork's aspect ratio at any landscape size: the
// image always fills the viewport and simply crops the excess edges.
//
// The drifting clouds are one sprite using one texture. That texture contains
// two identical halves, so advancing by exactly one half and wrapping is
// visually seamless: at the reset moment the same pixels are on screen. The
// strip itself is a single zigzag chain (heights alternating high/low with
// small gaps), so the drift preserves that pattern along the whole loop.
export async function createBackground() {
  const urls = [...new Set([
    ...BACKDROP_LAYERS.map((layer) => layer.url),
    CLOUDS_URL,
  ])];
  const textures = await loadTextureMap(urls);

  const container = new PIXI.Container();

  // Angular speed is constant per layer: derive it once here instead of
  // dividing by the period on every frame. Missing layers are skipped.
  const layers = BACKDROP_LAYERS.flatMap((config) => {
    const texture = textures.get(config.url);
    if (!texture) return [];
    const sprite = new PIXI.Sprite(texture);
    sprite.anchor.set(0.5);
    sprite.alpha = config.alpha;
    container.addChild(sprite);
    return [{
      sprite,
      // Cached transform point: the frame loop writes x/y directly and never
      // walks the sprite's property chain.
      px: sprite.position,
      texture,
      zoom: config.zoom,
      amp: config.amp,
      phase: config.phase,
      omega: (Math.PI * 2) / config.period,
    }];
  });

  const fallbackSky = layers.length === 0 ? createFallbackSky() : null;
  if (fallbackSky) container.addChild(fallbackSky.sprite);

  // One strip, one sprite, one drift: the whole zigzag chain lives in this
  // texture, so there is no second cloud layer to move or draw. The texture
  // holds two identical halves, so advancing by exactly one scaled half and
  // wrapping is visually seamless; the chain stays continuous through the wrap.
  const cloudTexture = textures.get(CLOUDS_URL);
  let cloud = null;
  if (cloudTexture) {
    const cloudSprite = new PIXI.Sprite(cloudTexture);
    cloudSprite.anchor.set(0, 0);
    container.addChild(cloudSprite);
    cloud = {
      sprite: cloudSprite,
      px: cloudSprite.position,
      halfWidth: Math.max(1, cloudTexture.width / 2),
      speed: CLOUD_DRIFT,
      offset: 0,
    };
  }

  let period = 1;
  let time = 0;
  let viewWidth = 1;
  let viewHeight = 1;
  let centerX = 0.5;

  function layout() {
    for (let i = 0; i < layers.length; i += 1) {
      const layer = layers[i];
      const sprite = layer.sprite;
      const scale = Math.max(viewWidth / layer.texture.width, viewHeight / layer.texture.height) * layer.zoom;
      sprite.scale.set(scale);
      layer.px.set(
        centerX + Math.sin(time * layer.omega + layer.phase) * layer.amp,
        viewHeight / 2,
      );
    }
    if (fallbackSky) {
      const scale = Math.max(viewWidth / fallbackSky.texture.width, viewHeight / fallbackSky.texture.height);
      fallbackSky.sprite.scale.set(scale);
      fallbackSky.sprite.position.set(centerX, viewHeight / 2);
    }
    if (cloud) {
      const scale = (viewWidth / cloud.halfWidth) * CLOUD_ZOOM;
      cloud.sprite.scale.set(scale);
      cloud.px.set(-cloud.offset, CLOUD_DROP * scale);
    }
  }

  function resize(width, height) {
    if (!width || !height) return;
    viewWidth = width;
    viewHeight = height;
    centerX = width / 2;
    // The strip is drawn at the viewport width times CLOUD_ZOOM, so one texture
    // half spans that on-screen period; every cloud keeps its proportions, the
    // zigzag stays intact and the wrap stays seamless at any landscape size.
    period = width * CLOUD_ZOOM;
    if (cloud) cloud.offset %= period;
    layout();
  }

  // Driven by the stage's single shared frame callback. Only screen-space
  // sprite positions change; scales, anchors, alpha and textures are static.
  function update(t, dt) {
    time = t;
    // Three backdrop sprites and one cloud strip: cached position objects and
    // one sine per backdrop, no allocations and no scale/anchor writes.
    for (let i = 0; i < layers.length; i += 1) {
      const layer = layers[i];
      layer.px.x = centerX + Math.sin(t * layer.omega + layer.phase) * layer.amp;
    }

    if (cloud) {
      cloud.offset += cloud.speed * dt;
      if (cloud.offset >= period) cloud.offset -= period;
      cloud.px.x = -cloud.offset;
    }
  }

  return { container, resize, update, layerCount: layers.length };
}