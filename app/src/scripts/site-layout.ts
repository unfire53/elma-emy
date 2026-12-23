export const MOBILE_DESK_HEIGHT = .66;
export const DESKTOP_PHOTO_WORLD_WIDTH = .21;
export const READING_OBJECT_SCALE = 1.75;
export const READING_ORIGIN_X = .045;

// Shared starting view for every desktop section, before the camera moves closer.
export function deskLayout(width: number, height: number) {
  const fieldHeight = Math.max(.82 / (width / height), .82 / 1.5);
  return { height: fieldHeight, width: fieldHeight * width / height, x: .045 };
}

export function desktopPhotoWidthPx(width: number, height: number) {
  return DESKTOP_PHOTO_WORLD_WIDTH / deskLayout(width, height).height * height;
}

export function paperLayout(section: 'letters' | 'elma', view: 'overview' | 'reading', width: number, height: number) {
  const close = view === 'reading';
  const pageHeight = (section === 'letters' ? .294 : .2625) * READING_OBJECT_SCALE;
  const cssHeight = section === 'letters' ? 1120 : 1000;
  // Every overview uses the photo page's physical camera framing. Only a
  // closer reading changes the camera, never the objects' dimensions.
  const fieldHeight = close ? .21 * READING_OBJECT_SCALE * height / (width * .86) : deskLayout(width, height).height;
  const scale = .21 * READING_OBJECT_SCALE / fieldHeight * height / 800;
  const top = close ? 82 : (height - cssHeight * scale) / 2;
  return { height: fieldHeight, width: fieldHeight * width / height, scale, top,
    scrollHeight: close ? Math.max(height, top + cssHeight * scale + 90) : height, pageHeight, cssHeight };
}

/** Keep the whole page centred; only the vertical reading position follows the pointer. */
export function focusPaper(section: 'letters' | 'elma', side: number, width: number, height: number,
  point: { u: number; v: number; x: number; y: number }) {
  const layout = paperLayout(section, 'reading', width, height);
  const center = READING_ORIGIN_X + (section === 'elma' ? (side === 0 ? -.107 : .107) * READING_OBJECT_SCALE : 0);
  const x = center;
  const scroll = Math.max(0, Math.min(layout.scrollHeight - height,
    layout.top + point.v * layout.cssHeight * layout.scale - point.y));
  return { x, scroll };
}
