import { sitePath } from './site-path';

import type { createDeskTiles } from './desk-tiles';

export type DeskVariant = { id: 'full' | 'landscape' | 'portrait' | 'mobile' | 'tiles'; avif: string; x: number; width: number; height: number; bytes: number };
type DeskLayout = (width: number, height: number) => { x: number; width: number; height: number };
type DeskImage = { variant: DeskVariant; image: HTMLImageElement };
type DeskController = {
  initial: () => Promise<DeskImage>;
  ready: () => Promise<DeskImage>;
  preview: HTMLImageElement;
  subscribe: (callback: (desk: DeskImage) => void) => () => void;
};
declare global { interface Window { __siteDesk?: DeskController } }

const deskPath = (name: string) => sitePath('/assets/site/sunlit/' + name);
export const deskFallback = deskPath('desk.webp');
const crop = (id: 'landscape' | 'portrait' | 'mobile', left: number, width: number, height: number, bytes: number): DeskVariant =>
  ({ id, avif: deskPath('desk-' + id + '.avif'), x: (left + width / 2) / 1920 - .8, width: width / 1920, height: height / 1920, bytes });

// All crops are vertically centred and retain the full image's pixels per metre.
// The mobile crop keeps the whole width so a normal rotation reuses one image.
export const deskVariants: DeskVariant[] = [
  { id: 'full', avif: deskPath('desk-detail.avif'), x: 0, width: 1.6, height: 1.2, bytes: 420871 },
  crop('landscape', 470, 2304, 1216, 169595),
  crop('portrait', 854, 1536, 1536, 144257),
  crop('mobile', 0, 3072, 1536, 294368),
];

