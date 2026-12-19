import * as PIXI from '../vendor/pixi/pixi.min.mjs';
import { StageScene } from './scene/StageScene.js';
import { createMoveControls } from './ui/moveControls.js';
import { createAttackButton } from './ui/attackButton.js';
import { createJumpButton } from './ui/jumpButton.js';
import { createFpsMeter } from './ui/fpsMeter.js';

const sdk = window.Builda;

// Matches the soft backdrop sky: the canvas is cleared with this colour before
// the stage is painted, so an early frame reads as sky instead of black.
const CLEAR_COLOR = '#d6cbd2';

const bootLayer = document.getElementById('boot-fallback');
const bootMessage = document.getElementById('boot-message');
const bootRetry = document.getElementById('boot-retry');
const assetNotice = document.getElementById('asset-notice');
const assetRetry = document.getElementById('asset-notice-retry');

let painted = false;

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

// Non-blocking notice used after the stage is already painted: a failed asset
// leaves the rest of the scene visible and offers a retry instead of covering
// the game.
function showAssetNotice() {
  if (assetNotice) assetNotice.hidden = false;
}

function hideAssetNotice() {
  if (assetNotice) assetNotice.hidden = true;
}

// Hide the fallback only once the stage has actually been painted. Forced
// hides are used by the context-restore path after the first paint.
function hideBootLayer(force = false) {
  if (painted && !force) return;
  painted = true;
  window.__buildaStageReady = true;
  bootLayer?.classList.add('is-hidden');
  bootLayer?.classList.remove('is-error');
  if (bootRetry) bootRetry.hidden = true;
}

// Pixel-ratio ceiling. The stage is pure fill rate: three full-screen parallax
// layers, two cloud strips and the multiply grade are composited every frame,
// so going from 2x to 3x on a phone triples the shaded pixels with no visible
// gain at this art scale. 2x keeps the 1.8 px island contour and the painted
// textures sharp while staying comfortably inside a mobile GPU's budget.
const MAX_PIXEL_RATIO = 2;
// Safety valve for very large desktop windows: keeps the buffer from growing
// without bound. Phones never reach this with the 2x ceiling above.
const MAX_BUFFER_PIXELS = 5_000_000;

function renderResolution(width, height) {
  const native = Math.min(MAX_PIXEL_RATIO, Math.max(1, window.devicePixelRatio || 1));
  const budget = Math.sqrt(MAX_BUFFER_PIXELS / Math.max(1, width * height));
  return Math.max(1, Math.min(native, budget));
}

// The host may mount the game into a container that only receives its real
// size after load, so prefer its box over window.innerWidth. Never return 0.
function viewportSize() {
  const host = document.getElementById('app');
  let width = host?.clientWidth || 0;
  let height = host?.clientHeight || 0;
  if (!width) width = Math.round(window.visualViewport?.width || 0);
  if (!height) height = Math.round(window.visualViewport?.height || 0);
  if (!width) width = window.innerWidth || document.documentElement.clientWidth || 1;
  if (!height) height = window.innerHeight || document.documentElement.clientHeight || 1;
  return { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) };
}

// Sync host safe area / top-right capsule dimensions into CSS variables. The
// SDK is optional here: it must never be able to stop the stage from painting.
function applyHostInsets() {
  try {
    const root = document.documentElement.style;
    const safe = sdk?.runtime?.safeArea?.();
    if (safe) {
      if (safe.top != null) root.setProperty('--safe-top', `${safe.top}px`);
      if (safe.right != null) root.setProperty('--safe-right', `${safe.right}px`);
      if (safe.bottom != null) root.setProperty('--safe-bottom', `${safe.bottom}px`);
      if (safe.left != null) root.setProperty('--safe-left', `${safe.left}px`);
    }
    const cap = sdk?.runtime?.capsuleMenuRect?.();
    if (cap) {
      if (cap.top != null) root.setProperty('--capsule-top', `${cap.top}px`);
      if (cap.right != null) root.setProperty('--capsule-right', `${cap.right}px`);
      if (cap.width != null) root.setProperty('--capsule-width', `${cap.width}px`);
      if (cap.height != null) root.setProperty('--capsule-height', `${cap.height}px`);
    }
  } catch (error) {
    console.warn('[Snakerbots] host insets unavailable', error);
  }
}

function signalReady() {
  try {
    sdk?.runtime?.ready?.();
  } catch (error) {
    console.warn('[Snakerbots] SDK ready failed', error);
  }
}

