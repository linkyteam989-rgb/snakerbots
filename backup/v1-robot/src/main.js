// Menu scene: the first screen. DOM and CSS only.
//
// This file keeps the menu light on purpose: no WebGL context, no Pixi, no
// stage textures, no robot rig and no game clock are created or downloaded
// here. The menu uses only its own assets (the cobra idle atlas through CSS,
// the Kenney panel PNGs and the painted Play plate), and its sprite animation
// runs on the browser's compositor instead of the Pixi ticker.
//
// The game is a separate scene (src/game.js) that loads on demand when the
// player presses Play: the menu DOM is destroyed first, then the game module,
// its styles, the renderer and the playfield textures are requested. So the
// menu never pays for the game and the game never pays for the menu.

import { createMainMenu } from './ui/mainMenu.js';
import { applyHostInsets } from './hostInsets.js';

const sdk = window.Builda;

const bootLayer = document.getElementById('boot-fallback');
const bootMessage = document.getElementById('boot-message');
const bootRetry = document.getElementById('boot-retry');
const assetNotice = document.getElementById('asset-notice');
const assetRetry = document.getElementById('asset-notice-retry');

function setBootMessage(text) {
  if (bootMessage) bootMessage.textContent = text;
}

function showBootNotice(text) {
  if (!bootLayer) return;
  bootLayer.classList.remove('is-hidden');
  bootLayer.classList.remove('is-error');
  setBootMessage(text);
}

function showBootError(text) {
  if (!bootLayer) return;
  bootLayer.classList.remove('is-hidden');
  bootLayer.classList.add('is-error');
  setBootMessage(text);
  if (bootRetry) bootRetry.hidden = false;
}

function hideBootLayer() {
  bootLayer?.classList.add('is-hidden');
  bootLayer?.classList.remove('is-error');
  if (bootRetry) bootRetry.hidden = true;
}

// Non-blocking notice used after the stage is already painted: a failed asset
// leaves the rest of the scene visible and offers a retry instead of covering
// the game.
function showAssetNotice() {
  if (assetNotice) assetNotice.hidden = false;
}

function hideAssetNotice() {
  if (assetNotice) assetNotice.hidden = true;
}

function signalReady() {
  try {
    sdk?.runtime?.ready?.();
  } catch (error) {
    console.warn('[Snakerbots] SDK ready failed', error);
  }
}

let menu = null;
let gameHandle = null;
let gameStarting = false;

// Play handler: swap scenes. The menu DOM (with its CSS sprite and panel
// images) is removed first, then the game scene module and its resources are
// loaded. The boot layer stays up as a loading card until the stage's first
// painted frame.
async function startGameScene() {
  if (gameStarting || gameHandle) return;
  gameStarting = true;

  menu?.destroy();
  menu = null;
  showBootNotice('Cargando escenario…');

  const stallTimer = window.setTimeout(() => {
    showBootError('El escenario está tardando demasiado.');
  }, 25000);

  try {
    const { startGame } = await import('./game.js');
    gameHandle = await startGame({
      onFirstFrame: () => {
        window.clearTimeout(stallTimer);
        hideBootLayer();
      },
      onAssetsDone: (failures) => {
        if (failures.length) showAssetNotice();
        else hideAssetNotice();
      },
      onContextLost: () => showBootNotice('Reconectando gráficos…'),
      onContextRestored: () => hideBootLayer(),
    });
    gameStarting = false;
  } catch (error) {
    gameStarting = false;
    window.clearTimeout(stallTimer);
    console.error('[Snakerbots] game scene failed to start', error);
    showBootError('No se pudo iniciar el escenario.');
    signalReady();
  }
}

async function boot() {
  applyHostInsets(sdk);

  bootRetry?.addEventListener('click', () => window.location.reload());

  window.addEventListener('error', (event) => {
    console.error('[Snakerbots] runtime error', event.error || event.message);
  });
  window.addEventListener('unhandledrejection', (event) => {
    console.error('[Snakerbots] unhandled rejection', event.reason);
  });
  window.addEventListener('resize', () => applyHostInsets(sdk));

  assetRetry?.addEventListener('click', () => {
    hideAssetNotice();
    gameHandle?.retryAssets().catch(() => showAssetNotice());
  });

  // ---- menu scene: synchronous, no assets to await ------------------------
  menu = createMainMenu({ onPlay: startGameScene });
  window.__buildaStageReady = true;
  hideBootLayer();
  signalReady();
}

boot().catch((error) => {
  console.error('[Snakerbots] menu failed to start', error);
  showBootError('No se pudo iniciar el menú.');
  signalReady();
});
