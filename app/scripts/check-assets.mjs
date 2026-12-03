import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const root = resolve(import.meta.dirname, '..');
const publicRoot = join(root, 'public');
const manifestPath = join(root, 'asset-manifest.json');
async function collect(dir) {
  const entries = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const file = join(dir, entry.name);
    if (entry.isDirectory()) entries.push(...await collect(file));
    else {
      const data = await readFile(file);
      entries.push({ path: relative(publicRoot, file).replaceAll('\\', '/'), bytes: data.length,
        sha256: createHash('sha256').update(data).digest('hex') });
    }
  }
  return entries.sort((a, b) => a.path.localeCompare(b.path));
}
const files = await collect(publicRoot);
if (process.argv.includes('--write')) {
  await writeFile(manifestPath, JSON.stringify({ files }, null, 2) + '\n');
} else {
  const expected = JSON.parse(await readFile(manifestPath, 'utf8'));
  assert.deepEqual(files, expected.files, 'Public assets differ from asset-manifest.json; verify the change before regenerating it');
  console.log(`Verified ${files.length} public assets.`);
}
