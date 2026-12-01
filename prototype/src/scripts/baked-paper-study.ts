import * as THREE from 'three';
import { createWritingMaterial } from './writing-paper';

export const washiMiddle = [
  { id: 'washi-mid1', label: '1', zoom: 1.17, strength: .65 },
  { id: 'washi-mid2', label: '2', zoom: 1.33, strength: .70 },
  { id: 'washi-mid3', label: '3', zoom: 1.50, strength: .75 },
  { id: 'washi-mid4', label: '4', zoom: 1.67, strength: .80 },
  { id: 'washi-mid5', label: '5', zoom: 1.83, strength: .85 },
];

export function createBakedPaperStock() {
  function pixel(rgba: number[], color = false) {
    const t = new THREE.DataTexture(new Uint8Array(rgba), 1, 1);
    t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.flipY = false; t.needsUpdate = true; return t;
  }
  const color = pixel([250, 248, 241, 255], true), normal = pixel([128, 128, 255, 255]);
  const roughness = pixel([255, 255, 255, 255]), relief = pixel([128, 128, 128, 255]);
  return { color, normal, roughness, relief, extent: new THREE.Vector2(1, 1),
    dispose() { [color, normal, roughness, relief].forEach(t => t.dispose()); } };
}

export async function loadBakedPaperStudy(renderer: THREE.WebGLRenderer, stock: ReturnType<typeof createBakedPaperStock>,
  text: { texture: THREE.Texture; paperColor: string; inkColor: string }) {
  const params = new URL(location.href).searchParams;
  const requested = params.get('paper');
  let paper = requested === 'crumpled' || requested === 'washi-standard' || washiMiddle.some(p => p.id === requested)
    ? requested! : requested === 'washi' || params.has('scale') || params.has('strength') ? 'washi' : 'washi-mid3';
  let zoom = [2, 4, 6].includes(Number(params.get('scale'))) ? Number(params.get('scale')) : 4;
  let strength = [.9, 1.8, 2.7].includes(Number(params.get('strength'))) ? Number(params.get('strength')) : 1.8;
  let mode = params.get('light') === 'soft' ? 'soft' : 'sun';
  let repaint = () => {};
  let generation = 0, disposed = false;
  const loader = new THREE.TextureLoader();
  const cache = new Map<string, Promise<THREE.Texture>>();
  const textures: THREE.Texture[] = [];
  const key = () => paper !== 'washi' ? paper : `washi-z${zoom}-n${String(Math.round(strength * 10)).padStart(2, '0')}`;
  function load(id: string, light: string) {
    const name = `${id}-${light}`;
    if (!cache.has(name)) cache.set(name, loader.loadAsync(`/assets/study/baked-paper/${name}.webp`).then(t => {
      t.colorSpace = THREE.NoColorSpace; t.flipY = false;
      t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      if (disposed) t.dispose(); else textures.push(t);
      return t;
    }).catch(error => { cache.delete(name); throw error; }));
    return cache.get(name)!;
  }
  const detail = { value: await load(key(), mode) };
  const material = createWritingMaterial(stock, text, { normal: stock.normal, color: stock.color, roughness: stock.roughness, strength: 0 });
  material.roughness = .95; material.specularIntensity = .06;
  const previous = material.onBeforeCompile, previousKey = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, gl) => {
    previous(shader, gl);
    shader.uniforms.bakedPaperMicro = detail;
    shader.fragmentShader = 'uniform sampler2D bakedPaperMicro;\n' + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('#include <colorspace_fragment>', `
      // Cycles diffuse-light bake, encoded as factor/2. Do not add a second normal.
      // Native text and geometric shadows continue to share the room lighting.
      float bakedPaperFactor = texture2D(bakedPaperMicro, vMapUv).r * 2.0;
      gl_FragColor.rgb *= bakedPaperFactor;
      #include <colorspace_fragment>
    `);
  };
  material.customProgramCacheKey = () => `${previousKey}-cycles-baked-paper-v1`;
  function controls() {
    const middle = washiMiddle.find(p => p.id === paper);
    document.querySelectorAll<HTMLButtonElement>('[data-baked-paper]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.bakedPaper === paper || b.dataset.bakedPaper === 'washi' && Boolean(middle))));
    document.querySelectorAll<HTMLButtonElement>('[data-baked-middle]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.bakedMiddle === paper)));
    const coarse = document.querySelector<HTMLDetailsElement>('[data-baked-coarse]');
    if (coarse) coarse.open = paper === 'washi';
    document.querySelectorAll<HTMLButtonElement>('[data-baked-zoom]').forEach(b => {
      b.disabled = paper !== 'washi'; b.setAttribute('aria-pressed', String(paper === 'washi' && Number(b.dataset.bakedZoom) === zoom));
    });
    document.querySelectorAll<HTMLButtonElement>('[data-baked-strength]').forEach(b => {
      b.disabled = paper !== 'washi'; b.setAttribute('aria-pressed', String(paper === 'washi' && Number(b.dataset.bakedStrength) === strength));
    });
    const description = document.querySelector<HTMLElement>('[data-baked-description]');
    if (description) description.textContent = middle ? `中间档 ${middle.label} · 纹理 ${middle.zoom.toFixed(2)}× · 法线 ${middle.strength.toFixed(2)}`
      : paper === 'washi' ? `本色和纸 · 纹理 ${zoom}× · 法线 ${strength.toFixed(1)}`
      : paper === 'washi-standard' ? '本色和纸标准版 · 原纹理 1× · 法线 0.6' : '揉皱白纸 · 原纹理尺度 · 法线 0.6';
  }
  function syncUrl() {
    const url = new URL(location.href);
    // Preserve the adjustable paper's settings while a fixed preset is selected.
    url.searchParams.set('paper', paper); url.searchParams.set('scale', String(zoom));
    url.searchParams.set('strength', String(strength)); url.searchParams.set('light', mode);
    history.replaceState(null, '', url);
  }
  async function update() {
    const current = ++generation;
    document.body.dataset.bakeReady = 'false'; controls();
    const id = key(), image = await load(id, mode);
    if (current !== generation || disposed) return;
    detail.value = image; document.body.dataset.bakeReady = 'true';
    document.body.dataset.bakeAsset = `${id}-${mode}`;
    syncUrl(); repaint();
    void load(id, mode === 'sun' ? 'soft' : 'sun').catch(() => {});
  }
  function reportError(error: unknown) {
    if (disposed) return;
    document.body.dataset.bakeReady = 'error';
    const description = document.querySelector<HTMLElement>('[data-baked-description]');
    if (description) description.textContent = '纸面未能载入，请重新选择或刷新。';
    console.error(error);
  }
  return { material,
    bind(requestFrame: () => void) {
      repaint = requestFrame;
      for (const b of document.querySelectorAll<HTMLButtonElement>('[data-baked-paper]')) b.addEventListener('click', () => { paper = b.dataset.bakedPaper!; void update().catch(reportError); });
      for (const b of document.querySelectorAll<HTMLButtonElement>('[data-baked-middle]')) b.addEventListener('click', () => { paper = b.dataset.bakedMiddle!; void update().catch(reportError); });
      for (const b of document.querySelectorAll<HTMLButtonElement>('[data-baked-zoom]')) b.addEventListener('click', () => { zoom = Number(b.dataset.bakedZoom); void update().catch(reportError); });
      for (const b of document.querySelectorAll<HTMLButtonElement>('[data-baked-strength]')) b.addEventListener('click', () => { strength = Number(b.dataset.bakedStrength); void update().catch(reportError); });
      void update().catch(reportError);
    },
    setLight(light: 'sun' | 'soft') { mode = light; void update().catch(reportError); },
    inspect() { const middle = washiMiddle.find(p => p.id === paper); return { paper, zoom: middle?.zoom ?? (paper === 'washi' ? zoom : 1), strength: middle?.strength ?? (paper === 'washi' ? strength : .6), mode, asset: document.body.dataset.bakeAsset, ready: document.body.dataset.bakeReady }; },
    dispose() { disposed = true; generation++; textures.forEach(t => t.dispose()); },
  };
}
