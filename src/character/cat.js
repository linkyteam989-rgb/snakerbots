// Cat ninja robot: the player character (replaces the old Cobra Robot).
//
// The character art is cut into rig parts (assets/characters/cat/*.png, built
// by tools/make_cat_rig.py) and assembled here as a small bone tree: hips,
// torso, head with ears and eyes, two arms, a sword and two legs. Every clip
// (idle, walk, run, attack, jump) is procedural: the update writes target
// angles per bone for the current state, and the bones ease toward them, so
// state changes crossfade without extra sprite layers.
//
// Canvas coordinates: the art is drawn in a 600 x 600 box. The rig root sits
// at the soles (root pivot 270, 562) and the whole rig is scaled so the
// character is ~276 design px tall, in line with the 360 px trees.
//
// Coordinates in this file: design units (1440 x 810). The stage world
// container scales the whole scene to the viewport.

import * as PIXI from '../../vendor/pixi/pixi.min.mjs';
import { ISLAND } from '../config.js';
import { surfaceY } from '../scene/island.js';
import { CAT_RIG } from './catRigData.js';

// Contact shadow: the same hand-drawn cartoon puddle as before, kept as
// artwork (assets/characters/cobra/cobra_shadow.svg -> cobra_shadow.png).
const SHADOW_PATH = 'assets/characters/cobra/cobra_shadow.png';
const SHADOW_SCALE = 0.47;
const SHADOW_DROP = 5;
const SHADOW_FIT_HALF = 150;
const SHADOW_FIT_STEP = 10;

// Scale: the canvas is 520 px tall from the ear tips (y = 42) to the soles
// (y = 562, the rig root). 276 design px tall keeps the hero in scale with
// the island and the trees.
const CANVAS_HEIGHT = 520;
const TARGET_HEIGHT = 276;
const SCALE = TARGET_HEIGHT / CANVAS_HEIGHT;
const ROOT_X = CAT_RIG.root.x;
const ROOT_Y = CAT_RIG.root.y;

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

const BONE_NAMES = [
  'body', 'head', 'earL', 'earR',
  'armLUpper', 'armLLower', 'armRUpper', 'armRLower', 'sword',
  'legLUpper', 'legLLower', 'legRUpper', 'legRLower',
];

// ---- movement --------------------------------------------------------------
const MOVE_SPEED = 600; // design px / second at full stick
const ACCEL = 900;
const DECEL = 1500;
const RUN_ON_SPEED = 300; // walk below this, run above it
const RUN_KEEP_SPEED = 240; // hysteresis so the clip never flickers
const WALK_MIN_SPEED = 12; // below this the walk settles to idle
const FACING_DEADZONE = 0.2;

const JUMP_SPEED = 1020;
const GRAVITY = 2800;
const MAX_FALL_SPEED = 2200;

const START_X = 690;
const BOUNDS = { min: ISLAND.left + 112, max: ISLAND.right - 112 };
const GROUND_SINK = 1.5; // design px the soles sit into the turf

// Attack: one overhead sword slash. The keyframes are [rot, dx, dy] per bone
// in canvas units; the pose is interpolated between them over ATTACK_SECONDS.
const ATTACK_SECONDS = 0.44;
const ATTACK_KEYS = [
  { u: 0.0, pose: {} },
  {
    u: 0.3,
    pose: {
      armRUpper: [-84, 0, -2], armRLower: [-30, 0, 0], sword: [22, 0, 0],
      body: [-7, -5, 2], head: [5, 0, 0],
      armLUpper: [28, 0, 0], armLLower: [-20, 0, 0],
      legLUpper: [8, 0, 0], legLLower: [8, 0, 0],
      legRUpper: [-8, 0, 0], legRLower: [8, 0, 0],
      earL: [-8, 0, 0], earR: [-8, 0, 0],
    },
  },
  {
    u: 0.52,
    pose: {
      armRUpper: [62, 0, 0], armRLower: [24, 0, 0], sword: [46, 0, 0],
      body: [14, 14, 10], head: [-10, 0, 0],
      armLUpper: [46, 0, 0], armLLower: [-34, 0, 0],
      legLUpper: [-30, 0, 0], legLLower: [24, 0, 0],
      legRUpper: [24, 0, 0], legRLower: [20, 0, 0],
      earL: [7, 0, 0], earR: [7, 0, 0],
    },
  },
  { u: 1.0, pose: {} },
];

