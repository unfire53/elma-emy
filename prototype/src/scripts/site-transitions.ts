export type ForegroundTransition = Readonly<{ opacity: number; offset: number; active: boolean; kind: 'route' | 'page' | 'text' }>;
type Kind = ForegroundTransition['kind'];

/** One interruptible timeline for both navigation and desktop page changes. */
export class ForegroundTransitions {
  private generation = 0;
  private value: ForegroundTransition = { opacity: 1, offset: 0, active: false, kind: 'route' };
  private listeners = new Set<(state: ForegroundTransition) => void>();
  snapshot = () => this.value;
  subscribe(listener: (state: ForegroundTransition) => void) {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }
  private publish(value: ForegroundTransition) {
    this.value = value;
    document.body.toggleAttribute('data-site-transitioning', value.active);
    document.body.dataset.siteTransitionKind = value.kind;
    document.documentElement.style.setProperty('--site-text-opacity', String(value.kind === 'text' ? value.opacity : 1));
    document.documentElement.style.setProperty('--site-transition-opacity', String(value.kind === 'text' ? 1 : value.opacity));
    document.documentElement.style.setProperty('--site-text-offset', `${value.kind === 'text' ? value.offset : 0}px`);
    document.documentElement.style.setProperty('--site-transition-offset', `${value.kind === 'text' ? 0 : value.offset}px`);
    for (const listener of this.listeners) listener(value);
  }
  private reduced() { return document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches; }
  private async tween(ticket: number, target: number, duration: number, direction: number, incoming: boolean, kind: Kind) {
    const start = this.value.opacity, fromOffset = this.value.offset, began = performance.now();
    const distance = kind === 'text' ? 24 : kind === 'page' ? 12 : 8;
    return new Promise<boolean>(resolve => {
      const tick = () => {
        if (ticket !== this.generation) { resolve(false); return; }
        const progress = this.reduced() ? 1 : Math.min(1, (performance.now() - began) / duration);
        const eased = progress * progress * (3 - 2 * progress);
        this.publish({ opacity: start + (target - start) * eased,
          offset: incoming ? direction * distance * (1 - eased) : fromOffset + (-direction * distance - fromOffset) * eased,
          active: true, kind });
        if (progress === 1) resolve(true); else requestAnimationFrame(tick);
      };
      tick();
    });
  }
  /** Superseded runs resolve false. change must guard its own asynchronous writes. */
  async run(kind: Kind, change: () => void | Promise<void>, direction = 1): Promise<boolean> {
    const ticket = ++this.generation;
    const current = () => ticket === this.generation;
    const reduced = this.reduced();
    try {
      if (!reduced && !await this.tween(ticket, 0, kind === 'text' ? 180 : kind === 'page' ? 110 : 140, direction, false, kind)) return false;
      if (!current()) return false;
      this.publish({ opacity: reduced ? 1 : 0, offset: 0, active: !reduced, kind });
      await change();
      if (!current()) return false;
      if (!reduced) {
        // DOM paint records and native HTML textures need a painted frame after swapping text.
        await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        if (!current()) return false;
        if (!await this.tween(ticket, 1, kind === 'text' ? 200 : kind === 'page' ? 190 : 230, direction, true, kind)) return false;
      }
      return true;
    } finally {
      if (current()) this.publish({ opacity: 1, offset: 0, active: false, kind });
    }
  }
  cancel() {
    ++this.generation;
    this.publish({ ...this.value, opacity: 1, offset: 0, active: false });
  }
}
export const siteTransitions = new ForegroundTransitions();


// Do not restore an in-flight half-faded frame from the back/forward cache.
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => siteTransitions.cancel());
  window.addEventListener('pageshow', event => { if (event.persisted) siteTransitions.cancel(); });
}
