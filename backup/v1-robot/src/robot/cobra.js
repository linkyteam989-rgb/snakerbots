// Cobra Robot, the guardian of the last living place.
//
// The supplied Cobra Robot package is a sprite-sheet character: a uniform grid
// of 1920 x 1080 cells. The pack repeats each unique pose inside the grid, so
// this module uses only the distinct frames, cropped to shared view boxes (so
// every pose stays aligned) and packed at half resolution into two atlases: the
// 2548 x 628 locomotion sheet and the wider 2280 x 628 punch sheet. Each cell
// keeps the same ground line and body centre, so the character never jitters
// when the frame changes.
//
// Coordinates: design units (1440 x 810). The stage world container scales the
// whole scene to the viewport.

import * as PIXI from '../../vendor/pixi/pixi.min.mjs';
import { ISLAND } from '../config.js';
import { surfaceY } from '../scene/island.js';

const ATLAS_PATH = 'assets/characters/cobra/cobra_atlas.png';
const ATTACK_ATLAS_PATH = 'assets/characters/cobra/cobra_attack_atlas.png';
// Contact shadow: a hand-drawn cartoon puddle at the robot's feet, kept as
// artwork (cobra_shadow.svg, exported to cobra_shadow.png by
// tools/render_cobra_shadow.py). One flat translucent plum puddle at 36 % (see
// the SVG), no outline,
// no gradient. Drawn a bit under half size (0.47), so the 480 x 120 texture
// covers a 226 x 56 design px box and the puddle itself is ~161 x 27 design px. The
// sprite sits on the ground line under the feet (centre a few px below the
// turf surface, tilted with the local slope) so the soles rest on it; it is
// only repositioned and rotated, never drawn or masked at runtime.
const SHADOW_PATH = 'assets/characters/cobra/cobra_shadow.png';
const SHADOW_SCALE = 0.47;
const SHADOW_DROP = 5; // design px the puddle centre sits below the turf surface
// The puddle lies on a straight least-squares line through the turf over a
// broad span centred on the robot. The line follows the island's general
// slope but averages out the small bumps, so the shadow never tilts, hops or
// wobbles with the terrain irregularities as the robot walks.
const SHADOW_FIT_HALF = 150; // design px each side of the robot used for the fit
const SHADOW_FIT_STEP = 10; // design px between fit samples

// Atlas layout: 7 columns x 2 rows of 364 x 314 cells.
// Row 0 = idle frames 0-4, then running frames 0-1 (cells 5-6).
// Row 1 = running frames 2-8 (cells 0-6).
const CELL_WIDTH = 364;
const CELL_HEIGHT = 314;
const ATLAS_COLUMNS = 7;

const IDLE_FIRST = 0;
const IDLE_COUNT = 5;
const RUN_FIRST = 5;
const RUN_COUNT = 9;

// The idle pose is 288 px tall in the atlas (including the antenna). Matching
// the old guardian's 268 design px keeps the robot in scale with the 360 px
// trees while reading as a heavy, grounded character.
const TARGET_HEIGHT = 268;
const RENDER_SCALE = TARGET_HEIGHT / 288;

// Idle is a relaxed five-pose sway. The run clip keeps its original playback
// cadence; travel speed is independent and deliberately brisk, so the legs are
// never accelerated. Grounding does not depend on speed: every frame's real
// sole contour is measured from the atlas and seated on the turf curve under
// the foot, while the flip stays centred on the pack's body axis.
const IDLE_FPS = 7;
const RUN_FPS = 14;

// Sole contact. The pack draws every pose against a shared ground line at the
// bottom of its cell, but the sole that meets that line is not at the cell
// border: idle has two feet flanking the body axis, the run cycle plants one
// foot far ahead of or behind it, and the flight poses leave the line at all.
// Each frame's contact patch is therefore measured from the atlas alpha
// (opaque columns whose lowest pixel is within CONTACT_TOL of the frame's
// lowest ink) and fitted onto the grass curve under its own world x.
const ALPHA_SOLID = 128; // alpha at or above this counts as solid sole ink
const CONTACT_GAP = 8; // atlas px above the cell bottom that still counts as touching the ground line
const CONTACT_TOL = 3; // atlas px band under the lowest ink that forms the contact patch

