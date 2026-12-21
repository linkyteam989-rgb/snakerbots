# Snakerbots — Cat ninja robot on the living island

2D landscape stage: the cat ninja robot walks, runs, jumps and slashes its sword on the animated pink-sky island. The previous Cobra Robot version is kept in `backup/v1-robot/` (see "Backup and revert").

## Gameplay
- The hero is a rigged character: 16 art parts (head, ears, eyes, mask, torso,
  upper/lower arms, gloves, sword, thighs, shins with boots) on a bone tree.
  Clips are procedural and eased: idle (breathing, ear twitch, blink), walk
  (partial stick, up to 300 design px/s), run (full stick, up to 600), a
  one-shot overhead sword slash (0.44 s) and a hop (tucked rise, reaching
  fall).
- Fixed stick bottom-left; actions bottom-right in the usual mobile-action
  layout: attack (primary, biggest, fist icon) in the corner, jump (secondary,
  smaller, up arrow) in a thumb arc above-left of it, hit rings never overlap; A/D also moves; the
  hero turns to face travel and stays on the island.
- The sword slash plays once (a press during the slash is ignored); jump is a
  grounded hop with impulse, gravity and a turf landing. Both keep movement
  and each other intact under rapid taps.
- Grounding: the rig root sits on the average turf height across the
  footprint, so the boots rest on slopes without floating.

## Scene
- Supplied pink-sky artwork softened offline, cover-scaled behind three
  parallax copies plus a drifting cloud layer.
- Island/props are code/textures (turf, dirt, trees, boulders, bushes) with
  authored idle motion; the pink -> lilac -> violet grade covers everything.
- Hero is centred on its feet, ~276 design px tall, in front of the island
  and under the grade. Its shadow is a hand-drawn cartoon puddle kept as
  artwork (cobra_shadow.svg -> cobra_shadow.png): one flat translucent plum
  puddle, no outline, no gradient, ~161 x 27 design px (drawn at scale 0.47). It is drawn
  directly above the island and below the hero, centred a few px below the
  turf surface under the hero's x so the soles rest on it. Its height and
  tilt come from a straight least-squares fit of the turf over a broad span
  (+-150 design px), so it adapts to the island's overall slope but ignores
  the bumps and never reacts to terrain irregularities (also while the hero
  hops) - position/rotation only, no mask.

## Two scenes
- Menu scene (first screen): DOM + CSS only. It uses only its own files
  (mainMenu.css, play-button.png, the Kenney panel PNGs, the 8-frame idle
  strip cat_menu.png via CSS). No WebGL context, no Pixi, no stage textures,
  no character rig, no game clock; the menu sprite animation runs on the
  browser compositor.
- Game scene: loaded on demand (dynamic import of src/game.js) when Play is
  pressed. main.js destroys the menu DOM first, then the game module, its
  control CSS, the WebGL renderer, the stage, the controls, the FPS meter and
  the streamed textures (backdrop, props, atlases) are created. The boot card
  covers the switch until the first stage frame is painted.

## Performance
- One ticker callback drives sky, props and hero (game scene only); delta shared; no per-frame
  allocations. Motion is transform-only (shadow = straight turf fit line,
  position/rotation write); island baked once; no stencil buffer, masks or filters; shadow,
  island and rig textures cached (loaded once, reused on retry); DOM UI built
  once, stick knob composited via translate3d + will-change; the rig writes
  only bone rotations/offsets each frame (no sprite swaps, no allocations).

## Files
- index.html — shell, SDK, boot fallback, asset notice, shared control metrics
  (:root: vmin sizes, hit rings, jump arc offset) and FPS meter CSS (top-left).
  It only links mainMenu.css; control styles are injected by the game scene.
- src/main.js — menu scene only: mounts the main menu, hides the boot layer,
  signals ready, and on Play destroys the menu and dynamically imports the
  game scene. src/hostInsets.js — safe-area/capsule CSS variables, shared by
  both scenes.
- src/game.js — game scene: control CSS, WebGL renderer, StageScene, controls,
  FPS meter, resize, first paint and asset streaming; retry handle.
- src/ui/mainMenu.js/.css — main menu: tall empty panel left, hero in the
  centre over a glowing cyan hologram base (light pool, bright core, faint
  light cone), square empty panel right, big centred Play button
  (assets/ui/play-button.png: painted blue plate with big PLAY lettering in
  the Luckiest Guy font). No particles: the base is flat CSS geometry (crisp
  ellipse outline, inner ring, scanlines, small core and a straight-edged
  light cone with scanlines). Panels are Kenney
  UI Pack PNGs nine-sliced with CSS border-image; the empty panels have no
  content. The hero plays the 8 idle frames of cat_menu.png (300 x 300
  cells, 6.7 fps) as a CSS sprite.
- src/config.js — design space, palette, island silhouette, prop layout.
- src/scene/StageScene.js — sync map then textures; ticker, hero, shadow
  layer, input, fit; src/scene/* — sky, grade, island, scenery, loading.
- src/character/cat.js — rig assembly and procedural clips (idle, walk, run,
  attack, jump), movement/jump physics, contact shadow placement and tilt.
  src/character/catRigData.js — generated rig data (parts, pivots, bones).
- src/robot/cobra.js — old Cobra Robot (atlas slicing, idle/run, punch, hop).
  It is no longer imported; it is kept so the backup can be restored.
- src/ui/moveControls.js/.css, pressControl.js, attackButton.js/.css,
  jumpButton.js/.css — responsive controls with shared press handling; all
  sized from vmin clamps and anchored to the safe-area insets.
- assets/characters/cat/ — rig part PNGs (16 parts) and cat_menu.png (idle
  strip for the menu), generated by tools/make_cat_rig.py.
- assets/characters/cobra/ — old Cobra Robot atlases (not used by the game
  now); cobra_shadow.svg/.png is still the shared contact shadow, exported by
  tools/render_cobra_shadow.py.
- assets/ui/kenney_ui_pack/ — Kenney UI Pack 2.0 (CC0): one white depth button
  for stick, attack and jump, plus the up arrow for jump.
- assets/ui/icons/punch.svg — hand-drawn cartoon fist glyph for the attack
  button: four digits only (three curled fingers with grooves and the thumb
  folded across the front), rounded tilted shapes, same rim/highlight/fill
  layers as the jump arrow (the UI pack has no punch symbol).
- assets/scene/tree.png — painted tree with three branches. tree-mid.png is
  the variant for the centre tree: tools/erase_tree_middle_branch.py erases
  the middle branch, its junction and its whole base (down to the trunk top)
  with a diffusion fill of the surrounding canopy green, then draws the new
  deep trunk-top outline between the two side branches.
- tools/make_play_button.py — draws assets/ui/play-button.png.
- tools/make_cat_rig.py — draws the rig parts, writes catRigData.js and
  cat_menu.png.

## Backup and revert
- backup/v1-robot/ — copy of the previous version (the Cobra Robot): index.html,
  src/, assets/characters/cobra/ and PROJECT_MAP.md. It is not loaded at run
  time and is not part of dist/.
- tools/restore_v1_robot.py — puts that backup back over the project and
  removes the cat-only files (assets/characters/cat/, src/character/). After
  it runs, sync dist/ and deploy again to publish the robot version.

## User rules
- Landscape caricature style; flat, defined cartoon shadow; painted background
  fills every viewport; main menu is the first screen; subtle colour grade, no
  drawn sun.
- Stable 60 FPS on mobile; non-blocking textures, never a blank screen;
  controls clear, comfortable and inside the safe area; preserve the art.