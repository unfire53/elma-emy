import { sitePath } from '../lib/site-path';
import { desktopPhotoWidthPx } from './site-layout';
import geometry from './site-letter-prop-geometry.json';

const travelPhotos = {
  'stone-wall-bench': [2560, 1806],
  'dusk-building-front': [2560, 1806],
  'bilibili-lokeyli-09': [2560, 1806],
  'gotland-church': [1360, 960],
  'xiaohongshu-auntie-04': [1530, 1080],
  'bilibili-lokeyli-02': [2560, 1806],
  'stockholm-spire': [1800, 1270],
  'bilibili-lokeyli-03': [2560, 1806],
  'gotland-rauk': [1360, 960],
  'bilibili-lokeyli-08': [2560, 1806],
  'xiaohongshu-auntie-03': [1530, 1080],
} as const;
type PhotoKey = keyof typeof travelPhotos;
// These are the three photos supplied with this batch; reuse homepage editions for the rest.
const addedPhotoEditions = new Set<PhotoKey>(['stone-wall-bench', 'dusk-building-front', 'bilibili-lokeyli-09']);
type Key = keyof typeof geometry | PhotoKey;
type Side = 'left' | 'right';
type Slot = readonly [asset: Key, side: Side, y: number, across: number];

const placements: Record<string, readonly Slot[]> = {
  '08-31-opening': [['platinum-chartres-51','left',.64,.47],['common-daisy','right',.34,.57]],
  '03-14': [['cassette','left',.70,.28],['coffee','right',.33,.79]],
  '04-10': [['coffee','right',.46,.70],['gardenia','left',.65,.41]],
  '04-20': [],
  '05-06': [['pilot-tsuki-yo','left',.43,.34],['platinum-chartres-51','right',.61,.67]],
  '05-17-linkoping': [['platinum-chartres-51','right',.60,.63],['common-daisy','left',.70,.45]],
  '05-17-gamla-stan': [['daisy-sprigs','left',.60,.36],['common-daisy','right',.32,.56]],
  '06-26': [['cassette','left',.65,.29],['heliophila-sprig','right',.34,.57]],
  '07-13': [['heliophila-sprig','right',.39,.64]],
  '08-08': [['lavender','left',.63,.40],['gardenia','right',.39,.63]],
  '08-31-closing': [['hand-tied-bouquet','left',.64,.41]],
};
const defaultSmall: readonly Slot[] = [['common-daisy','left',.66,.48],['common-daisy','right',.61,.53]];
// The official next-slide sequence is evidence for selection; all images below
// are travel photographs from the site's pool, never the official scans.
const letterPhotos: Record<string, Slot | undefined> = {
  '08-31-opening': ['stone-wall-bench','right',.42,.67], // official 05 -> 06
  '05-06': ['dusk-building-front','right',.43,.62], // official 28 -> 29
  '03-14': ['gotland-church','right',.39,.67], // official 07 -> 08
  '04-10': ['xiaohongshu-auntie-04','left',.61,.32], // 35 -> 36
  '04-20': ['bilibili-lokeyli-02','right',.42,.58], // 12 -> 13
  '05-17-gamla-stan': ['stockholm-spire','right',.39,.68], // 21 -> 22
  '06-26': ['bilibili-lokeyli-03','right',.41,.56], // 24 -> 25
  '07-13': ['gotland-rauk','left',.58,.36], // 16 -> 17
  '08-08': ['bilibili-lokeyli-08','right',.38,.72], // 31 -> 32
  '08-31-closing': ['xiaohongshu-auntie-03','right',.55,.66], // 38 -> 39
};
const isPhoto = (key: Key): key is PhotoKey => Object.hasOwn(travelPhotos,key);
// Pixel widths of the small transparent editions. The detail editions come
// from the original bakes, not from upscaling these small WebPs.
const compactPropWidths: Record<keyof typeof geometry, number> = {
  'cassette':647, 'coffee':677, 'common-daisy':461, 'gardenia':694, 'daisy-sprigs':709, 'heliophila-sprig':709, 'lavender':463, 'platinum-chartres-51':739, 'pilot-tsuki-yo':1249, 'hand-tied-bouquet':1219,
};
const paperWidthMm = 210;
const photoAngle = 5;
const photoRadians = photoAngle * Math.PI / 180;

type DecorConnection = EventTarget & {
  saveData?: boolean;
  effectiveType?: string;
  downlink?: number;
};
const connection = (navigator as Navigator & { connection?: DecorConnection }).connection;
// The private loopback preview serves files directly from this computer; network
// estimates for internet access do not reflect its speed. Tests can opt back into
// the production policy. This cannot bypass the policy on a public origin.
const localDecorPreview = location.hostname === '127.0.0.1' && location.port === '4402' &&
  new URLSearchParams(location.search).get('production-decor') !== '1';