const BLEND_SECONDS = 0.1;
// The punch ends on its most extended frame. The next state still starts at
// once, but its crossfade runs slightly longer and eases out, so the arm
// retracts into idle/run instead of being swapped out over a flat mix.
const ATTACK_EXIT_SECONDS = 0.18;
// The run entry eases in from 120 ms at a light pull to 80 ms at full tilt;
// every other state change uses the standard 100 ms mix. A minimum on-time
// (longer than the entry blend) keeps a fleeting touch from flickering the
// idle/run states before one clean exit.
const RUN_ENTRY_BLEND_MAX = 0.12;
const RUN_ENTRY_BLEND_MIN = 0.08;
const RUN_ENTER_SPEED = 24;
const RUN_MIN_ON_SECONDS = 0.14;

const MOVE_SPEED = 600; // design px / second
const ACCEL = 900;
const DECEL = 1500;
const MOVE_THRESHOLD = 9; // px / second: below this the run settles to idle

// Jump. The impulse and gravity are in design units per second, so the arc is
// independent of the sprite scale and frame rate: a ~0.73 s hop clearing about
// two thirds of the robot's height. The horizontal controller is untouched
// while airborne, so jumping never interrupts travel or a punch.
const JUMP_SPEED = 1020; // upward launch speed
const GRAVITY = 2800; // downward acceleration
const MAX_FALL_SPEED = 2200; // terminal velocity, prevents tunnelling on hitches
// The hop has two poses. The take-off holds the first pose while the normal
// entry crossfade completes, then alternates the poses at a readable pace with
// a short blend between them, and finally holds the last pose for the rest of
// the arc. Air time drives all of it, independent of the vertical speed.
const JUMP_ENTRY_SECONDS = BLEND_SECONDS;
const JUMP_FLIP_SECONDS = 0.2;
const JUMP_POSE_BLEND_SECONDS = 0.08;

// The running art is drawn travelling screen-right: the cobra head, face and
// leading leg all point right, with the trailing leg kicked back to the left.
// No mirror is needed for a rightward run; leftward motion mirrors the sprite.
const ART_FORWARD = 1;

// Facing. A direction change is committed only past a small deadzone, so a
// stick trembling around the centre never flickers the mirror; the mirror
// itself switches immediately, as before.
const FACING_DEADZONE = 0.2; // |input| needed before the facing may change

// Each source frame is a 1920 x 1080 cell with the character built around the
// cell's centre line. Our atlas cells crop 728 source px starting at x = 628,
// so the canonical body axis sits at atlas x = 166 (source x = 960), not at
// the middle of the crop. Mirroring around this axis keeps the robot over its
// own position and shadow when it turns; using the crop centre made it shift
// sideways on every direction change.
const ANCHOR_X = 166 / CELL_WIDTH;

// The punch sheet is cropped wider on the right so the extended arm is never
// cut off. Its 1140 x 628 source view box is the same ground line and body axis
// as the locomotion atlas, so the same render scale and the same root position
// place the attack exactly over the character's feet.
const ATTACK_CELL_WIDTH = 570;
const ATTACK_CELL_HEIGHT = 314;
const ATTACK_COLUMNS = 4;
const ATTACK_COUNT = 8;
const ATTACK_ANCHOR_X = 180 / ATTACK_CELL_WIDTH; // source body axis x=960
const ATTACK_FPS = 14;

const LOCO_ANCHOR = { x: ANCHOR_X, y: 1 };
const ATTACK_ANCHOR = { x: ATTACK_ANCHOR_X, y: 1 };

const START_X = 690;
const BOUNDS = { min: ISLAND.left + 112, max: ISLAND.right - 112 };

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

// Soft finish for the punch exit: the incoming clip appears promptly, then the
// outgoing extended pose dissolves over the tail instead of the mix starting
// slowly and ending abruptly.
function easeOutCubic(t) {
  const u = 1 - t;
  return 1 - u * u * u;
}

