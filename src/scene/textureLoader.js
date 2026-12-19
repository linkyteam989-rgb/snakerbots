import * as PIXI from '../../vendor/pixi/pixi.min.mjs';

// Asset loading must never block the whole stage. Every texture is loaded on
// its own, with a timeout and one retry, and a failure only removes the sprites
// that need that texture instead of rejecting the scene boot.

const ATTEMPTS = 2;
const ATTEMPT_TIMEOUT_MS = 7000;

// Session cache of successfully loaded textures. PIXI.Assets already caches by
// url, but keeping our own reference guarantees a retry (after one asset in the
// batch failed) never re-fetches or re-tunes a texture that is already on
// screen, and that every prop sprite shares the very same GPU texture.
const loaded = new Map();

function withTimeout(promise, ms, url) {
  let timer = 0;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`texture timeout (${ms}ms): ${url}`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// Every source is sampled with smooth linear filtering plus mipmaps. The PNGs
// are authored at 600-4096 px but are drawn much smaller on a phone (the rock
// lands around 190 physical px, the cloud sheet around 2500), so without
// mipmaps their thin painted edges alias and shimmer while the scene animates.
// Set on the source right after loading, i.e. before its first GPU upload.
function enhanceTexture(texture) {
  const source = texture?.source;
  if (!source) return texture;
  source.scaleMode = 'linear';
  source.autoGenerateMipmaps = true;
  return texture;
}

async function loadOne(url) {
  const cached = loaded.get(url);
  if (cached) return cached;

  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    try {
      const texture = await withTimeout(PIXI.Assets.load(url), ATTEMPT_TIMEOUT_MS, url);
      if (!texture) throw new Error('empty texture');
      const enhanced = enhanceTexture(texture);
      loaded.set(url, enhanced);
      return enhanced;
    } catch (error) {
      // Drop the failed cache entry so the retry really re-requests the file.
      // Fire and forget: awaiting unload could stall boot on a wedged request.
      try {
        PIXI.Assets.unload(url).catch(() => {});
      } catch {
        /* nothing loaded to unload */
      }
      if (attempt === ATTEMPTS) {
        console.warn('[Snakerbots] texture unavailable, skipping:', url, error);
        return null;
      }
    }
  }
  return null;
}

// Loads a list of urls in parallel and resolves to a Map url -> Texture.
// Never rejects: missing entries are simply absent from the map. `onTexture`
// fires as each file settles, so the caller can replace a placeholder in place
// as soon as its texture arrives instead of waiting for the slowest one.
export async function loadTextureMap(urls, onTexture) {
  const unique = [...new Set(urls.filter(Boolean))];
  const map = new Map();
  await Promise.all(
    unique.map(async (url) => {
      const texture = await loadOne(url);
      if (texture) map.set(url, texture);
      try {
        onTexture?.(url, texture);
      } catch (error) {
        // A consumer failing to swap one sprite must not stop the others.
        console.error('[Snakerbots] texture callback failed', url, error);
      }
    }),
  );
  return map;
}