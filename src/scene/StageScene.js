import * as PIXI from '../../vendor/pixi/pixi.min.mjs';
import { DESIGN } from '../config.js';
import { createBackground, createSkyPlaceholder } from './sky.js';
import { createIsland } from './island.js';
import { createSceneryPlaceholders } from './scenery.js';
import { createColorGrade } from './colorGrade.js';
import { CobraRobot } from '../robot/cobra.js';

// Owns the static stage: sky, floating platform and scenery props. The map is
// built and painted synchronously with vector placeholders; textures are a
// separate, optional upgrade that streams in afterwards. Nothing in buildBase
// awaits, so no asset or external state can delay the first frame.
export class StageScene {
  constructor(ticker = null, renderer = null) {
    this.root = new PIXI.Container();
    this.world = new PIXI.Container();
    this.sky = null;
    this.background = null;
    this.grade = null;
    this.scenery = null;
    this.sceneryUpdate = null;
    this.character = null;
    this.moveInput = 0;
    this.assetsPromise = null;
    this.onAssetsDone = null;
    // Optional per-frame hook (the FPS meter) fed by the same ticker listener,
    // so the stage runs one clock and one delta computation for everything.
    this.onFrame = null;
    this.built = false;
    this.clockStarted = false;
    this.time = 0;
    this.ticker = ticker;
    this.renderer = renderer;
    this.viewWidth = 0;
    this.viewHeight = 0;
  }

  // Fully synchronous map initialisation: sky placeholder, island, turf, props
  // at their definite layout and the colour grade are all mounted here, so the
  // very next render already shows the complete stage. No textures are needed
  // and no promise is awaited.
  buildBase() {
    if (this.built) return;
    this.built = true;

    this.root.addChild(this.world);

    try {
      this.sky = createSkyPlaceholder();
      this.root.addChild(this.sky.container);
    } catch (error) {
      console.error('[Snakerbots] sky placeholder failed', error);
      this.sky = null;
    }

    try {
      const island = createIsland();
      this.world.addChild(this.bakeIsland(island.container) ?? island.container);
    } catch (error) {
      console.error('[Snakerbots] island failed to build', error);
    }

    // Colour grade sits above every background, prop and the camera framing.
    try {
      this.grade = createColorGrade();
      this.root.addChild(this.grade.container);
    } catch (error) {
      console.error('[Snakerbots] colour grade failed', error);
      this.grade = null;
    }

    // Props exist at once as simple silhouettes; their real sprites replace
    // them in place when the textures arrive.
    try {
      this.scenery = createSceneryPlaceholders();
      this.sceneryUpdate = this.scenery.update;
      this.world.addChildAt(this.scenery.container, 0);
    } catch (error) {
      console.error('[Snakerbots] scenery layout failed', error);
      this.scenery = null;
      this.sceneryUpdate = null;
    }

    // Cobra Robot stands on the island, in front of the props and under the
    // colour grade. The sprite stays empty until its atlas arrives.
    try {
      this.character = new CobraRobot();
      this.character.setInput(this.moveInput);
      // Contact shadow: a flat cartoon blob texture drawn directly on the
      // island under the robot, in its own layer between the turf and the
      // character. It is sized and placed by a precomputed track table so it
      // always lies inside the grass band; no mask, stencil or filter is
      // involved, and per frame it only receives position and rotation.
      this.world.addChild(this.character.shadow);
      this.world.addChild(this.character.root);
    } catch (error) {
      console.error('[Snakerbots] Cobra Robot failed to instantiate', error);
      this.character = null;
    }

    this.startBackgroundClock();
    if (this.viewWidth && this.viewHeight) this.resize(this.viewWidth, this.viewHeight);
  }

  // Texture phase, started after the first paint. Background and props load in
  // parallel; each prop swaps as its own texture settles. Resolves with the
  // list of missing assets (never rejects) so the UI can offer a retry.
  async loadAssets() {
    if (this.assetsPromise) return this.assetsPromise;
    this.assetsPromise = this.loadAssetsOnce().finally(() => {
      this.assetsPromise = null;
    });
    return this.assetsPromise;
  }

  async loadAssetsOnce() {
    const failures = [];

    const skyReady = Boolean(this.background && this.background.layerCount > 0);
    const skyJob = skyReady
      ? Promise.resolve()
      : createBackground()
        .then((background) => {
          if (!background) {
            failures.push('sky');
            return;
          }
          this.setBackground(background);
          if (!background.layerCount) failures.push('sky');
        })
        .catch((error) => {
          console.error('[Snakerbots] backdrop failed', error);
          failures.push('sky');
        });

    const sceneryJob = this.scenery
      ? this.scenery
        .load()
        .then((missing) => {
          if (missing.length) failures.push(...missing);
        })
        .catch((error) => {
          console.error('[Snakerbots] props failed', error);
          failures.push('scenery');
        })
      : Promise.resolve();

    // The character streams in with the rest: it is optional for the stage but
    // required for play, so a failure is reported to the retry notice.
    const robotJob = this.character
      ? this.character
        .load()
        .then((ok) => {
          if (!ok) failures.push('cobra');
        })
        .catch((error) => {
          console.error('[Snakerbots] Cobra Robot load failed', error);
          failures.push('cobra');
        })
      : Promise.resolve();

    await Promise.all([skyJob, sceneryJob, robotJob]);

    const unique = [...new Set(failures)];
    try {
      this.onAssetsDone?.(unique);
    } catch (error) {
      console.error('[Snakerbots] asset callback failed', error);
    }
    return unique;
  }

