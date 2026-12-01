// Visual enhancements for the independent UI study.
const menu = document.querySelector<HTMLDialogElement>('.site-menu')!;
const directory = document.querySelector<HTMLElement>('.site-directory')!;
const filters = document.createElement('div'); filters.className = 'study-index-filters';
filters.setAttribute('role', 'group');
directory.before(filters);
function updateIndex() {
  const language = document.documentElement.lang;
  document.querySelector('.study-menu-kicker')!.textContent = language === 'ja' ? '手紙と日記' : language === 'en' ? 'Letters and memories' : '书信与日记';
  document.querySelector('#site-menu-title')!.textContent = language === 'ja' ? '目次' : language === 'en' ? 'Contents' : '目录';
  const links = [...directory.querySelectorAll<HTMLAnchorElement>('a')];
  filters.replaceChildren();
  filters.hidden = document.body.dataset.siteSection !== 'elma';
  filters.setAttribute('aria-label', language === 'en' ? 'Entry type' : language === 'ja' ? '作品の種類' : '篇目类型');
  for (const link of links) {
    const memory = /^(回忆|回想|Memory)/.test(link.textContent?.trim() || '');
    link.dataset.studyGroup = memory ? 'memory' : 'diary'; link.hidden = false;
  }
  const labels = language === 'en' ? ['All', 'Memories', 'Diary'] : language === 'ja' ? ['すべて', '回想', '日記'] : ['全部', '回忆', '日记'];
  for (const [index, group] of ['all', 'memory', 'diary'].entries()) {
    const button = document.createElement('button'); button.type = 'button'; button.textContent = labels[index];
    button.setAttribute('aria-pressed', String(index === 0));
    button.addEventListener('click', () => {
      filters.querySelectorAll('button').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
      links.forEach(link => { link.hidden = group !== 'all' && link.dataset.studyGroup !== group; });
    });
    filters.append(button);
  }
}
menu.addEventListener('toggle', () => {
  if (!menu.open) return;
  updateIndex();
  requestAnimationFrame(() => directory.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' }));
});
for (const [selector, symbol] of [['[data-prev]', '←'], ['[data-next]', '→']]) document.querySelector(selector)!.textContent = symbol;
export {};
