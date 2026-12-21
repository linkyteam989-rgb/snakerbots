// Game scene. Loaded on demand from src/main.js when the player presses Play.
//
// The menu screen (src/main.js + src/ui/mainMenu.*) is DOM and CSS only: it
// never loads Pixi, the stage textures, the control styles or the game clock.
// Everything the playfield needs is created here, once, and only after Play:
// WebGL renderer, stage, character, touch controls, FPS meter, resize handling
// and the streamed textures (backdrop, props, atlases). The menu DOM is
// already destroyed when this module starts, so the two scenes never share
// resources or fight for the CPU.

import * as PIXI from '../vendor/pixi/pixi.min.mjs';
import { StageScene } from './scene/StageScene.js';
import { createMoveControls } from './ui/moveControls.js';
import { createAttackButton } from './ui/attackButton.js';
import { createJumpButton } from './ui/jumpButton.js';
import { createFpsMeter } from './ui/fpsMeter.js';
import { applyHostInsets } from './hostInsets.js';

// Matches the soft backdrop sky: the canvas is cleared with this colour before
// the stage is painted, so an early frame reads as sky instead of black.
const CLEAR_COLOR = '#d6cbd2';

// Control stylesheets: the menu never uses them, so they are injected when the
// game scene starts and not on the first screen.
const CONTROL_STYLES = [
  './src/ui/moveControls.css',
  './src/ui/attackButton.css',
  './src/ui/jumpButton.css',
];

// Pixel-ratio ceiling. The stage is pure fill rate: three full-screen parallax
// layers, two cloud strips and the multiply grade are composited every frame,
// so going from 2x to 3x on a phone triples the shaded pixels with no visible
// gain at this art scale. 2x keeps the 1.8 px island contour and the painted
// textures sharp while staying comfortably inside a mobile GPU's budget.
const MAX_PIXEL_RATIO = 2;
// Safety valve for very large desktop windows: keeps the buffer from growing
// without bound. Phones never reach this with the 2x ceiling above.
const MAX_BUFFER_PIXELS = 5_000_000;

function loadStylesheet(href) {
  return new Promise((resolve) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.addEventListener('load', () => resolve(), { once: true });
    link.addEventListener('error', () => resolve(), { once: true });
    document.head.appendChild(link);
  });
}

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

// Boots the playfield: renderer, stage, controls and asset streaming. Resolves
// with a small handle once the first stage frame has been painted; the
// textures keep arriving in the background. Rejects only if the renderer or
// the first frame cannot start, so the caller can show its error layer.
export async function startGame({ onFirstFrame, onAssetsDone, onContextLost, onContextRestored } = {}) {
  // The control CSS is small, but it belongs to this scene only.
  await Promise.all(CONTROL_STYLES.map(loadStylesheet));

  const initialSize = viewportSize();
  const app = new PIXI.Application();
  await app.init({
    width: initialSize.width,
    height: initialSize.height,
    antialias: false,
    autoDensity: false,
    // The ticker starts right after the first painted frame.
    autoStart: false,
    resolution: renderResolution(initialSize.width, initialSize.height),
    preference: 'webgl',
    powerPreference: 'high-performance',
    background: CLEAR_COLOR,
  });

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
    onContextLost?.();
  });
  app.canvas.addEventListener('webglcontextrestored', () => {
    console.warn('[Snakerbots] WebGL context restored');
    try {
      app.renderer.render(app.stage);
    } catch (error) {
      console.error('[Snakerbots] repaint after context restore failed', error);
    }
    app.ticker.start();
    onContextRestored?.();
  });

  const scene = new StageScene(app.ticker, app.renderer);
  // The live cadence readout shares the stage's ticker callback, so it sees
  // the real frame deltas without a second clock.
  const fpsMeter = createFpsMeter();
  scene.onFrame = (deltaMS) => fpsMeter.tick(deltaMS);
  // The movement stick, attack and jump buttons are mounted with the game.
  // Before the character finishes loading the analog input is stored and applied
  // on its first frame, while attack and jump presses are ignored until the
  // rig is ready.
  createMoveControls((value) => scene.setMoveInput(value));
  createAttackButton(() => scene.attack());
  createJumpButton(() => scene.jump());
  scene.onAssetsDone = (failures) => {
    try {
      onAssetsDone?.(failures);
    } catch (error) {
      console.error('[Snakerbots] asset callback failed', error);
    }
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

  app.renderer.render(app.stage);
  app.ticker.start();
  onFirstFrame?.();

  // ---- texture phase: asynchronous, per asset, never blocking ------------
  scene.loadAssets().catch((error) => {
    console.error('[Snakerbots] asset loading failed', error);
  });

  return {
    retryAssets() {
      return scene.loadAssets().catch((error) => {
        console.error('[Snakerbots] asset retry failed', error);
        throw error;
      });
    },
  };
}
