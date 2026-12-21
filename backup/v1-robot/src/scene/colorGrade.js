import * as PIXI from '../../vendor/pixi/pixi.min.mjs';

// Full-scene colour grade: a soft pink -> lilac -> violet gradient laid over
// the whole screen in multiply mode at low alpha. Multiply keeps every light
// and shadow readable, so it unifies the palette without washing the art out
// or looking like a flat veil. It is static: no per-frame cost.

const STOPS = [
  [0.0, '#ffd8e2'],
  [0.45, '#e7d1f2'],
  [1.0, '#c1a9e0'],
];

const GRADIENT_ALPHA = 0.38;

function createGradientTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 8;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createLinearGradient(0, 0, 0, 256);
  for (const [stop, color] of STOPS) gradient.addColorStop(stop, color);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 8, 256);
  const texture = PIXI.Texture.from(canvas);
  if (texture?.source) texture.source.scaleMode = 'linear';
  return texture;
}

export function createColorGrade() {
  const sprite = new PIXI.Sprite(createGradientTexture());
  sprite.blendMode = 'multiply';
  sprite.alpha = GRADIENT_ALPHA;

  const container = new PIXI.Container();
  container.addChild(sprite);

  return {
    container,
    resize(width, height) {
      if (!width || !height) return;
      sprite.width = Math.max(1, width);
      sprite.height = Math.max(1, height);
    },
  };
}