import * as THREE from 'three';
import { PhotoFallMotion } from './photo-fall-motion';
import { createReadingLight } from './reading-light';

type Photo = { id: string; src: string; width: number; height: number };
type Pose = { photo: number; slot: number; turn: number; clip?: number };
type Print = { pose: Pose; group: THREE.Group; geometry: THREE.PlaneGeometry; material: THREE.MeshPhysicalMaterial; back: THREE.MeshStandardMaterial; started: number; falling: boolean; retiring: number; progress: number; element?: HTMLImageElement };
const canvas = document.querySelector<HTMLCanvasElement>('#photo-scene')!;
const status = document.querySelector<HTMLElement>('.photo-status')!;
const dom = document.querySelector<HTMLElement>('#photo-dom')!;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const requestedMotion = new URL(location.href).searchParams.get('motion');
const candidate = requestedMotion === 'candidate';
const classic = !candidate && requestedMotion !== '3';
const key = candidate ? 'photos-study-candidate-shapes-hires-v1' : classic ? 'photos-study-classic-hires-v1' : 'photos-study-v3-hires-v1';
const versionInput = document.querySelector<HTMLSelectElement>('#motion-version')!;
versionInput.value = candidate ? 'candidate' : classic ? 'classic' : '3';
versionInput.addEventListener('change', () => {
  const url = new URL(location.href);
  url.searchParams.set('motion', versionInput.value);
  location.assign(url.href);
});
const shapeInput = document.querySelector<HTMLSelectElement>('#motion-shape')!;
const classicClipIds = [0,1,2,4,5,6,7,8];
const shapeNames = classic ? ['coupled-1','coupled-2','coupled-3','long-glide','quiet-descent','front-sway-short','front-sway-partial','steep-glide'] : ['sideways','front-back','diagonal','flip'];
const shapeKey = classic ? 'photos-study-classic-shape' : 'photos-study-shape';
if (classic) shapeInput.replaceChildren(...['依次轮换','原动作一','原动作二','原动作三','舒缓侧滑','轻倾落桌','前后轻荡','前后半荡','侧倾滑落'].map((label,index)=>new Option(label,index===0?'cycle':shapeNames[index-1])));
let selectedShape = 'cycle';
try { selectedShape = localStorage.getItem(shapeKey) || 'cycle'; } catch { /* Optional preference. */ }
const requestedShape = new URL(location.href).searchParams.get('shape');
if (requestedShape) selectedShape = requestedShape;
if (selectedShape !== 'cycle' && !shapeNames.includes(selectedShape)) selectedShape = 'cycle';
shapeInput.value = selectedShape;
shapeInput.closest<HTMLElement>('.photo-shape')!.hidden = !candidate && !classic;
const clipFor = (pose: Pose) => pose.clip ?? pose.slot;
shapeInput.addEventListener('change', () => {
  selectedShape = shapeInput.value;
  const url = new URL(location.href);
  url.searchParams.set('shape', selectedShape);
  history.replaceState(null, '', url.href);
  try { localStorage.setItem(shapeKey, selectedShape); } catch { /* Optional preference. */ }
  if (initialized && !disposed) schedule(150);
});
const T = 7200, retirement = 650;
const timingKey = 'photos-study-fall-seconds';
const timingInput = document.querySelector<HTMLInputElement>('#fall-seconds')!;
const timingOutput = document.querySelector<HTMLOutputElement>('#fall-seconds-value')!;
let fallSeconds = 5.4;
try {
  const saved = Number(localStorage.getItem(timingKey));
  if (Number.isFinite(saved) && saved >= 3 && saved <= 10) fallSeconds = saved;
} catch { /* Storage may be disabled. */ }
function showTiming() {
  timingInput.value = String(fallSeconds);
  timingOutput.value = `约 ${fallSeconds.toFixed(1)} 秒`;
}
showTiming();
const intervalInput = document.querySelector<HTMLInputElement>('#drop-interval')!;
const intervalOutput = document.querySelector<HTMLOutputElement>('#drop-interval-value')!;
let intervalSeconds = T / 1000;
try {
  const saved = Number(localStorage.getItem('photos-study-drop-interval'));
  if (Number.isFinite(saved) && saved >= 1 && saved <= 20) intervalSeconds = saved;
} catch { /* Storage may be disabled. */ }
function showInterval() {
  intervalInput.value = String(intervalSeconds);
  intervalOutput.value = `${intervalSeconds.toFixed(1)} 秒`;
}
showInterval();
const dropInterval = () => intervalSeconds * 1000;
// Positions are relative to the camera's footprint; no point sits under the nav.
const desktop = [[-.04,-.02,-.19],[.14,.09,.13],[-.05,-.18,-.08],[.27,-.19,.25],[-.30,-.12,-.29],[.02,.25,.16],[.29,.20,-.23],[-.20,-.28,.11],[.04,-.04,-.24],[.18,-.32,.08],[-.34,.28,.12],[.35,-.02,-.15],[.01,.10,.22],[-.11,-.32,-.13],[.20,.30,-.12],[-.28,.01,.26]];
const phone = [[-.04,-.02,-.15],[.10,.02,.18],[-.09,-.22,-.12],[.14,.27,-.24],[-.17,-.04,.20],[.13,-.32,.12],[-.13,.29,.10],[.13,-.12,-.18],[-.02,.10,-.28],[.01,-.35,.22]];
let photos: Photo[] = [], prints: Print[] = [], cursor = 0, sequence = 0;
let renderer: THREE.WebGLRenderer | undefined, scene: THREE.Scene, camera: THREE.PerspectiveCamera;
let light: THREE.DirectionalLight, fallback = false, disposed = false, frame = 0, timer = 0, retireTimer = 0;
let loading = false, renders = 0, drops = 0, failures = 0, initialized = false;
let footprintWidth = 1, footprintHeight = 1;
let motion: PhotoFallMotion;
let lighting: Awaited<ReturnType<typeof createReadingLight>> | undefined;
const photoExposure = { value: .65 };
const materialPool: { material: THREE.MeshPhysicalMaterial; back: THREE.MeshStandardMaterial }[] = [];
const sampledLocation = new THREE.Vector3(), sampledRotation = new THREE.Quaternion();
const yawRotation = new THREE.Quaternion(), upAxis = new THREE.Vector3(0,0,1);
const textures = new Map<number, Promise<THREE.Texture>>();
const ownedTextures = new Set<THREE.Texture>();
const isPhone = () => innerWidth <= 760;
const cap = () => isPhone() ? 10 : 16;
const airScale = (print: Print) => candidate
  ? fallSeconds / motion.meta.clips[clipFor(print.pose)%motion.meta.clips.length].contactTime : fallSeconds / 5.4;
