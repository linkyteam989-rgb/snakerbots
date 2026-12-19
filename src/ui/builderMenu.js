import { BUILDERS } from '../config.js';
import { applyNineSlice } from './nineSlice.js';
import { linkyFigureSVG, linkyAvatarSVG } from './linkyArt.js';

// Simple placeholder doll: pink/lilac fills and ink outlines, limbs as plain
// strokes. The head/torso fill follows the selected builder's tint via the
// --figure-tint custom property set on the screen root.
const FIGURE_SVG = `
  <svg class="character-svg" viewBox="0 0 160 224" role="img" aria-label="Figura de builder placeholder">
    <g stroke="#101416" stroke-width="7" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="80" cy="50" r="30" fill="var(--figure-tint, #ffc4de)" />
      <rect x="56" y="88" width="48" height="72" rx="24" fill="var(--figure-tint, #ffc4de)" />
      <line x1="80" y1="80" x2="80" y2="92" stroke-width="9" />
      <line x1="58" y1="108" x2="27" y2="150" stroke-width="9" />
      <line x1="102" y1="108" x2="133" y2="150" stroke-width="9" />
      <line x1="70" y1="158" x2="62" y2="212" stroke-width="9" />
      <line x1="90" y1="158" x2="98" y2="212" stroke-width="9" />
    </g>
  </svg>`;

