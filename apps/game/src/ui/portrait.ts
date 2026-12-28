import { h } from './dom';
import { logoMark } from './logos';
import { showPhotos } from './settings';

// Keep the crest until the real photo loads. A generated player has no NHL identity.
export function playerThumbnail(team: string, nhlId: number | null | undefined, className: string): HTMLElement {
  const frame = h('span', { class: className, 'aria-hidden': 'true' }, logoMark(team, 'm'));
  if (nhlId && nhlId > 0 && showPhotos()) {
    const image = h('img', { loading: 'lazy', alt: '', referrerpolicy: 'no-referrer', draggable: 'false' });
    image.onload = () => frame.replaceChildren(image);
    image.onerror = () => image.remove();
    image.src = 'https://assets.nhle.com/mugs/nhl/latest/' + nhlId + '.png';
    frame.append(image);
  }
  return frame;
}
