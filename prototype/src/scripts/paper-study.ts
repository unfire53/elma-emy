import * as THREE from 'three';
import { sizeReadingCanvas, textRasterSize } from './study-resolution';
import { createReadingLight } from './reading-light';
import { createWritingMaterial, createWritingSheet, loadWritingStock, setWritingSample } from './writing-paper';
import { loadPaperRelightRoutes } from './paper-relight-routes';
import { createBakedPaperStock, loadBakedPaperStudy } from './baked-paper-study';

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
const letter = document.querySelector<HTMLElement>('#study-letter')!;
const status = document.querySelector<HTMLElement>('.study-status')!;

start().catch(error => {
  console.error(error);
  status.hidden = false;
  status.textContent = `信纸未能打开：${error instanceof Error ? error.message : String(error)}。请使用本机 Edge 打开此小样。`;
});

async function start() {
  const relightExperiment = document.body.hasAttribute('data-paper-relight');
  const bakedExperiment = document.body.hasAttribute('data-paper-baked');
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

  const lighting = await createReadingLight(renderer, scene, .21, { studio: relightExperiment });
  // Spend shadow texels on this sheet's small, near-contact silhouette.
  // The broad window shadow is analytic and does not need this shadow atlas.
  Object.assign(lighting.sun.shadow.camera, { left: -.18, right: .18, top: .21, bottom: -.21 });
  lighting.sun.shadow.camera.updateProjectionMatrix();

  const { woodColor, woodNormal, woodRoughness } = lighting;
  const bakedStock = bakedExperiment ? createBakedPaperStock() : undefined;
  const stock = bakedStock ?? await loadWritingStock(renderer);
  const relightRoutes = relightExperiment ? await loadPaperRelightRoutes(renderer) : undefined;
  const tabletop = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.2, .03), new THREE.MeshStandardMaterial({
    map: woodColor, normalMap: woodNormal, normalScale: new THREE.Vector2(.45, .45),
    roughnessMap: woodRoughness, roughness: 1,
  }));
  tabletop.position.z = -.0155;
  tabletop.receiveShadow = true;
  scene.add(tabletop);

  const sheetWidth = .21;
  const sheetHeight = .294;
  const sheet = createWritingSheet(sheetWidth, sheetHeight);
  const geometry = sheet.front;
  const rawTexture = gl.createTexture();
  if (!rawTexture) throw new Error('无法分配正文纹理');
  const textTexture = new THREE.ExternalTexture(rawTexture);
  textTexture.colorSpace = THREE.SRGBColorSpace;
  // External textures bypass Three's upload path. UV orientation is explicit.
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
  const style = getComputedStyle(letter);
  const textSurface = {
    texture: textTexture, paperColor: style.backgroundColor, inkColor: style.color,
  };
  const bakedPaper = bakedStock ? await loadBakedPaperStudy(renderer, bakedStock, textSurface) : undefined;
  const paperMaterial = bakedPaper?.material ?? createWritingMaterial(stock, textSurface);
  const relightMaterial = relightRoutes ? createWritingMaterial(stock, {
    texture: textTexture, paperColor: style.backgroundColor, inkColor: style.color,
  }, relightRoutes.estimated) : undefined;
  const meshyMaterial = relightRoutes ? createWritingMaterial(stock, {
    texture: textTexture, paperColor: style.backgroundColor, inkColor: style.color,
  }, relightRoutes.meshy) : undefined;
  const paper = new THREE.Mesh(geometry, relightMaterial ?? paperMaterial);
  paper.castShadow = true;
  paper.receiveShadow = true;
  scene.add(paper);
  const underside = new THREE.Mesh(sheet.back, new THREE.MeshStandardMaterial({ color: '#e5e2d8', roughness: 1, side: THREE.BackSide }));
  underside.castShadow = true;
  scene.add(underside);
  const edge = new THREE.Mesh(sheet.edge, new THREE.MeshStandardMaterial({ color: '#e8e5da', roughness: .9, side: THREE.DoubleSide }));
  edge.castShadow = edge.receiveShadow = true;
  scene.add(edge);
  lighting.applyScene(tabletop);
  if (relightExperiment) {
    lighting.apply(paperMaterial);
    if (meshyMaterial) lighting.apply(meshyMaterial);
    lighting.setDirection('left');
  }

  let view: 'overview' | 'reading' = 'overview';
  let paperSample = 'reference';
  let paperModel: 'normal' | 'meshy' | 'reference' = relightExperiment ? 'normal' : 'reference';
  let paperDirection: 'left' | 'right' | 'overhead' | 'soft' = 'left';
  let light: 'sun' | 'soft' = 'sun';
  let renders = 0, textureUploads = 0;
  let textureWidth = 0, textureHeight = 0;
  let framePending = false, disposed = false, contextLost = false;
  let lastTransform = new THREE.Matrix4();
  const mobile = () => matchMedia('(max-width: 760px), (pointer: coarse) and (hover: none)').matches;
  const viewButton = document.querySelector<HTMLButtonElement>('[data-study-view]')!;
  const lightButton = document.querySelector<HTMLButtonElement>('[data-study-light]')!;
  const hint = document.querySelector<HTMLElement>('[data-study-hint]')!;
  const scrollArea = document.querySelector<HTMLElement>('.study-scroll')!;

  function requestFrame() {
    if (disposed || contextLost || framePending || document.hidden) return;
    framePending = true;
    canvas.requestPaint();
  }
  bakedPaper?.bind(requestFrame);

  function syncRelightUrl() {
    const url = new URL(location.href);
    url.searchParams.set('surface', paperModel);
    url.searchParams.set('light', paperDirection);
    history.replaceState(null, '', url);
  }

  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-paper-model]')) {
    button.addEventListener('click', () => {
      const next = button.dataset.paperModel;
      paperModel = next === 'normal' || next === 'meshy' ? next : 'reference';
      paper.material = paperModel === 'normal' && relightMaterial ? relightMaterial
        : paperModel === 'meshy' && meshyMaterial ? meshyMaterial : paperMaterial;
      document.querySelectorAll<HTMLButtonElement>('[data-paper-model]').forEach(control => {
        control.setAttribute('aria-pressed', String(control.dataset.paperModel === paperModel));
      });
      const description = document.querySelector('[data-relight-description]');
      if (description) description.textContent = paperModel === 'normal' ? '沿用已认可的粗纹形态，估计高度与法线'
        : paperModel === 'meshy' ? '使用成套粗纹水彩纸材，按相同纸白校准' : '保留原图中已有的纹理明暗作参照';
      syncRelightUrl();
      requestFrame();
    });
  }
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-paper-direction]')) {
    button.addEventListener('click', () => {
      const direction = button.dataset.paperDirection;
      if (direction !== 'left' && direction !== 'right' && direction !== 'overhead' && direction !== 'soft') return;
      paperDirection = direction;
      lighting.setDirection(direction);
      light = direction === 'soft' ? 'soft' : 'sun';
      document.documentElement.dataset.studyLight = light;
      document.querySelectorAll<HTMLButtonElement>('[data-paper-direction]').forEach(control => {
        control.setAttribute('aria-pressed', String(control.dataset.paperDirection === paperDirection));
      });
      syncRelightUrl();
      requestFrame();
    });
  }
  if (relightExperiment) {
    const params = new URL(location.href).searchParams;
    const surface = params.get('surface'), direction = params.get('light');
    [...document.querySelectorAll<HTMLButtonElement>('[data-paper-model]')].find(button => button.dataset.paperModel === surface)?.click();
    [...document.querySelectorAll<HTMLButtonElement>('[data-paper-direction]')].find(button => button.dataset.paperDirection === direction)?.click();
  }

  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-paper-sample]')) {
    button.addEventListener('click', () => {
      const sample = setWritingSample(paperMaterial, button.dataset.paperSample!);
      paperSample = sample.id;
      document.querySelectorAll<HTMLButtonElement>('[data-paper-sample]').forEach(control => {
        control.setAttribute('aria-pressed', String(control.dataset.paperSample === paperSample));
      });
      const description = document.querySelector('[data-sample-description]');
      if (description) description.textContent = sample.description;
      const url = new URL(location.href);
      url.searchParams.set('stock', paperSample);
      history.replaceState(null, '', url);
      requestFrame();
    });
  }
  if (document.querySelector('[data-paper-samples]')) {
    const selected = new URL(location.href).searchParams.get('stock');
    const control = [...document.querySelectorAll<HTMLButtonElement>('[data-paper-sample]')]
      .find(button => button.dataset.paperSample === selected);
    control?.click();
  }

  function updateCamera() {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    // Dimensions depend only on the viewport, never on the text's measured height.
    const overviewHeight = Math.max(sheetHeight * height / Math.max(100, height - 44), sheetWidth * height / Math.max(100, width - 130));
    // A close view fills 83% of the viewport width, matching the approved
    // larger reference. Only the camera changes; the 800px layout stays fixed.
    const reservedPanelWidth = bakedExperiment && width > 1100 && view === 'reading' ? 300 : 0;
    const readingScale = Math.min((width - reservedPanelWidth) * .83, width - reservedPanelWidth - 100) / 800;
    const readingHeight = sheetHeight * height / (1120 * readingScale);
    const frustumHeight = view === 'reading' && !mobile() ? readingHeight : overviewHeight;
    const frustumWidth = frustumHeight * width / height;
    camera.left = -frustumWidth / 2; camera.right = frustumWidth / 2;
    camera.top = frustumHeight / 2; camera.bottom = -frustumHeight / 2;
    const paperPixels = sheetHeight / frustumHeight * height;
    const overflow = Math.max(0, paperPixels - height + 100);
    const scrolling = view === 'reading' && !mobile();
    const y = scrolling ? (sheetHeight / 2 - frustumHeight / 2 + 50 * frustumHeight / height - window.scrollY * frustumHeight / height) : 0;
    const centerX = reservedPanelWidth * .5 * frustumHeight / height;
    camera.position.set(centerX, y, 1);
    camera.lookAt(centerX, y, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const scrollHeight = scrolling ? height + overflow : height;
    if (scrollArea.style.height !== `${scrollHeight}px`) scrollArea.style.height = `${scrollHeight}px`;
  }

  function syncGeometry() {
    scene.updateMatrixWorld(true);
    const pixelToLocal = new THREE.Matrix4().set(
      sheetWidth / 800, 0, 0, -sheetWidth / 2,
      0, -sheetHeight / 1120, 0, sheetHeight / 2,
      0, 0, 1, sheet.surfaceZ,
      0, 0, 0, 1,
    );
    const viewport = new THREE.Matrix4().set(
      canvas.clientWidth / 2, 0, 0, canvas.clientWidth / 2,
      0, -canvas.clientHeight / 2, 0, canvas.clientHeight / 2,
      0, 0, 1, 0,
      0, 0, 0, 1,
    );
    lastTransform = viewport.multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse).multiply(paper.matrixWorld).multiply(pixelToLocal);
    canvas.updateElementGeometry(letter, { canvasTransform: new DOMMatrix(lastTransform.elements) });
  }

  canvas.addEventListener('paint', () => {
    framePending = false;
    if (disposed || contextLost) return;
    try {
      updateCamera();
      // Snapshot upload uses the stable API. Three HTMLTexture still uses the removed
      // texElementImage2D API in r187, so this experiment owns the upload explicitly.
      renderer.resetState();
      gl.bindTexture(gl.TEXTURE_2D, rawTexture);
      const projectedScale = sheetHeight / (camera.top - camera.bottom) * canvas.clientHeight / 1120;
      const size = textRasterSize(800, 1120, projectedScale, canvas, renderer.capabilities.maxTextureSize);
      const width = Math.ceil(size.width), height = Math.ceil(size.height);
      if (width !== textureWidth || height !== textureHeight) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        textureWidth = width; textureHeight = height;
      }
      gl.texElementSubImage2D(gl.TEXTURE_2D, 0, 0, 0, letter, { width, height });
      textureUploads++;
      renderer.resetState();
      renderer.render(scene, camera);
      syncGeometry();
      renders++;
      status.hidden = true;
      document.documentElement.dataset.studyReady = 'true';
    } catch (error) {
      disposed = true;
      status.hidden = false;
      status.textContent = '信纸绘制失败，请刷新重试。';
      console.error(error);
    }
  });

  function setView(next: 'overview' | 'reading') {
    if (mobile()) return;
    view = next;
    document.documentElement.dataset.studyView = view;
    viewButton.textContent = view === 'overview' ? '近看信纸 ↗' : '返回全貌 ↙';
    hint.textContent = view === 'overview' ? '单击近看 · 按住左键拖动选字' : '滚轮上下读 · 拖动选字 · Esc 返回';
    window.scrollTo({ top: 0, behavior: 'instant' });
    requestFrame();
    if (document.body.dataset.readingSamples) window.dispatchEvent(new Event('reading-sample-view-change'));
  }
  viewButton.addEventListener('click', () => setView(view === 'overview' ? 'reading' : 'overview'));
  lightButton.addEventListener('click', () => {
    light = light === 'sun' ? 'soft' : 'sun';
    lighting.setMode(light);
    bakedPaper?.setLight(light);
    document.documentElement.dataset.studyLight = light;
    lightButton.setAttribute('aria-pressed', String(light === 'sun'));
    lightButton.innerHTML = light === 'sun' ? '日光 <span aria-hidden="true">◌</span>' : '柔光 <span aria-hidden="true">○</span>';
    requestFrame();
  });
  if (bakedExperiment && new URL(location.href).searchParams.get('light') === 'soft') lightButton.click();

  // Let the browser perform native text selection. Never capture the pointer or
  // prevent pointerdown: that would disable HTML-in-Canvas's selection handling.
  let gesture: { x: number; y: number; dragged: boolean; id: number } | undefined;
  letter.addEventListener('pointerdown', event => {
    if (event.button === 0 && event.isPrimary) gesture = { x: event.clientX, y: event.clientY, dragged: false, id: event.pointerId };
  });
  window.addEventListener('pointermove', event => {
    if (gesture && event.pointerId === gesture.id && (event.buttons & 1) && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 5) {
      gesture.dragged = true;
      letter.dataset.selecting = 'true';
    }
  }, { passive: true });
  window.addEventListener('pointerup', () => { delete letter.dataset.selecting; });
  window.addEventListener('pointercancel', () => { gesture = undefined; delete letter.dataset.selecting; });
  window.addEventListener('blur', () => { gesture = undefined; delete letter.dataset.selecting; });
  letter.addEventListener('click', event => {
    const dragged = gesture?.dragged;
    gesture = undefined;
    if (mobile() || view !== 'overview' || event.detail !== 1 || dragged || window.getSelection()?.toString()) return;
    setView('reading');
  });
  letter.addEventListener('dblclick', event => event.preventDefault());
  document.addEventListener('selectionchange', requestFrame);
  window.addEventListener('keydown', event => {
    if (document.querySelector('dialog[open]')) return;
    if (event.key === 'Escape' && view === 'reading') setView('overview');
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f' && view === 'overview') setView('reading');
  });
  window.addEventListener('scroll', requestFrame, { passive: true });
  function resize() {
    sizeReadingCanvas(renderer, window.innerWidth, window.innerHeight);
    viewButton.hidden = mobile();
    if (mobile()) {
      view = 'overview';
      document.documentElement.dataset.studyView = view;
      hint.textContent = '电脑 Edge 信纸小样 · 手机阅读仍使用原型';
    }
    requestFrame();
  }
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) requestFrame(); });
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault(); contextLost = true;
    status.hidden = false;
    status.textContent = '三维画面已暂停，请刷新重新打开信纸。';
  });

  // Read-only diagnostics for repeatable browser validation; no duplicate text DOM.
  const diagnostics = {
    project(x: number, y: number) {
      const point = new THREE.Vector3(x, y, 0).applyMatrix4(lastTransform);
      return { x: point.x, y: point.y };
    },
    inspect() {
      const style = getComputedStyle(letter);
      const inverse = lastTransform.clone().invert();
      return {
        view, light, paperSample, paperModel, paperDirection, renders, textureUploads, contextLost, lighting: lighting.inspect(),
        ...(bakedPaper ? { bakedPaper: bakedPaper.inspect() } : {}),
        renderer: gl.getParameter(gl.VERSION),
        cameraZoom: sheetHeight / (camera.top - camera.bottom) * canvas.clientHeight / 1120,
        texture: { width: textureWidth, height: textureHeight },
        paper: { thickness: sheet.thickness, clearance: .000015, normalScale: paper.material.normalScale.x,
          roughness: paper.material.roughness, specularIntensity: paper.material.specularIntensity,
          fiberTile: { width: .084, height: .084 * 1201 / 2048 } },
        layout: { width: letter.offsetWidth, height: letter.offsetHeight, fontSize: style.fontSize, lineHeight: style.lineHeight,
          paragraphs: [...letter.querySelectorAll('.study-letter-copy p')].map(p => {
            const range = document.createRange(); range.selectNodeContents(p);
            return { text: p.textContent, rects: [...range.getClientRects()].map(r => {
              // getClientRects includes updateElementGeometry's screen projection.
              // Return local line boxes so camera movement is not mistaken for reflow.
              const a = new THREE.Vector3(r.left, r.top, 0).applyMatrix4(inverse);
              const b = new THREE.Vector3(r.right, r.bottom, 0).applyMatrix4(inverse);
              return { x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y };
            }) };
          }),
        },
      };
    },
  };
  Object.assign(window, { __paperStudy: diagnostics });
  document.documentElement.dataset.studyView = view;
  document.documentElement.dataset.studyLight = light;
  await document.fonts.ready;
  if (document.body.dataset.readingSamples === 'letters') {
    const { initializeDesktopSamples } = await import('./reading-samples-desktop');
    initializeDesktopSamples({ articles: [letter], section: 'letters', repaint: requestFrame,
      getView: () => view, getSide: () => 0, setView });
  }
  // Explicitly reject overflowing sample copy rather than stretching, shrinking or clipping it.
  if (letter.scrollHeight > 1120) throw new Error('示例正文超过固定信纸，请检查本机字体度量');
  resize();

  window.addEventListener('pageshow', () => requestFrame());
  window.addEventListener('pagehide', event => {
    // A BFCache restore reuses this exact DOM and WebGL context.
    if (event.persisted) return;
    disposed = true;
    scene.traverse(object => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) material.dispose();
      }
    });
    if (paper.material !== paperMaterial) paperMaterial.dispose();
    if (relightMaterial && paper.material !== relightMaterial) relightMaterial.dispose();
    if (meshyMaterial && paper.material !== meshyMaterial) meshyMaterial.dispose();
    relightRoutes?.dispose(); bakedPaper?.dispose(); stock.dispose(); textTexture.dispose();
    gl.deleteTexture(rawTexture);
    lighting.dispose();
    renderer.dispose();
  });
}
