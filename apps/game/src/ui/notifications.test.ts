import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { notifications } from './notifications';

const offers = [{ id: 3, team: 'TOR' }, { id: 4, team: 'OTT' }];
const scout = { who: 'a/b', name: 'Sam', about: 'Pat' };
const alerts = { offers, talks: [scout] };
let notices: ReturnType<typeof notifications>;

beforeEach(() => {
  vi.useFakeTimers();
  notices = notifications();
  document.body.append(notices.el);
  notices.show(alerts, 2);
});
afterEach(() => {
  notices.clear();
  document.body.replaceChildren();
  vi.useRealTimers();
});

const links = () => [...notices.el.querySelectorAll('a')].map(a => a.getAttribute('href'));

it('keeps both destinations, then updates the remaining route without re-showing resolved groups', () => {
  expect(links()).toEqual(['#/trades/offers/compare', '#/talk/a%2Fb']);
  notices.sync(0, 1);
  expect(links()).toEqual(['#/trades/offers']);
  expect(notices.el.textContent).not.toContain('TOR');
  notices.sync(1, 0);
  expect(links()).toEqual([]);
  expect(vi.getTimerCount()).toBe(0);
});

it('dismisses the clicked group after routing and leaves other notifications available', async () => {
  notices.show({ offers, talks: [scout, { ...scout, name: 'Lee', who: 's2' }] }, 2);
  expect(links()).toEqual(['#/trades/offers/compare', '#/talk']);
  notices.el.addEventListener('click', e => e.preventDefault());
  notices.el.querySelector('a')!.click();
  await Promise.resolve();
  expect(links()).toEqual(['#/talk']);
  notices.sync(2, 0);
  expect(links()).toEqual(['#/talk']);
});

it('pauses on keyboard focus, moves to the next row and returns focus after Escape', () => {
  const origin = document.createElement('button');
  document.body.prepend(origin);
  origin.focus();
  const dismiss = notices.el.querySelector('button')!;
  dismiss.focus();
  vi.advanceTimersByTime(15000);
  dismiss.click();
  expect(links()).toEqual(['#/talk/a%2Fb']);
  expect(document.activeElement).toBe(notices.el.querySelector('a'));
  document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect(document.activeElement).toBe(origin);
  expect(links()).toEqual([]);
});

it('pauses under the pointer and cancels the old timeout on replacement', () => {
  notices.el.dispatchEvent(new MouseEvent('mouseenter'));
  vi.advanceTimersByTime(15000);
  expect(links()).toHaveLength(2);
  notices.el.dispatchEvent(new MouseEvent('mouseleave'));
  vi.advanceTimersByTime(11000);
  notices.show({ offers: [], talks: [scout] }, 0);
  vi.advanceTimersByTime(2000);
  expect(links()).toHaveLength(1);
  vi.advanceTimersByTime(10000);
  expect(links()).toEqual([]);
});