// Reads the atlas pixels once so the real sole contour can be measured. The
// atlas is same-origin; if the browser refuses the read (for example a tainted
// canvas), the profiles stay null and the rig falls back to the authored
// ground line at the body anchor.
function readAtlasAlpha(texture, width, height) {
  try {
    const source = texture?.source ?? texture?.baseTexture ?? null;
    const resource = source?.resource ?? null;
    if (!resource || typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(resource, 0, 0, width, height);
    return ctx.getImageData(0, 0, width, height).data;
  } catch (error) {
    console.warn('[CobraRobot] atlas pixels unavailable; sole keeps the authored ground line', error);
    return null;
  }
}

// Per-cell contact patches in cell pixels relative to the rig pivot
// (anchorPx, cellH): [dx, dy, ...] pairs, where dy <= 0 is the sole's height
// above the cell's ground line. Cells whose lowest ink stays CONTACT_GAP px or
// more above that line are airborne poses and get no patch.
function measureSoles(alpha, atlasWidth, columns, rows, cellW, cellH, anchorPx) {
  const count = columns * rows;
  const profiles = new Array(count).fill(null);
  if (!alpha) return profiles;
  const bottoms = new Int16Array(cellW);
  for (let index = 0; index < count; index += 1) {
    const originX = (index % columns) * cellW;
    const originY = Math.floor(index / columns) * cellH;
    let lowest = -1;
    for (let x = 0; x < cellW; x += 1) {
      let bottom = -1;
      for (let y = cellH - 1; y >= 0; y -= 1) {
        const alphaIndex = ((originY + y) * atlasWidth + originX + x) * 4 + 3;
        if (alpha[alphaIndex] >= ALPHA_SOLID) {
          bottom = y + 1; // bottom edge of the lowest solid pixel
          break;
        }
      }
      bottoms[x] = bottom;
      if (bottom > lowest) lowest = bottom;
    }
    if (lowest < cellH - CONTACT_GAP) continue;
    const points = [];
    for (let x = 0; x < cellW; x += 1) {
      if (bottoms[x] >= lowest - CONTACT_TOL) {
        points.push(x + 0.5 - anchorPx, bottoms[x] - cellH);
      }
    }
    if (points.length) profiles[index] = Float32Array.from(points);
  }
  return profiles;
}

export class CobraRobot {
  constructor() {
    this.root = new PIXI.Container();
    this.root.visible = false;

    // Two sprites for state changes: the incoming animation frame and the outgoing
// frame, briefly crossfaded on idle/run/attack switches. Both share the pack's
// canonical body axis and its authored foot contact line, so turning never
// moves the character sideways. A third layer blends only the two jump poses,
// keeping that mix independent from the take-off and landing crossfades.
    this.sprite = new PIXI.Sprite();
    this.sprite.anchor.set(ANCHOR_X, 1);
    this.fade = new PIXI.Sprite();
    this.fade.anchor.set(ANCHOR_X, 1);
    this.fade.visible = false;
    this.jumpFade = new PIXI.Sprite();
    this.jumpFade.anchor.set(ANCHOR_X, 1);
    this.jumpFade.alpha = 0;
    this.jumpFade.visible = false;
    this.root.addChild(this.fade, this.jumpFade, this.sprite);

    // Hand-drawn cartoon shadow at the feet: one cached texture, one plain
    // sprite drawn directly above the island and below the robot. Per frame
    // only its position and rotation are written, on the ground line under the
    // robot. Hidden and empty until the robot and the puddle texture have loaded.
    this.shadow = new PIXI.Sprite();
    this.shadow.anchor.set(0.5, 0.5);
    this.shadow.visible = false;

    this.loaded = false;
    this.loadPromise = null;
    // Raw loaded textures kept on the instance so a retry after a partial
    // failure never fetches, decodes or slices anything twice.
    this.locoTexture = null;
    this.attackTexture = null;
    this.shadowTexture = null;
    this.idleFrames = null;
    this.runFrames = null;
    this.attackFrames = null;
    this.jumpFrames = null;
    this.idleSoles = null;
    this.runSoles = null;
    this.jumpSoles = null;
    this.attackSoles = null;
    this.currentSole = null;

    this.x = START_X;
    this.y = surfaceY(START_X);
    this.vx = 0;
    this.vy = 0;
    this.grounded = true;
    this.input = 0;
    this.facing = 1;
    this.animName = 'idle';
    this.animTime = 0;
    this.animAnchor = { ...LOCO_ANCHOR };
    this.blendTime = Infinity;
    this.blendSeconds = BLEND_SECONDS;
    this.blendInv = 1 / BLEND_SECONDS;
    this.blendEase = smoothstep;
    this.attacking = false;
    this.attackTime = 0;
    this.jumpFrameIndex = 0;
    this.jumpBlendTime = Infinity;
    this.runHeld = 0;

    this.root.position.set(this.x, this.y);
    this.updateShadow();
  }

  async load() {
    if (this.loaded) return true;
    if (this.loadPromise) return this.loadPromise;
    this.loadPromise = this.loadOnce()
      .catch((error) => {
        console.error('[CobraRobot] atlas load failed', error);
        return false;
      })
      .finally(() => {
        this.loadPromise = null;
      });
    return this.loadPromise;
  }

  async loadOnce() {
    const url = new URL(ATLAS_PATH, document.baseURI).href;
    const attackUrl = new URL(ATTACK_ATLAS_PATH, document.baseURI).href;
    const shadowUrl = new URL(SHADOW_PATH, document.baseURI).href;
    // A retry after a partial failure only asks for what is still missing: the
    // textures already on the instance are reused as they are, so no texture
    // is fetched, decoded or sliced twice.
    const [atlas, attackAtlas, shadowTexture] = await Promise.all([
      this.locoTexture ?? PIXI.Assets.load(url),
      this.attackTexture ?? PIXI.Assets.load(attackUrl).catch((error) => {
        // The main character still works without the attack; log it and let the
        // button become a no-op rather than leaving the game unplayable.
        console.error('[CobraRobot] attack atlas load failed', error);
        return null;
      }),
      this.shadowTexture ?? PIXI.Assets.load(shadowUrl).catch((error) => {
        // The shadow is shading only: without it the robot still plays, just
        // with no contact shadow.
        console.warn('[CobraRobot] shadow texture unavailable', error);
        return null;
      }),
    ]);
    if (!atlas) throw new Error('atlas texture missing');
    this.locoTexture = atlas;
    if (attackAtlas) this.attackTexture = attackAtlas;
    if (shadowTexture) this.shadowTexture = shadowTexture;

    try {
      atlas.source.scaleMode = 'linear';
      atlas.source.autoGenerateMipmaps = false;
    } catch {
      // Filtering is a quality preference; the robot still renders.
    }

    // Slice the sheets and measure the sole contours once; a later retry
    // reuses the frames and profiles already built.
    if (!this.idleFrames) {
      const frameTexture = (index) => {
        const column = index % ATLAS_COLUMNS;
        const row = Math.floor(index / ATLAS_COLUMNS);
        return new PIXI.Texture({
          source: atlas.source,
          frame: new PIXI.Rectangle(
            column * CELL_WIDTH,
            row * CELL_HEIGHT,
            CELL_WIDTH,
            CELL_HEIGHT,
          ),
        });
      };

      this.idleFrames = [];
      for (let i = 0; i < IDLE_COUNT; i += 1) {
        this.idleFrames.push(frameTexture(IDLE_FIRST + i));
      }
      this.runFrames = [];
      for (let i = 0; i < RUN_COUNT; i += 1) {
        this.runFrames.push(frameTexture(RUN_FIRST + i));
      }

      // Measure each frame's real sole contact patch from the atlas pixels.
      const locoAtlasWidth = ATLAS_COLUMNS * CELL_WIDTH;
      const locoProfiles = measureSoles(
        readAtlasAlpha(atlas, locoAtlasWidth, 2 * CELL_HEIGHT),
        locoAtlasWidth,
        ATLAS_COLUMNS,
        2,
        CELL_WIDTH,
        CELL_HEIGHT,
        ANCHOR_X * CELL_WIDTH,
      );
      this.idleSoles = locoProfiles.slice(IDLE_FIRST, IDLE_FIRST + IDLE_COUNT);
      this.runSoles = locoProfiles.slice(RUN_FIRST, RUN_FIRST + RUN_COUNT);

      // The saved rig has no dedicated jump clip, so the hop reuses two airborne
      // running poses, cycled at the run's own cadence. They share the locomotion
      // anchor, so the body axis and foot line stay exactly where every other
      // clip places them.
      this.jumpFrames = [this.runFrames[1], this.runFrames[4]];
      this.jumpSoles = [this.runSoles[1], this.runSoles[4]];
    }

    if (attackAtlas && !this.attackFrames) {
      try {
        attackAtlas.source.scaleMode = 'linear';
        attackAtlas.source.autoGenerateMipmaps = false;
      } catch {
        // Same quality-only preference as the locomotion atlas.
      }
      this.attackFrames = [];
      for (let i = 0; i < ATTACK_COUNT; i += 1) {
        const column = i % ATTACK_COLUMNS;
        const row = Math.floor(i / ATTACK_COLUMNS);
        this.attackFrames.push(
          new PIXI.Texture({
            source: attackAtlas.source,
            frame: new PIXI.Rectangle(
              column * ATTACK_CELL_WIDTH,
              row * ATTACK_CELL_HEIGHT,
              ATTACK_CELL_WIDTH,
              ATTACK_CELL_HEIGHT,
            ),
          }),
        );
      }
      // The punch sheet shares the locomotion ground line and cell height, so
      // its soles are measured the same way against its own body axis.
      const attackAtlasWidth = ATTACK_COLUMNS * ATTACK_CELL_WIDTH;
      const attackProfiles = measureSoles(
        readAtlasAlpha(attackAtlas, attackAtlasWidth, 2 * ATTACK_CELL_HEIGHT),
        attackAtlasWidth,
        ATTACK_COLUMNS,
        2,
        ATTACK_CELL_WIDTH,
        ATTACK_CELL_HEIGHT,
        ATTACK_ANCHOR_X * ATTACK_CELL_WIDTH,
      );
      this.attackSoles = attackProfiles.slice(0, ATTACK_COUNT);
    }

    this.animName = 'idle';
    this.animTime = 0;
    this.animAnchor = LOCO_ANCHOR;
    this.sprite.anchor.set(ANCHOR_X, 1);
    this.fade.anchor.set(ANCHOR_X, 1);
    this.sprite.texture = this.idleFrames[0];
    this.sprite.alpha = 1;
    this.fade.visible = false;
    this.blendTime = Infinity;
    this.blendSeconds = BLEND_SECONDS;
    this.blendInv = 1 / BLEND_SECONDS;
    this.blendEase = smoothstep;
    this.attacking = false;
    this.attackTime = 0;
    this.jumpFade.visible = false;
    this.jumpFade.alpha = 0;
    this.jumpFrameIndex = 0;
    this.jumpBlendTime = Infinity;
    this.runHeld = 0;
    this.facing = 1;

    // Seat the opening idle pose on the turf before the first painted frame.
    this.currentSole = this.idleSoles?.[0] ?? null;
    this.y = this.groundedYFor(this.currentSole, this.facing);
    if (shadowTexture) {
      // A fresh Pixi sprite already carries its 1 x 1 EMPTY texture, so test
      // for the real texture rather than for any texture. A retry that hands
      // back the cached texture skips the assignment; the first success (or a
      // different texture) sets it and scales the puddle to design size.
      if (this.shadow.texture !== shadowTexture) {
        try {
          shadowTexture.source.scaleMode = 'linear';
          shadowTexture.source.autoGenerateMipmaps = false;
        } catch {
          // Same quality-only preference as the atlases.
        }
        this.shadow.texture = shadowTexture;
        this.shadow.scale.set(SHADOW_SCALE);
      }
      this.shadow.visible = true;
    }
    this.updateShadow();
    this.loaded = true;
    this.root.visible = true;
    this.applyTransform();
    return true;
  }

  setInput(direction) {
    const value = Number.isFinite(direction) ? Math.max(-1, Math.min(1, direction)) : 0;
    this.input = Math.abs(value) < 0.001 ? 0 : value;
  }

  framesFor(name) {
    if (name === 'attack') return this.attackFrames;
    if (name === 'jump') return this.jumpFrames;
    if (name === 'run') return this.runFrames;
    return this.idleFrames;
  }

  anchorFor(name) {
    return name === 'attack' ? ATTACK_ANCHOR : LOCO_ANCHOR;
  }

  // Grounded-only hop. Airborne presses are ignored (no double jumps, no
  // queued hops), while a punch already playing keeps running untouched.
  jump() {
    if (!this.loaded || !this.grounded) return false;
    this.grounded = false;
    this.vy = -JUMP_SPEED;
    return true;
  }

  attack() {
    if (!this.loaded || !this.attackFrames) return false;
    // A press while the punch is still playing is ignored. Restarting the clip
    // would keep snapping the sprite back to frame 0, which under fast taps
    // reads as a frozen, flickering character. The running clip always plays
    // to its end and then returns to the live idle/run state.
    if (this.attacking) return false;
    this.attacking = true;
    this.attackTime = 0;
    this.setAnimation('attack');
    return true;
  }

  setAnimation(name, fadeSeconds = BLEND_SECONDS, ease = smoothstep) {
    // Same state: keep the current frame and its phase. This is the common
    // path every tick (run while already running), so it must never reset.
    if (name === this.animName) return;
    if (!this.framesFor(name)) return;

    // The jump's two-pose mix never survives a state change; the incoming
    // state's own crossfade takes over from the current jump pose.
    if (name !== 'jump' && this.jumpFade.visible) {
      this.jumpFade.visible = false;
      this.jumpFade.alpha = 0;
      this.jumpBlendTime = Infinity;
      this.sprite.alpha = 1;
    }

    // If another mix is still in flight, settle it at its incoming pose first.
    // The new state then gets its own full fade instead of cutting in dryly,
    // so every state change enters with the same soft blend (~100 ms).
    if (this.fade.visible) {
      this.fade.visible = false;
      this.fade.alpha = 0;
      this.blendTime = Infinity;
      this.sprite.alpha = 1;
    }

    // Freeze the currently visible frame as the outgoing layer, then fade the
    // new clip in underneath it. The frozen frame keeps its own anchor, which
    // matters between the wide punch cell and the locomotion cells.
    const frozen = Boolean(this.sprite.texture);
    if (frozen) {
      this.fade.texture = this.sprite.texture;
      this.fade.anchor.set(this.animAnchor.x, this.animAnchor.y);
      this.fade.alpha = 1;
      this.fade.visible = true;
      this.blendSeconds = fadeSeconds;
      this.blendInv = 1 / fadeSeconds;
      this.blendEase = ease;
      this.blendTime = 0;
    }

    this.animName = name;
    this.animAnchor = this.anchorFor(name);
    this.sprite.anchor.set(this.animAnchor.x, this.animAnchor.y);
    this.animTime = 0;
    this.sprite.alpha = frozen ? 0 : 1;
    this.runHeld = 0;
  }

  // Jump entry. It always starts the standard crossfade, exactly like
  // idle/run/attack, so the take-off never pops in at full opacity.
  enterAirAnimation() {
    if (this.animName === 'jump' || !this.jumpFrames) return;
    this.jumpFrameIndex = 0;
    this.jumpBlendTime = Infinity;
    this.jumpFade.visible = false;
    this.jumpFade.alpha = 0;
    this.setAnimation('jump');
  }

  // Starts a soft mix from the pose currently on screen to another jump pose.
  // The outgoing pose lives on its own layer, so this blend cannot interfere
  // with the state crossfade used for the take-off or the landing.
  startJumpPoseBlend(index) {
    const nextTexture = this.jumpFrames[index];
    if (!nextTexture) return;
    if (nextTexture === this.sprite.texture) {
      this.jumpFrameIndex = index;
      return;
    }
    this.jumpFade.texture = this.sprite.texture;
    this.jumpFade.anchor.set(this.animAnchor.x, this.animAnchor.y);
    this.jumpFade.alpha = 1;
    this.jumpFade.visible = true;
    this.jumpBlendTime = 0;
    this.sprite.texture = nextTexture;
    this.sprite.alpha = 0;
    this.jumpFrameIndex = index;
  }

  advanceJumpPoseBlend(dt) {
    if (!this.jumpFade.visible) return;
    this.jumpBlendTime += dt;
    const t = Math.min(this.jumpBlendTime / JUMP_POSE_BLEND_SECONDS, 1);
    if (t >= 1) {
      this.jumpFade.visible = false;
      this.jumpFade.alpha = 0;
      this.sprite.alpha = 1;
      return;
    }
    const f = smoothstep(t);
    this.sprite.alpha = f;
    this.jumpFade.alpha = 1 - f;
  }

  update(dt) {
    if (!this.loaded || !(dt > 0)) return;

    const target = this.input * MOVE_SPEED;
    const rate = this.input !== 0 ? ACCEL : DECEL;
    const step = rate * dt;
    if (this.vx < target) this.vx = Math.min(target, this.vx + step);
    else if (this.vx > target) this.vx = Math.max(target, this.vx - step);

    let x = this.x + this.vx * dt;
    if (x < BOUNDS.min) {
      x = BOUNDS.min;
      if (this.vx < 0) this.vx = 0;
    } else if (x > BOUNDS.max) {
      x = BOUNDS.max;
      if (this.vx > 0) this.vx = 0;
    }
    this.x = x;
    // Facing changes only past a small deadzone; stick tremor at the centre
    // leaves the current direction alone (hysteresis).
    if (Math.abs(this.input) >= FACING_DEADZONE) {
      this.facing = Math.sign(this.input);
    }

    if (this.grounded) {
      // Grounded: the feet follow the turf; the root height for the displayed
      // pose is seated on the grass curve once this tick's frame is chosen.
      this.vy = 0;
    } else {
      // Airborne: gravity owns the vertical axis. Horizontal input keeps
      // accelerating the same body, which is why running jumps feel unchanged.
      this.vy = Math.min(MAX_FALL_SPEED, this.vy + GRAVITY * dt);
      this.y += this.vy * dt;
      if (this.vy > 0) {
        // The island silhouette is the floor: the descent ends when the root
        // reaches the height where the landing pose's soles rest on the turf
        // under them, at any x, so a jump can never pass through the grass.
        // Only a falling robot can land, so a take-off that starts lower on a
        // slope than its landing pose never touches down on the first tick.
        const landing = this.groundedYFor(this.landingSole(dt), this.facing);
        if (this.y >= landing) {
          this.y = landing;
          this.vy = 0;
          this.grounded = true;
        }
      }
    }

    if (this.attacking) {
      this.attackTime += dt;
      const attackFrame = Math.floor(this.attackTime * ATTACK_FPS);
      if (attackFrame < ATTACK_COUNT) {
        // Skip identical texture writes: the clip only changes 14 times a
        // second, while this loop runs every rendered frame.
        const frame = this.attackFrames[attackFrame];
        if (this.sprite.texture !== frame) this.sprite.texture = frame;
        this.currentSole = this.attackSoles?.[attackFrame] ?? null;
      } else {
        this.attacking = false;
        this.attackTime = 0;
      }
    }

    if (!this.attacking) {
      if (!this.grounded) {
        // Two airborne poses: the first is held through the entry crossfade,
        // then the poses alternate at a readable pace with a short blend, and
        // the last pose holds for the whole descent. Air time drives it, so the
        // rhythm stays steady and the landing crossfade takes over normally.
        this.enterAirAnimation();
        this.animTime += dt;

        let targetIndex;
        if (this.animTime < JUMP_ENTRY_SECONDS) {
          targetIndex = 0;
        } else if (this.animTime < JUMP_ENTRY_SECONDS + JUMP_FLIP_SECONDS) {
          targetIndex = 1;
        } else if (this.animTime < JUMP_ENTRY_SECONDS + 2 * JUMP_FLIP_SECONDS) {
          targetIndex = 0;
        } else {
          // Last pose: reached once and held until the feet touch down.
          targetIndex = this.jumpFrames.length - 1;
        }

        // Wait for the entry crossfade to release the sprite before mixing the
        // poses, so the take-off itself is never cut short.
        if (!this.fade.visible && targetIndex !== this.jumpFrameIndex) {
          this.startJumpPoseBlend(targetIndex);
        }
        if (!this.jumpFade.visible) {
          const frame = this.jumpFrames[this.jumpFrameIndex];
          if (this.sprite.texture !== frame) this.sprite.texture = frame;
        }
        this.currentSole = this.jumpSoles?.[this.jumpFrameIndex] ?? null;
        this.advanceJumpPoseBlend(dt);
      } else {
        // Locomotion has two thresholds so a fleeting tap cannot flicker the
        // clip: the run starts once the body is actually rolling, but it only
        // settles back to idle well below that speed. A short minimum on-time
        // (longer than the entry blend) also rides out a stick flick that is
        // released before the first stride reads on screen.
        const speed = Math.abs(this.vx);
        if (this.animName === 'run') this.runHeld += dt;

        const wantRun =
          this.animName === 'run'
            ? this.runHeld < RUN_MIN_ON_SECONDS || speed > MOVE_THRESHOLD
            : speed > RUN_ENTER_SPEED;
        const targetName = wantRun ? 'run' : 'idle';
        if (targetName !== this.animName) {
          // A punch exit gets the longer ease-out mix so the extended arm
          // retracts naturally into whatever the player is doing now; normal
          // locomotion keeps its short entry ramp.
          const afterPunch = this.animName === 'attack';
          const intensity = Math.min(1, Math.abs(this.input));
          const entryFade = afterPunch
            ? ATTACK_EXIT_SECONDS
            : targetName === 'run'
              ? RUN_ENTRY_BLEND_MAX - (RUN_ENTRY_BLEND_MAX - RUN_ENTRY_BLEND_MIN) * intensity
              : BLEND_SECONDS;
          this.setAnimation(targetName, entryFade, afterPunch ? easeOutCubic : smoothstep);
        }

        const running = this.animName === 'run';
        const frames = running ? this.runFrames : this.idleFrames;
        this.animTime += dt;
        const frameIndex = Math.floor(this.animTime * (running ? RUN_FPS : IDLE_FPS))
          % frames.length;
        const frame = frames[frameIndex];
        if (this.sprite.texture !== frame) this.sprite.texture = frame;
        this.currentSole = (running ? this.runSoles : this.idleSoles)?.[frameIndex] ?? null;
      }
    }

    if (this.fade.visible) {
      this.blendTime += dt;
      if (this.blendTime >= this.blendSeconds) {
        this.fade.visible = false;
        this.fade.alpha = 0;
        this.sprite.alpha = 1;
      } else {
        const f = this.blendEase(this.blendTime * this.blendInv);
        this.sprite.alpha = f;
        this.fade.alpha = 1 - f;
      }
    }

    if (this.grounded) {
      // Seat the pose now on screen: its own sole contour on the turf curve.
      this.y = this.groundedYFor(this.currentSole, this.facing);
    }

    this.applyTransform();
    this.updateShadow();
  }

  // Contact shadow: transforms only. The puddle stays on the ground under the
  // robot's x (also while the robot hops) on a straight fit line of the turf
  // below it: the line adapts to the island's overall slope but ignores the
  // bumps, so the shadow never reacts to terrain irregularities. Nothing is
  // clipped, drawn, rebuilt or allocated here.
  updateShadow() {
    const shadow = this.shadow;
    const x = this.x;
    let n = 0;
    let su = 0;
    let sy = 0;
    let suu = 0;
    let suy = 0;
    for (let u = -SHADOW_FIT_HALF; u <= SHADOW_FIT_HALF; u += SHADOW_FIT_STEP) {
      const v = surfaceY(x + u);
      n += 1;
      su += u;
      sy += v;
      suu += u * u;
      suy += u * v;
    }
    // Straight line y = a + m * u through the sampled turf.
    const m = (n * suy - su * sy) / (n * suu - su * su);
    const a = (sy - m * su) / n;
    const y = a + SHADOW_DROP;
    const tilt = Math.atan(m);
    if (shadow.position.x !== x || shadow.position.y !== y) {
      shadow.position.set(x, y);
    }
    if (shadow.rotation !== tilt) shadow.rotation = tilt;
  }

  // Root height that seats a pose's real sole contour on the turf. Every
  // contact column is dropped onto the grass curve under its own world x, and
  // the rig takes the mean of those heights: the sole line is the least-squares
  // fit of the measured foot onto the grass under the footprint, so the surface
  // runs through the sole and the deviations split evenly above and below it.
  // Resting on the highest point (the old rule) buried the uphill foot in the
  // grass; resting on the lowest left the downhill foot hanging. The rig only
  // translates: no tilt, no stretch. Airborne poses have no contact patch and
  // keep the authored ground line at the body anchor.
  groundedYFor(profile, facing) {
    if (!profile) return surfaceY(this.x);
    const dir = facing * ART_FORWARD;
    let sum = 0;
    let count = 0;
    for (let i = 0; i < profile.length; i += 2) {
      const worldX = this.x + dir * RENDER_SCALE * profile[i];
      sum += surfaceY(worldX) - RENDER_SCALE * profile[i + 1];
      count += 1;
    }
    return count ? sum / count : surfaceY(this.x);
  }

  // Contact patch that will be on screen the instant a hop touches down, so
  // the landing check and the landing pose agree on the exact turf height.
  landingSole(dt) {
    if (this.attacking) {
      const index = Math.floor((this.attackTime + dt) * ATTACK_FPS);
      if (index < ATTACK_COUNT) return this.attackSoles?.[index] ?? null;
    }
    const running = Math.abs(this.vx) > RUN_ENTER_SPEED;
    return (running ? this.runSoles?.[0] : this.idleSoles?.[0]) ?? null;
  }

  applyTransform() {
    // Write only what changed: an idle robot no longer dirties its container
    // transform every frame. The pose itself is a single sprite; nothing in
    // the rig is rebuilt here.
    const scaleX = this.facing * ART_FORWARD * RENDER_SCALE;
    if (this.root.position.x !== this.x || this.root.position.y !== this.y) {
      this.root.position.set(this.x, this.y);
    }
    if (this.root.scale.x !== scaleX || this.root.scale.y !== RENDER_SCALE) {
      this.root.scale.set(scaleX, RENDER_SCALE);
    }
  }
}