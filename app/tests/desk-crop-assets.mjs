import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import ts from 'typescript';

const source = (await readFile('src/lib/site-desk.ts','utf8')).replace("import { sitePath } from './site-path';", 'const sitePath = (path: string) => path;');
const js = ts.transpileModule(source, { compilerOptions: { target:ts.ScriptTarget.ES2022, module:ts.ModuleKind.ESNext } }).outputText;
const { deskVariants } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));

test('desk selection costs and physical crop sizes match the actual public assets', async () => {
  for (const variant of deskVariants) {
    const bytes = await readFile('public' + variant.avif);
    const image = await sharp(bytes).metadata();
    assert.equal(variant.bytes, bytes.length, `${variant.id}: transfer cost is stale`);
    assert.equal(image.width, Math.round(variant.width * 1920));
    assert.equal(image.height, Math.round(variant.height * 1920));
    assert(Math.abs(variant.x) + variant.width / 2 <= .800001);
    assert(variant.height <= 1.2);
  }
});

test('the rotation crop retains the complete original width at native resolution', async () => {
  const full = await sharp('public/assets/site/sunlit/desk.webp').metadata();
  const mobile = deskVariants.find(variant => variant.id === 'mobile');
  const crop = await sharp('public' + mobile.avif).metadata();
  assert.equal(crop.width, full.width); assert.equal(mobile.x, 0);
  assert.equal(crop.height, 1536); assert.equal((full.height - crop.height) / 2, 384);
  assert(mobile.bytes < deskVariants.find(variant => variant.id === 'full').bytes);
});