const settleMs = 250;
const downloadBudgetMs = 8000;
type Box = { key: Key; side: Side; x: number; y: number; width: number; height: number };
type Decoration = { box: Box; timer?: number; controller?: AbortController; img?: HTMLImageElement; failed?: boolean };
const assets = new Map<Key, Decoration>();
let activeEntry: string | undefined;
let activePaper: HTMLElement | undefined;
let layer: HTMLDivElement | undefined;

function allowDecorations() {
  if (localDecorPreview) return true;
  // Bandwidth estimates are often inaccurate, even on fast LANs. Attempt low-priority
  // compact assets on ordinary connections and rely on the per-request deadline.
  return !connection?.saveData && !['slow-2g','2g'].includes(connection?.effectiveType ?? '') && navigator.onLine !== false;
}

function decorationPath({ key, width }: Box) {
  const density = Math.max(1, window.devicePixelRatio || 1);
  const required = Math.ceil(width * density);
  // If the browser has no trustworthy bandwidth estimate, keep the optional
  // download small. Select one version before the request, never both.
  const detail = localDecorPreview || (connection?.downlink ?? 0) >= 4;
  if (isPhoto(key)) {
    const added = addedPhotoEditions.has(key);
    if (!added || (detail && required > 600)) {
      const suffix = added && required > 900 ? '-2x' : '';
      return '/assets/photos/' + key + suffix + '.webp';
    }
    return '/assets/site/letter-photos/' + key + '.webp';
  }
  const suffix = detail && required > compactPropWidths[key] * 1.045 ? '-detail' : '';
  return '/assets/site/letter-props/' + key + suffix + '.webp';
}

const leaveMs = 180;
const mayAnimate = () => !document.hidden && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function discard(item: Decoration, animate = false) {
  window.clearTimeout(item.timer);
  item.controller?.abort();
  const img = item.img;
  if (!img) return;
  if (!animate || !mayAnimate() || !img.isConnected) {
    img.remove();
    return;
  }
  // The old item is no longer active; do not keep its identifiers while fading.
  img.removeAttribute('data-prop');
  img.removeAttribute('data-letter-photo');
  const current = getComputedStyle(img);
  img.style.setProperty('--desk-prop-opacity', current.opacity);
  img.style.setProperty('--desk-prop-exit-from', current.translate);
  img.classList.add('site-letter-prop-leaving');
  window.setTimeout(() => img.remove(), leaveMs + 40);
}

function clear(animate = false) {
  const oldLayer = layer;
  const fading = animate && mayAnimate();
  for (const item of assets.values()) discard(item, fading);
  assets.clear();
  layer = undefined;
  if (!oldLayer) return;
  if (!fading) { oldLayer.remove(); return; }
  oldLayer.removeAttribute('id');
  window.setTimeout(() => oldLayer.remove(), leaveMs + 40);
}

function position(img: HTMLImageElement, { side, x, y, width, height }: Box) {
  Object.assign(img.style, { left: x + 'px', top: y + 'px', width: width + 'px', height: height + 'px' });
  // Approach from outside the letter so the motion never crosses its reading area.
  img.style.setProperty('--desk-prop-entry-x', side === 'left' ? '-24px' : '24px');
  img.style.setProperty('--desk-prop-entry-y', side === 'left' ? '18px' : '-18px');
  img.style.setProperty('--desk-prop-exit-x', side === 'left' ? '-12px' : '12px');
  img.style.setProperty('--desk-prop-exit-y', side === 'left' ? '9px' : '-9px');
}

async function download(entry: string, item: Decoration) {
  const { key } = item.box;
  const current = () => activeEntry === entry && activePaper?.dataset.entry === entry &&
    assets.get(key) === item && allowDecorations();
  if (!current()) return;
  const controller = new AbortController();
  item.controller = controller;
  const timeout = window.setTimeout(() => controller.abort(), downloadBudgetMs);
  let url: string | undefined;
  try {
    const photo = isPhoto(key);
    const path = decorationPath(item.box);
    const response = await fetch(sitePath(path), { signal: controller.signal, priority: 'low' });
    if (!response.ok) return;
    const blob = await response.blob();
    if (controller.signal.aborted || !current()) return;
    const img = new Image();
    img.alt = ''; img.draggable = false; img.dataset.prop = key; img.className = 'site-letter-prop';
    img.decoding = 'async';
    img.style.cssText = 'position:absolute;display:block;pointer-events:none;';
    if (photo) {
      img.dataset.letterPhoto = key;
      img.style.transform = 'rotate(-' + photoAngle + 'deg)';
      img.style.boxShadow = '6px 3px 15px rgba(51,32,19,.20), 2px 1px 3px rgba(51,32,19,.17)';
    }
    url = URL.createObjectURL(blob);
    img.src = url;
    await img.decode();
    if (controller.signal.aborted || !current()) return;
    position(img, item.box);
    if (!layer) {
      layer = document.createElement('div');
      layer.id = 'letter-desk-props';
      layer.setAttribute('aria-hidden','true');
      layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:1;';
      document.body.append(layer);
    }
    item.img = img;
    layer.append(img);
  } catch {
    // Missing, slow, or corrupt decorations are optional; never touch the reader.
  } finally {
    window.clearTimeout(timeout);
    if (url) URL.revokeObjectURL(url);
    item.controller = undefined;
    item.failed = !item.img;
  }
}

