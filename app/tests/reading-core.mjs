import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createCatalog, exportEntry, fingerprint, getEntry, getOriginalBlocks, languages, paginateBlocks, assertPagination,
  composeFrames, locateFrame, LayoutCapacityError, createProgressStore, parseBookmark, anchorAtStart, resolveAnchor,
  createReadingState, reduceReadingState, searchCatalog } from '../src/lib/reading/index.ts';
import { originalMappings } from '../src/content/reading/original-mappings.ts';

const letters = JSON.parse(await readFile('src/content/reading/sources/moonlight/letters.trilingual.json', 'utf8')).letters;
const elma = JSON.parse(await readFile('src/content/reading/sources/elma/prose.trilingual.json', 'utf8')).entries;
const identities = JSON.parse(await readFile('src/content/reading/block-identities.json', 'utf8'));
const input = { sources: [{ section: 'letters', entries: letters }, { section: 'elma', entries: elma }], identities, mappings: originalMappings };
const catalog = createCatalog(input);
const field = { 'zh-CN': 'zhCN', ja: 'ja', en: 'en' };
const expected = (source, language) => source[field[language]].paragraphs?.join('\n\n') ?? source[field[language]].text;
const makeFits = capacity => blocks => blocks.reduce((sum, block) => sum + block.text.length, 0) <= capacity;

