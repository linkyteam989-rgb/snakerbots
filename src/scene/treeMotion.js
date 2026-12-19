// Subtle canopy "breathing" and sway for the trees.
//
// Each tree gets its own seed and its own pair of unrelated noise frequencies
// per channel, so rhythms never match and there is no obvious loop. The canopy
// swell is one-sided: a tree never shrinks below its resting size. Most of the
// life comes from a gentle sideways widening of the crown (a few percent at
// most) plus a couple of degrees of lean around the trunk base, while height
// barely changes. Per frame each tree costs four noise lookups and a transform
// write; no allocations, no textures, no trig.

import { mulberry32, noise } from './organicNoise.js';

const DEG = Math.PI / 180;

// `trees` are sprites already placed at their resting transform; that pose is
// captured as the base and the motion is layered on top of it.
//
// The returned function is called from the stage's single shared frame
// callback, so there is one delta computation for the whole scene and no
// per-system ticker callbacks.
export function createTreeMotion(trees) {
  if (!trees?.length) return null;

  const entries = trees.map((sprite, index) => {
    const rand = mulberry32(0x9e3779b9 ^ Math.imul(index + 1, 0x85ebca6b));
    const seed = (rand() * 4294967296) >>> 0;
    const phase = rand() * 100;
    return {
      sprite,
      scale: sprite.scale,
      baseScaleX: sprite.scale.x,
      baseScaleY: sprite.scale.y,
      baseRotation: sprite.rotation,
      // Phase/seed offsets are constant per tree; folding them in here keeps
      // the frame loop to two coordinate multiplies and four noise lookups.
      breathPhase1: phase,
      breathPhase2: phase * 1.7,
      swayPhase1: phase * 0.6,
      swayPhase2: phase * 1.3,
      seedBreath1: seed,
      seedBreath2: seed + 101,
      seedSway1: seed + 211,
      seedSway2: seed + 307,
      swellAmp: 0.035 + rand() * 0.015,
      heightAmp: 0.004 + rand() * 0.004,
      breathFreq: 0.16 + rand() * 0.08,
      breathFreq2: 0.38 + rand() * 0.16,
      swayAmp: (2.8 + rand() * 1.2) * DEG,
      swayFreq: 0.18 + rand() * 0.09,
      swayFreq2: 0.42 + rand() * 0.18,
    };
  });

  function update(t) {
    for (let i = 0; i < entries.length; i += 1) {
      const tree = entries[i];
      const breath =
        noise(t * tree.breathFreq + tree.breathPhase1, tree.seedBreath1) * 0.7 +
        noise(t * tree.breathFreq2 + tree.breathPhase2, tree.seedBreath2) * 0.3;
      const sway =
        noise(t * tree.swayFreq + tree.swayPhase1, tree.seedSway1) * 0.72 +
        noise(t * tree.swayFreq2 + tree.swayPhase2, tree.seedSway2) * 0.28;

      // One-sided swell: 0 at the resting minimum, growing towards the crown's
      // widest point. It can never go negative, so the tree never shrinks.
      const swell = Math.min(1, Math.max(0, (breath - 0.25) / 0.6));

      const scaleX = 1 + swell * tree.swellAmp;
      const scaleY = 1 + swell * tree.heightAmp;
      tree.scale.set(tree.baseScaleX * scaleX, tree.baseScaleY * scaleY);
      tree.sprite.rotation = tree.baseRotation + (sway * 2 - 1) * tree.swayAmp;
    }
  }

  // Apply the animated pose immediately, before the first paint, so the trees
  // are already alive on the initial frame and the shared ticker only advances.
  update(0);

  return update;
}