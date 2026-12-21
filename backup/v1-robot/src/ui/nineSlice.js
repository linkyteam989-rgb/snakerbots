// Reusable nine-slice helper for the game UI.
//
// The supplied turquoise circle is stored in assets/ui/ and prepared once as
// assets/ui/circle-nine.png: same fill and black contour, with the contour
// proportionally thick enough to stay visible when the corner slices are scaled
// down to real button/panel sizes. CSS border-image performs the nine-slicing
// natively, so corners keep their round shape while edges stretch.
//
// Usage:
//   applyNineSlice(panel, 'panel');            // white interior + turquoise frame
//   applyNineSlice(button, 'button');          // turquoise fill, black contour
//   applyNineSlice(el, 'row', { width: '5px' });
//
// Presets are plain objects; pass a custom one for new UI surfaces. Any preset
// field can be overridden. Always keep `fill` in sync with whether the element
// needs the turquoise centre or its own background showing through.

const asset = (file) => new URL(`../../assets/ui/${file}`, import.meta.url).href;

export const UI_ART = {
  circle: asset('circle-nine.png'),
  circleSource: asset('circle-source.png'),
};

export const NINE_SLICE_PRESETS = {
  // White card/panel with a turquoise frame and black contour. The centre is
  // not painted, letting the element's white background show through.
  panel: {
    src: UI_ART.circle,
    slice: 40,
    width: 'clamp(9px, 1.9vh, 16px)',
    fill: false,
  },
  // Compact framing for small surfaces such as the title bar.
  header: {
    src: UI_ART.circle,
    slice: 40,
    width: 'clamp(5px, 1.2vh, 10px)',
    fill: false,
  },
  // Solid turquoise button (Play, Menu).
  button: {
    src: UI_ART.circle,
    slice: 40,
    width: 'clamp(12px, 2.6vh, 22px)',
    fill: true,
  },
  // Thin frame for roster rows; keeps white/mint backgrounds readable.
  row: {
    src: UI_ART.circle,
    slice: 40,
    width: 'clamp(3px, 0.9vh, 6px)',
    fill: false,
  },
  // Small compact pill-like frame.
  pill: {
    src: UI_ART.circle,
    slice: 40,
    width: 'clamp(7px, 1.6vh, 12px)',
    fill: false,
  },
};

export function applyNineSlice(el, preset = 'panel', overrides = null) {
  if (!el) return el;
  const base =
    typeof preset === 'string'
      ? NINE_SLICE_PRESETS[preset] || NINE_SLICE_PRESETS.panel
      : preset || NINE_SLICE_PRESETS.panel;
  const config = resolvePreset(base, overrides);

  el.classList.add('ui-nine');
  el.dataset.nineSlice = typeof preset === 'string' ? preset : 'custom';
  el.style.boxSizing = 'border-box';
  el.style.borderStyle = 'solid';
  el.style.borderColor = 'transparent';
  el.style.borderImageSource = config.source;
  el.style.borderImageSlice = config.slice;
  el.style.borderImageRepeat = config.repeat;
  el.style.borderWidth = config.width;
  el.style.borderImageWidth = config.width;
  return el;
}

// Each preset is resolved once, so the image URL and the border-image strings
// are built a single time and every surface reuses them. Custom overrides (a
// one-off button width) still resolve only when that element is created.
const resolved = new WeakMap();

function resolvePreset(base, overrides) {
  if (!overrides) {
    let cached = resolved.get(base);
    if (!cached) {
      cached = buildConfig(base);
      resolved.set(base, cached);
    }
    return cached;
  }
  return buildConfig({ ...base, ...overrides });
}

function buildConfig(config) {
  const src = config.src ?? NINE_SLICE_PRESETS.panel.src;
  const width = config.width ?? NINE_SLICE_PRESETS.panel.width;
  return {
    // One identical url("...") for every element using the preset: the browser
    // fetches and decodes the nine-slice PNG once and reuses it.
    source: `url("${src}")`,
    slice: `${config.slice ?? NINE_SLICE_PRESETS.panel.slice}%${config.fill ? ' fill' : ''}`,
    repeat: config.repeat || 'stretch',
    width,
  };
}