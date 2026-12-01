type View = 'overview' | 'reading';
interface Position { block: string; fraction: number }
interface SavedReading {
  page: number;
  view: View;
  size: number;
  positions: Record<string, Position>;
}

const app = document.querySelector<HTMLElement>('.reader-app');
if (app) initializeReader(app);

function initializeReader(root: HTMLElement) {
  const rail = root.querySelector<HTMLElement>('.page-rail')!;
  const papers = Array.from(root.querySelectorAll<HTMLElement>('[data-page]'));
  const slots = Array.from(root.querySelectorAll<HTMLElement>('.paper-slot'));
  const spreads = Array.from(root.querySelectorAll<HTMLElement>('.folio-spread'));
  const previous = root.querySelector<HTMLButtonElement>('[data-previous]')!;
  const next = root.querySelector<HTMLButtonElement>('[data-next]')!;
  const toggle = root.querySelector<HTMLButtonElement>('[data-toggle-view]')!;
  const counter = root.querySelector<HTMLOutputElement>('[data-page-counter]')!;
  const hint = root.querySelector<HTMLElement>('[data-view-hint]')!;
  const fontLabel = root.querySelector<HTMLOutputElement>('[data-font-label]')!;
  const progress = root.querySelector<HTMLElement>('[data-progress]')!;
  const directory = document.querySelector<HTMLDialogElement>('.directory-dialog')!;
  const scan = document.querySelector<HTMLDialogElement>('.scan-dialog')!;
  const isDiary = root.dataset.section === 'elma';
  const media = window.matchMedia('(max-width: 760px), (pointer: coarse) and (hover: none) and (max-width: 1100px)');
  const storageKey = `elma-emy:prototype:${root.dataset.section}:v1`;
  const sizeKey = 'elma-emy:prototype:font:v1';
  let saved = readStorage<SavedReading>(storageKey);
  let size = clamp(Number(readStorage<number>(sizeKey)) || 1, .85, 1.5);
  let page = 0;
  let view: View = 'overview';
  let positions: Record<string, Position> = saved?.positions || {};
  let fitting = false;
  let railTimer: ReturnType<typeof setTimeout> | undefined;
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  let resizeTimer: ReturnType<typeof setTimeout> | undefined;
  let turnTimer: ReturnType<typeof setTimeout> | undefined;
  let opener: HTMLElement | null = null;
  let scanScroll = 0;
  let selectionFrame = 0;

  function mobile() { return media.matches; }
  function syncSystemZoom() {
    root.dataset.pageZoomed = String(mobile() && (window.visualViewport?.scale || 1) > 1.02);
  }
  function overview() { return !mobile() && view === 'overview'; }
  function groupSize() { return overview() && isDiary ? 2 : 1; }
  function id(index = page) { return papers[index].dataset.page!; }
  function visibleIndexes() { return overview() && isDiary ? [Math.floor(page / 2) * 2, Math.floor(page / 2) * 2 + 1] : [page]; }

  function capture(index = page): Position {
    const blocks = Array.from(papers[index].querySelectorAll<HTMLElement>('[data-block]'));
    const top = mobile() ? 90 : 104;
    const block = blocks.find(item => item.getBoundingClientRect().bottom > top) || blocks.at(-1)!;
    const rect = block.getBoundingClientRect();
    return { block: block.id, fraction: clamp((top - rect.top) / Math.max(rect.height, 1), 0, 1) };
  }

  function remember() {
    if (!overview()) positions[id()] = capture();
  }

  function persist() {
    const state: SavedReading = { page, view, size, positions };
    writeStorage(storageKey, state);
    writeStorage(sizeKey, size);
  }

  function restore(position?: Position) {
    if (!position) {
      window.scrollTo({ top: 0, behavior: 'instant' });
      return;
    }
    const block = document.getElementById(position.block);
    if (!block || !papers[page].contains(block)) return;
    const rect = block.getBoundingClientRect();
    window.scrollTo({ top: Math.max(0, window.scrollY + rect.top - (mobile() ? 90 : 104) + rect.height * position.fraction), behavior: 'instant' });
  }

  function targetOffset() {
    const target: HTMLElement = overview() ? spreads[Math.floor(page / (isDiary ? 2 : 1))] : slots[page];
    return target.getBoundingClientRect().left - rail.getBoundingClientRect().left + rail.scrollLeft;
  }

  function fit() {
    fitting = true;
    root.dataset.view = overview() ? 'overview' : 'reading';
    root.style.setProperty('--reader-size', String(size));
    for (const spread of spreads) spread.style.removeProperty('--spread-height');
    for (const slot of slots) {
      slot.style.removeProperty('--slot-width');
      slot.style.removeProperty('--slot-height');
    }
    if (overview()) {
      for (const spread of spreads) {
        const pages = Array.from(spread.querySelectorAll<HTMLElement>('.paper'));
        spread.style.setProperty('--spread-height', `${Math.max(...pages.map(item => item.offsetHeight))}px`);
      }
      const indexes = visibleIndexes();
      const height = Math.max(...indexes.map(index => papers[index].offsetHeight));
      const width = parseFloat(getComputedStyle(root).getPropertyValue('--paper-base'));
      const availableHeight = Math.max(260, window.innerHeight - 235);
      const scale = Math.min(1, (rail.clientWidth - 110) / (width * groupSize()), availableHeight / height);
      root.style.setProperty('--paper-scale', String(Math.max(.1, scale)));
      for (const slot of slots) {
        const paper = slot.querySelector<HTMLElement>('.paper')!;
        slot.style.setProperty('--slot-width', `${width * scale}px`);
        slot.style.setProperty('--slot-height', `${paper.offsetHeight * scale + 39}px`);
      }
      rail.style.height = `${height * scale + 39}px`;
    } else {
      root.style.setProperty('--paper-scale', '1');
      rail.style.height = `${papers[page].offsetHeight + 39}px`;
    }
    rail.scrollLeft = targetOffset();
    updateInterface();
    requestAnimationFrame(() => { fitting = false; });
  }

  function updateInterface() {
    const unit = groupSize();
    const current = Math.floor(page / unit) + 1;
    const total = Math.ceil(papers.length / unit);
    const word = overview() && isDiary ? '跨页' : '页';
    counter.textContent = `第 ${current} / ${total} ${word}`;
    previous.textContent = `上一${word}`;
    next.textContent = `下一${word}`;
    previous.disabled = current === 1;
    next.disabled = current === total;
    toggle.textContent = overview() ? '放大阅读' : '返回全貌';
    toggle.setAttribute('aria-label', overview() ? '放大当前纸页阅读' : '返回完整纸面');
    fontLabel.textContent = `${Math.round((mobile() ? 18 : 20) * size)}`;
    hint.textContent = mobile() ? (isDiary ? '上下阅读 · 左右翻页' : '上下阅读') : overview() ? (isDiary ? '点击某页空白处近看' : '点击纸面空白处近看') : '滚轮上下阅读 · Esc 返回全貌';
    document.querySelectorAll<HTMLButtonElement>('[data-go-page]').forEach(button => {
      if (Number(button.dataset.goPage) === page) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
    updateProgress();
  }

  function updateProgress() {
    const rect = papers[page].getBoundingClientRect();
    const available = window.innerHeight - 180;
    const fraction = overview() ? 0 : clamp((100 - rect.top) / Math.max(1, rect.height - available), 0, 1);
    progress.style.width = `${((page + fraction) / papers.length) * 100}%`;
  }

  function address(kind: 'push' | 'replace') {
    const url = new URL(location.href);
    url.searchParams.set('leaf', id());
    url.searchParams.set('view', mobile() ? 'reading' : view);
    url.hash = '';
    history[kind === 'push' ? 'pushState' : 'replaceState']({ reader: true, page, view }, '', url);
  }

  function show(index: number, options: { view?: View; history?: 'push' | 'replace' | false; restore?: boolean; position?: Position; animate?: boolean } = {}) {
    remember();
    page = clamp(index, 0, papers.length - 1);
    if (options.view) view = options.view;
    fit();
    if (options.history !== false) address(options.history || 'push');
    if (options.restore !== false) requestAnimationFrame(() => {
      restore(overview() ? undefined : (options.position || positions[id()]));
      updateProgress();
    });
    if (options.animate) {
      root.classList.remove('page-changed');
      void root.offsetWidth;
      root.classList.add('page-changed');
      clearTimeout(turnTimer);
      turnTimer = setTimeout(() => root.classList.remove('page-changed'), 220);
    }
    persist();
  }

  function fromAddress() {
    const params = new URLSearchParams(location.search);
    const leaf = params.get('leaf');
    const selected = papers.findIndex(paper => paper.dataset.page === leaf);
    page = selected >= 0 ? selected : 0;
    view = params.get('view') === 'reading' ? 'reading' : 'overview';
    const block = location.hash ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
    const paper = block?.closest<HTMLElement>('[data-page]');
    if (paper && papers.includes(paper)) {
      page = papers.indexOf(paper);
      view = 'reading';
    }
    fit();
    if (block && paper) requestAnimationFrame(() => restore({ block: block.id, fraction: 0 }));
  }

  previous.addEventListener('click', () => show(Math.floor(page / groupSize()) * groupSize() - groupSize(), { animate: true }));
  next.addEventListener('click', () => show(Math.floor(page / groupSize()) * groupSize() + groupSize(), { animate: true }));
  toggle.addEventListener('click', () => show(page, { view: overview() ? 'reading' : 'overview' }));

  papers.forEach((paper, index) => paper.addEventListener('click', event => {
    if (!overview() || mobile() || event.detail !== 1) return;
    const target = event.target as HTMLElement;
    if (target.closest('p, h1, [data-block], a, button, summary, input, label, output')) return;
    if (window.getSelection()?.toString()) return;
    show(index, { view: 'reading' });
  }));

  root.querySelectorAll<HTMLButtonElement>('[data-font-step]').forEach(button => button.addEventListener('click', () => {
    const position = overview() ? undefined : capture();
    size = Math.round(clamp(size + Number(button.dataset.fontStep) * .1, .85, 1.5) * 100) / 100;
    show(page, { view: 'reading', position });
  }));
  root.querySelector('[data-reset-settings]')!.addEventListener('click', () => {
    const position = overview() ? undefined : capture();
    size = 1;
    show(page, { view: 'reading', position });
  });

  const continueButton = root.querySelector<HTMLButtonElement>('[data-continue]')!;
  if (saved && Number.isInteger(saved.page) && papers[saved.page]) {
    continueButton.hidden = false;
    continueButton.addEventListener('click', () => {
      if (!saved) return;
      positions = saved.positions || {};
      show(saved.page, { view: 'reading' });
      continueButton.hidden = true;
    });
  }

  root.querySelector('[data-open-directory]')!.addEventListener('click', () => directory.showModal());
  directory.querySelector('[data-close-directory]')!.addEventListener('click', () => directory.close());
  directory.querySelectorAll<HTMLButtonElement>('[data-go-page]').forEach(button => button.addEventListener('click', () => {
    directory.close();
    show(Number(button.dataset.goPage), { animate: true });
  }));

  document.querySelectorAll<HTMLButtonElement>('[data-open-scan]').forEach(button => button.addEventListener('click', () => {
    opener = button;
    scanScroll = window.scrollY;
    const image = scan.querySelector<HTMLImageElement>('img')!;
    if (!image.getAttribute('src')) image.src = image.dataset.src!;
    scan.showModal();
  }));
  scan.querySelector('[data-close-scan]')!.addEventListener('click', () => scan.close());
  scan.querySelector('[data-scan-zoom]')!.addEventListener('click', event => {
    if (mobile()) return;
    const zoomed = scan.classList.toggle('is-zoomed');
    (event.target as HTMLButtonElement).textContent = zoomed ? '适合窗口' : '放大原图';
  });
  scan.addEventListener('close', () => {
    scan.classList.remove('is-zoomed');
    scan.querySelector('[data-scan-zoom]')!.textContent = '放大原图';
    opener?.focus({ preventScroll: true });
    window.scrollTo({ top: scanScroll, behavior: 'instant' });
  });
  for (const dialog of [scan, directory]) dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  });

  rail.addEventListener('scroll', () => {
    if (fitting) return;
    clearTimeout(railTimer);
    railTimer = setTimeout(() => {
      const index = clamp(Math.round(rail.scrollLeft / Math.max(1, rail.clientWidth)) * groupSize(), 0, papers.length - 1);
      if (index === page) return;
      remember();
      page = index;
      fit();
      address('replace');
      requestAnimationFrame(() => restore(positions[id()]));
      persist();
    }, 140);
  }, { passive: true });

  document.addEventListener('selectionchange', () => {
    cancelAnimationFrame(selectionFrame);
    selectionFrame = requestAnimationFrame(() => {
      const selection = window.getSelection();
      if (!selection || selection.isCollapsed || !selection.anchorNode) return;
      const element = selection.anchorNode.nodeType === Node.ELEMENT_NODE ? selection.anchorNode as Element : selection.anchorNode.parentElement;
      const paper = element?.closest<HTMLElement>('[data-page]');
      if (!paper) return;
      const index = papers.indexOf(paper);
      if (index < 0 || visibleIndexes().includes(index)) return;
      show(index, { view: 'reading', history: 'replace', restore: false });
      requestAnimationFrame(() => element?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }));
    });
  });

  window.addEventListener('scroll', () => {
    updateProgress();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { remember(); persist(); }, 180);
  }, { passive: true });
  window.addEventListener('resize', () => {
    syncSystemZoom();
    clearTimeout(resizeTimer);
    const position = overview() ? undefined : capture();
    resizeTimer = setTimeout(() => {
      fit();
      if (!overview()) requestAnimationFrame(() => restore(position || positions[id()]));
    }, 140);
  });
  window.addEventListener('popstate', fromAddress);
  window.addEventListener('hashchange', fromAddress);
  window.addEventListener('pagehide', () => { remember(); persist(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { remember(); persist(); } });
  document.addEventListener('keydown', event => {
    if (scan.open || directory.open) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
      if (overview()) show(page, { view: 'reading', history: 'replace', restore: false });
      return;
    }
    if (event.key === 'Escape' && !mobile() && !overview()) {
      event.preventDefault();
      show(page, { view: 'overview' });
    }
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || window.getSelection()?.toString()) return;
    if ((event.target as HTMLElement).closest('input, textarea, select, summary, [contenteditable]')) return;
    if (event.key === 'ArrowRight' && !next.disabled) { event.preventDefault(); next.click(); }
    if (event.key === 'ArrowLeft' && !previous.disabled) { event.preventDefault(); previous.click(); }
  });

  document.documentElement.dataset.readerReady = 'true';
  window.visualViewport?.addEventListener('resize', syncSystemZoom);
  syncSystemZoom();
  fromAddress();
  document.fonts.ready.then(() => fit());
  // Keep every page in the DOM and native scroll layout, including pages off screen.
  // The original image viewer is independent of these live, selectable text nodes.
}

function clamp(value: number, min: number, max: number) { return Math.max(min, Math.min(max, value)); }
function readStorage<T>(key: string): T | null {
  try { return JSON.parse(localStorage.getItem(key) || 'null') as T | null; } catch { return null; }
}
function writeStorage(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Reading works without persistent storage. */ }
}