const IDLE_CYCLE = 2.6; // seconds per breathing loop
const BLINK_HALF = 0.045;
const BLINK_AT = 0.28;

function smoothstep(t) {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}

function bump(t, center, half) {
  const d = Math.abs(t - center);
  if (d >= half) return 0;
  return 0.5 * (1 + Math.cos((Math.PI * d) / half));
}

function clearPose(pose) {
  for (let i = 0; i < BONE_NAMES.length; i += 1) {
    const p = pose[BONE_NAMES[i]];
    p[0] = 0;
    p[1] = 0;
    p[2] = 0;
  }
}

function add(pose, bone, rot, dx = 0, dy = 0) {
  const p = pose[bone];
  p[0] += rot;
  p[1] += dx;
  p[2] += dy;
}

// ---- clips -----------------------------------------------------------------
function poseIdle(pose, time) {
  const phase = (time % IDLE_CYCLE) / IDLE_CYCLE;
  const w = (phase - Math.floor(phase)) * TAU;
  const s = Math.sin(w);
  const s2 = Math.sin(w + 0.7);
  const s3 = Math.sin(w + 1.1);
  add(pose, 'body', 1.0 * s, 0, 2.2 * s);
  add(pose, 'head', 2.0 * s2);
  add(pose, 'earL', -9 * bump(phase, 0.56, 0.07));
  add(pose, 'earR', 8 * bump(phase, 0.63, 0.07));
  add(pose, 'armLUpper', 2.5 * s);
  add(pose, 'armLLower', 2.0 * s2);
  add(pose, 'armRUpper', -1.6 * s);
  add(pose, 'armRLower', 1.4 * s2);
  add(pose, 'sword', 3.0 * s3);
}

function poseWalk(pose, p, k) {
  const A = 24 * k;
  const K = 40 * k;
  const B = 16 * k;
  const s = Math.sin(p);
  add(pose, 'legLUpper', -A * s);
  add(pose, 'legRUpper', A * s);
  add(pose, 'legLLower', K * Math.max(0, Math.sin(p - 0.5)));
  add(pose, 'legRLower', K * Math.max(0, Math.sin(p + Math.PI - 0.5)));
  add(pose, 'armLUpper', B * s);
  add(pose, 'armLLower', -8 - 5 * s);
  add(pose, 'armRUpper', 2 - 0.3 * B * s);
  add(pose, 'armRLower', 4 * Math.sin(p + 0.8));
  add(pose, 'sword', -4 + 6 * Math.sin(p + 1.0));
  add(pose, 'body', 4, 3, 12 * s * s);
  add(pose, 'head', -3 + 1.5 * Math.sin(2 * p), 0, -1.5 * Math.sin(2 * p));
  add(pose, 'earL', -4 - 3 * Math.sin(2 * p));
  add(pose, 'earR', -4 - 3 * Math.sin(2 * p + 0.4));
}

function poseRun(pose, p) {
  const A = 50;
  const K = 86;
  const B = 48;
  const s = Math.sin(p);
  add(pose, 'legLUpper', -A * s - 6);
  add(pose, 'legRUpper', A * s - 6);
  add(pose, 'legLLower', 8 + K * Math.max(0, Math.sin(p - 0.55)));
  add(pose, 'legRLower', 8 + K * Math.max(0, Math.sin(p + Math.PI - 0.55)));
  add(pose, 'armLUpper', B * s + 6);
  add(pose, 'armLLower', -46 - 14 * s);
  add(pose, 'armRUpper', -12 + 9 * s);
  add(pose, 'armRLower', -8 + 7 * Math.sin(p + 0.6));
  add(pose, 'sword', -14 + 10 * Math.sin(p + 1.1));
  add(pose, 'body', 14, 7, 10 + 24 * s * s);
  add(pose, 'head', -9 + 2 * Math.sin(2 * p), -2, -2 * Math.sin(2 * p));
  add(pose, 'earL', -14 - 4 * Math.sin(2 * p));
  add(pose, 'earR', -14 - 4 * Math.sin(2 * p + 0.5));
}