test('all 78 entries / 234 documents export byte-for-byte source text, without DOM', () => {
  assert.equal(globalThis.document, undefined);
  assert.equal(catalog.entries.length, 78);
  for (const source of [...letters, ...elma]) for (const language of languages) {
    assert.equal(exportEntry(catalog, source.id, language), expected(source, language));
    const doc = getEntry(catalog, source.id).documents[language];
    assert.equal(doc.blocks.map(block => block.text).join('\n\n'), expected(source, language));
    for (const block of doc.blocks) assert.equal(doc.text.slice(block.start, block.end), block.text);
  }
});
test('original sequence, duplicate dates, null memory dates and exclusion of lyrics remain intact', () => {
  assert.deepEqual(catalog.entries.filter(e => e.section === 'letters').map(e => e.id), letters.map(e => e.id));
  assert.deepEqual(catalog.entries.filter(e => e.section === 'elma').map(e => e.id), elma.map(e => e.id));
  assert.equal(catalog.entries.filter(e => e.kind === 'diary').length, 48);
  assert.equal(catalog.entries.filter(e => e.kind === 'memory').length, 19);
  assert(catalog.entries.filter(e => e.kind === 'memory').every(e => e.date === null));
  assert.equal(catalog.entries.filter(e => e.section === 'elma' && e.date === '8/27').length, 2);
  assert.equal(catalog.entries.filter(e => e.section === 'letters' && e.date === '8/31').length, 2);
});
test('verified entries have physical page boundaries; pending entries remain readable without fabricated pages', () => {
  assert.equal(catalog.entries.filter(e => e.originalMapping === 'verified').length, 78);
  assert.equal(catalog.entries.filter(e => e.originalMapping === 'pending').length, 0);
  assert.equal(catalog.originals.length, 99);
  const pending = createCatalog({ ...input, mappings: {} });
  assert(pending.entries.every(e => e.originalMapping === 'pending' && e.originalIds.length === 0 && e.documents.en.text));
  assert.throws(() => getOriginalBlocks(pending, 'elma-p014', 'zh-CN'), /unverified/);
});
test('verified original ranges cover each language exactly once, including separators', () => {
  for (const entry of catalog.entries.filter(e => e.originalMapping === 'verified')) for (const language of languages) {
    const document = entry.documents[language];
    assert.equal(entry.originalIds.map(id => {
      const range = catalog.originals.find(o => o.id === id).ranges[language];
      return document.text.slice(range.start, range.end);
    }).join(''), document.text);
    for (const id of entry.originalIds) for (const block of getOriginalBlocks(catalog, id, language)) {
      assert.equal(block.text, document.text.slice(block.start, block.end));
      assert.equal(block.sourceStart, document.blocks.find(b => b.id === block.id).start);
    }
  }
  assert(catalog.originals.find(o => o.id === 'elma-p085').blank);
  assert.equal(getOriginalBlocks(catalog, 'elma-p085', 'ja').length, 0);
  assert(getOriginalBlocks(catalog, 'elma-p084', 'ja').at(-1).text.includes('残したものを読む'));
});
test('metadata keeps translator/editor distinctions, source captions, editorial IDs and provenance', () => {
  const letter = getEntry(catalog, '06-26');
  assert.match(letter.documents.en.credit, /未记录逐篇译者/);
  assert.match(letter.documents.en.credit, /校订：OpenAI Codex/);
  assert(letter.documents.en.metadata.originalFile);
  assert(letter.documents.en.metadata.editorialChangeIds.length);
  assert.equal(getEntry(catalog, '07-13').documents.en.captions.length, letters.find(e => e.id === '07-13').en.sourceCaptions.length);
  assert(getEntry(catalog, 'elma-m01').metadata.editorialReview);
});
test('canonical catalog is immutable and rendering attempts cannot alter exported text', () => {
  const before = JSON.stringify(catalog);
  assert.throws(() => { catalog.entries[0].documents.en.blocks[0].text = 'changed'; }, TypeError);
  assert.throws(() => { catalog.originals.reverse(); }, TypeError);
  assert.equal(JSON.stringify(catalog), before);
});
test('registered IDs do not regenerate from current paragraph order or content', () => {
  const changed = structuredClone(input);
  [changed.sources[0].entries[0].en.paragraphs[0], changed.sources[0].entries[0].en.paragraphs[1]] =
    [changed.sources[0].entries[0].en.paragraphs[1], changed.sources[0].entries[0].en.paragraphs[0]];
  assert.throws(() => createCatalog(changed), /identity registry/);
  assert.equal(getEntry(catalog, 'elma-m01').documents['zh-CN'].blocks[0].id, 'elma-m01:zh-CN:0');
});
test('malformed, reversed or ambiguous page boundaries fail instead of silently moving text', () => {
  const missing = structuredClone(input); missing.mappings['elma-m01'][1].before.en = 'missing anchor';
  assert.throws(() => createCatalog(missing), /boundary/);
  const reversed = structuredClone(input);
  [reversed.mappings['elma-m07'][1].before, reversed.mappings['elma-m07'][2].before] = [reversed.mappings['elma-m07'][2].before, reversed.mappings['elma-m07'][1].before];
  assert.throws(() => createCatalog(reversed), /Reversed/);
});
test('every document retains exact text under three unrelated layout capacities', () => {
  const before = JSON.stringify(catalog);
  for (const entry of catalog.entries) for (const language of languages) for (const capacity of [37, 140, 400]) {
    const blocks = entry.documents[language].blocks, pages = paginateBlocks(blocks, language, makeFits(capacity));
    assertPagination(blocks, pages);
    assert(pages.every(makeFits(capacity)));
    assert.equal(pages.flat().map(block => block.text).join(''), blocks.map(block => block.text).join(''));
  }
  assert.equal(JSON.stringify(catalog), before);
});
test('pagination preserves emoji families, combining characters and supplementary CJK graphemes', () => {
  const text = 'a👨‍👩‍👧‍👦é𠮷b';
  const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });
  const fits = blocks => Array.from(segmenter.segment(blocks.map(b => b.text).join(''))).length <= 2;
  const block = { id: 'unicode', text, start: 0, end: text.length, sourceStart: 0 };
  const pages = paginateBlocks([block], 'en', fits);
  assert.deepEqual(pages.flat().map(b => b.text), ['a👨‍👩‍👧‍👦', 'é𠮷', 'b']);
});
test('insufficient capacity, truncation, duplication and reordered fragments fail explicitly', () => {
  const block = { id: 'one', text: 'abc', start: 0, end: 3, sourceStart: 0 };
  assert.throws(() => paginateBlocks([block], 'en', () => false), LayoutCapacityError);
  assert.throws(() => assertPagination([block], [[{ ...block, text: 'ab', end: 2 }]]), /lost/);
  assert.throws(() => assertPagination([block], [[block, block]]), /duplicated/);
  assert.throws(() => assertPagination([block], [[{ ...block, text: 'xyz' }]]), /changed/);
});
test('spread continuations preserve left-to-right narrative order, original identity and blank leaves', () => {
  const originals = [{ id: 'left', spread: 'book', side: 'left' }, { id: 'right', spread: 'book', side: 'right' }];
  const fragments = { left: ['L0', 'L1'], right: ['R0', 'R1', 'R2'] };
  const frames = composeFrames(originals, original => fragments[original.id].map(text => [{ id: original.id, text, start: 0, end: 2, sourceStart: 0 }]), 2);
  assert.equal(frames.length, 4);
  assert.equal(frames.flatMap(f => f.pieces.flatMap(p => p?.blocks || [])).map(b => b.text).join(''), 'L0L1R0R1R2');
  const blank = composeFrames(originals, o => o.id === 'left' ? [[{ id: 'x', text: 'x', start: 0, end: 1, sourceStart: 0 }]] : [[]], 2);
  assert.equal(blank[0].pieces[1].original.id, 'right'); assert.equal(blank[0].pieces[1].blocks.length, 0);
});
test('a semantic bookmark finds the same source character after layout changes', () => {
  const original = catalog.originals.find(o => o.id === 'elma-p050'), blocks = getOriginalBlocks(catalog, original.id, 'zh-CN');
  const block = blocks.at(-1), anchor = { entryId: original.entryId, language: 'zh-CN', originalId: original.id,
    blockId: block.id, offset: block.start - block.sourceStart + 5 };
  const targets = [];
  for (const capacity of [37, 140, 400]) {
    const frames = composeFrames([original], () => paginateBlocks(blocks, 'zh-CN', makeFits(capacity)), 1);
    const location = locateFrame(frames, anchor); assert(location);
    const match = frames[location.frame].pieces[0].blocks.find(b => b.id === block.id && b.start <= b.sourceStart + anchor.offset && b.end > b.sourceStart + anchor.offset);
    assert(match); targets.push(location.frame);
  }
  assert(new Set(targets).size > 1);
});
test('progress persists only source identity, revision and offset, including language and original-specific positions', () => {
  const values = new Map(), port = { getItem: key => values.get(key) || null, setItem: (key, value) => values.set(key, value) };
  const store = createProgressStore(port, 'reader');
  const first = { schemaVersion: 2, anchor: anchorAtStart(catalog, 'elma-m01', 'zh-CN', 'elma-p002'), documentRevision: getEntry(catalog, 'elma-m01').documents['zh-CN'].revision };
  const second = { ...first, anchor: anchorAtStart(catalog, 'elma-m01', 'ja', 'elma-p003'), documentRevision: getEntry(catalog, 'elma-m01').documents.ja.revision };
  store.save(first); store.save(second);
  const reload = createProgressStore(port, 'reader');
  assert.deepEqual(reload.get('elma-m01', 'zh-CN', 'elma-p002'), first);
  assert.deepEqual(reload.last(), second);
  assert(!/scroll|pixel|font|paper|part|texture|canvas/.test(values.get('reader')));
});
test('blocked and corrupt storage do not break reading; invalid bookmarks are rejected', () => {
  const blocked = createProgressStore({ getItem() { throw new Error('denied'); }, setItem() { throw new Error('quota'); } }, 'blocked');
  const bookmark = { schemaVersion: 2, anchor: anchorAtStart(catalog, '06-26', 'en', '06-26'), documentRevision: getEntry(catalog, '06-26').documents.en.revision };
  blocked.save(bookmark); assert.deepEqual(blocked.last(), bookmark);
  assert.equal(parseBookmark({ ...bookmark, anchor: { ...bookmark.anchor, offset: -1 } }), null);
  assert.equal(parseBookmark({ ...bookmark, anchor: { ...bookmark.anchor, entryId: 7 } }), null);
  const corrupt = createProgressStore({ getItem() { return '{broken'; }, setItem() {} }, 'broken'); assert.equal(corrupt.last(), null);
});
test('session operations keep original order, duplicate-date identities and source anchors', () => {
  let state = createReadingState(catalog, 'elma');
  state = reduceReadingState(catalog, state, { type: 'entry', entryId: 'elma-d0827b' }); assert.equal(state.originalId, 'elma-p083');
  state = reduceReadingState(catalog, state, { type: 'language', language: 'en' }); assert.equal(state.originalId, 'elma-p083');
  state = reduceReadingState(catalog, state, { type: 'next' }); assert.equal(state.originalId, 'elma-p084');
  state = reduceReadingState(catalog, state, { type: 'next' }); assert.equal(state.originalId, 'elma-p085'); assert.equal(state.anchor.blockId, null);
  state = reduceReadingState(catalog, state, { type: 'next' }); assert.equal(state.entryId, 'elma-m11'); assert.equal(state.originalId, 'elma-p086');
  assert.throws(() => resolveAnchor(catalog, { ...state.anchor, originalId: '06-26' }), /another entry/);
});
test('search returns paragraph anchors without indexing source notes or requiring presentation', () => {
  const hits = searchCatalog(catalog, '神明', { language: 'zh-CN', section: 'elma', limit: 5 });
  assert.equal(hits.length, 5);
  for (const hit of hits) {
    const block = getEntry(catalog, hit.entryId).documents[hit.language].blocks.find(b => b.id === hit.blockId);
    assert.equal(block.text.slice(hit.offset, hit.offset + 2), '神明');
  }
  assert.equal(searchCatalog(catalog, '').length, 0);
  assert.equal(searchCatalog(catalog, 'God', { limit: 0 }).length, 0);
  assert(searchCatalog(catalog, 'GOD', { language: 'en' }).length > 0);
  assert.doesNotThrow(() => searchCatalog(catalog, '[.*+?('));
});
test('catalog revision is deterministic and independent of any renderer settings', () => {
  assert.equal(createCatalog(input).revision, catalog.revision);
  assert.equal(fingerprint(exportEntry(catalog, '06-26', 'en')), getEntry(catalog, '06-26').documents.en.revision);
});

