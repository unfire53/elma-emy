import { collection, connectMenu, fillCopy, languageFrom, menu, readSaved, saveValue, scan, setPaper,
  type SampleBlock, type SampleOriginal, type SamplePosition, type SampleSection } from './reading-samples-shared';
import { composeFrames, createProgressStore, locateFrame, paginateBlocks, type ReadingFrame, type SourceAnchor } from '../lib/reading/index';
import { browserStorage, captureSourceAnchor, layoutSignature, restoreSourceAnchor, watchReadingLayout } from './reading-position-adapter';

type Frame = ReadingFrame<SampleOriginal>;
export function initializeDesktopSamples(options: {
  articles: HTMLElement[]; section: SampleSection; repaint: () => void;
  getView: () => 'overview' | 'reading'; getSide: () => number;
  setView: (view: 'overview' | 'reading', side?: number) => void;
}) {
  const { articles, section } = options;
  const key = `elma-emy:formal-samples:desktop:${section}:v1`;
  const saved = readSaved<SamplePosition>(key);
  const progress = createProgressStore(browserStorage, `${key}:semantic:v2`);
  const lastBookmark = progress.last();
  const params = new URL(location.href).searchParams;
  let language = languageFrom(params.get('lang') || saved?.language);
  let current = 0, frames: Frame[] = [], generation = 0, signature = '', restoring = false;
  let semanticOverride: SourceAnchor | undefined;
  const original = () => {
    const frame = frames[current];
    return (frame.pieces[options.getSide()] || frame.pieces.find(Boolean))!.original;
  };
  const previous = document.querySelector<HTMLButtonElement>('[data-sample-prev]')!;
  const next = document.querySelector<HTMLButtonElement>('[data-sample-next]')!;
  const counter = document.querySelector<HTMLOutputElement>('[data-sample-counter]')!;

  // Measure at the approved 800px layout width, outside the projected canvas.
  // Never derive paper size or font size from the amount of text.
  function paginate(source: SampleOriginal): SampleBlock[][] {
    const measurement = articles[0].cloneNode(true) as HTMLElement;
    measurement.removeAttribute('id'); measurement.removeAttribute('drawable');
    measurement.classList.add('sample-measure'); measurement.classList.remove('diary-quiet');
    const computed = getComputedStyle(articles[0]);
    for (const property of ['width', 'height', 'padding', 'font', 'font-synthesis', 'color', 'display', 'flex-direction', 'box-sizing', 'overflow-wrap']) {
      measurement.style.setProperty(property, computed.getPropertyValue(property));
    }
    measurement.lang = language; document.body.append(measurement);
    const copy = measurement.querySelector<HTMLElement>('[data-sample-copy]')!;
    const heading = measurement.querySelector<HTMLElement>('[data-sample-heading]')!;
    heading.textContent = source.date || source.label;
    const header = heading.parentElement!;
    const footer = measurement.querySelector<HTMLElement>('[data-sample-paper-footer]')!;
    footer.textContent = '原件 · 阅读排版';
    const available = measurement.clientHeight - parseFloat(computed.paddingTop) - parseFloat(computed.paddingBottom)
      - header.offsetHeight - parseFloat(getComputedStyle(header).marginBottom) - footer.offsetHeight - 28;
    const fits = (blocks: SampleBlock[]) => { fillCopy(copy, blocks, false); return copy.offsetHeight <= available; };
    try { return paginateBlocks(source.languages[language], language, blocks => fits([...blocks])); }
    finally { measurement.remove(); }
  }
  function buildFrames() {
    articles.forEach(article => { article.lang = language; });
    frames = composeFrames(collection.originals, paginate, articles.length === 1 ? 1 : 2);
    signature = layoutSignature(articles[0]);
  }
  function persist() {
    if (!frames.length || restoring) return;
    saveValue(key, { leaf: original().id, language, part: frames[current].part,
      view: options.getView(), side: options.getSide(), scroll: scrollY, layoutSignature: signature } satisfies SamplePosition);
    const source = original(), entry = collection.entries.find(entry => entry.id === source.entryId)!;
    if (semanticOverride && (semanticOverride.originalId !== source.id || semanticOverride.language !== language || options.getView() !== 'reading')) semanticOverride = undefined;
    progress.save({ schemaVersion: 2, anchor: semanticOverride || captureSourceAnchor(articles[options.getSide()], source, language, 100, options.getView() === 'reading'),
      documentRevision: entry.revisions[language] });
  }
  function address() {
    const url = new URL(location.href); url.searchParams.set('lang', language);
    url.searchParams.set('leaf', original().id); url.searchParams.set('part', String(frames[current].part));
    url.searchParams.set('view', options.getView()); url.searchParams.set('side', String(options.getSide()));
    history.replaceState(null, '', url);
  }
  const syncMenu = connectMenu({
    section, current: original, language: () => language,
    navigate: entry => {
      current = frames.findIndex(frame => frame.pieces.some(piece => piece?.original.id === entry.originalIds[0] && piece.part >= 0 && piece.part < piece.parts));
      options.setView(options.getView(), Math.max(0, frames[current].pieces.findIndex(piece => piece?.original.id === entry.originalIds[0])));
      render();
    },
    changeLanguage: nextLanguage => {
      const leaf = original().id; language = nextLanguage;
      buildFrames(); current = Math.max(0, frames.findIndex(frame => frame.pieces.some(piece => piece?.original.id === leaf && piece.part >= 0 && piece.part < piece.parts)));
      render();
    },
  });
  function render(scroll = 0, anchor?: SourceAnchor) {
    restoring = true;
    semanticOverride = anchor;
    const version = ++generation;
    getSelection()?.removeAllRanges();
    const frame = frames[current];
    const focused = frame.pieces[options.getSide()];
    if (!focused || focused.part < 0 || focused.part >= focused.parts) {
      options.setView(options.getView(), Math.max(0, frame.pieces.findIndex(piece => piece && piece.part >= 0 && piece.part < piece.parts)));
    }
    frame.pieces.forEach((piece, index) => {
      if (!piece) return;
      const { original: source } = piece;
      const note = source.blank ? '原件留白' : piece.part < 0 ? '本页正文见下一阅读页'
        : piece.part >= piece.parts ? '本页正文已读完' : piece.parts > 1 ? `阅读排版 ${piece.part + 1}/${piece.parts}` : '阅读排版';
      setPaper(articles[index], source, language, piece.blocks, `原件 ${source.pageNumber} · ${note}`);
      articles[index].classList.toggle('diary-quiet', source.quiet && piece.blocks.length > 0);
    });
    previous.disabled = current === 0; next.disabled = current === frames.length - 1;
    const labels = frame.pieces.filter(Boolean).map(piece => piece!.original.pageNumber);
    counter.textContent = `${section === 'letters' ? '信件' : '原件'} ${labels.join('–')} · 阅读 ${current + 1}/${frames.length}`;
    document.documentElement.lang = language;
    document.documentElement.dataset.sampleReady = 'true';
    syncMenu();
    // The camera creates the close-view scroll extent during paint. Restoring
    // earlier would clamp a saved scroll position to the initial one-screen page.
    document.querySelector('canvas')!.addEventListener('paint', () => requestAnimationFrame(() => {
      if (version !== generation) return;
      window.scrollTo({ top: scroll, behavior: 'instant' });
      if (anchor && options.getView() === 'reading') restoreSourceAnchor(articles[options.getSide()], anchor, 100);
      document.querySelector('canvas')!.addEventListener('paint', () => requestAnimationFrame(() => {
        if (version !== generation) return;
        restoring = false; address(); persist();
      }), { once: true });
      options.repaint(); address();
    }), { once: true });
    options.setView(options.getView(), options.getSide());
    options.repaint(); address();
  }
  const turn = (delta: number) => { current = Math.max(0, Math.min(frames.length - 1, current + delta)); render(); };
  previous.addEventListener('click', () => turn(-1)); next.addEventListener('click', () => turn(1));
  document.addEventListener('keydown', event => {
    if (menu.open || scan.open || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || getSelection()?.toString()) return;
    if ((event.target as HTMLElement).closest('select, input, textarea, [contenteditable]')) return;
    if (event.key === 'ArrowRight' && !next.disabled) { event.preventDefault(); turn(1); }
    if (event.key === 'ArrowLeft' && !previous.disabled) { event.preventDefault(); turn(-1); }
  });
  let saveTimer: ReturnType<typeof setTimeout>;
  window.addEventListener('scroll', () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => { address(); persist(); }, 160); }, { passive: true });
  for (const event of ['wheel', 'touchstart']) window.addEventListener(event, () => { semanticOverride = undefined; }, { passive: true });
  window.addEventListener('keydown', event => { if (['PageDown', 'PageUp', 'Home', 'End', 'ArrowDown', 'ArrowUp'].includes(event.key)) semanticOverride = undefined; });
  window.addEventListener('reading-sample-view-change', () => { if (frames.length) { syncMenu(); address(); persist(); } });
  window.addEventListener('pagehide', persist);
  document.addEventListener('visibilitychange', () => { if (document.hidden) persist(); });
  buildFrames();
  const leaf = params.get('leaf') || lastBookmark?.anchor.originalId || saved?.leaf;
  const part = Math.max(0, Number(params.get('part') || saved?.part) || 0);
  const matching = frames.map((frame, index) => ({ frame, index })).filter(({ frame }) => frame.pieces.some(piece => piece && piece.original.id === leaf && piece.part >= 0 && piece.part < piece.parts));
  current = matching.find(({ frame }) => frame.part === part)?.index ?? matching[0]?.index ?? 0;
  const initialView = params.get('view') || saved?.view;
  const requestedSide = params.has('side') ? Number(params.get('side')) : frames[current].pieces.findIndex(piece => piece?.original.id === leaf);
  options.setView(initialView === 'reading' ? 'reading' : 'overview', requestedSide === 1 && articles.length === 2 ? 1 : 0);
  const semantic = lastBookmark && lastBookmark.anchor.language === language && lastBookmark.anchor.originalId === leaf ? lastBookmark.anchor : undefined;
  const restoreSaved = saved && saved.leaf === leaf && saved.language === language && saved.part === frames[current].part
    && saved.view === options.getView() && (!saved.layoutSignature || saved.layoutSignature === signature);
  if (!restoreSaved && semantic) {
    const target = locateFrame(frames, semantic);
    if (target) { current = target.frame; options.setView(options.getView(), target.side); }
  }
  render(restoreSaved ? Math.max(0, Number(saved.scroll) || 0) : 0, restoreSaved ? undefined : semantic);
  const stopWatching = watchReadingLayout(articles, () => {
    if (restoring || layoutSignature(articles[0]) === signature) return;
    const source = original();
    const anchor = progress.get(source.entryId, language, source.id)?.anchor
      || captureSourceAnchor(articles[options.getSide()], source, language, 100, options.getView() === 'reading');
    buildFrames();
    const target = locateFrame(frames, anchor);
    if (target) { current = target.frame; options.setView(options.getView(), target.side); }
    render(0, anchor);
  });
  window.addEventListener('pagehide', event => { if (!event.persisted) stopWatching(); });
  Object.assign(window, { __readingSamples: { inspect: () => ({ section, language, current, original: original().id,
    layoutSignature: signature, restoring, generation, bookmark: progress.last(),
    frames: frames.map(frame => ({ part: frame.part, parts: frame.parts, pieces: frame.pieces.map(piece => piece ? {
      original: piece.original.id, part: piece.part, parts: piece.parts, blocks: piece.blocks,
    } : null) })),
  }) } });
}
