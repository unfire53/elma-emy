import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';

const output = resolve('public/assets/reading-samples');
await mkdir(output, { recursive: true });
const provenance = [];
for (const [work, scans] of [['elma', [3, 4, 6, 8, 10, 13, 15, 16, 17, 19, 20, 22, 23, 26, 27, 28, 30, 32, 33, 42, 43, 44]], ['moonlight', [5, 24]]]) {
  for (const number of scans) {
    const index = String(number).padStart(2, '0');
    const source = resolve(`../.research/official/${work}/slide${index}.webp`);
    const name = `${work}-${index}.webp`;
    await copyFile(source, resolve(output, name));
    provenance.push({ name, source: `.research/official/${work}/slide${index}.webp`,
      sha256: createHash('sha256').update(await readFile(source)).digest('hex') });
  }
}
await writeFile(resolve(output, 'provenance.json'), JSON.stringify({ purpose: '本地正式文本首批样本的原件对照', scans: provenance }, null, 2) + '\n');
console.log(`Prepared ${provenance.length} local reference scans.`);
