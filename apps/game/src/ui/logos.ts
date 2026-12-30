/** Both sets are local so the standalone game can switch themes offline. */
const files = import.meta.glob('../../assets/logos/{dark,light}/*.svg', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const uris = new Map<string, string>();
for (const [path, svg] of Object.entries(files)) {
  const key = path.slice(path.lastIndexOf('/logos/') + '/logos/'.length, -'.svg'.length);
  uris.set(key, `data:image/svg+xml,${encodeURIComponent(svg)}`);
}

type Surface = 'light' | 'dark';
const surface = (): Surface => document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';

/** An expansion team may have no file. */
export function logoOf(id: string, background = surface()): string | null {
  return uris.get(`${background}/${id}`) ?? null;
}

/** Swap existing marks in place, including when the OS theme changes mid-game. */
export function refreshLogos(): void {
  for (const img of document.querySelectorAll<HTMLImageElement>('img[data-team-logo]')) {
    const src = logoOf(img.dataset.teamLogo!);
    if (src) img.src = src;
  }
}

/** A fixed background (e.g. the player banner) keeps its own set in both themes. */
export function logoMark(id: string, size: 's' | 'm' | 'l' = 's', background?: Surface): HTMLElement | null {
  const src = logoOf(id, background);
  if (src === null) return null;
  const img = document.createElement('img');
  if (!background) img.dataset.teamLogo = id;
  img.className = `logo logo-${size}`;
  img.alt = '';
  img.src = src;
  img.decoding = 'async';
  img.draggable = false;
  return img;
}