function poseAir(pose, vy) {
  if (vy < 0) {
    // Rising: knees tucked up, sword arm raised.
    add(pose, 'legLUpper', -26);
    add(pose, 'legLLower', 46);
    add(pose, 'legRUpper', 10);
    add(pose, 'legRLower', 30);
    add(pose, 'armLUpper', -40);
    add(pose, 'armLLower', -30);
    add(pose, 'armRUpper', -34);
    add(pose, 'armRLower', -16);
    add(pose, 'sword', -24);
    add(pose, 'body', 8, 0, 2);
    add(pose, 'head', -4);
    add(pose, 'earL', -8);
    add(pose, 'earR', -8);
  } else {
    // Falling: legs reach for the ground, arms open a little.
    add(pose, 'legLUpper', -12);
    add(pose, 'legLLower', 16);
    add(pose, 'legRUpper', 12);
    add(pose, 'legRLower', 18);
    add(pose, 'armLUpper', -16);
    add(pose, 'armLLower', -10);
    add(pose, 'armRUpper', -12);
    add(pose, 'armRLower', -4);
    add(pose, 'sword', -8);
    add(pose, 'body', 4, 0, 2);
    add(pose, 'head', -2);
    add(pose, 'earL', -5);
    add(pose, 'earR', -5);
  }
}

function sampleAttack(u) {
  let i = 0;
  while (i < ATTACK_KEYS.length - 2 && u > ATTACK_KEYS[i + 1].u) i += 1;
  const a = ATTACK_KEYS[i];
  const b = ATTACK_KEYS[i + 1];
  const f = smoothstep((u - a.u) / (b.u - a.u));
  return { a, b, f };
}

function poseAttack(pose, u) {
  const { a, b, f } = sampleAttack(Math.min(1, Math.max(0, u)));
  for (let i = 0; i < BONE_NAMES.length; i += 1) {
    const name = BONE_NAMES[i];
    const va = a.pose[name] ?? [0, 0, 0];
    const vb = b.pose[name] ?? [0, 0, 0];
    const p = pose[name];
    p[0] = va[0] + (vb[0] - va[0]) * f;
    p[1] = va[1] + (vb[1] - va[1]) * f;
    p[2] = va[2] + (vb[2] - va[2]) * f;
  }
}

export class CatCharacter {
  constructor() {
    this.root = new PIXI.Container();
    this.root.visible = false;

    // Rig wrapper: shifts the canvas so the rig root (soles) sits at the
    // container origin, then the bones live in canvas coordinates.
    this.rig = new PIXI.Container();
    this.rig.position.set(-ROOT_X, -ROOT_Y);
    this.root.addChild(this.rig);

    this.bones = {};
    this.sprites = {};
    this.eyeL = null;
    this.eyeR = null;

    this.shadow = new PIXI.Sprite();
    this.shadow.anchor.set(0.5, 0.5);
    this.shadow.visible = false;

    this.loaded = false;
    this.loadPromise = null;
    this.textures = null;
    this.shadowTexture = null;

    // Current pose values (eased toward the target every frame).
    this.pose = {};
    this.current = {};
    for (let i = 0; i < BONE_NAMES.length; i += 1) {
      const name = BONE_NAMES[i];
      this.pose[name] = [0, 0, 0];
      this.current[name] = { rot: 0, dx: 0, dy: 0 };
    }

    this.x = START_X;
    this.y = 0;
    this.vx = 0;
    this.vy = 0;
    this.grounded = true;
    this.input = 0;
    this.facing = 1;
    this.time = 0;
    this.mode = 'idle';
    this.groundedMode = 'idle';
    this.walkPhase = 0;
    this.runPhase = 0;
    this.attacking = false;
    this.attackTime = 0;
    this.stiffness = 22;

    this.y = this.groundYAt(this.x);
    this.root.position.set(this.x, this.y);
    this.updateShadow();
  }

  async load() {
    if (this.loaded) return true;
    if (this.loadPromise) return this.loadPromise;
    this.loadPromise = this.loadOnce()
      .catch((error) => {
        console.error('[CatCharacter] rig load failed', error);
        return false;
      })
      .finally(() => {
        this.loadPromise = null;
      });
    return this.loadPromise;
  }

