export type Panel = 'library' | 'studio' | 'writing';

function clampWidth(value: number, min: number, max: number) {
  return Math.round(Math.min(max, Math.max(min, value)));
}

// Leave room for the largest Writing panel even when Customize is open.
// On phones Customize stacks vertically, so it has no horizontal handle.
export function widthRange(panel: Panel, viewport: number) {
  if (panel === 'studio')
    return {
      min: 300,
      max: Math.max(
        315,
        Math.min(760, Math.floor(viewport * 0.55), viewport - 460)
      ),
    };
  const max = Math.min(420, Math.floor(viewport * 0.92));
  return { min: Math.min(max, panel === 'library' ? 200 : 240), max };
}

export function panelWidth(panel: Panel, viewport: number, saved: unknown) {
  const { min, max } = widthRange(panel, viewport);
  if (typeof saved === 'number' && Number.isFinite(saved) && saved > 0)
    return clampWidth(saved, min, max);
  switch (panel) {
    case 'writing':
      return Math.min(max, clampWidth(viewport * 0.2, 260, 320));
    case 'library':
      return viewport < 1080
        ? Math.min(max, 260)
        : clampWidth(viewport * 0.175, 216, 272);
    case 'studio':
      return clampWidth(viewport * 0.29, 315, 470);
  }
}

export function resizedWidth(
  panel: Panel,
  start: number,
  delta: number,
  viewport: number
) {
  const { min, max } = widthRange(panel, viewport);
  return clampWidth(start + (panel === 'writing' ? -delta : delta), min, max);
}
