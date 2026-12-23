export function deskMusicWorkerTracks(raw: unknown): {letters: string[]; elma: string[]} | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== 'https:' || url.username || url.password ||
        url.pathname !== '/' || url.search || url.hash) return null;
    const album = (name: 'letters' | 'elma') => Array.from({length:14},
      (_, i) => url.origin + '/__desk_music/' + name + '/' + String(i + 1).padStart(2, '0') + '.mp3');
    return {letters:album('letters'), elma:album('elma')};
  } catch { return null; }
}
