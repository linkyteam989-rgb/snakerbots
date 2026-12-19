# Snakerbots — Cobra Robot on the living island

2D landscape stage: the Cobra Robot runs, jumps and punches on the animated pink-sky island.

## Gameplay
- Idle/run poses crossfade; the saved rig has no jump clip, so the hop fades
  in, alternates two airborne poses with short blends, then holds the last.
- Fixed stick bottom-left; jump + attack bottom-right; A/D also moves; the
  robot turns to face travel and stays on the island.
- Punch plays once; jump is a grounded hop with impulse, gravity and a turf
  landing. Both keep movement and each other intact under rapid taps.
- Feet use each frame's measured sole contour least-squares fitted onto the
  turf curve (no tilt), so the grass runs through the sole instead of burying
  or hanging it; the hop lands on the landing pose's sole height.

## Scene
- Supplied pink-sky artwork softened offline, cover-scaled behind three
  parallax copies plus a drifting cloud layer.
- Island/props are code/textures (turf, dirt, trees, boulders, bushes) with
  authored idle motion; the pink -> lilac -> violet grade covers everything.
- Robot is centred on his feet, ~268 design px tall, in front of the island
  and under the grade. Its shadow is a flat, opaque cartoon blob (generated
  texture, crisp edge, hand-wobbled silhouette, dark palette green) drawn
  directly above the island and below the robot; a precomputed track table
  (src/robot/shadowTrack.js) gives its centre y and tilt per x so the blob
  always sits inside the grass band - position/rotation only, no mask.

## Performance
- One ticker callback drives sky, props and robot; delta shared; no per-frame
  allocations. Motion is transform-only (shadow = table lookup + transform
  write); island baked once; no stencil buffer, masks or filters; shadow,
  island and atlas textures cached (loaded once, reused on retry); DOM UI built
  once, stick knob composited via translate3d + will-change.

## Files
- index.html — shell, SDK, boot fallback, asset notice, control/FPS CSS.
- src/main.js — renderer + stage boot, controls and FPS meter, no menu.
- src/config.js — design space, palette, island silhouette, prop layout.
- src/scene/StageScene.js — sync map then textures; ticker, robot, shadow
  layer, input, fit; src/scene/* — sky, grade, island, scenery, loading.
- src/robot/cobra.js — atlas slicing; idle/run, one-shot punch, grounded hop;
  src/robot/shadowTrack.js — generated shadow placement table.
- src/ui/moveControls.js/.css, pressControl.js, attackButton.js/.css,
  jumpButton.js/.css — responsive controls with shared press handling.
- assets/characters/cobra/ — idle/run + punch atlases; hop reuses run poses;
  cobra_shadow.png from tools/generate_cobra_shadow.py (also writes
  src/robot/shadowTrack.js).
- assets/ui/kenney_ui_pack/ — Kenney UI Pack 2.0 (CC0): one white depth button
  for stick, attack and jump; pack has no punch icon, so attack is labelled.

## User rules
- Landscape caricature style; flat, defined cartoon shadow; painted background
  fills every viewport; no menu; subtle colour grade, no drawn sun.
- Stable 60 FPS on mobile; non-blocking textures, never a blank screen;
  controls clear, comfortable and inside the safe area; preserve the art.