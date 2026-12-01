import { chromium } from 'playwright';
import sharp from 'sharp';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';

// Derive a periodic mobile fiber tile from the chosen genuine Cycles bake.
// Bake the room illumination separately; neither layer contains any text.
const output = resolve('public/assets/study/mobile-washi-mid3');
const source = resolve('public/assets/study/baked-paper/washi-mid3-sun.webp');
const normalSource = resolve('../.research/paper-material-candidates/natural-washi-paper-2k/natural-washi-paper_2k_normalgl.jpg');
const base = process.env.READING_BASE_URL || 'http://127.0.0.1:4321';
const width = 960, sheetHeight = 1344, extendedHeight = 2078;
const ivory = [250, 248, 241];
await mkdir(output, { recursive: true });
const normalSize = await sharp(normalSource).metadata();
const sourceSize = await sharp(source).metadata();
const coverage = { width: .09 * 1.5, height: .09 * 1.5 * normalSize.height / normalSize.width };
// Match the desktop's native 800px/24px composition at mobile's 18px font.
// Keep this fixed across phone widths, like the existing mobile paper tile.
const cssTile = { width: coverage.width/.21*800*(18/24), height: coverage.height/.21*800*(18/24) };
const crop = { width: Math.round(sourceSize.width * coverage.width / .21), height: Math.round(sourceSize.height * coverage.height / .294) };
const { data, info } = await sharp(source).extract({ left: Math.floor((sourceSize.width-crop.width)/2), top: Math.floor((sourceSize.height-crop.height)/2), ...crop })
  .resize(960, Math.round(960*coverage.height/coverage.width)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const decode = x => x <= .04045 ? x / 12.92 : ((x+.055)/1.055)**2.4;
const encode = x => x <= .0031308 ? x*12.92 : 1.055*x**(1/2.4)-.055;
// Preserve the unclipped linear factor for the separate phone tuning page.
await sharp(data, { raw: info }).webp({ lossless: true }).toFile(resolve(output,'relief.webp'));
const grainRGB = Buffer.alloc(data.length);
for (let i=0;i<data.length;i++) grainRGB[i] = Math.round(Math.min(1,encode(decode(ivory[i%3]/255) * data[i] * 2/255))*255);
await sharp(grainRGB, { raw: info }).webp({ quality: 98 }).toFile(resolve(output,'grain.webp'));

const browser = await chromium.launch({ channel: 'msedge', headless: true });
let image;
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(`${base}/paper-baked-study/?paper=washi-mid3`);
  await page.waitForFunction(() => document.documentElement.dataset.studyReady === 'true');
  image = await page.evaluate(async ({ width, sheetHeight }) => {
    const T = await import('/node_modules/three/build/three.module.js');
    const { createReadingLight } = await import('/src/scripts/reading-light.ts');
    const { createWritingMaterial, createWritingSheet } = await import('/src/scripts/writing-paper.ts');
    const { createBakedPaperStock } = await import('/src/scripts/baked-paper-study.ts');
    const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setClearColor('#faf8f1',1);
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.setSize(width,sheetHeight,false);
    const scene = new T.Scene();
    const lighting = await createReadingLight(renderer,scene,.21);
    const stock = createBakedPaperStock();
    // No micro-relief here: the selected Cycles texture supplies that once.
    const material = createWritingMaterial(stock,undefined,{ normal: stock.normal, color: stock.color, roughness: stock.roughness, strength: 0 });
    material.roughness = .95; material.specularIntensity = .06;
    const sheet = createWritingSheet();
    const uv = sheet.front.attributes.uv;
    for(let i=0;i<uv.count;i++) uv.setY(i,1-uv.getY(i));
    const mesh = new T.Mesh(sheet.front,material);
    scene.add(mesh); lighting.apply(material,false,true);
    const camera = new T.OrthographicCamera(-.105,.105,.147,-.147,.01,3);
    camera.position.z = 1;
    renderer.render(scene,camera);
    const png = renderer.domElement.toDataURL('image/png').split(',')[1];
    const glError = renderer.getContext().getError();
    lighting.dispose(); material.dispose(); stock.dispose();
    sheet.front.dispose(); sheet.back.dispose(); sheet.edge.dispose(); renderer.dispose();
    return { png, glError };
  }, { width, sheetHeight });
  if(errors.length || image.glError) throw Error(JSON.stringify({errors,glError:image.glError}));
} finally { await browser.close(); }

const illumination = await sharp(Buffer.from(image.png,'base64')).removeAlpha().blur(12).raw().toBuffer();
const rgb = Buffer.alloc(width*extendedHeight*3), tail = [0,0,0];
const clamp = value => Math.max(0,Math.min(255,Math.round(value)));
for(let y=sheetHeight-64;y<sheetHeight;y++) for(let x=0;x<width;x++) for(let c=0;c<3;c++) tail[c]+=illumination[(y*width+x)*3+c]/(width*64);
const tailFactor = tail.map((v,c)=>clamp(v*255/ivory[c]));
for(let y=0;y<extendedHeight;y++) {
  const t=Math.max(0,(y-sheetHeight+64)/(extendedHeight-sheetHeight+64)), blend=t*t*(3-2*t);
  for(let x=0;x<width;x++) for(let c=0;c<3;c++) {
    const factor=clamp(illumination[(Math.min(y,sheetHeight-1)*width+x)*3+c]*255/ivory[c]);
    rgb[(y*width+x)*3+c]=clamp(factor*(1-blend)+tailFactor[c]*blend);
  }
}
await sharp(rgb,{raw:{width,height:extendedHeight,channels:3}}).webp({quality:97}).toFile(resolve(output,'illumination.webp'));
const css = `/* Generated by bake-mobile-washi-mid3.mjs; selected preset: middle 3. */
body[data-mobile-stock='washi-mid3'] { --paper-light-tail:rgb(${tailFactor.join(',')}); }
body[data-mobile-stock='washi-mid3'], body[data-mobile-stock='washi-mid3'] .mobile-page {
  background-image:url('/assets/study/mobile-washi-mid3/grain.webp');
  background-size:${cssTile.width.toFixed(8)}px ${cssTile.height.toFixed(8)}px;
}
body[data-mobile-stock='washi-mid3']::before, body[data-mobile-stock='washi-mid3'] .mobile-page::before {
  background-image:url('/assets/study/mobile-washi-mid3/illumination.webp');
}
`;
await writeFile(resolve('src/styles/mobile-washi-mid3.css'),css);
const grain = await readFile(resolve(output,'grain.webp')), illuminationBytes = await readFile(resolve(output,'illumination.webp'));
const reliefBytes = await readFile(resolve(output,'relief.webp'));
const report = { preset:'washi-mid3',textureZoom:1.5,normalStrength:.75,sourceSha256:createHash('sha256').update(await readFile(source)).digest('hex'),
  coverage,sourceCrop:crop,grain:{width:info.width,height:info.height,bytes:grain.length},relief:{width:info.width,height:info.height,bytes:reliefBytes.length,encoding:'linear factor / 2'},illumination:{width,height:extendedHeight,bytes:illuminationBytes.length},
  tailFactor,cssTilePixels:cssTile,
  note:'One original texture period from the selected Cycles bake, encoded to the paper white. Room lighting is a separate Three authoring bake. No mobile Three/WebGL and no rasterized text.' };
await writeFile(resolve(output,'provenance.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify(report));