function updateAssets(entry: string, desired: Box[]) {
  const keep = new Set(desired.map(o => o.key));
  for (const [key, item] of assets) {
    if (!keep.has(key)) { discard(item, true); assets.delete(key); }
  }
  for (const box of desired) {
    const existing = assets.get(box.key);
    if (existing) {
      existing.box = box;
      if (existing.img) position(existing.img, box);
      continue;
    }
    const item: Decoration = { box };
    assets.set(box.key, item);
    // Only if the letter remains open after its first paint. Cancel even a queued
    // download when the reader navigates before the settling interval.
    item.timer = window.setTimeout(() => void download(entry, item), settleMs);
  }
}

function resyncConnection() {
  // Retry an abandoned request when connectivity changes, never on every layout pass.
  for (const [key,item] of assets) if (item.failed) assets.delete(key);
  placeLetterProps(activePaper);
}
connection?.addEventListener('change', resyncConnection);
window.addEventListener('offline', resyncConnection);
window.addEventListener('online', resyncConnection);


export function placeLetterProps(paper: HTMLElement | undefined) {
  activePaper = paper;
  const entry = paper && !paper.hidden ? paper.dataset.entry : undefined;
  if (entry !== activeEntry) { clear(Boolean(activeEntry && allowDecorations())); activeEntry = entry; }
  const slots = entry ? placements[entry] : undefined;
  if (!paper || !entry || !slots || !allowDecorations()) { clear(); return; }
  const r = paper.getBoundingClientRect();
  const factor = r.width / paperWidthMm;
  const w = document.documentElement.clientWidth, h = innerHeight;
  const printWidth = desktopPhotoWidthPx(innerWidth,h);
  const desired: Box[] = [];
  const occupied = new Set<Side>();
  const layout = ([key,side,y,across]:Slot) => {
    if (!factor || occupied.has(side) || desired.some(o => o.key === key)) return;
    const photo = isPhoto(key);
    const width = photo ? printWidth : geometry[key][0] * factor;
    const height = photo ? width * travelPhotos[key][1] / travelPhotos[key][0] : geometry[key][1] * factor;
    // Reserve the photographed print's rotated footprint, not unrotated pixels.
    const extraX = photo ? (width * Math.cos(photoRadians) + height * Math.sin(photoRadians) - width) / 2 : 0;
    const extraY = photo ? (height * Math.cos(photoRadians) + width * Math.sin(photoRadians) - height) / 2 : 0;
    const lo = side === 'left' ? 12+extraX : r.right + 28+extraX;
    const hi = side === 'left' ? r.left - 28-extraX : w - 12-extraX;
    const top = 86+extraY, bottom = h - 80-extraY;
    if (key === 'hand-tied-bouquet') {
      // Keep real size when possible. On narrower desktops fit the flower heads
      // without covering the paper; only peripheral leaves may clip at the edge.
      if (side !== 'left' || w < 1000) return;
      const [spriteW, spriteH, , bodyRight] = geometry[key];
      const fit = Math.min(factor,
        (hi-8)/(bodyRight-55.135),
        (r.left-14)/(spriteW-55.135),
        (bottom-top)/(279.108-21.846));
      if (fit < factor*.68) return;
      const minX = 8-55.135*fit;
      const maxX = Math.min(hi-bodyRight*fit, r.left-6-spriteW*fit);
      const minY = top-21.846*fit;
      const maxY = bottom-279.108*fit;
      if (maxX < minX || maxY < minY) return;
      occupied.add(side);
      desired.push({key,side,x:minX+(maxX-minX)*across,
        y:Math.max(minY,Math.min(maxY,h*y-spriteH*fit/2)),
        width:spriteW*fit,height:spriteH*fit});
      return;
    }
    if (bottom-top < height) return;
    let x = lo+(hi-lo-width)*across;
    if (hi-lo < width) {
      if (photo) return;
      const [, , bodyLeft,bodyRight] = geometry[key];
      // Only transparent or shadow bleed may extend beyond the outer edge.
      x = side === 'left' ? hi-width : lo;
      if (x + bodyLeft*factor < 12 || x + bodyRight*factor > w-12) return;
    }
    occupied.add(side);
    desired.push({key,side,x,
      y:Math.max(top,Math.min(bottom-height,h*y-height/2)),width,height});
  };
  const photo = entry ? letterPhotos[entry] : undefined;
  if (photo) layout(photo);
  // This is from the following lyric card rather than the direct letter insert.
  // Only show it if the 3/14 letter photo has already fitted.
  if (entry === '03-14' && desired.some(item => item.key === 'gotland-church'))
    layout(['bilibili-lokeyli-09','left',.63,.32]);
  slots.forEach(layout);
  if (!desired.length && entry !== '08-31-closing') { for (const slot of defaultSmall) { layout(slot); if (desired.length) break; } }
  updateAssets(entry, desired);
}
