import { h } from './dom';
import { logoMark } from './logos';
import { showPhotos } from './settings';

declare const __NHL_FACES__: boolean;
const beside = typeof __NHL_FACES__ !== 'undefined' && __NHL_FACES__;

/** The faces in one file beside the page (`faces.json`, NHL id to the picture), asked for once, with the first face shown. One that did not come is asked for again the next time. */
let faces: Promise<Record<string, string>> | null = null;
/** Gives `image` the man's face: from the file beside the page when the build has one and he is in it, else the league's own address. */
export function putHeadshot(image: HTMLImageElement, nhlId: number): void {
  const away = `https://assets.nhle.com/mugs/nhl/latest/${nhlId}.png`;
  if (!beside) { image.src = away; return; }
  faces ??= fetch('faces.json').then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<Record<string, string>>; });
  faces.then((f) => { const p = f[nhlId]; image.src = typeof p === 'string' ? `data:image/webp;base64,${p}` : away; }, () => { faces = null; image.src = away; });
}

// Keep the crest until the real photo loads. A generated player has no NHL identity.
export function playerThumbnail(team: string, nhlId: number | null | undefined, className: string): HTMLElement {
  const frame = h('span', { class: className, 'aria-hidden': 'true' }, logoMark(team, 'm'));
  if (nhlId && nhlId > 0 && showPhotos()) {
    const image = h('img', { loading: 'lazy', alt: '', referrerpolicy: 'no-referrer', draggable: 'false' });
    image.onload = () => frame.replaceChildren(image);
    image.onerror = () => image.remove();
    putHeadshot(image, nhlId);
    frame.append(image);
  }
  return frame;
}
