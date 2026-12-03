import { readFile, writeFile, access } from 'node:fs/promises';
import { sourceParagraphs } from '../src/lib/reading/catalog.ts';
import { fingerprint, languages } from '../src/lib/reading/model.ts';
const files = [['src/content/reading/sources/moonlight/letters.trilingual.json', 'letters'], ['src/content/reading/sources/elma/prose.trilingual.json', 'entries']];
const registryPath = 'src/content/reading/block-identities.json';
const initialize = process.argv.includes('--initialize');
const field = { 'zh-CN': 'zhCN', ja: 'ja', en: 'en' };
const registry = initialize ? {} : JSON.parse(await readFile(registryPath, 'utf8'));
if (initialize) {
  try { await access(registryPath); throw new Error('Identity registry already exists; preserve IDs and review source changes explicitly.'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}
let documents = 0, blocks = 0;
for (const [path, key] of files) {
  const entries = JSON.parse(await readFile(path, 'utf8'))[key];
  for (const entry of entries) {
    if (initialize) registry[entry.id] = {};
    for (const language of languages) {
      const paragraphs = sourceParagraphs(entry[field[language]]), revision = fingerprint(paragraphs.join('\n\n'));
      if (initialize) registry[entry.id][language] = { revision, blocks: paragraphs.map((text, index) => ({
        // IDs are minted once and stored. Runtime never derives them from order.
        id: `${entry.id}:${language}:${index}`, fingerprint: fingerprint(text),
      })) };
      const record = registry[entry.id]?.[language];
      if (!record || record.revision !== revision || record.blocks.length !== paragraphs.length || record.blocks.some((block, index) => block.fingerprint !== fingerprint(paragraphs[index]))) {
        throw new Error(`Source changed: ${entry.id}/${language}. Review the affected paragraphs and retain their registered IDs.`);
      }
      documents++; blocks += paragraphs.length;
    }
  }
}
if (initialize) await writeFile(registryPath, JSON.stringify(registry, null, 2) + '\n');
console.log(`Verified ${documents} documents and ${blocks} explicit paragraph identities.`);
