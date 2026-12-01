import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const catalog = JSON.parse(await readFile('dist/api/reading/catalog.json', 'utf8'));
const index = JSON.parse(await readFile('dist/api/reading/index.json', 'utf8'));
assert.equal(index.entryCount, 78); assert.equal(index.documentCount, 234); assert.equal(index.verifiedOriginalEntryCount, 78);
assert.equal(catalog.revision, index.revision);
let count = 0;
for (const [path, key] of [['../content-research/moonlight/letters.trilingual.json', 'letters'], ['../content-research/elma/prose.trilingual.json', 'entries']]) {
  for (const source of JSON.parse(await readFile(path, 'utf8'))[key]) {
    const response = JSON.parse(await readFile(`dist/api/reading/entries/${source.id}.json`, 'utf8'));
    assert.equal(response.entry.id, source.id);
    for (const [language, field] of [['zh-CN', 'zhCN'], ['ja', 'ja'], ['en', 'en']]) {
      const expected = source[field].paragraphs?.join('\n\n') ?? source[field].text;
      assert.equal(await readFile(`dist/api/reading/text/${source.id}/${language}.txt`, 'utf8'), expected);
      assert.equal(response.entry.documents[language].text, expected); count++;
    }
  }
}
for (const original of catalog.originals) {
  const response = JSON.parse(await readFile(`dist/api/reading/originals/${original.id}.json`, 'utf8'));
  assert.deepEqual(response.original, original);
}
console.log(`Verified static APIs: 78 entries, ${count} exact text exports, ${catalog.originals.length} verified originals.`);
