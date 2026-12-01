import sharp from 'sharp';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';

const root = resolve(import.meta.dirname, '../..');
const out = resolve(root, 'scenes/unified-daylight/inputs');
await mkdir(out, { recursive: true });
const sources = [];
for (const id of ['stockholm-main', 'gotland-wall']) {
  const source = resolve(root, `prototype/public/assets/photos-hires/${id}.webp`);
  const bytes = await readFile(source);
  await sharp(bytes).png().toFile(resolve(out, `${id}.png`));
  sources.push({ file: source, sha256: createHash('sha256').update(bytes).digest('hex') });
}
// Actual sample letter content is imported below; no photographed paper or baked
// room light is included in this flat ink/reflectance texture.
const research = JSON.parse(await readFile(resolve(root, 'content-research/moonlight/letters.trilingual.json'), 'utf8'));
const entry = research.letters.find(e => e.id === '06-26') ?? research.letters[0];
const escape = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
let lines = [];
for (const paragraph of entry.zhCN.text.split(/\n\s*\n/).map(s => s.replaceAll('\n', ''))) {
  if (!paragraph.trim()) { lines.push(''); continue; }
  const chars = [...paragraph];
  for (let i = 0; i < chars.length; i += 28) lines.push(chars.slice(i, i + 28).join(''));
}
const used = lines.slice(0, 22);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="2240">
<rect width="1600" height="2240" fill="#faf8f1"/>
<g fill="#344e76" font-family="KaiTi, STKaiti, SimSun" font-size="40">
<text x="1280" y="180">${escape(entry.date)}</text>
${used.map((line, i) => `<text x="180" y="${345 + i * 72}">${escape(line)}</text>`).join('')}
</g></svg>`;
await sharp(Buffer.from(svg)).png().toFile(resolve(out, 'letter-ink.png'));
await writeFile(resolve(out, 'letter-source.json'), JSON.stringify(entry, null, 2));
await writeFile(resolve(out, 'provenance.json'), JSON.stringify({ sources, letterId: entry.id,
  letter: 'Selected existing Chinese translation, Odeinjul; first 22 wrapped lines for material inspection, not a new reading layout.',
  excerpt: used.join('\n'), ink: '#344e76', substrate: '#faf8f1' }, null, 2));
console.log(JSON.stringify({ output: out, letterKeys: Object.keys(entry), letterId: entry.id }));
