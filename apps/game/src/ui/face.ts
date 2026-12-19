import { h } from './dom';
import { logoMark } from './logos';

function photosEnabled(): boolean {
  try { return JSON.parse(localStorage.getItem('hockey-gm.appearance') ?? '{}').photos !== false; }
  catch { return true; }
}

/** Keep the logo visible while offline, and for generated players without an NHL id. */
export function face(id: string, team?: string | null): HTMLElement {
  const mark = team ? logoMark(team) : null;
  const frame = h('span', { class: 'player-face', 'aria-hidden': 'true' }, mark);
  if (/^\d{7}$/.test(id) && photosEnabled()) {
    const img = h('img', { alt: '', loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer', draggable: 'false' });
    img.onload = () => { mark?.remove(); img.classList.add('ready'); };
    img.onerror = () => img.remove();
    frame.append(img);
    img.src = 'https://assets.nhle.com/mugs/nhl/latest/' + id + '.png';
  }
  return frame;
}