  async loadOnce() {
    const parts = CAT_RIG.parts;
    const names = Object.keys(parts);
    const urls = names.map((n) => new URL(parts[n].src, document.baseURI).href);
    const shadowUrl = new URL(SHADOW_PATH, document.baseURI).href;

    const [partTextures, shadowTexture] = await Promise.all([
      this.textures ?? Promise.all(urls.map((u) => PIXI.Assets.load(u))),
      this.shadowTexture ?? PIXI.Assets.load(shadowUrl).catch((error) => {
        // Shading only: without it the character still plays.
        console.warn('[CatCharacter] shadow texture unavailable', error);
        return null;
      }),
    ]);
    if (!partTextures || partTextures.length !== names.length) {
      throw new Error('rig textures missing');
    }
    this.textures = partTextures;
    const byName = {};
    for (let i = 0; i < names.length; i += 1) {
      const tex = partTextures[i];
      try {
        tex.source.scaleMode = 'linear';
        tex.source.autoGenerateMipmaps = false;
      } catch {
        // Filtering is a quality preference only.
      }
      byName[names[i]] = tex;
    }

    if (!this.bones.body) this.buildRig(byName);

    if (shadowTexture) {
      if (this.shadow.texture !== shadowTexture) {
        try {
          shadowTexture.source.scaleMode = 'linear';
          shadowTexture.source.autoGenerateMipmaps = false;
        } catch {
          // Same quality-only preference.
        }
        this.shadow.texture = shadowTexture;
        this.shadow.scale.set(SHADOW_SCALE);
      }
      this.shadow.visible = true;
    }
    this.shadowTexture = shadowTexture ?? this.shadowTexture;

    this.loaded = true;
    this.root.visible = true;
    this.y = this.groundYAt(this.x);
    this.applyRoot();
    this.updateShadow();
    return true;
  }

  buildRig(textures) {
    const bones = CAT_RIG.bones;
    // One container per bone, pivoted at its joint (canvas coordinates).
    for (const name of Object.keys(bones)) {
      if (name === 'root') continue;
      const bone = new PIXI.Container();
      const p = bones[name].pivot;
      const pp = bones[bones[name].parent].pivot;
      bone.position.set(p[0] - pp[0], p[1] - pp[1]);
      this.bones[name] = bone;
    }
    const added = new Set();
    const containerOf = (name) => (bones[name].parent === 'root' ? this.rig : this.bones[bones[name].parent]);
    const addChain = (name) => {
      if (name === 'root' || added.has(name)) return;
      addChain(bones[name].parent);
      containerOf(name).addChild(this.bones[name]);
      added.add(name);
    };

    // Sprites are mounted back to front; each bone container is inserted the
    // first time one of its children needs it, so the z-order of the list is
    // kept exactly (legs, torso, arms, sword, head, ears, eyes, mask).
    for (const entry of CAT_RIG.sprites) {
      const part = CAT_RIG.parts[entry.part];
      const boneName = entry.bone;
      addChain(boneName);
      const tex = textures[entry.part];
      const sprite = new PIXI.Sprite(tex);
      const pivot = bones[boneName].pivot;
      sprite.anchor.set((part.px - part.x) / part.w, (part.py - part.y) / part.h);
      sprite.position.set(part.px - pivot[0], part.py - pivot[1]);
      this.bones[boneName].addChild(sprite);
      this.sprites[entry.part] = sprite;
    }
    this.eyeL = this.sprites.eyeL;
    this.eyeR = this.sprites.eyeR;
  }

  setInput(direction) {
    const value = Number.isFinite(direction) ? Math.max(-1, Math.min(1, direction)) : 0;
    this.input = Math.abs(value) < 0.001 ? 0 : value;
  }

  jump() {
    if (!this.loaded || !this.grounded) return false;
    this.grounded = false;
    this.vy = -JUMP_SPEED;
    return true;
  }

  attack() {
    if (!this.loaded || this.attacking) return false;
    this.attacking = true;
    this.attackTime = 0;
    return true;
  }