// Builds the initial menu as a standalone screen with its own opaque backdrop.
// Layout follows the supplied sketch: tall builder list on the left, the
// selected builder on an oval platform in the centre, a square info panel on
// the right and a rounded Play button in the bottom-right corner. Linky
// (builder 01) is a finished code-drawn vector character; the remaining roster
// entries still show the plain placeholder doll. Leaving the menu reveals the
// stage.
export function createBuilderMenu({
  builders = BUILDERS,
  mount = document.body,
  onEnterStage = null,
  onMenuOpen = null,
} = {}) {
  const root = document.createElement('section');
  root.id = 'menu-screen';
  root.className = 'menu-screen';
  root.setAttribute('aria-label', 'Selección de builder');
  root.style.setProperty('--figure-tint', builders[0]?.tint || '#ffc4de');

  const head = document.createElement('header');
  head.className = 'menu-head';
  const kicker = document.createElement('p');
  kicker.className = 'menu-kicker';
  kicker.textContent = 'Menú inicial · Selección';
  const title = document.createElement('h1');
  title.className = 'menu-title';
  title.textContent = 'Snakerbots';
  head.append(kicker, title);
  applyNineSlice(head, 'header');

  const layout = document.createElement('div');
  layout.className = 'menu-layout';

  // ---- left: tall builder list -------------------------------------------
  const roster = document.createElement('aside');
  roster.className = 'menu-panel menu-roster';
  const rosterHead = document.createElement('div');
  rosterHead.className = 'panel-head';
  const rosterTitle = document.createElement('p');
  rosterTitle.className = 'panel-title';
  rosterTitle.textContent = 'Builders';
  const rosterTag = document.createElement('span');
  rosterTag.className = 'panel-tag';
  rosterTag.textContent = 'Lista';
  rosterHead.append(rosterTitle, rosterTag);

  const list = document.createElement('div');
  list.className = 'builder-list';
  list.setAttribute('role', 'group');
  list.setAttribute('aria-label', 'Lista de builders');

  const rosterNote = document.createElement('p');
  rosterNote.className = 'panel-note';
  rosterNote.setAttribute('aria-live', 'polite');
  rosterNote.textContent = 'Selección de builders';

  roster.append(rosterHead, list, rosterNote);
  applyNineSlice(roster, 'panel');

  // ---- centre: selected builder on an oval platform ----------------------
  const center = document.createElement('div');
  center.className = 'menu-center';
  const centerTag = document.createElement('p');
  centerTag.className = 'center-tag';
  centerTag.textContent = 'Personaje · placeholder';
  const figureWrap = document.createElement('div');
  figureWrap.className = 'figure-wrap';
  // Both the Linky vector figure and the generic placeholder doll are mounted
  // once; selection only toggles which one is visible, so no SVG is re-parsed.
  figureWrap.innerHTML = `${FIGURE_SVG}${linkyFigureSVG()}`;
  const linkyFigure = figureWrap.querySelector('.character-svg--linky');
  const dollFigure = figureWrap.querySelector('.character-svg:not(.character-svg--linky)');
  const oval = document.createElement('div');
  oval.className = 'stage-oval';
  oval.setAttribute('aria-hidden', 'true');
  center.append(centerTag, figureWrap, oval);

  // ---- right: square info panel + Play -----------------------------------
  const side = document.createElement('div');
  side.className = 'menu-side';

  const info = document.createElement('aside');
  info.className = 'menu-panel menu-info';
  const infoHead = document.createElement('div');
  infoHead.className = 'panel-head';
  const infoTitle = document.createElement('p');
  infoTitle.className = 'panel-title';
  infoTitle.textContent = 'Info';
  const infoTag = document.createElement('span');
  infoTag.className = 'panel-tag';
  infoTag.textContent = 'Placeholder';
  infoHead.append(infoTitle, infoTag);

  const infoRows = document.createElement('dl');
  infoRows.className = 'info-rows';
  const INFO_FIELDS = [
    ['Nombre', 'name'],
    ['Clase', 'class'],
    ['Arte', 'art'],
  ];
  const infoValues = {};
  for (const [label, key] of INFO_FIELDS) {
    const row = document.createElement('div');
    row.className = 'info-row';
    const dt = document.createElement('dt');
    dt.textContent = label;
    const dd = document.createElement('dd');
    dd.textContent = key === 'name' ? 'Builder 01' : key === 'class' ? 'Relleno' : 'Pendiente';
    infoValues[key] = dd;
    row.append(dt, dd);
    infoRows.append(row);
  }
  const swatchRow = document.createElement('div');
  swatchRow.className = 'info-row info-row--tint';
  const swatchLabel = document.createElement('dt');
  swatchLabel.textContent = 'Tono';
  const swatchValue = document.createElement('dd');
  const swatch = document.createElement('span');
  swatch.className = 'info-swatch';
  swatch.setAttribute('aria-hidden', 'true');
  const toneText = document.createTextNode('Rosa / lila');
  swatchValue.append(swatch, toneText);
  swatchRow.append(swatchLabel, swatchValue);
  infoRows.append(swatchRow);

  info.append(infoHead, infoRows);
  applyNineSlice(info, 'panel');

  const playBtn = document.createElement('button');
  playBtn.type = 'button';
  playBtn.className = 'menu-play';
  playBtn.textContent = 'Play';
  side.append(info, playBtn);
  applyNineSlice(playBtn, 'button');

  layout.append(roster, center, side);
  root.append(head, layout);

  // ---- roster rows -------------------------------------------------------
  const rows = [];
  const byId = new Map(builders.map((builder) => [builder.id, builder]));
  let selectedId = null;

  // Selection is event-driven only: no timers, no rAF and no per-frame work in
  // the menu. Re-selecting the current builder is a no-op so the DOM is not
  // rewritten for an unchanged state.
  function select(id) {
    if (id === selectedId) return;
    selectedId = id;
    const chosen = byId.get(id);
    for (const row of rows) {
      row.el.setAttribute('aria-pressed', row.id === id ? 'true' : 'false');
    }
    if (!chosen) return;
    const isLinky = chosen.artKey === 'linky';
    root.style.setProperty('--figure-tint', chosen.tint);
    infoValues.name.textContent = chosen.name;
    infoValues.class.textContent = chosen.className || 'Relleno';
    infoValues.art.textContent = chosen.art || 'Pendiente';
    infoTag.textContent = chosen.ready ? 'Listo' : 'Placeholder';
    toneText.textContent = chosen.tone || 'Rosa / lila';
    swatch.style.setProperty('--swatch', chosen.tint);
    rosterNote.textContent = `${chosen.name} · ${chosen.ready ? 'listo' : 'placeholder'}`;
    centerTag.textContent = `Personaje · ${isLinky ? chosen.name : 'placeholder'}`;
    linkyFigure.style.display = isLinky ? '' : 'none';
    dollFigure.style.display = isLinky ? 'none' : '';
    figureWrap.setAttribute(
      'aria-label',
      isLinky ? `${chosen.name}, gato gris con arnés naranja` : `Figura placeholder de ${chosen.name}`,
    );
  }

  for (const builder of builders) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'builder-row';
    el.dataset.id = builder.id;
    el.setAttribute('aria-pressed', 'false');
    el.setAttribute('aria-label', builder.ready ? builder.name : `${builder.name} (placeholder)`);
    el.style.setProperty('--tint', builder.tint);
    el.style.setProperty('--silhouette', builder.silhouette);

    const avatar = document.createElement('span');
    avatar.className = 'builder-avatar';
    avatar.setAttribute('aria-hidden', 'true');
    if (builder.artKey === 'linky') {
      avatar.classList.add('builder-avatar--linky');
      avatar.innerHTML = linkyAvatarSVG();
    } else {
      const headEl = document.createElement('span');
      headEl.className = 'avatar-head';
      const bodyEl = document.createElement('span');
      bodyEl.className = 'avatar-body';
      avatar.append(headEl, bodyEl);
    }

    const name = document.createElement('span');
    name.className = 'builder-name';
    name.textContent = builder.name;

    el.append(avatar, name);
    applyNineSlice(el, 'row');
    el.addEventListener('click', () => select(builder.id));

    list.appendChild(el);
    rows.push({ id: builder.id, el });
  }

  // ---- stage entry / return ---------------------------------------------
  playBtn.addEventListener('click', () => {
    const chosen = byId.get(selectedId);
    if (!chosen) {
      rosterNote.textContent = 'Elige un builder para continuar.';
      return;
    }
    root.hidden = true;
    returnBtn.hidden = false;
    if (typeof onEnterStage === 'function') onEnterStage(chosen);
  });

  const returnBtn = document.createElement('button');
  returnBtn.type = 'button';
  returnBtn.className = 'menu-return';
  returnBtn.textContent = 'Menú';
  returnBtn.setAttribute('aria-label', 'Volver al menú de selección');
  returnBtn.hidden = true;
  applyNineSlice(returnBtn, 'button', { width: 'clamp(8px, 1.9vh, 15px)' });
  returnBtn.addEventListener('click', () => {
    root.hidden = false;
    returnBtn.hidden = true;
    if (typeof onMenuOpen === 'function') onMenuOpen();
  });

  mount.append(root, returnBtn);

  // First builder preselected so the Play button and info panel are meaningful
  // from the first frame.
  if (builders.length) select(builders[0].id);

  return {
    root,
    show() {
      root.hidden = false;
      returnBtn.hidden = true;
    },
    hide() {
      root.hidden = true;
      returnBtn.hidden = false;
    },
    getSelected() {
      return selectedId;
    },
    destroy() {
      root.remove();
      returnBtn.remove();
    },
  };
}