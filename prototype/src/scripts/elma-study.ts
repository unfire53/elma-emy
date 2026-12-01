import * as THREE from 'three';
import { sizeReadingCanvas, textRasterSize } from './study-resolution';
import { createReadingLight } from './reading-light';

// Stable HTML-in-Canvas APIs in the installed Edge. Kept local to this experiment.
interface DrawableCanvas extends HTMLCanvasElement {
  requestPaint(): void;
  getElementImageDefaultSize(element: Element): { width: number; height: number };
  updateElementGeometry(element: Element, options: { canvasTransform: DOMMatrix }): void;
}
interface DrawableGL extends WebGL2RenderingContext {
  texElementSubImage2D(target: number, level: number, x: number, y: number, element: Element, options: { width: number; height: number }): void;
}

const canvas = document.querySelector<DrawableCanvas>('#paper-scene')!;
const articles = [...document.querySelectorAll<HTMLElement>('[data-diary-page]')];
const status = document.querySelector<HTMLElement>('.study-status')!;

start().catch(error => {
  console.error(error);
  status.hidden = false;
  status.textContent = `日记未能打开：${error instanceof Error ? error.message : String(error)}。请使用本机 Edge 打开此小样。`;
});

async function start() {
  if (!('content' in canvas) || typeof canvas.updateElementGeometry !== 'function') {
    throw new Error('当前浏览器缺少本次文字交互实验所需的接口');
  }
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  const gl = renderer.getContext() as DrawableGL;
  if (typeof gl.texElementSubImage2D !== 'function') throw new Error('缺少网页文字纹理上传接口');
  renderer.setPixelRatio(1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#493a2b');
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .01, 4);
  camera.position.set(0, 0, 1);
  // Near-vertical, controlled viewpoint. No free camera or moving light.
  camera.lookAt(0, 0, 0);

  const lighting = await createReadingLight(renderer, scene, .424);

  const loader = new THREE.TextureLoader();
  const load = async (name: string, color = false) => {
    const texture = await loader.loadAsync(`/assets/study/${name}.webp`);
    texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return texture;
  };
  const { woodColor, woodNormal, woodRoughness } = lighting;
  const [paperNormal, paperRoughness] = await Promise.all([
    load('paper-normal'), load('paper-roughness'),
  ]);
  for (const texture of [paperNormal, paperRoughness]) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(3, 3);
  }
  const tabletop = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.2, .03), new THREE.MeshStandardMaterial({
    map: woodColor, normalMap: woodNormal, normalScale: new THREE.Vector2(.45, .45),
    roughnessMap: woodRoughness, roughness: 1,
  }));
  tabletop.position.z = -.0155;
  tabletop.receiveShadow = true;
  scene.add(tabletop);

  const sheetWidth = .21, sheetHeight = .2625, surfaceZ = .010;
  const centers = [-.107, .107];
  const coverMaterial = new THREE.MeshStandardMaterial({ color: '#57323f', roughness: .88 });
  function box(w: number, h: number, d: number, x: number, z: number, material: THREE.Material) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, 0, z); mesh.castShadow = mesh.receiveShadow = true; scene.add(mesh); return mesh;
  }
  // Two cover boards and separate thin leaves form the visible page block.
  centers.forEach(x => {
    box(.220, .276, .003, x, .0012, coverMaterial);
    for (let layer = 0; layer < 15; layer++) {
      const material = new THREE.MeshStandardMaterial({ color: layer % 3 === 0 ? '#d9d6cb' : '#edeadf', roughness: 1 });
      // Keep the page block clear of the flexible gutter so it cannot cover
      // the top leaf where that leaf bends down toward the binding.
      box(.198 - layer * .00013, .267 - layer * .00016, .00042, x + Math.sign(x) * .006, .003 + layer * .00044, material);
    }
  });
  const binding = new THREE.Mesh(new THREE.CylinderGeometry(.002, .002, .272, 32), coverMaterial);
  binding.position.z = .0015; binding.castShadow = true; scene.add(binding);
  const spineGeometry = new THREE.PlaneGeometry(.020, sheetHeight, 40, 1);
  const spinePositions = spineGeometry.attributes.position;
  for (let i = 0; i < spinePositions.count; i++) {
    const t = Math.abs(spinePositions.getX(i)) / .010;
    spinePositions.setZ(i, .0038 + .0062 * t * t);
  }
  spineGeometry.computeVertexNormals();
  const spine = new THREE.Mesh(spineGeometry, new THREE.MeshStandardMaterial({ color: '#dedbd1', roughness: 1, side: THREE.DoubleSide }));
  spine.castShadow = spine.receiveShadow = true; scene.add(spine);

  const leaves = articles.map((element, index) => {
    const geometry = new THREE.PlaneGeometry(sheetWidth, sheetHeight, 80, 100);
    const positions = geometry.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i), y = positions.getY(i);
      const inner = Math.max(0, ((index === 0 ? x : -x) / (sheetWidth / 2) - .90) / .10);
      const outer = Math.max(0, ((index === 0 ? -x : x) / (sheetWidth / 2) - .94) / .06);
      const end = Math.max(0, (Math.abs(y) / (sheetHeight / 2) - .96) / .04);
      positions.setZ(i, surfaceZ - .0055 * inner ** 2 + .0008 * outer ** 2 + .0006 * end ** 2);
    }
    geometry.computeVertexNormals();
    const uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
    const raw = gl.createTexture();
    if (!raw) throw new Error('无法分配正文纹理');
    const texture = new THREE.ExternalTexture(raw);
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshPhysicalMaterial({ map: texture, normalMap: paperNormal, normalScale: new THREE.Vector2(.035, .035), roughnessMap: paperRoughness, roughness: .98, specularIntensity: .06, side: THREE.DoubleSide });
    material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
        #ifdef USE_MAP
          diffuseColor *= sRGBTransferEOTF(texture2D(map, vMapUv));
        #endif
      `);
    };
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.x = centers[index]; mesh.castShadow = mesh.receiveShadow = true; scene.add(mesh);
    return { element, mesh, raw, texture, width: 0, height: 0, transform: new THREE.Matrix4() };
  });
  lighting.applyScene(tabletop);
  let view: 'overview' | 'reading' = 'overview', active = 0;
  let light: 'sun' | 'soft' = 'sun';
  let renders = 0, textureUploads = 0, framePending = false, disposed = false, contextLost = false;
  const mobile = () => matchMedia('(max-width: 760px), (pointer: coarse) and (hover: none)').matches;
  const hint = document.querySelector<HTMLElement>('[data-study-hint]')!;
  const overviewButton = document.querySelector<HTMLButtonElement>('[data-diary-overview]')!;
  const sideButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-diary-side]')];
  const lightButton = document.querySelector<HTMLButtonElement>('[data-study-light]')!;
  const scrollArea = document.querySelector<HTMLElement>('.study-scroll')!;
  function requestFrame() {
    if (disposed || contextLost || framePending || document.hidden) return;
    framePending = true; canvas.requestPaint();
  }
  function updateCamera() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const overviewHeight = Math.max(.284 * h / Math.max(100, h - 110), .444 * h / Math.max(100, w - 130));
    const readingHeight = sheetHeight * h / (1000 * (Math.min(w * .83, w - 100) / 800));
    const fh = view === 'reading' && !mobile() ? readingHeight : overviewHeight;
    camera.left = -fh * w / h / 2; camera.right = -camera.left; camera.top = fh / 2; camera.bottom = -fh / 2;
    const reading = view === 'reading' && !mobile();
    const y = reading ? sheetHeight / 2 - fh / 2 + 50 * fh / h - scrollY * fh / h : 0;
    const x = reading ? centers[active] : 0;
    camera.position.set(x, y, 1); camera.lookAt(x, y, 0); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    const extent = reading ? h + Math.max(0, sheetHeight / fh * h - h + 100) : h;
    if (scrollArea.style.height !== `${extent}px`) scrollArea.style.height = `${extent}px`;
  }
  function syncGeometry() {
    scene.updateMatrixWorld(true);
    leaves.forEach(leaf => {
      const local = new THREE.Matrix4().set(sheetWidth / 800, 0, 0, -sheetWidth / 2, 0, -sheetHeight / 1000, 0, sheetHeight / 2, 0, 0, 1, surfaceZ, 0, 0, 0, 1);
      const viewport = new THREE.Matrix4().set(canvas.clientWidth / 2, 0, 0, canvas.clientWidth / 2, 0, -canvas.clientHeight / 2, 0, canvas.clientHeight / 2, 0, 0, 1, 0, 0, 0, 0, 1);
      leaf.transform = viewport.multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse).multiply(leaf.mesh.matrixWorld).multiply(local);
      canvas.updateElementGeometry(leaf.element, { canvasTransform: new DOMMatrix(leaf.transform.elements) });
    });
  }
  canvas.addEventListener('paint', () => {
    framePending = false;
    if (disposed || contextLost) return;
    try {
      updateCamera(); renderer.resetState();
      for (const leaf of leaves) {
        gl.bindTexture(gl.TEXTURE_2D, leaf.raw);
        const projectedScale = sheetHeight / (camera.top - camera.bottom) * canvas.clientHeight / 1000;
        const scale = view === 'reading' && leaf !== leaves[active] ? Math.min(projectedScale, .65) : projectedScale;
        const size = textRasterSize(800, 1000, scale, canvas, renderer.capabilities.maxTextureSize);
        const width = Math.ceil(size.width), height = Math.ceil(size.height);
        if (width !== leaf.width || height !== leaf.height) {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          leaf.width = width; leaf.height = height;
        }
        gl.texElementSubImage2D(gl.TEXTURE_2D, 0, 0, 0, leaf.element, { width, height }); textureUploads++;
      }
      renderer.resetState(); renderer.render(scene, camera); syncGeometry(); renders++;
      status.hidden = true; document.documentElement.dataset.studyReady = 'true';
    } catch (error) {
      disposed = true; status.hidden = false; status.textContent = '日记绘制失败，请刷新重试。'; console.error(error);
    }
  });
  function setView(next: 'overview' | 'reading', index = active) {
    if (mobile()) return;
    active = index; view = next;
    document.documentElement.dataset.studyView = view;
    overviewButton.hidden = view === 'overview';
    sideButtons.forEach((button, i) => button.setAttribute('aria-pressed', String(view === 'reading' && i === active)));
    hint.textContent = view === 'overview' ? '单击某页近看 · 按住左键拖动选字' : `${active === 0 ? '左页' : '右页'} · 滚轮上下读 · Esc 返回双页`;
    window.scrollTo({ top: 0, behavior: 'instant' }); requestFrame();
    if (document.body.dataset.readingSamples) window.dispatchEvent(new Event('reading-sample-view-change'));
  }
  sideButtons.forEach(button => button.addEventListener('click', () => setView('reading', Number(button.dataset.diarySide))));
  overviewButton.addEventListener('click', () => setView('overview'));
  lightButton.addEventListener('click', () => {
    light = light === 'sun' ? 'soft' : 'sun'; lighting.setMode(light);
    lightButton.textContent = light === 'sun' ? '日光 ◌' : '柔光 ○'; lightButton.setAttribute('aria-pressed', String(light === 'sun')); requestFrame();
  });
  let gesture: { x: number; y: number; dragged: boolean; id: number; index: number } | undefined;
  articles.forEach((article, index) => {
    article.addEventListener('pointerdown', event => {
      if (event.button === 0 && event.isPrimary) gesture = { x: event.clientX, y: event.clientY, dragged: false, id: event.pointerId, index };
    });
    article.addEventListener('click', event => {
      const dragged = gesture?.dragged; gesture = undefined;
      if (view === 'overview' && event.detail === 1 && !dragged && !getSelection()?.toString()) setView('reading', index);
    });
    article.addEventListener('dblclick', event => event.preventDefault());
  });
  window.addEventListener('pointermove', event => {
    if (gesture && event.pointerId === gesture.id && (event.buttons & 1) && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 5) {
      gesture.dragged = true; articles[gesture.index].dataset.selecting = 'true';
    }
  }, { passive: true });
  const clearCursor = () => articles.forEach(article => delete article.dataset.selecting);
  window.addEventListener('pointerup', clearCursor);
  for (const event of ['pointercancel', 'blur']) window.addEventListener(event, () => { gesture = undefined; clearCursor(); });
  document.addEventListener('selectionchange', requestFrame);
  window.addEventListener('keydown', event => { if (event.key === 'Escape' && !document.querySelector('dialog[open]')) setView('overview'); });
  window.addEventListener('scroll', requestFrame, { passive: true });
  function resize() {
    sizeReadingCanvas(renderer, innerWidth, innerHeight);
    sideButtons.forEach(button => button.hidden = mobile());
    if (mobile()) { view = 'overview'; document.documentElement.dataset.studyView = view; overviewButton.hidden = true; hint.textContent = '电脑 Edge 日记小样 · 手机阅读仍使用原型'; }
    requestFrame();
  }
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) requestFrame(); });
  canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); contextLost = true; status.hidden = false; status.textContent = '三维画面已暂停，请刷新重新打开日记。'; });
  Object.assign(window, { __elmaStudy: {
    project(index: number, x: number, y: number) { const p = new THREE.Vector3(x, y, 0).applyMatrix4(leaves[index].transform); return { x: p.x, y: p.y }; },
    inspect() { return { view, active, light, renders, textureUploads, contextLost, lighting: lighting.inspect(), pageBlocks: 30, cameraScale: sheetHeight / (camera.top - camera.bottom) * canvas.clientHeight / 1000,
      layouts: leaves.map(leaf => {
        const style = getComputedStyle(leaf.element), inverse = leaf.transform.clone().invert();
        return { width: leaf.element.offsetWidth, height: leaf.element.offsetHeight, fontSize: style.fontSize, lineHeight: style.lineHeight, texture: { width: leaf.width, height: leaf.height }, paragraphs: [...leaf.element.querySelectorAll('.diary-copy p')].map(p => {
          const range = document.createRange(); range.selectNodeContents(p);
          return { text: p.textContent, rects: [...range.getClientRects()].map(r => {
            const a = new THREE.Vector3(r.left, r.top, 0).applyMatrix4(inverse), b = new THREE.Vector3(r.right, r.bottom, 0).applyMatrix4(inverse);
            return { x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y };
          }) };
        }) };
      }),
    }; },
  } });
  document.documentElement.dataset.studyView = view;
  await document.fonts.ready;
  if (document.body.dataset.readingSamples === 'elma') {
    const { initializeDesktopSamples } = await import('./reading-samples-desktop');
    initializeDesktopSamples({ articles, section: 'elma', repaint: requestFrame,
      getView: () => view, getSide: () => active, setView });
  }
  if (articles.some(article => article.scrollHeight > 1000)) throw new Error('示例正文超过固定纸高，请检查字体度量');
  resize();
  window.addEventListener('pageshow', requestFrame);
  window.addEventListener('pagehide', event => {
    if (event.persisted) return;
    disposed = true;
    scene.traverse(object => { if (object instanceof THREE.Mesh) { object.geometry.dispose(); for (const material of Array.isArray(object.material) ? object.material : [object.material]) material.dispose(); } });
    for (const texture of [paperNormal, paperRoughness, ...leaves.map(leaf => leaf.texture)]) texture.dispose();
    leaves.forEach(leaf => gl.deleteTexture(leaf.raw)); lighting.dispose(); renderer.dispose();
  });
}
