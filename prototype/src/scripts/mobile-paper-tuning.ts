const panel = document.querySelector<HTMLElement>('#mobile-paper-tuning')!;
const openButton = document.querySelector<HTMLButtonElement>('[data-paper-tuning-open]')!;
const sizeInput = panel.querySelector<HTMLInputElement>('[data-paper-size]')!;
const depthInput = panel.querySelector<HTMLInputElement>('[data-paper-depth]')!;
const sizeOutput = panel.querySelector<HTMLOutputElement>('[data-paper-size-output]')!;
const depthOutput = panel.querySelector<HTMLOutputElement>('[data-paper-depth-output]')!;
const key = 'mobile-paper-tuning-washi-v2';
const presets = { reference: { size: 1, depth: 1 }, medium: { size: 1.6, depth: 1.6 }, strong: { size: 2.2, depth: 5 } };
let remembered: { size?: number; depth?: number } = {};
try {
  const saved = JSON.parse(localStorage.getItem(key) || '{}');
  if (saved && typeof saved === 'object') remembered = saved;
} catch { /* Storage is optional. */ }
const params = new URL(location.href).searchParams;
const bounded = (value: unknown, fallback: number, low: number, high: number) => {
  const parsed = typeof value === 'number' || typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  return Number.isFinite(parsed) ? Math.round(Math.min(high, Math.max(low, parsed)) * 10) / 10 : fallback;
};
let size = bounded(params.get('grainSize') ?? remembered.size, 1.6, .6, 3);
let depth = bounded(params.get('grainDepth') ?? remembered.depth, 1.6, .5, 8);
let renderedDepth: number | null = null, generation = 0, disposed = false, blobUrl: string | undefined;
let renderTimer: ReturnType<typeof setTimeout>, saveTimer: ReturnType<typeof setTimeout>;
const image = new Image();
image.src = '/assets/study/mobile-washi-mid3/relief.webp';
const canvas = document.createElement('canvas');
const context = canvas.getContext('2d', { willReadFrequently: true })!;
let source: Uint8ClampedArray, output: ImageData;
const decode = (x: number) => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4;
const encode = (x: number) => x <= .0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - .055;
const base = [250, 248, 241].map(v => decode(v / 255));

function setPanel(open: boolean) {
  panel.hidden = !open;
  openButton.setAttribute('aria-expanded', String(open));
}
function remember() {
  const url = new URL(location.href);
  url.searchParams.set('grainSize', size.toFixed(1));
  url.searchParams.set('grainDepth', depth.toFixed(1));
  history.replaceState(null, '', url);
  try { localStorage.setItem(key, JSON.stringify({ size, depth })); } catch { /* Optional. */ }
}
function controls() {
  sizeInput.value = String(size); depthInput.value = String(depth);
  sizeOutput.value = `${size.toFixed(1)}×`; depthOutput.value = `${depth.toFixed(1)}×`;
  sizeInput.setAttribute('aria-valuetext', `${size.toFixed(1)}倍`);
  depthInput.setAttribute('aria-valuetext', `${depth.toFixed(1)}倍`);
  document.body.style.setProperty('--tuned-paper-width', `${385.714285714 * size}px`);
  document.body.style.setProperty('--tuned-paper-height', `${497.445124145 * size}px`);
  panel.querySelectorAll<HTMLButtonElement>('[data-paper-preset]').forEach(button => {
    const preset = presets[button.dataset.paperPreset as keyof typeof presets];
    button.setAttribute('aria-pressed', String(size === preset.size && depth === preset.depth));
  });
  clearTimeout(saveTimer); saveTimer = setTimeout(remember, 180);
}
async function render(current: number) {
  if (!source || disposed) return;
  const targetDepth = depth;
  // Tiny LUT: pixel work is integer lookup, not millions of gamma operations.
  const lut = new Uint8ClampedArray(256 * 3);
  for (let v = 0; v < 256; v++) {
    const factor = Math.max(0, 1 + (v / 127.5 - 1) * targetDepth);
    for (let c = 0; c < 3; c++) lut[v * 3 + c] = Math.round(Math.min(1, encode(base[c] * factor)) * 255);
  }
  for (let i = 0; i < source.length; i += 4) {
    const p = source[i] * 3;
    output.data[i] = lut[p]; output.data[i + 1] = lut[p + 1]; output.data[i + 2] = lut[p + 2]; output.data[i + 3] = 255;
  }
  context.putImageData(output, 0, 0);
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob || current !== generation || disposed) return;
  const nextUrl = URL.createObjectURL(blob), preview = new Image();
  preview.src = nextUrl;
  await preview.decode();
  if (current !== generation || disposed) { URL.revokeObjectURL(nextUrl); return; }
  const previous = blobUrl; blobUrl = nextUrl;
  document.body.style.setProperty('--tuned-paper-grain', `url("${nextUrl}")`);
  renderedDepth = targetDepth;
  document.body.dataset.paperTuningReady = 'true';
  if (previous) requestAnimationFrame(() => URL.revokeObjectURL(previous));
}
function schedule() {
  controls();
  clearTimeout(renderTimer);
  const current = ++generation;
  if (renderedDepth === depth) { document.body.dataset.paperTuningReady = 'true'; return; }
  document.body.dataset.paperTuningReady = 'false';
  renderTimer = setTimeout(() => { void render(current).catch(showError); }, 70);
}
function showError(error: unknown) {
  if (disposed) return;
  document.body.dataset.paperTuningReady = 'error';
  panel.querySelector<HTMLElement>('[data-paper-tuning-note]')!.textContent = '纸纹未能载入，请刷新重试。';
  console.error(error);
}
openButton.addEventListener('click', () => setPanel(panel.hidden));
panel.querySelector('[data-paper-tuning-close]')!.addEventListener('click', () => { setPanel(false); openButton.focus(); });
document.addEventListener('keydown', event => { if (event.key === 'Escape' && !panel.hidden) { setPanel(false); openButton.focus(); } });
sizeInput.addEventListener('input', () => { size = bounded(sizeInput.value, size, .6, 3); controls(); });
depthInput.addEventListener('input', () => { depth = bounded(depthInput.value, depth, .5, 8); schedule(); });
sizeInput.addEventListener('change', remember); depthInput.addEventListener('change', remember);
panel.querySelectorAll<HTMLButtonElement>('[data-paper-preset]').forEach(button => button.addEventListener('click', () => {
  const preset = presets[button.dataset.paperPreset as keyof typeof presets];
  size = preset.size; depth = preset.depth; schedule(); remember();
}));
Object.assign(window, { __mobilePaperTuning: { inspect: () => ({ size, depth, renderedDepth, ready: document.body.dataset.paperTuningReady, open: !panel.hidden }) } });
controls(); setPanel(true);
void image.decode().then(() => {
  if (disposed) return;
  canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
  context.drawImage(image, 0, 0);
  source = context.getImageData(0, 0, canvas.width, canvas.height).data;
  output = context.createImageData(canvas.width, canvas.height);
  schedule();
}).catch(showError);
window.addEventListener('pagehide', event => {
  if (event.persisted) return;
  disposed = true; generation++; clearTimeout(renderTimer); clearTimeout(saveTimer);
  if (blobUrl) URL.revokeObjectURL(blobUrl);
});
