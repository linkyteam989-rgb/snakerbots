// Attack button: the primary action, raised above-left of the bottom-right
// corner button (jump).
//
// It uses the shared responsive sizing and safe-area inset of the corner
// controls, but keeps its own wider hit ring so the thumb can find it without
// looking. The face shows a punch glyph (a fist icon, drawn as an asset in
// assets/ui/icons/punch.svg) instead of a text label; screen readers still get
// the 'Atacar' name from the surrounding press zone. Pressing (or Enter/Space
// when focused) fires the robot's one-shot punch and shows a short squash on
// the button. Releasing always clears the visual state, even if the pointer
// leaves the control, so the button can never stick down.

import { createPressControl } from './pressControl.js';

export function createAttackButton(onPress) {
  const button = document.createElement('div');
  button.className = 'attack-button';
  button.setAttribute('aria-hidden', 'true');

  return createPressControl({
    zoneClass: 'attack-zone',
    label: 'Atacar',
    content: button,
    onPress,
  });
}