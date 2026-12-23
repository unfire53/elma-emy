import { t } from './site-i18n';

export function mountDeskMusic() {
  const host = document.querySelector<HTMLElement>('[data-desk-music]');
  if (!host) return;
  function sanitize(data: unknown): string[] {
    if (!Array.isArray(data)) return [];
    return [...new Set(data.flatMap(value => {
      if (typeof value !== 'string') return [];
      try {
        const url = new URL(value, location.href);
        return url.origin === location.origin || (url.protocol === 'https:' && !url.username && !url.password)
          ? [url.href] : [];
      } catch { return []; }
    }))];
  }
  let common: string[] | undefined;
  let groups: Record<string, string[]> = {};
  try {
    const data: unknown = JSON.parse(host.dataset.deskMusic || '[]');
    if (Array.isArray(data)) common = sanitize(data);
    else if (data && typeof data === 'object') {
      const record = data as Record<string, unknown>;
      const letters = sanitize(record.letters), elma = sanitize(record.elma);
      groups = { letters, elma, photos: [...new Set([...letters, ...elma])] };
    }
  } catch { return; }
  if (!(common?.length || Object.values(groups).some(list => list.length))) return;
  const section = () => document.body.dataset.siteSection ?? 'photos';
  const pool = () => common ?? groups[section()] ?? [];

  const audio = host.querySelector('audio')!;
  // Only the Worker-backed player opts into CORS; legacy/local URLs still work.
  if (host.dataset.deskMusicCors === 'anonymous') audio.crossOrigin = 'anonymous';
  const play = host.querySelector<HTMLButtonElement>('[data-desk-play]')!;
  const note = host.querySelector<HTMLElement>('[data-desk-music-note]')!;
  // Keep the existing background playback level.
  audio.volume = .4;

  let queue: string[] = [], queueKey = '', last = '', intent = false, generation = 0, pending = 0;
  function take() {
    const sources = pool();
    if (!sources.length) return;
    const selected = common ? 'common' : section();
    if (queueKey !== selected || !queue.length) {
      queueKey = selected;
      queue = [...sources];
      for (let i = queue.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [queue[i], queue[j]] = [queue[j], queue[i]];
      }
      if (queue.length > 1 && queue[0] === last) [queue[0], queue[1]] = [queue[1], queue[0]];
    }
    last = queue.shift()!;
    return last;
  }
  function sync() {
    const current = audio.hasAttribute('src') && !audio.ended;
    play.disabled = !intent && !current && !pool().length;
    play.title = play.disabled ? t('本页还没有可播放的音乐') : '';
    play.setAttribute('aria-pressed', String(intent));
    play.lastElementChild!.textContent = intent ? 'Ⅱ' : '♪';
  }
  function failed() {
    if (!intent) return;
    ++generation;
    clearTimeout(pending);
    pending = 0;
    intent = false;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    sync();
    note.textContent = t('暂时无法播放');
  }
  function start(next = false) {
    const ticket = ++generation;
    clearTimeout(pending);
    pending = 0;
    note.textContent = '';
    const current = audio.hasAttribute('src') ? audio.src : '';
    if (next || !current) {
      const chosen = take();
      if (!chosen) { intent = false; sync(); return; }
      audio.src = chosen;
    }
    intent = true;
    sync();
    pending = window.setTimeout(() => {
      if (ticket === generation) failed();
    }, 10000);
    void audio.play().then(() => {
      if (ticket === generation) { clearTimeout(pending); pending = 0; }
    }).catch(() => { if (ticket === generation) failed(); });
  }
  play.addEventListener('click', () => {
    if (!intent) { start(audio.ended); return; }
    ++generation;
    clearTimeout(pending);
    pending = 0;
    intent = false;
    audio.pause();
    sync();
  });
  audio.addEventListener('ended', () => { if (intent) start(true); });
  audio.addEventListener('error', () => { if (audio.hasAttribute('src')) failed(); });
  audio.addEventListener('play', () => { if (!intent) { intent = true; sync(); } });
  audio.addEventListener('pause', () => {
    if (intent && !audio.ended && !pending) { intent = false; sync(); }
  });
  new MutationObserver(sync).observe(document.body,{attributeFilter:['data-site-section']});
  host.hidden = false;
  sync();
}

