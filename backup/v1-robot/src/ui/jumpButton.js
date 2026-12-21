// Jump button: the secondary action, fixed to the bottom-right corner.
//
// Same hit-testing and pressed-feedback rules as every corner control; the
// white depth button and the arrow icon come from the saved Kenney UI pack.

import { createPressControl } from './pressControl.js';

export function createJumpButton(onPress) {
  const button = document.createElement('div');
  button.className = 'jump-button';
  button.setAttribute('aria-hidden', 'true');

  return createPressControl({
    zoneClass: 'jump-zone',
    label: 'Saltar',
    content: button,
    onPress,
  });
}