const elapsedAt = (print: Print, progress: number) => reduced.matches || fallback ? progress * 1400
  : motion.elapsedAt(clipFor(print.pose), progress, airScale(print), candidate);
const duration = (print: Print) => elapsedAt(print, 1);
const progressAt = (print: Print, now: number) => reduced.matches || fallback ? Math.min(1, (now-print.started)/1400)
  : motion.progressAt(clipFor(print.pose), now-print.started, airScale(print), candidate);

function texture(index: number) {
  if (!textures.has(index)) {
    const task = new THREE.TextureLoader().loadAsync(photos[index].src).then(value => {
      if (disposed) { value.dispose(); throw new Error('Scene closed'); }
      value.colorSpace = THREE.SRGBColorSpace;
      value.anisotropy = Math.min(8, renderer?.capabilities.getMaxAnisotropy() || 1);
      ownedTextures.add(value);
      return value;
    }).catch(error => { textures.delete(index); throw error; });
    textures.set(index, task);
  }
  return textures.get(index)!;
}
function prune() {
  const needed = new Set([...prints.map(p => p.pose.photo), cursor, (cursor + 1) % photos.length]);
  for (const [index, pending] of textures) if (!needed.has(index)) {
    textures.delete(index);
    void pending.then(value => { value.dispose(); ownedTextures.delete(value); }).catch(() => {});
  }
}
function prefetch() {
  if (fallback || disposed) return;
  for (const index of [cursor, (cursor + 1) % photos.length]) void texture(index).catch(() => {});
  prune();
}
function place(print: Print, rank: number, progress = 1) {
  const points = isPhone() ? phone : desktop;
  const [x,y,angle] = points[print.pose.slot % points.length];
  const width = isPhone() ? Math.min(.21,Math.max(.145,footprintWidth*.62)) : .21;
  const height = width * photos[print.pose.photo].height / photos[print.pose.photo].width;
  const positions = print.geometry.attributes.position;
  const sampleProgress = reduced.matches || fallback ? 1 : progress;
  motion.sample(clipFor(print.pose), sampleProgress, positions.array as Float32Array, sampledLocation, sampledRotation);
  // A time-independent mirror places left/right falls on the inward side of
  // the desk. It preserves the coupled path, speed and tilt relationships.
  const direction = x < 0 ? -1 : 1;
  sampledLocation.x *= direction;
  sampledRotation.y *= direction; sampledRotation.z *= direction;
  const yaw = angle + print.pose.turn;
  const z = sampledLocation.z * width;
  // Constant rigid translation/rotation only: no camera-ray compensation,
  // height-dependent steering, or attraction to the landing point.
  print.group.position.set(x*footprintWidth + width*(sampledLocation.x*Math.cos(yaw)-sampledLocation.y*Math.sin(yaw)),
    y*footprintHeight + width*(sampledLocation.x*Math.sin(yaw)+sampledLocation.y*Math.cos(yaw)),
    .00065+rank*.00042+z);
  print.group.scale.set(width,height,width);
  yawRotation.setFromAxisAngle(upAxis,yaw);
  print.group.quaternion.multiplyQuaternions(yawRotation,sampledRotation);
  print.progress = progress;
  positions.needsUpdate = true;
  print.geometry.computeVertexNormals();
  if (fallback && print.element) {
    print.element.style.left = `${50+x*100}%`;
    print.element.style.top = `${50-y*100}%`;
    print.element.style.transform = `translate(-50%, -50%) rotate(${(angle+print.pose.turn)*180/Math.PI}deg)`;
  }
}
async function makePrint(pose: Pose, falling: boolean) {
  const geometry = new THREE.PlaneGeometry(1, 1, ...motion.meta.segments);
  const map = fallback ? null : await texture(pose.photo);
  const reused = !fallback ? materialPool.pop() : undefined;
  const material = reused?.material ?? new THREE.MeshPhysicalMaterial({ roughness: .30, metalness: 0, clearcoat: .18, clearcoatRoughness: .22, specularIntensity: .35, envMapIntensity: .18, transparent: true });
  const back = reused?.back ?? new THREE.MeshStandardMaterial({ color: '#e9e6dc', roughness: .85, side: THREE.BackSide, transparent: true });
  material.map = map; material.opacity = back.opacity = 1;
  if (!fallback) {
    // With only scene.environment, Three uses the scene-wide intensity instead
    // of this material's envMapIntensity. Bind the same probe explicitly so the
    // print's reflection can be calibrated without affecting the wood.
    material.envMap = scene.environment;
    material.envMapRotation.copy(scene.environmentRotation);
  }
  if (!reused && !fallback) {
    lighting?.apply(material); lighting?.apply(back);
    const roomCompile = material.onBeforeCompile;
    const roomKey = material.customProgramCacheKey();
    material.onBeforeCompile = (shader, renderer) => {
      roomCompile.call(material, shader, renderer);
      shader.uniforms.photoExposure = photoExposure;
      shader.uniforms.toneMappingExposure = { value: 1 };
      shader.fragmentShader = 'uniform float photoExposure;\n#ifndef TONE_MAPPING\n'
        + THREE.ShaderChunk.tonemapping_pars_fragment + '\n#endif\n' + shader.fragmentShader;
      // Calibrate the ink/diffuse layer only. The coating keeps the room's
      // specular light, so tilting the print can still reveal a moving reflection.
      shader.fragmentShader = shader.fragmentShader.replace('vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;',
        'vec3 outgoingLight = totalDiffuse * photoExposure + totalSpecular + totalEmissiveRadiance;');
      // Match the saved dark-wood print's display curve locally; the desk retains
      // its shared AgX look, window light, environment and exposure.
      shader.fragmentShader = shader.fragmentShader.replace('readingAgX(gl_FragColor.rgb)', 'ACESFilmicToneMapping(gl_FragColor.rgb)');
    };
    material.customProgramCacheKey = () => `${roomKey}-photo-gloss-2`;
    material.needsUpdate = true;
  }
  const group = new THREE.Group();
  const front = new THREE.Mesh(geometry, material);
  front.castShadow = front.receiveShadow = true;
  const reverse = new THREE.Mesh(geometry, back);
  reverse.position.z = -.001;
  reverse.castShadow = true;
  group.add(front, reverse);
  const print: Print = { pose, geometry, material, back, group, started: performance.now(), falling, retiring: 0, progress: falling ? 0 : 1 };
  if (fallback) {
    const img = new Image(); img.src = photos[pose.photo].src; img.className = 'fallback-print'; img.alt = '';
    await img.decode();
    print.element = img; dom.append(img);
  } else scene.add(group);
  prints.push(print);
  place(print, prints.length-1, falling ? 0 : 1);
  if (!falling && print.element) print.element.style.opacity = '1';
  return print;
}
function remove(print: Print) {
  scene?.remove(print.group); print.element?.remove();
  print.geometry.dispose();
  if (!disposed && !fallback) materialPool.push({material:print.material,back:print.back});
  else { print.material.dispose(); print.back.dispose(); }
  prints = prints.filter(p => p !== print);
}
function save() {
  try { sessionStorage.setItem(key, JSON.stringify({ cursor, sequence, poses: prints.map(p => p.pose) })); } catch { /* Storage may be disabled. */ }
}
function stop() { clearTimeout(timer); clearTimeout(retireTimer); cancelAnimationFrame(frame); frame = 0; }
function requestFrame() {
  if (!frame && !disposed && !document.hidden) frame = requestAnimationFrame(draw);
}
function draw(now: number) {
  frame = 0;
  if (disposed || document.hidden) return;
  let moving = false;
  for (const print of [...prints]) {
    const progress = print.falling ? progressAt(print, now) : 1;
    if (print.falling) {
      place(print, prints.indexOf(print), progress);
      print.material.opacity = print.back.opacity = reduced.matches || fallback ? progress : 1;
      if (print.element) print.element.style.opacity = String(progress);
      if (progress === 1) { print.falling = false; save(); } else moving = true;
    }
    if (print.retiring) {
      const opacity = Math.max(0, 1-(now-print.retiring)/retirement);
      print.material.opacity = print.back.opacity = opacity;
      if (print.element) print.element.style.opacity = String(opacity);
      if (!opacity) { remove(print); prints.forEach((p,i) => place(p,i,p.falling ? p.progress : 1)); prune(); } else moving = true;
    }
  }
  if (!fallback) { renderer!.render(scene, camera); renders++; }
  if (moving) requestFrame();
}
function schedule(delay = dropInterval()) {
  clearTimeout(timer); clearTimeout(retireTimer);
  if (document.hidden || disposed) return;
  // Retirement fits inside the quiet interval, before the next drop starts.
  if (prints.length >= cap()) retireTimer = window.setTimeout(() => {
    const oldest = prints.find(p => !p.falling && !p.retiring);
    if (oldest) { oldest.retiring = performance.now(); requestFrame(); }
  }, Math.max(0, delay-retirement-80));
  timer = window.setTimeout(() => void drop(), delay);
}
async function drop() {
  if (loading || disposed || document.hidden) return;
  loading = true;
  try {
    while (prints.length >= cap()) {
      const oldest = prints.find(p => !p.falling);
      if (!oldest) break; // In-flight photos finish before becoming eligible for retirement.
      remove(oldest);
    }
    const print = await makePrint({ photo: cursor, slot: sequence, ...(candidate || classic ? { clip: selectedShape === 'cycle' ? (classic ? classicClipIds[sequence%classicClipIds.length] : [1,0,2,3][sequence%4]) : (classic ? classicClipIds[shapeNames.indexOf(selectedShape)] : shapeNames.indexOf(selectedShape)) } : {}), turn: Math.sin(sequence*2.3)*.045 }, true);
    cursor = (cursor+1)%photos.length; sequence++; drops++; failures = 0;
    if (disposed) { remove(print); return; }
    if (document.hidden) { print.falling = false; place(print, prints.indexOf(print)); save(); return; }
    print.started = performance.now();
    requestFrame(); schedule(); prefetch();
  } catch (error) {
    console.warn('Photo could not load; keeping the current table.', error);
    // Bounded retries for this image; then try its neighbour after a full interval.
    if (++failures >= 3) { cursor = (cursor+1)%photos.length; failures = 0; }
    schedule();
  } finally { loading = false; }
}
function resize() {
  if (!renderer && !fallback) return;
  const w = innerWidth, h = innerHeight;
  if (!fallback) {
    renderer!.setPixelRatio(Math.min(devicePixelRatio, 1.5, Math.sqrt(2_000_000/(w*h))));
    renderer!.setSize(w,h);
    camera.aspect = w/h;
    footprintHeight = isPhone() ? .66 : Math.max(.62, .9/camera.aspect);
    footprintWidth = footprintHeight * camera.aspect;
    // A fixed 1.6m camera and bounded photo size ensure every simulated release
    // starts above it, including narrow/tall phones. Projection handles entry.
    camera.position.set(0,0,1.6);
    camera.fov = THREE.MathUtils.radToDeg(2*Math.atan(footprintHeight/(2*camera.position.z)));
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
  while (prints.length > cap()) {
    const oldest = prints.find(p => !p.falling);
    if (!oldest) break;
    remove(oldest);
  }
  prints.forEach((p,i) => place(p,i,p.falling ? p.progress : 1)); requestFrame();
}
async function start() {
  photos = await fetch('/assets/photos-study/manifest.json').then(r => { if (!r.ok) throw new Error('Photo manifest unavailable'); return r.json(); });
  motion = await PhotoFallMotion.load(candidate ? 'fall-candidate' : classic ? 'fall-classic' : 'fall-motion');
  scene = new THREE.Scene();
  scene.background = new THREE.Color('#493a2b');
  camera = new THREE.PerspectiveCamera(22, 1, .01, 10);
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    lighting = await createReadingLight(renderer, scene, .21);
    renderer.shadowMap.autoUpdate = true; // Moving photos need fresh shadows each rendered frame.
    const { woodColor, woodNormal, woodRoughness } = lighting;
    const tableSize = 4;
    for (const tex of [woodColor,woodNormal,woodRoughness]) {
      const repeat = tableSize * 2 / 1.2;
      tex.offset.x += (tex.repeat.x-repeat)/2; tex.offset.y += (tex.repeat.y-repeat)/2;
      tex.repeat.set(repeat,repeat);
    }
    const table = new THREE.Mesh(new THREE.BoxGeometry(tableSize,tableSize,.03),new THREE.MeshStandardMaterial({map:woodColor,normalMap:woodNormal,roughnessMap:woodRoughness,normalScale:new THREE.Vector2(.45,.45),roughness:1}));
    table.position.z = -.015; table.receiveShadow = true; scene.add(table);lighting.applyScene(table);
    light = lighting.sun;
    light.shadow.mapSize.set(isPhone()?2048:4096,isPhone()?2048:4096);
    Object.assign(light.shadow.camera,{left:-.9,right:.9,top:.9,bottom:-.9});
    light.shadow.camera.updateProjectionMatrix();
  } catch (error) { console.warn('Using the photo fallback.',error); fallback = true; canvas.hidden = true; }
  resize();
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) || 'null');
    if (saved && Number.isInteger(saved.cursor) && Number.isInteger(saved.sequence) && Array.isArray(saved.poses)) {
      cursor = Math.max(0,saved.cursor)%photos.length; sequence = Math.max(0,saved.sequence);
      for (const pose of saved.poses.slice(-cap())) if (Number.isInteger(pose.photo) && photos[pose.photo] && Number.isInteger(pose.slot) && Number.isFinite(pose.turn) && (pose.clip === undefined || (Number.isInteger(pose.clip) && pose.clip >= 0 && pose.clip < motion.meta.clips.length))) await makePrint(classic && pose.clip !== undefined && !classicClipIds.includes(pose.clip) ? {...pose,clip:0} : pose,false);
    }
  } catch { /* An old or unavailable snapshot starts a fresh composition. */ }
  if (!fallback) await texture(cursor);
  initialized = true; status.hidden = true; document.documentElement.dataset.photoReady = 'true';
  requestFrame(); schedule(prints.length ? dropInterval() : 800); prefetch();
}
timingInput.addEventListener('input', () => {
  const next = Number(timingInput.value);
  if (!Number.isFinite(next) || next < 3 || next > 10) return;
  const now = performance.now();
  // Preserve the current pose while changing the speed of the remaining path.
  const active = prints.filter(p => p.falling).map(print => ({ print, progress: progressAt(print, now) }));
  fallSeconds = next;
  for (const { print, progress } of active) print.started = now - elapsedAt(print, progress);
  showTiming();
  try { localStorage.setItem(timingKey, String(fallSeconds)); } catch { /* Optional persistence. */ }
  if (initialized && !disposed) requestFrame();
});

