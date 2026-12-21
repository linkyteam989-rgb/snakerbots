// First screen: main menu, shown before the game.
//
// Layout follows the supplied sketch: a tall empty panel on the left, the
// character (the cat ninja robot, the game's hero) in the centre over a
// glowing hologram base, a square empty panel on the right, and a big Play
// button centred at the bottom that reveals the stage. There are no floating
// particles; the hologram base is pure geometry drawn in CSS. The
// panels are deliberately empty. The
// panels use Kenney UI Pack images as nine-slices through CSS border-image,
// and the Play button is one painted PNG (assets/ui/play-button.png: blue
// plate and PLAY lettering in the Luckiest Guy font). The character uses its
// own art: 8 idle frames (cat_menu.png, 300 x 300 cells) played as a CSS
// sprite animation.
//
// The menu is its own scene: DOM and CSS only, with no game renderer, game
// clock or stage textures. When Play is pressed the menu is destroyed and
// src/main.js boots the separate game scene (src/game.js) on demand. While
// the menu is open the body carries the `in-menu` class, so keyboard
// movement stays ignored even before the game controls exist.

export function createMainMenu({ onPlay = null, mount = document.body } = {}) {
  const root = document.createElement('section');
  root.id = 'main-menu';
  root.className = 'main-menu';
  root.setAttribute('aria-label', 'Snakerbots, menú principal');

  const stage = document.createElement('div');
  stage.className = 'main-menu__stage';

  // Empty panels: no text, no icons, hidden from assistive tech.
  const leftPanel = document.createElement('aside');
  leftPanel.className = 'main-menu__panel main-menu__panel--left';
  leftPanel.setAttribute('aria-hidden', 'true');

  const center = document.createElement('div');
  center.className = 'main-menu__center';
  const character = document.createElement('div');
  character.className = 'main-menu__hero';
  character.setAttribute('role', 'img');
  character.setAttribute('aria-label', 'Gato ninja');
  // Hologram light pool behind the character; purely decorative.
  const shadow = document.createElement('div');
  shadow.className = 'main-menu__base';
  shadow.setAttribute('aria-hidden', 'true');
  const sprite = document.createElement('div');
  sprite.className = 'main-menu__hero-sprite';
  character.append(shadow, sprite);
  center.append(character);

  const rightPanel = document.createElement('aside');
  rightPanel.className = 'main-menu__panel main-menu__panel--right';
  rightPanel.setAttribute('aria-hidden', 'true');

  stage.append(leftPanel, center, rightPanel);

  const play = document.createElement('button');
  play.type = 'button';
  play.className = 'main-menu__play';
  play.textContent = 'Play';
  play.addEventListener('click', () => {
    if (root.hidden) return;
    root.hidden = true;
    document.body.classList.remove('in-menu');
    if (typeof onPlay === 'function') onPlay();
  });

  root.append(stage, play);
  mount.appendChild(root);
  document.body.classList.add('in-menu');

  return {
    root,
    show() {
      root.hidden = false;
      document.body.classList.add('in-menu');
    },
    hide() {
      root.hidden = true;
      document.body.classList.remove('in-menu');
    },
    destroy() {
      root.remove();
      document.body.classList.remove('in-menu');
    },
  };
}