  update(dt) {
    if (!this.loaded || !(dt > 0)) return;
    this.time += dt;

    // ---- horizontal control (unchanged from the robot controller) ----------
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
    if (Math.abs(this.input) >= FACING_DEADZONE) {
      this.facing = Math.sign(this.input);
    }

    // ---- vertical control: grounded follow or hop arc ----------------------
    if (this.grounded) {
      this.vy = 0;
      this.y = this.groundYAt(this.x);
    } else {
      this.vy = Math.min(MAX_FALL_SPEED, this.vy + GRAVITY * dt);
      this.y += this.vy * dt;
      if (this.vy > 0) {
        const landing = this.groundYAt(this.x);
        if (this.y >= landing) {
          this.y = landing;
          this.vy = 0;
          this.grounded = true;
        }
      }
    }

    // ---- attack timer ------------------------------------------------------
    if (this.attacking) {
      this.attackTime += dt;
      if (this.attackTime >= ATTACK_SECONDS) {
        this.attacking = false;
        this.attackTime = 0;
      }
    }

    // ---- state selection ---------------------------------------------------
    const speed = Math.abs(this.vx);
    if (!this.grounded) {
      this.mode = 'air';
    } else if (this.attacking) {
      this.mode = 'attack';
    } else {
      if (this.groundedMode === 'run') {
        this.groundedMode = speed > RUN_KEEP_SPEED ? 'run' : speed > WALK_MIN_SPEED ? 'walk' : 'idle';
      } else if (speed > RUN_ON_SPEED) {
        this.groundedMode = 'run';
      } else if (speed > WALK_MIN_SPEED) {
        this.groundedMode = 'walk';
      } else {
        this.groundedMode = 'idle';
      }
      this.mode = this.groundedMode;
    }

    // ---- clips -------------------------------------------------------------
    if (this.mode === 'walk') {
      const cadence = Math.min(2.1, Math.max(0.9, speed / 210));
      this.walkPhase = (this.walkPhase + dt * cadence * TAU) % TAU;
    } else if (this.mode === 'run') {
      const cadence = Math.min(2.4, Math.max(1.5, speed / 320));
      this.runPhase = (this.runPhase + dt * cadence * TAU) % TAU;
    }

    const pose = this.pose;
    clearPose(pose);
    if (this.mode === 'attack') {
      poseAttack(pose, this.attackTime / ATTACK_SECONDS);
      this.stiffness = 34;
    } else if (this.mode === 'air') {
      poseAir(pose, this.vy);
      this.stiffness = 16;
    } else if (this.mode === 'run') {
      poseRun(pose, this.runPhase);
      this.stiffness = 24;
    } else if (this.mode === 'walk') {
      const k = Math.min(1, Math.max(0.35, speed / RUN_ON_SPEED));
      poseWalk(pose, this.walkPhase, k);
      this.stiffness = 22;
    } else {
      poseIdle(pose, this.time);
      this.stiffness = 14;
    }

    // ---- ease bones toward the target pose and write transforms ------------
    const k = 1 - Math.exp(-dt * this.stiffness);
    const bones = CAT_RIG.bones;
    for (let i = 0; i < BONE_NAMES.length; i += 1) {
      const name = BONE_NAMES[i];
      const cur = this.current[name];
      const tgt = pose[name];
      cur.rot += (tgt[0] - cur.rot) * k;
      cur.dx += (tgt[1] - cur.dx) * k;
      cur.dy += (tgt[2] - cur.dy) * k;
      const bone = this.bones[name];
      bone.rotation = cur.rot * DEG;
      const p = bones[name].pivot;
      const pp = bones[bones[name].parent].pivot;
      bone.position.set(p[0] - pp[0] + cur.dx, p[1] - pp[1] + cur.dy);
    }

    // Blink: a quick close of both eyes once per idle loop (and while the
    // body is still on the ground).
    const phase = (this.time % IDLE_CYCLE) / IDLE_CYCLE;
    const blink = this.grounded && !this.attacking ? bump(phase, BLINK_AT, BLINK_HALF) : 0;
    if (this.eyeL) this.eyeL.scale.y = 1 - 0.88 * blink;
    if (this.eyeR) this.eyeR.scale.y = 1 - 0.88 * blink;

    this.applyRoot();
    this.updateShadow();
  }

  // Ground height under the feet: average of the turf across the footprint,
  // so the character sits on slopes without one boot floating.
  groundYAt(x) {
    return (surfaceY(x - 24) + surfaceY(x) + surfaceY(x + 24)) / 3 + GROUND_SINK;
  }

  applyRoot() {
    if (this.root.position.x !== this.x || this.root.position.y !== this.y) {
      this.root.position.set(this.x, this.y);
    }
    const scaleX = this.facing * SCALE;
    if (this.root.scale.x !== scaleX || this.root.scale.y !== SCALE) {
      this.root.scale.set(scaleX, SCALE);
    }
  }

  // Contact shadow: straight least-squares fit of the turf under the feet
  // (same rule as the previous character). Position and rotation only.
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
    const m = (n * suy - su * sy) / (n * suu - su * su);
    const a = (sy - m * su) / n;
    const y = a + SHADOW_DROP;
    const tilt = Math.atan(m);
    if (shadow.position.x !== x || shadow.position.y !== y) {
      shadow.position.set(x, y);
    }
    if (shadow.rotation !== tilt) shadow.rotation = tilt;
  }
}
