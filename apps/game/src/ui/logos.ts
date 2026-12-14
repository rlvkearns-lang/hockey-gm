/** The 32 teams' logo files (the dark-screen set), inlined at build time and drawn through one helper. */
const files = import.meta.glob('../../assets/logos/dark/*.svg', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

const uris = new Map<string, string>();
for (const [path, svg] of Object.entries(files)) {
  const id = path.replace(/^.*\//, '').replace(/\.svg$/, '');
  uris.set(id, `data:image/svg+xml,${encodeURIComponent(svg)}`);
}

/** A data: URI for the team's logo, or null when it has no file (an expansion team). */
export function logoOf(id: string): string | null {
  return uris.get(id) ?? null;
}

/** The logo as an image (small 22x15, medium 36x24, large 96x64), or null when the team has none. */
export function logoMark(id: string, size: 's' | 'm' | 'l' = 's'): HTMLElement | null {
  const src = logoOf(id);
  if (src === null) return null;
  const img = document.createElement('img');
  img.className = `logo logo-${size}`;
  img.alt = '';
  img.src = src;
  img.decoding = 'async';
  img.draggable = false;
  return img;
}
