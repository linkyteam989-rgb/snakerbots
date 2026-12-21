import { mulberry32, noise } from './organicNoise.js';

// Soft, exaggerated "sponginess" for the bushes.
//
// Exactly one noise lookup per bush per frame drives everything, with a
// squash-and-stretch feel: as the crown swells sideways it also squashes
// vertically and settles down into the turf; as it narrows it stretches tall
// again. Amplitudes are large enough to read immediately, yet transitions stay
// smooth because the driving noise is smoothed. Each bush has its own seed,
// phase, frequency and amplitudes, so no two move together and there is no
// uniform loop. All constants are captured up front; no per-frame allocations.

export function createBushMotion(bushes) {
  if (!bushes?.length) return null;

  const entries = bushes.map((sprite, index) => {
    const rand = mulberry32(0xb5297a4d ^ Math.imul(index + 1, 0x85ebca6b));
    return {
      sprite,
      scale: sprite.scale,
      pos: sprite.position,
      baseScaleX: sprite.scale.x,
      baseScaleY: sprite.scale.y,
      baseY: sprite.position.y,
      seed: (rand() * 4294967296) >>> 0,
      phase: rand() * 100,
      freq: 0.16 + rand() * 0.12,
      swellAmp: 0.2 + rand() * 0.1,
      stretchAmp: 0.12 + rand() * 0.06,
      sink: 4 + rand() * 4,
    };
  });

  function update(t) {
    for (let i = 0; i < entries.length; i += 1) {
      const bush = entries[i];
      const v = noise(t * bush.freq + bush.phase, bush.seed);
      // As v rises the bush widens, squashes and sinks; as it falls the bush
      // narrows and stretches upward again.
      const wide = 1 + v * bush.swellAmp;
      const tall = 1 + (0.5 - v) * 2 * bush.stretchAmp;
      bush.scale.set(bush.baseScaleX * wide, bush.baseScaleY * tall);
      bush.pos.y = bush.baseY + v * bush.sink;
    }
  }

  // Pose on the very first frame; the shared stage ticker only advances it.
  update(0);

  return update;
}