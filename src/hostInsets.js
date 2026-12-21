// Syncs the host safe area and top-right capsule dimensions into CSS
// variables. Shared by the menu scene (src/main.js) and the game scene
// (src/game.js). The SDK is optional: it must never stop either screen from
// painting.

export function applyHostInsets(sdk = globalThis.Builda) {
  try {
    const root = document.documentElement.style;
    const safe = sdk?.runtime?.safeArea?.();
    if (safe) {
      if (safe.top != null) root.setProperty('--safe-top', `${safe.top}px`);
      if (safe.right != null) root.setProperty('--safe-right', `${safe.right}px`);
      if (safe.bottom != null) root.setProperty('--safe-bottom', `${safe.bottom}px`);
      if (safe.left != null) root.setProperty('--safe-left', `${safe.left}px`);
    }
    const cap = sdk?.runtime?.capsuleMenuRect?.();
    if (cap) {
      if (cap.top != null) root.setProperty('--capsule-top', `${cap.top}px`);
      if (cap.right != null) root.setProperty('--capsule-right', `${cap.right}px`);
      if (cap.width != null) root.setProperty('--capsule-width', `${cap.width}px`);
      if (cap.height != null) root.setProperty('--capsule-height', `${cap.height}px`);
    }
  } catch (error) {
    console.warn('[Snakerbots] host insets unavailable', error);
  }
}