intervalInput.addEventListener('input', () => {
  const next = Number(intervalInput.value);
  if (!Number.isFinite(next) || next < 1 || next > 20) return;
  intervalSeconds = next;
  showInterval();
  try { localStorage.setItem('photos-study-drop-interval', String(intervalSeconds)); } catch { /* Optional persistence. */ }
  if (initialized && !disposed) schedule();
});

document.addEventListener('visibilitychange', () => {
  if (!initialized || disposed) return;
  stop();
  if (document.hidden) {
    for (const print of [...prints]) {
      if (print.retiring) remove(print);
      else { print.falling = false; print.material.opacity = print.back.opacity = 1; if (print.element) print.element.style.opacity = '1'; }
    }
    prints.forEach((p,i) => place(p,i)); save();
  } else { requestFrame(); schedule(); }
});
// Ignore toolbar-only height changes; rotation/width changes reframe the table.
let previousWidth = innerWidth;
window.addEventListener('resize', () => {
  if (innerWidth !== previousWidth || !isPhone()) { previousWidth = innerWidth; resize(); }
});
reduced.addEventListener('change',requestFrame);
window.addEventListener('pagehide', event => {
  stop(); save();
  if (event.persisted) return;
  disposed = true;
  for (const p of [...prints]) remove(p);
  scene?.traverse(o => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); for(const m of Array.isArray(o.material)?o.material:[o.material]) m.dispose(); } });
  for (const pair of materialPool) { pair.material.dispose(); pair.back.dispose(); }
  materialPool.length=0;ownedTextures.forEach(t => t.dispose()); lighting?.dispose(); renderer?.dispose();
});
window.addEventListener('pageshow', event => { if (event.persisted && initialized) { requestFrame(); schedule(); } });
canvas.addEventListener('webglcontextlost', event => {
  event.preventDefault(); stop(); save();
  // Preserve poses and continue with lightweight DOM prints after context loss.
  fallback = true; canvas.hidden = true;
  for(const p of prints) { const img = new Image(); img.src = photos[p.pose.photo].src; img.alt = ''; img.className = 'fallback-print'; img.style.opacity = '1'; dom.append(img); p.element = img; }
  prints.forEach((p,i)=>place(p,i)); schedule();
});
Object.assign(window, { __photoStudy: { inspect: () => ({ ready: initialized, fallback, count: prints.length, cap: cap(), cursor, sequence, drops, renders, interval: dropInterval(), fallSeconds,
  retiringInAir: prints.filter(p=>p.retiring && p.falling).length, motion: candidate ? 'candidate' : classic ? 'classic' : '3', preserveContact: candidate, clips: motion?.meta.clips.length, selectedShape, lighting: lighting?.inspect(), photoExposure: photoExposure.value, shadowRadius: light?.shadow.radius, photos: photos.map(p=>({id:p.id,width:p.width,height:p.height,src:p.src})), cameraHeight: camera?.position.z,
  active: prints.filter(p=>p.falling).map(p=>({clip: clipFor(p.pose)%motion.meta.clips.length, name: motion.meta.clips[clipFor(p.pose)%motion.meta.clips.length].name, normalZ: 1-2*(p.group.quaternion.x**2+p.group.quaternion.y**2), screenCenter: p.group.position.clone().project(camera).toArray(), progress:p.progress,duration:duration(p), remaining:duration(p)-elapsedAt(p,p.progress), airDuration: motion.meta.clips[clipFor(p.pose)%motion.meta.clips.length].contactTime*1000*airScale(p), phase: p.progress*motion.meta.clips[clipFor(p.pose)%motion.meta.clips.length].duration >= motion.meta.clips[clipFor(p.pose)%motion.meta.clips.length].contactTime ? 'contact' : 'air', contactDuration: candidate ? (motion.meta.clips[clipFor(p.pose)%motion.meta.clips.length].duration-motion.meta.clips[clipFor(p.pose)%motion.meta.clips.length].contactTime)*1000 : undefined,position:p.group.position.toArray(),rotation:p.group.rotation.toArray(),
    releaseHeight: motion.meta.clips[clipFor(p.pose)%motion.meta.clips.length].initialHeight*p.group.scale.x, scale:p.group.scale.x})),
  moving: prints.some(p=>p.falling||p.retiring), textures: renderer?.info.memory.textures || 0, geometries: renderer?.info.memory.geometries || 0, poses: prints.map(p=>p.pose), reduced: reduced.matches }) } });
void start().catch(error => { console.error(error); status.textContent = '照片暂未载入，请刷新重试。'; });
