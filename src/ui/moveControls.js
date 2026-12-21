// Fixed movement stick for the robot.
//
// A compact joystick sits permanently in the bottom-left safe area. Pressing
// inside its generous hit ring grabs it; the base never moves and the knob
// follows the finger, clamped to a short throw. A small dead zone keeps a plain
// touch still, and the robot only receives input once the finger actually
// drags. Releasing clears the input immediately and the knob springs back; the
// character's own deceleration finishes the smooth stop.
//
// A/D and the arrow keys keep working on desktop. The stick occupies only its
// own corner, so the rest of the scene is untouched and the retry notices and
// host capsule keep their own layers.

const LEFT_KEYS = new Set(['ArrowLeft', 'a', 'A']);
const RIGHT_KEYS = new Set(['ArrowRight', 'd', 'D']);

// The stick's visual size is responsive (see the CSS), so the knob travel is
// derived from the rendered base instead of a fixed pixel value. This keeps the
// throw, dead zone and feel identical at every screen size.
const TRAVEL_RATIO = 34 / 112;
const DEAD_ZONE = 0.12; // fraction of the travel ignored around the centre

function keyDirection(key) {
  if (LEFT_KEYS.has(key)) return -1;
  if (RIGHT_KEYS.has(key)) return 1;
  return 0;
}

export function createMoveControls(onChange) {
  const zone = document.createElement('div');
  zone.className = 'move-stick-zone';
  zone.setAttribute('aria-hidden', 'true');

  const stick = document.createElement('div');
  stick.className = 'move-stick';
  stick.setAttribute('aria-hidden', 'true');
  const knob = document.createElement('div');
  knob.className = 'move-stick-knob';
  stick.appendChild(knob);
  zone.appendChild(stick);
  document.body.appendChild(zone);

  const keys = new Set();
  let pointerId = null;
  let centreX = 0;
  let centreY = 0;
  let touchValue = 0;
  let reported = 0;
  let maxRadius = 34;

  function keyValue() {
    let sum = 0;
    for (const key of keys) sum += keyDirection(key);
    return sum > 0 ? 1 : sum < 0 ? -1 : 0;
  }

  function emit() {
    // While a finger is down the stick owns the input, even at its centre;
    // otherwise the keyboard state is used.
    const value = pointerId !== null ? touchValue : keyValue();
    if (Math.abs(value - reported) < 0.001) return;
    reported = value;
    onChange(value);
  }

  function placeKnob(clientX, clientY) {
    let dx = clientX - centreX;
    let dy = clientY - centreY;
    const length = Math.hypot(dx, dy);
    if (length > maxRadius) {
      const scale = maxRadius / length;
      dx *= scale;
      dy *= scale;
    }
    knob.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
    return dx;
  }

  function release() {
    if (pointerId === null) return;
    const id = pointerId;
    pointerId = null;
    touchValue = 0;
    try {
      zone.releasePointerCapture(id);
    } catch {
      // Capture may already be gone; the input state is what matters.
    }
    stick.classList.remove('is-dragging');
    stick.classList.remove('is-active');
    zone.classList.remove('is-dragging');
    knob.style.transform = 'translate3d(0px, 0px, 0)';
    emit();
  }

  const onPointerDown = (event) => {
    if (pointerId !== null) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    pointerId = event.pointerId;
    try {
      zone.setPointerCapture(event.pointerId);
    } catch {
      // Some webviews refuse capture; the drag still works within the corner.
    }
    event.preventDefault();

    const rect = stick.getBoundingClientRect();
    centreX = rect.left + rect.width / 2;
    centreY = rect.top + rect.height / 2;
    maxRadius = rect.width > 0 ? rect.width * TRAVEL_RATIO : 34;
    touchValue = 0;
    stick.classList.add('is-dragging');
    stick.classList.add('is-active');
    zone.classList.add('is-dragging');
    // Follow the finger immediately, but do not move the robot until it drags.
    placeKnob(event.clientX, event.clientY);
    emit();
  };

  const onPointerMove = (event) => {
    if (event.pointerId !== pointerId) return;
    event.preventDefault();

    const dx = placeKnob(event.clientX, event.clientY);
    const tilt = Math.max(-1, Math.min(1, dx / maxRadius));
    const magnitude = Math.abs(tilt);
    let value = 0;
    if (magnitude > DEAD_ZONE) {
      // Small dead zone, then a linear ramp to full speed at the rim.
      value = Math.sign(tilt) * ((magnitude - DEAD_ZONE) / (1 - DEAD_ZONE));
    }
    if (Math.abs(value - touchValue) > 0.004) {
      touchValue = value;
      emit();
    }
  };

  const onPointerEnd = (event) => {
    if (event.pointerId !== pointerId) return;
    event.preventDefault();
    release();
  };

  const onKeyDown = (event) => {
    // The main menu is open: the game is not running yet, so ignore movement.
    if (document.body.classList.contains('in-menu')) return;
    const target = event.target;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
      return;
    }
    if (!keyDirection(event.key)) return;
    event.preventDefault();
    if (event.repeat) return;
    keys.add(event.key);
    emit();
  };

  const onKeyUp = (event) => {
    if (!keyDirection(event.key)) return;
    event.preventDefault();
    keys.delete(event.key);
    emit();
  };

  const reset = () => {
    keys.clear();
    release();
    emit();
  };
  const onVisibility = () => {
    if (document.hidden) reset();
  };

  zone.addEventListener('pointerdown', onPointerDown);
  zone.addEventListener('pointermove', onPointerMove);
  zone.addEventListener('pointerup', onPointerEnd);
  zone.addEventListener('pointercancel', onPointerEnd);
  zone.addEventListener('lostpointercapture', onPointerEnd);
  zone.addEventListener('contextmenu', (event) => event.preventDefault());
  zone.addEventListener('dragstart', (event) => event.preventDefault());
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', reset);
  document.addEventListener('visibilitychange', onVisibility);

  return {
    element: zone,
    destroy() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', reset);
      document.removeEventListener('visibilitychange', onVisibility);
      keys.clear();
      release();
      zone.remove();
    },
  };
}