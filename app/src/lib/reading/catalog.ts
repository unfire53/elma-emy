import { deepFreeze, fingerprint, languages, type IdentityRegistry, type Language, type OriginalPage, type OriginalPagePlan,
  type ReadingCatalog, type ReadingEntry, type Section, type SourceBody, type SourceEntry, type TextDocument, type TextSpan } from './model.ts';

const field = { 'zh-CN': 'zhCN', ja: 'ja', en: 'en' } as const;
export function sourceParagraphs(body: SourceBody): string[] {
  const paragraphs = body.paragraphs ?? body.text?.split('\n\n');
  if (!paragraphs?.length || paragraphs.some(text => typeof text !== 'string') || !paragraphs.join('').trim()) throw new Error('Missing language body');
  if (body.paragraphs && body.text !== undefined && body.text !== paragraphs.join('\n\n')) throw new Error('Source text and paragraphs disagree');
  return paragraphs;
}
export function createCatalog(input: {
  sources: { section: Section; entries: readonly SourceEntry[] }[];
  identities: IdentityRegistry;
  mappings: Record<string, OriginalPagePlan[]>;
  labels?: Record<string, string>;
}): ReadingCatalog {
  const entries: ReadingEntry[] = [], originals: OriginalPage[] = [], ids = new Set<string>(), blockIds = new Set<string>();
  for (const { section, entries: sourceEntries } of input.sources) {
    let previousOrder = -Infinity;
    for (const source of sourceEntries) {
      if (ids.has(source.id)) throw new Error(`Duplicate entry ID: ${source.id}`);
      if (!Number.isFinite(source.order) || source.order <= previousOrder) throw new Error(`Invalid narrative order: ${source.id}`);
      ids.add(source.id); previousOrder = source.order;
      const documents = {} as Record<Language, TextDocument>;
      const sources: { label: string; url: string }[] = [];
      for (const language of languages) {
        const body = source[field[language]], paragraphs = sourceParagraphs(body);
        const text = paragraphs.join('\n\n'), revision = fingerprint(text);
        const identity = input.identities[source.id]?.[language];
        if (!identity || identity.revision !== revision || identity.blocks.length !== paragraphs.length) throw new Error(`Update the explicit block identity registry for ${source.id}/${language}; content changed`);
        let position = 0;
        const blocks: TextSpan[] = paragraphs.map((text, index) => {
          const registered = identity.blocks[index];
          if (!registered.id || registered.fingerprint !== fingerprint(text)) throw new Error(`Paragraph identity needs review: ${source.id}/${language}/${index}`);
          if (blockIds.has(registered.id)) throw new Error(`Duplicate block ID: ${registered.id}`);
          blockIds.add(registered.id);
          const block = { id: registered.id, text, start: position, end: position + text.length, sourceStart: position };
          position += text.length + 2; return block;
        });
        const translator = body.translator || body.translatorCredits?.join('、') || body.source?.credits?.join('、');
        const { paragraphs: _paragraphs, text: _text, ...metadata } = body;
        documents[language] = {
          language, revision, text, blocks,
          credit: [translator || (language === 'ja' ? '日文转录，来源见下' : '来源文档未记录逐篇译者'),
            body.editor ? `校订：${body.editor}` : '', body.supplementaryTranslator ? `补译：${body.supplementaryTranslator}` : '',
          ].filter(Boolean).join('；'),
          notes: [...(body.notes ?? []).map(note => note.note), ...(body.issues ?? []).map(note => note.note),
            ...(body.editorialNotes ?? []).map(note => note.note), ...(body.sourceNotes ?? [])],
          captions: [...(body.sourceCaptions ?? [])], metadata: structuredClone(metadata),
        };
        const url = body.sourceUrl || body.source?.sourceUrl || source.sourceUrl;
        if (url && !sources.some(item => item.url === url)) sources.push({ label: `${language} 文本来源`, url });
      }
      const { zhCN: _zh, ja: _ja, en: _en, ...metadata } = source;
      const label = input.labels?.[source.id] || source.label || source.date || source.id;
      const plan = input.mappings[source.id];
      const originalIds: string[] = [];
      if (plan) {
        if (!plan.length) throw new Error(`Empty original mapping: ${source.id}`);
        const ranges = plan.map(() => ({} as Record<Language, { start: number; end: number }>));
        for (const language of languages) {
          const full = documents[language].text;
          const starts = plan.map((page, index) => {
            if (index === 0) { if (page.before) throw new Error(`Invalid opening boundary: ${source.id}`); return 0; }
            if (page.blank && !page.before) return full.length;
            const anchor = page.before?.[language];
            if (!anchor) throw new Error(`Missing original boundary: ${source.id}/${page.page}/${language}`);
            const position = full.indexOf(anchor);
            if (position < 0 || full.indexOf(anchor, position + 1) >= 0) throw new Error(`Ambiguous original boundary: ${source.id}/${anchor}`);
            return position;
          });
          starts.forEach((start, index) => {
            const end = starts[index + 1] ?? full.length;
            if (end < start || (index > 0 && start < starts[index - 1])) throw new Error(`Reversed original boundaries: ${source.id}/${language}`);
            if (plan[index].blank && start !== end) throw new Error(`Blank original contains text: ${source.id}`);
            ranges[index][language] = { start, end };
          });
        }
        plan.forEach((page, index) => {
          const id = page.id;
          if (originals.some(original => original.id === id)) throw new Error(`Duplicate original ID: ${id}`);
          originalIds.push(id);
          originals.push({ id, entryId: source.id, section, label, date: source.date, pageNumber: page.page,
            side: page.side, spread: page.scan, scanId: page.scan,
            quiet: Boolean(page.quiet), blank: Boolean(page.blank), faded: Boolean(page.faded), ranges: ranges[index] });
        });
      }
      entries.push({ id: source.id, section, kind: source.kind || 'letter', label, date: source.date, order: source.order,
        documents, originalIds, originalMapping: plan ? 'verified' : 'pending', sources, metadata: structuredClone(metadata) });
    }
  }
  for (const id of Object.keys(input.mappings)) if (!ids.has(id)) throw new Error(`Mapping refers to unknown entry: ${id}`);
  return deepFreeze({ schemaVersion: 1, revision: fingerprint(JSON.stringify(entries) + JSON.stringify(originals)), entries, originals });
}
export function getEntry(catalog: ReadingCatalog, entryId: string): ReadingEntry {
  const entry = catalog.entries.find(entry => entry.id === entryId);
  if (!entry) throw new Error(`Unknown entry: ${entryId}`); return entry;
}
export function getOriginalBlocks(catalog: ReadingCatalog, originalId: string, language: Language): readonly TextSpan[] {
  const original = catalog.originals.find(original => original.id === originalId);
  if (!original) throw new Error(`Unknown or unverified original: ${originalId}`);
  const document = getEntry(catalog, original.entryId).documents[language], { start, end } = original.ranges[language];
  return document.blocks.flatMap(block => {
    const a = Math.max(start, block.start), b = Math.min(end, block.end);
    return b > a ? [{ ...block, text: document.text.slice(a, b), start: a, end: b }] : [];
  });
}
/** Canonical output contains zero paper, font, texture, or pagination metadata. */
export function exportEntry(catalog: ReadingCatalog, entryId: string, language: Language): string {
  return getEntry(catalog, entryId).documents[language].text;
}
export interface SearchResult { entryId: string; label: string; language: Language; blockId: string; offset: number; excerpt: string }
export function searchCatalog(catalog: ReadingCatalog, query: string, options: { language?: Language; section?: Section; limit?: number } = {}): SearchResult[] {
  const needle = query.trim();
  if (!needle) return [];
  const limit = Math.max(0, Math.min(100, Math.floor(options.limit ?? 30))), results: SearchResult[] = [];
  if (!limit) return results;
  const pattern = new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'iu');
  for (const entry of catalog.entries) {
    if (options.section && options.section !== entry.section) continue;
    for (const language of options.language ? [options.language] : languages) {
      for (const block of entry.documents[language].blocks) {
        const match = pattern.exec(block.text);
        if (!match) continue;
        const offset = match.index;
        results.push({ entryId: entry.id, label: entry.label, language, blockId: block.id, offset,
          excerpt: block.text.slice(Math.max(0, offset - 32), offset + needle.length + 64) });
        if (results.length >= limit) return results;
      }
    }
  }
  return results;
}