async function boot() {
  applyHostInsets();

  bootRetry?.addEventListener('click', () => window.location.reload());

  // Anything that fails this early is surfaced on top of the fallback sky,
  // never as a blank frame.
  window.addEventListener('error', (event) => {
    if (!painted) showBootError('No se pudo cargar el escenario.');
    console.error('[Snakerbots] runtime error', event.error || event.message);
  });
  window.addEventListener('unhandledrejection', (event) => {
    if (!painted) showBootError('No se pudo cargar el escenario.');
    console.error('[Snakerbots] unhandled rejection', event.reason);
  });

  // If even the renderer cannot start, offer a retry instead of a silent
  // loading screen. The stage itself is built synchronously right after this.
  const stallTimer = window.setTimeout(() => {
    if (!painted) showBootError('El escenario está tardando demasiado.');
  }, 25000);

  const initialSize = viewportSize();
  let app;
  try {
    app = new PIXI.Application();
    await app.init({
      width: initialSize.width,
      height: initialSize.height,
      antialias: false,
      autoDensity: false,
      // The ticker is owned here and started right after the first painted
      // frame; the stage is now the only screen, so it runs continuously.
      autoStart: false,
      resolution: renderResolution(initialSize.width, initialSize.height),
      preference: 'webgl',
      powerPreference: 'high-performance',
      background: CLEAR_COLOR,
    });
  } catch (error) {
    console.error('[Snakerbots] renderer failed to initialise', error);
    showBootError('Este dispositivo no pudo iniciar los gráficos.');
    signalReady();
    return;
  }

  // The canvas fills the viewport through CSS. This lets the canvas stretch
  // while a resize is being coalesced instead of showing a gap, and it avoids
  // reallocating the drawing buffer on every resize event.
  app.canvas.style.display = 'block';
  app.canvas.style.width = '100%';
  app.canvas.style.height = '100%';
  document.getElementById('app').appendChild(app.canvas);

  // Mobile GPUs can drop the WebGL context (backgrounding, memory pressure).
  // Keep a visible notice up while lost and repaint as soon as it is restored.
  app.canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    console.warn('[Snakerbots] WebGL context lost');
    showBootNotice('Reconectando gráficos…');
  });
  app.canvas.addEventListener('webglcontextrestored', () => {
    console.warn('[Snakerbots] WebGL context restored');
    try {
      app.renderer.render(app.stage);
    } catch (error) {
      console.error('[Snakerbots] repaint after context restore failed', error);
    }
    app.ticker.start();
    hideBootLayer(true);
  });

  const scene = new StageScene(app.ticker, app.renderer);
  // The live cadence readout shares the stage's ticker callback, so it sees the
  // real frame deltas without a second clock.
  const fpsMeter = createFpsMeter();
  scene.onFrame = (deltaMS) => fpsMeter.tick(deltaMS);
  // The movement stick, attack and jump buttons are mounted immediately; before
  // the robot finishes loading the analog input is stored and applied on its
  // first frame, while attack and jump presses are ignored until the rig is
  // ready.
  createMoveControls((value) => scene.setMoveInput(value));
  createAttackButton(() => scene.attack());
  createJumpButton(() => scene.jump());
  scene.onAssetsDone = (failures) => {
    if (failures.length) showAssetNotice();
    else hideAssetNotice();
  };

  let viewWidth = 0;
  let viewHeight = 0;

  const applyViewport = (force = false) => {
    applyHostInsets();
    const { width, height } = viewportSize();
    // A device pixel ratio change (browser zoom, moving to another display)
    // keeps the CSS size but needs a new drawing buffer, so compare it too.
    const resolution = renderResolution(width, height);
    const ratioChanged = Math.abs(app.renderer.resolution - resolution) > 0.001;
    if (!force && width === viewWidth && height === viewHeight && !ratioChanged) return;
    viewWidth = width;
    viewHeight = height;
    app.renderer.resize(width, height, resolution);
    if (Math.abs(app.renderer.resolution - resolution) > 0.001) {
      app.renderer.resolution = resolution;
      app.renderer.resize(width, height);
    }
    scene.resize(width, height);
  };

  app.stage.addChild(scene.root);

  // Resize events can arrive in bursts (mobile browser chrome, dragging a
  // window). Coalesce them so the drawing buffer and every layer are rebuilt
  // at most once after the viewport settles, removing canvas-resize spikes.
  let viewportTimer = 0;
  const scheduleViewport = () => {
    clearTimeout(viewportTimer);
    viewportTimer = window.setTimeout(() => applyViewport(), 120);
  };
  window.addEventListener('resize', scheduleViewport);
  window.addEventListener('orientationchange', scheduleViewport);
  window.visualViewport?.addEventListener('resize', scheduleViewport);
  if (typeof ResizeObserver !== 'undefined') {
    const host = document.getElementById('app');
    if (host) new ResizeObserver(scheduleViewport).observe(host);
  }

  // ---- first paint: synchronous, no assets, no SDK, no flags --------------
  applyViewport(true);

  try {
    scene.buildBase();
  } catch (error) {
    // Even a total base failure still paints the clear colour below.
    console.error('[Snakerbots] stage base failed', error);
  }

  let revealed = false;
  try {
    app.renderer.render(app.stage);
  } catch (error) {
    console.error('[Snakerbots] first render failed', error);
    showBootError('No se pudo dibujar el escenario.');
    signalReady();
    return;
  }
  revealed = true;
  window.clearTimeout(stallTimer);

  // No start menu any more: the animated stage is the only screen. Start the
  // single ticker and reveal the scene as soon as the first frame is painted.
  app.ticker.start();
  hideBootLayer(true);
  signalReady();

  // ---- texture phase: asynchronous, per asset, never blocking ------------
  assetRetry?.addEventListener('click', () => {
    hideAssetNotice();
    scene.loadAssets().catch((error) => {
      console.error('[Snakerbots] asset retry failed', error);
      showAssetNotice();
    });
  });

  scene.loadAssets().catch((error) => {
    console.error('[Snakerbots] asset loading failed', error);
    if (revealed) showAssetNotice();
  });
}

boot().catch((error) => {
  console.error('[Snakerbots] stage failed to start', error);
  showBootError('No se pudo iniciar el escenario.');
  signalReady();
});