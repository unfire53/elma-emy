import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';

// Runtime uses these local copies; the former project is only needed to rebuild.
const source = resolve(process.argv[2] || 'D:/CODEX_file/yorushika_3d_web');
const output = fileURLToPath(new URL('../public/assets/reading-light/', import.meta.url));
await mkdir(output, { recursive: true });
const files = [];
for (const [from, name] of [
  ['public/assets/archive/desk-irradiance.png', 'desk-irradiance.png'],
  ['public/assets/v17/display-lut.png', 'display-lut.png'],
  ['public/assets/v17/environment.exr', 'environment.exr'],
  ['public/assets/v17/wood-map.jpg', 'wood-color.jpg'],
  ['public/assets/v17/wood-normalMap.jpg', 'wood-normal.jpg'],
  ['public/assets/v17/wood-roughnessMap.jpg', 'wood-roughness.jpg'],
]) {
  await copyFile(resolve(source, from), resolve(output, name));
  files.push({ name, source: from, bytes: (await stat(resolve(output, name))).size,
    sha256: createHash('sha256').update(await readFile(resolve(output, name))).digest('hex') });
}
await writeFile(resolve(output, 'provenance.json'), JSON.stringify({
  sourceProject: source, files,
  irradiance: 'RGBM8, range=1, linear Rec.709 E/pi. Empty tabletop bake, without movable photographs. Historical archive bake; not a new bake or the refined V17 photo-specific maps.',
  display: 'Blender-exported 64^3 AgX / Medium High Contrast LUT, including -0.65 EV.',
  reflection: 'Static source-room probe, without the table, photographs or direct sun; includes sky reflection proxy.',
}, null, 2) + '\n');
console.log(JSON.stringify({ output, files }));
