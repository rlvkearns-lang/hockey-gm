import { expect, it, vi } from 'vitest';
import { keepCardTaps } from './profile-taps';

it('uses the original touch when a browser snaps to a nearby profile, leaving names and keyboard clicks alone', () => {
  const root = document.createElement('div');
  root.innerHTML = '<div class="row"><a>Player</a><span>RW/LW</span></div>';
  const link = root.querySelector('a')!;
  const label = root.querySelector('span')!;
  const row = root.querySelector('.row')!;
  const clicks: EventTarget[] = [];
  root.addEventListener('click', (e) => clicks.push(e.target!));
  keepCardTaps(root, '.row', 'a');
  const down = () => link.dispatchEvent(Object.assign(new Event('pointerdown', { bubbles: true }), { isPrimary: true, pointerType: 'touch', clientX: 32, clientY: 47 }));
  const tap = () => link.dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true, cancelable: true }));
  const original = Object.getOwnPropertyDescriptor(document, 'elementFromPoint');
  const hit = vi.fn().mockReturnValue(label);
  Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: hit });
  try {
    down();
    expect(hit).toHaveBeenCalledWith(32, 47);
    expect(tap()).toBe(false);
    expect(clicks).toEqual([row]);
    down();
    link.dispatchEvent(new Event('pointercancel', { bubbles: true }));
    expect(tap()).toBe(true);
    down();
    link.click();
    hit.mockReturnValue(link);
    down();
    expect(tap()).toBe(true);
    expect(clicks).toEqual([row, link, link, link]);
  } finally {
    if (original) Object.defineProperty(document, 'elementFromPoint', original);
    else Reflect.deleteProperty(document, 'elementFromPoint');
  }
});
