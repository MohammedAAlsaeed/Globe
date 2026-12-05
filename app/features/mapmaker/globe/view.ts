/**
 * Whether the globe guides and the live globe are shown: a viewing choice,
 * not part of the map, so it is kept on this device (like the Line Tool's
 * settings) and every map opens the way the person left the last one.
 */
export interface GlobeView {
  /** Cut lines and polar zones over the map. */
  guides: boolean;
  /** The live 3D globe panel. */
  panel: boolean;
}

const KEY = "idrisi-globe-view";
export const DEFAULT_GLOBE_VIEW: GlobeView = { guides: false, panel: false };

export function loadGlobeView(): GlobeView {
  try {
    const raw =
      typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : null;
    if (!raw) return DEFAULT_GLOBE_VIEW;
    const v = JSON.parse(raw) as Partial<GlobeView>;
    return { guides: v.guides === true, panel: v.panel === true };
  } catch {
    return DEFAULT_GLOBE_VIEW;
  }
}

export function saveGlobeView(view: GlobeView) {
  try {
    localStorage.setItem(KEY, JSON.stringify(view));
  } catch {}
}
