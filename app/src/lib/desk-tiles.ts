import type { DeskVariant } from './site-desk';

type Frame = { x: number; width: number; height: number };
type Tile = { x: number; y: number; url: string };

// Serialized into the page head alongside bootstrapDesk.
export function createDeskTiles(root: string, costs: number[][]) {
  const cache = new Map<string, Promise<HTMLImageElement>>();
  function plan(frame: Frame, width: number, height: number) {
    const demand = Math.max(width / frame.width, height / frame.height) * devicePixelRatio;
    let level = 0;
    while (level < costs.length - 1 && 1920 * 2 ** (level - 3) < demand) level++;
    const scale = 2 ** (level - 3), density = 1920 * scale;
    const sourceWidth = 3072 * scale, sourceHeight = 2304 * scale;
    const columns = Math.ceil(sourceWidth / 512);
    const cropWidth = Math.min(sourceWidth, 2 * Math.ceil(frame.width * density / 2 + 2));
    const cropHeight = Math.min(sourceHeight, 2 * Math.ceil(frame.height * density / 2 + 2));
    const left = Math.max(0, Math.min(sourceWidth - cropWidth, Math.floor((.8 + frame.x) * density - cropWidth / 2)));
    const top = (sourceHeight - cropHeight) / 2;
    const tiles: Tile[] = [];
    let bytes = 0;
    for (let y = Math.floor(top / 512); y < Math.ceil((top + cropHeight) / 512); y++) {
      for (let x = Math.floor(left / 512); x < Math.ceil((left + cropWidth) / 512); x++) {
        const url = root + level + '/' + x + '_' + y + '.avif';
        tiles.push({ x, y, url });
        if (!cache.has(url)) bytes += costs[level][y * columns + x];
      }
    }
    return { key: [level, left, top, cropWidth, cropHeight].join('/'), level, tiles, density, left, top, cropWidth, cropHeight, bytes };
  }
  function getTile(url: string) {
    let pending = cache.get(url);
    if (pending) cache.delete(url); // refresh LRU order
    else {
      const image = new Image();
      image.src = url;
      pending = image.decode().then(() => image).catch(error => {
        if (cache.get(url) === pending) cache.delete(url);
        throw error;
      });
    }
    cache.set(url, pending);
    return pending;
  }
  async function assemble(p: ReturnType<typeof plan>, current: () => boolean) {
    const images = await Promise.all(p.tiles.map(tile => getTile(tile.url)));
    if (!current()) throw Error('Superseded desk');
    while (cache.size > 32) cache.delete(cache.keys().next().value!);
    const canvas = document.createElement('canvas');
    canvas.width = p.cropWidth;
    canvas.height = p.cropHeight;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw Error('Desk canvas unavailable');
    p.tiles.forEach(({ x, y }, i) => {
      const img = images[i];
      const sx = x ? 2 : 0, sy = y ? 2 : 0;
      const w = Math.min(512, img.width - sx), h = Math.min(512, img.height - sy);
      ctx.drawImage(img, sx, sy, w, h, x * 512 - p.left, y * 512 - p.top, w, h);
    });
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(Error('Desk encoding failed')), 'image/png'));
    if (!current()) throw Error('Superseded desk');
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.src = url;
    try { await image.decode(); } catch (error) { URL.revokeObjectURL(url); throw error; }
    const variant: DeskVariant = { id: 'tiles', avif: url, x: (p.left + p.cropWidth / 2) / p.density - .8,
      width: p.cropWidth / p.density, height: p.cropHeight / p.density, bytes: p.bytes };
    return { image, variant };
  }
  return { plan, assemble };
}
