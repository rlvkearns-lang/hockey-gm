import { h } from './dom';
import { logoMark } from './logos';
import { showPhotos } from './settings';

declare const __NHL_HEADSHOTS__: Readonly<Record<number, string>>;
const photos = typeof __NHL_HEADSHOTS__ === 'undefined' ? undefined : __NHL_HEADSHOTS__;

export function headshotSource(nhlId: number): string {
  return photos?.[nhlId] ?? `https://assets.nhle.com/mugs/nhl/latest/${nhlId}.png`;
}

// Keep the crest until the real photo loads. A generated player has no NHL identity.
export function playerThumbnail(team: string, nhlId: number | null | undefined, className: string): HTMLElement {
  const frame = h('span', { class: className, 'aria-hidden': 'true' }, logoMark(team, 'm'));
  if (nhlId && nhlId > 0 && showPhotos()) {
    const image = h('img', { loading: 'lazy', alt: '', referrerpolicy: 'no-referrer', draggable: 'false' });
    image.onload = () => frame.replaceChildren(image);
    image.onerror = () => image.remove();
    image.src = headshotSource(nhlId);
    frame.append(image);
  }
  return frame;
}
