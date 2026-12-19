// Attack button, fixed to the bottom-right corner.
//
// It uses the same responsive sizing and safe-area inset as the movement stick,
// but keeps its own wider hit ring so the thumb can find it without looking.
// Pressing (or Enter/Space when focused) fires the robot's one-shot punch and
// shows a short squash on the button. Releasing always clears the visual state,
// even if the pointer leaves the control, so the button can never stick down.

import { createPressControl } from './pressControl.js';

export function createAttackButton(onPress) {
  const button = document.createElement('div');
  button.className = 'attack-button';
  button.setAttribute('aria-hidden', 'true');
  // The saved UI pack has no punch/impact symbol, so the action is named in
  // plain words instead of reusing an unrelated icon (star, arrow, cross).
  button.textContent = 'Atacar';

  return createPressControl({
    zoneClass: 'attack-zone',
    label: 'Atacar',
    content: button,
    onPress,
  });
}