// Inlined by Site.astro, before first paint. Keep dependencies explicit so the same
// selection and decoded image are shared by the CSS background and the lazy 3D scene.
export function bootstrapDesk(variants: DeskVariant[], fallback: string, layout: DeskLayout, mobileHeight: number, initialSection: string, previewUrl: string, tiles: ReturnType<typeof createDeskTiles>) {
  const full = variants[0];
  const listeners = new Set<(desk: DeskImage) => void>();
  const images = new Map<string, Promise<DeskImage>>();
  const decodedImages = new Map<string, DeskImage>();
  const style = document.documentElement.style;
  let active: DeskImage | undefined;
  let selected = '';
  let activeLevel = -1;
  let pending: Promise<DeskImage>;
  let revision = 0;
  let detailStarted = initialSection !== 'photos';
  const preview = new Image();
  preview.src = previewUrl;
  const frameFor = (width: number, height: number) => {
    const frame = layout(width, height);
    if (width <= 760) { frame.height = mobileHeight; frame.width = mobileHeight * width / height; }
    return frame;
  };
  const originalViewport = () => {
    const width = Math.max(1, innerWidth), height = Math.max(1, innerHeight);
    const frame = frameFor(width, height);
    return { width, height, frame };
  };
  const pick = ({ width, height, frame }: ReturnType<typeof originalViewport>) => {
    if (new URLSearchParams(location.search).get('renderer') === '3d') return full;
    const margin = .012;
    const current = variants.filter(variant => fits(variant, frame, margin));
    // Plan for rotation on touch devices and phone-sized windows. Use the same
    // camera rules on both sides of the layout breakpoint, not a screen label.
    const rotates = matchMedia('(pointer: coarse)').matches || Math.min(width, height) <= 760 && Math.max(width, height) <= 1024;
    const rotated = frameFor(height, width);
    const both = rotates ? current.filter(variant => fits(variant, rotated, margin)) : current;
    const candidates = both.length ? both : current;
    // Retain a suitable active image to prevent boundary oscillation. Otherwise
    // prefer an already decoded choice, then the smallest actual transfer.
    if (active && candidates.includes(active.variant)) return active.variant;
    return candidates.sort((a, b) => Number(!decodedImages.has(new URL(a.avif, location.href).href)) - Number(!decodedImages.has(new URL(b.avif, location.href).href)) || a.bytes - b.bytes)[0] ?? full;
  };
  const fits = (variant: DeskVariant, frame: ReturnType<DeskLayout>, margin = 0) =>
    variant.height >= frame.height + margin * 2 &&
    variant.width >= frame.width + (Math.abs(frame.x - variant.x) + margin) * 2;
  function paint(variant: DeskVariant, url: string) {
    const { width, height, frame } = originalViewport();
    style.setProperty('--site-sunlit-desk-image', 'url("' + url + '")');
    style.setProperty('--site-desk-size', (variant.width / frame.width * width) + 'px ' + (variant.height / frame.height * height) + 'px');
    style.setProperty('--site-desk-x', (width / 2 + (variant.x - variant.width / 2 - frame.x) / frame.width * width) + 'px');
    document.documentElement.dataset.deskVariant = variant.id;
    // If a window grows beyond the old crop while the new image is in flight,
    // fill only the newly exposed area with a tiny, world-aligned preview.
    const underlay = variant !== full && !fits(variant, frame);
    document.documentElement.dataset.deskUnderlay = String(underlay);
    if (underlay) {
      style.setProperty('--site-desk-underlay-image', 'url("' + previewUrl + '")');
      style.setProperty('--site-desk-underlay-size', (full.width / frame.width * width) + 'px ' + (full.height / frame.height * height) + 'px');
      style.setProperty('--site-desk-underlay-x', (width / 2 - (.8 + frame.x) / frame.width * width) + 'px');
    } else style.removeProperty('--site-desk-underlay-image');
  }
  function load(variant: DeskVariant, url: string) {
    url = new URL(url, location.href).href;
    let p = images.get(url);
    if (!p) {
      const image = new Image();
      const decoded = typeof image.decode === 'function' ? undefined : new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error('Could not load desk image'));
      });
      image.src = url;
      p = (decoded ?? image.decode()).then(() => {
        const desk = { variant, image };
        decodedImages.set(url, desk);
        return desk;
      }).catch(error => { images.delete(url); decodedImages.delete(url); throw error; });
      images.set(url, p);
    }
    return p;
  }
  function update(force = false) {
    const viewport = originalViewport();
    const section = document.body?.dataset.siteSection ?? initialSection;
    if (force || section !== 'photos') detailStarted = true;
    if (!detailStarted) { paint(full, previewUrl); return; }
    // Mobile reading uses a paper background, so a direct visit needs no desk.
    if (!force && viewport.width <= 760 && section !== 'photos') return;
    const single = pick(viewport);
    const tilePlan = tiles.plan(viewport.frame, viewport.width, viewport.height);
    const singleCached = decodedImages.has(new URL(single.avif, location.href).href);
    const forceFull = new URLSearchParams(location.search).get('renderer') === '3d';
    const useTiles = !forceFull && !singleCached && tilePlan.bytes < single.bytes;
    if (active) paint(active.variant, active.image.src);
    const key = useTiles ? tilePlan.key : single.avif;
    if (selected === key) return;
    // A decoded atlas may already cover the new view at the requested density.
    if (useTiles && active?.variant.id === 'tiles' && activeLevel === tilePlan.level && fits(active.variant, viewport.frame)) {
      ++revision;
      selected = key;
      pending = Promise.resolve(active);
      return;
    }
    const initial = revision === 0;
    const ticket = ++revision;
    selected = key;
    if (initial && initialSection === 'photos' && !useTiles) {
      const link = document.createElement('link');
      link.rel = 'preload'; link.as = 'image'; link.type = 'image/avif';
      link.fetchPriority = 'high'; link.href = single.avif; link.dataset.siteDesk = '';
      document.head.append(link);
    }
    if (!active) {
      if (useTiles) paint(full, previewUrl);
      else paint(single, single.avif);
    }
    const loadSingle = () => load(single, single.avif)
      .catch(() => single === full ? load(full, fallback) : load(full, full.avif).catch(() => load(full, fallback)));
    const result = useTiles ? tiles.assemble(tilePlan, () => ticket === revision).catch(error => {
      if (ticket !== revision) throw error;
      return loadSingle();
    }) : loadSingle();
    pending = result.then(desk => {
      if (ticket === revision) {
        const previous = active;
        active = desk;
        activeLevel = desk.variant.id === 'tiles' ? tilePlan.level : -1;
        paint(desk.variant, desk.image.src);
        for (const listener of listeners) listener(desk);
        if (previous?.variant.id === 'tiles' && previous !== desk) URL.revokeObjectURL(previous.image.src);
      } else if (desk.variant.id === 'tiles') URL.revokeObjectURL(desk.image.src);
      for (const url of decodedImages.keys()) {
        if (decodedImages.size <= 2) break;
        if (url === active?.image.src) continue;
        decodedImages.delete(url); images.delete(url);
      }
      return desk;
    }).catch(error => {
      if (ticket === revision) selected = '';
      throw error;
    });
    void pending.catch(() => {});
  }
  update();
  // Keep the high-resolution desk off the first photo's bandwidth budget.
  // Its world-aligned preview is already embedded in this page.
  window.addEventListener('site-photo-started', () => {
    detailStarted = true;
    update();
  }, { once: true });
  window.addEventListener('resize', () => update(), { passive: true });
  window.visualViewport?.addEventListener('resize', () => update(), { passive: true });
  document.addEventListener('DOMContentLoaded', () => {
    new MutationObserver(() => update()).observe(document.body, { attributes: true, attributeFilter: ['data-site-section'] });
    update();
  }, { once: true });
  window.__siteDesk = {
    async initial() {
      if (active) return active;
      await preview.decode();
      return active ?? { variant: full, image: preview };
    },
    async ready() {
      update(true);
      while (true) {
        const current = pending;
        try {
          const desk = await current;
          if (pending === current) return desk;
        } catch (error) {
          if (pending === current) throw error;
        }
      }
    },
    preview,
    subscribe(listener) {
      listeners.add(listener);
      if (active) listener(active);
      return () => { listeners.delete(listener); };
    },
  };
}

export function getDesk() { return window.__siteDesk!; }
