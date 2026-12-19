// Tiny live FPS readout in the bottom corner.
//
// Driven by the stage's single frame callback: one sample per rendered frame,
// no extra ticker and no allocations. The number is the average of the last
// few frame deltas, refreshed on every frame, so a stutter is visible almost
// immediately instead of being hidden by a long smoothing window. DOM text is
// only rewritten when the rounded value actually changes.

const WINDOW = 12; // frames (~0.2 s at 60 fps): responsive but still legible
const RESUME_GAP_MS = 1000;

// Prebuilt labels: a fluctuating readout must never allocate a new string on a
// frame. Values above the common refresh range fall back to one template that
// only runs when the number actually changes.
const FPS_LABELS = Array.from({ length: 241 }, (_, i) => `${i} FPS`);

export function createFpsMeter() {
  const el = document.createElement('div');
  el.id = 'fps-meter';
  el.setAttribute('aria-hidden', 'true');
  document.body.appendChild(el);

  const samples = new Float64Array(WINDOW);
  let index = 0;
  let count = 0;
  let total = 0;
  let shown = -1;

  function tick(deltaMS) {
    if (!(deltaMS > 0)) return;

    // A backgrounded tab pauses rAF; restart the sample window instead of
    // showing the gap as a real frame time.
    if (deltaMS > RESUME_GAP_MS) {
      index = 0;
      count = 0;
      total = 0;
      return;
    }

    // Running sum: the window average costs no loop and no allocation.
    if (count === WINDOW) total -= samples[index];
    samples[index] = deltaMS;
    total += deltaMS;
    index = (index + 1) % WINDOW;
    if (count < WINDOW) count += 1;
    if (count < 4) return;
    if (!(total > 0)) return;

    const fps = (count * 1000) / total;
    const rounded = Math.max(0, Math.round(fps));
    if (rounded === shown) return;
    shown = rounded;
    el.textContent = rounded < FPS_LABELS.length ? FPS_LABELS[rounded] : `${rounded} FPS`;
  }

  return { el, tick };
}