  // Swap the placeholder gradient for the painted backdrop. Safe to call again
  // on a retry: the previous backdrop is removed first.
  setBackground(background) {
    if (!background?.container) return;
    if (this.background?.container && this.background !== background) {
      try {
        this.root.removeChild(this.background.container);
      } catch {
        /* already detached */
      }
    }
    if (this.sky?.container) {
      try {
        this.root.removeChild(this.sky.container);
      } catch {
        /* already detached */
      }
      // The placeholder gradient lives only until the painted backdrop
      // arrives; release its canvas texture instead of keeping it resident.
      try {
        this.sky.destroy?.();
      } catch (error) {
        console.warn('[Snakerbots] sky placeholder cleanup failed', error);
      }
      this.sky = null;
    }
    this.background = background;
    this.root.addChildAt(background.container, 0);
    if (this.viewWidth && this.viewHeight) background.resize(this.viewWidth, this.viewHeight);
  }

  // One callback drives every animated layer. The delta is computed once per
  // frame and shared, so there are no per-system timers, no duplicate ticker
  // bookkeeping and no object churn: the callback only writes transforms. The
  // same callback feeds the FPS meter, keeping the whole stage on a single
  // ticker listener.
  startBackgroundClock() {
    if (this.clockStarted || !this.ticker?.add) return;
    this.clockStarted = true;
    this.time = 0;
    this.ticker.add((tick) => {
      const ms = tick?.deltaMS;
      const dt = Math.min(Number.isFinite(ms) ? ms / 1000 : 1 / 60, 0.05);
      if (dt <= 0) return;
      const time = this.time + dt;
      this.time = time;

      const background = this.background;
      if (background) background.update(time, dt);
      const sky = this.sky;
      if (sky) sky.update(time, dt);
      const sceneryUpdate = this.sceneryUpdate;
      if (sceneryUpdate) sceneryUpdate(time);

      const character = this.character;
      if (character) character.update(dt);

      const onFrame = this.onFrame;
      if (onFrame) onFrame(ms);
    });
  }

  // Called by the fixed stick and the keyboard controls. The value is analog
  // (-1..1) so the stick can ease the robot between rest and full speed.
  setMoveInput(value) {
    const clamped = Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0;
    this.moveInput = Math.abs(clamped) < 0.001 ? 0 : clamped;
    this.character?.setInput(this.moveInput);
  }

  // One-shot punch. Movement keeps running independently in the update loop.
  attack() {
    this.character?.attack();
  }

  // Grounded hop. Horizontal control and any punch keep running untouched.
  jump() {
    this.character?.jump();
  }

  // The island is pure vector art: rasterise it once at 2x with antialiasing
  // and draw that texture from then on. The contour and grass line stay smooth
  // (supersampled, then filtered down) while all per-frame vector work is gone.
  // Falls back to the live vector container if baking is unavailable.
  bakeIsland(container) {
    if (!this.renderer?.generateTexture) return null;
    try {
      const bounds = container.getLocalBounds();
      if (!bounds || bounds.width < 1 || bounds.height < 1) return null;

      const texture = this.renderer.generateTexture({
        target: container,
        resolution: 2,
        antialias: true,
      });
      if (!texture) return null;
      // The bake is already 2x supersampled and antialiased; sample level 0 with
      // linear filtering. Mipmaps would soften the thin turf/dirt contour, and
      // the sprite is never minified by more than ~1.5x anyway.
      if (texture.source) {
        texture.source.scaleMode = 'linear';
        texture.source.autoGenerateMipmaps = false;
      }

      const sprite = new PIXI.Sprite(texture);
      sprite.position.set(bounds.x, bounds.y);
      // The vector source is never rendered again: its pixels are in the baked
      // texture now. Dropping it frees the path geometry and the containers.
      container.destroy({ children: true });
      return sprite;
    } catch (error) {
      console.error('[Snakerbots] island bake failed, using vector island', error);
      return null;
    }
  }

  resize(width, height) {
    if (!width || !height) return;
    this.viewWidth = width;
    this.viewHeight = height;
    this.sky?.resize(width, height);
    this.background?.resize(width, height);
    this.grade?.resize(width, height);
    const scale = Math.min(width / DESIGN.width, height / DESIGN.height);
    this.world.scale.set(scale);
    this.world.position.set(
      (width - DESIGN.width * scale) / 2,
      (height - DESIGN.height * scale) / 2,
    );
  }
}