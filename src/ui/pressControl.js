// Shared press handling for the corner action buttons.
//
// Both the attack and jump controls are fixed hit zones containing their own
// artwork. This module owns the one tricky part: turning pointer and keyboard
// input into exactly one press, and always clearing the pressed state even when
// the finger leaves the control or the window loses focus. The pressed class
// is set on the zone so each button's stylesheet can animate its own artwork.

export function createPressControl({ zoneClass, label, content = null, onPress }) {
  const zone = document.createElement('div');
  zone.className = zoneClass;
  zone.setAttribute('role', 'button');
  zone.setAttribute('aria-label', label);
  zone.tabIndex = 0;
  if (content) zone.appendChild(content);
  document.body.appendChild(zone);

  let activePointer = null;
  let pressed = false;

  function press() {
    // One press per physical action: a second pointerdown or a repeated key
    // must not fire the action twice while the control is still held.
    if (pressed) return;
    pressed = true;
    zone.classList.add('is-pressed');
    onPress();
  }

  function release() {
    activePointer = null;
    pressed = false;
    zone.classList.remove('is-pressed');
  }

  const onPointerDown = (event) => {
    if (activePointer !== null) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    activePointer = event.pointerId;
    try {
      zone.setPointerCapture(event.pointerId);
    } catch {
      // Capture is a convenience; the window handlers still clear the press.
    }
    press();
  };

  const onPointerEnd = (event) => {
    if (event.pointerId !== activePointer) return;
    release();
  };

  const onKeyDown = (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    if (event.repeat) return;
    press();
  };

  const onKeyUp = (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    release();
  };

  const onContextMenu = (event) => event.preventDefault();

  zone.addEventListener('pointerdown', onPointerDown);
  zone.addEventListener('pointerup', onPointerEnd);
  zone.addEventListener('pointercancel', onPointerEnd);
  zone.addEventListener('lostpointercapture', onPointerEnd);
  zone.addEventListener('keydown', onKeyDown);
  zone.addEventListener('keyup', onKeyUp);
  zone.addEventListener('contextmenu', onContextMenu);
  window.addEventListener('pointerup', onPointerEnd);
  window.addEventListener('pointercancel', onPointerEnd);
  window.addEventListener('blur', release);

  return {
    element: zone,
    destroy() {
      zone.removeEventListener('pointerdown', onPointerDown);
      zone.removeEventListener('pointerup', onPointerEnd);
      zone.removeEventListener('pointercancel', onPointerEnd);
      zone.removeEventListener('lostpointercapture', onPointerEnd);
      zone.removeEventListener('keydown', onKeyDown);
      zone.removeEventListener('keyup', onKeyUp);
      zone.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('pointerup', onPointerEnd);
      window.removeEventListener('pointercancel', onPointerEnd);
      window.removeEventListener('blur', release);
      release();
      zone.remove();
    },
  };
}