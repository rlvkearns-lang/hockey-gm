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

const injury = { id: 'one', name: 'Pat Smith', game: 'g/1', out: true };
const cleared = { id: 'two', name: 'Alex Lee', game: 'g/2', out: false };

it('leads with one injury and its game, keeping offers and talks reachable after Escape', () => {
  notices.show({ ...alerts, injuries: [injury] }, 2);
  expect(links()).toEqual(['#/game/g%2F1', '#/trades/offers/compare', '#/talk/a%2Fb']);
  const link = notices.el.querySelector('a')!;
  expect(link.textContent).toContain(injury.name);
  expect(link.textContent).toContain('Still out');
  link.focus();
  link.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect(links()).toEqual(['#/trades/offers/compare', '#/talk/a%2Fb']);
  expect(document.activeElement).toBe(notices.el.querySelector('a'));
});

it('keeps a cleared injury tied to its game, independently of unread and offer counts', () => {
  notices.show({ offers: [], talks: [], injuries: [cleared] }, 0);
  notices.sync(0, 0);
  expect(links()).toEqual(['#/game/g%2F2']);
  expect(notices.el.textContent).toContain('Cleared');
  vi.advanceTimersByTime(12000);
  expect(links()).toEqual([]);
});

it('groups the advance by status, pointing to the roster only while players are out', () => {
  notices.show({ offers: [], talks: [], injuries: [cleared, injury] }, 0);
  expect(links()).toEqual(['#/roster']);
  expect(notices.el.textContent).toContain('2 injuries');
  expect(notices.el.textContent).toContain('1 still out · 1 cleared');
  notices.show({ offers: [], talks: [], injuries: [cleared, { ...injury, out: false }] }, 0);
  expect(links()).toEqual(['#/schedule/club/injuries']);
  expect(notices.el.textContent).toContain('2 cleared');
  expect(notices.el.textContent).not.toContain('still out');
  notices.show({ offers: [], talks: [], injuries: [] }, 0);
  expect(links()).toEqual([]);
});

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

it('keeps focused alerts when modified or non-primary clicks bypass in-game navigation', async () => {
  notices.el.addEventListener('click', e => e.preventDefault());
  for (const link of notices.el.querySelectorAll('a')) {
    link.focus();
    for (const keys of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }, { button: 2 }]) {
      link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...keys }));
      await Promise.resolve();
      expect(links()).toEqual(['#/trades/offers/compare', '#/talk/a%2Fb']);
      expect(document.activeElement).toBe(link);
    }
  }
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

const lee = { who: 's2', name: 'Lee', about: 'Alex' };

it('removes only the read thread, keeping focus and the trade notice when other mail remains unread', () => {
  notices.show({ offers, talks: [lee, scout, lee] }, 2);
  const trade = notices.el.querySelector('[data-group="offers"] a')!;
  const talk = notices.el.querySelector('[data-group="talks"]')!;
  const link = talk.querySelector('a')!;
  const dismiss = talk.querySelector('button')!;
  link.focus();
  notices.readTalk('gm:TOR');
  expect(talk.querySelector('strong')!.textContent).toBe('2 talks need a reply');
  expect(link.getAttribute('href')).toBe('#/talk');
  notices.readTalk(lee.who);
  notices.readTalk(lee.who);
  notices.sync(6, 2);
  vi.advanceTimersByTime(15000);
  expect(document.activeElement).toBe(link);
  expect(links()).toEqual(['#/trades/offers/compare', '#/talk/a%2Fb']);
  expect(talk.querySelector('strong')!.textContent).toBe(scout.name);
  expect(talk.querySelector('span span')!.textContent).toBe(scout.about);
  expect(dismiss.getAttribute('aria-label')).toBe('Dismiss Sam');
  notices.readTalk(scout.who);
  expect(links()).toEqual(['#/trades/offers/compare']);
  expect(document.activeElement).toBe(trade);
});

it('updates the grouped count in place and leaves keyboard focus on the dismiss button', () => {
  notices.show({ offers: [], talks: [scout, lee, { ...lee, who: 's3', name: 'Max' }] }, 0);
  const dismiss = notices.el.querySelector('button')!;
  dismiss.focus();
  notices.readTalk(scout.who);
  expect(document.activeElement).toBe(dismiss);
  expect(dismiss.getAttribute('aria-label')).toBe('Dismiss 2 talks need a reply');
  expect(links()).toEqual(['#/talk']);
  expect(notices.el.textContent).toContain('Lee · Max');
  dismiss.click();
  notices.readTalk(lee.who);
  expect(links()).toEqual([]);
});

it('does not extend a trade timeout or revive expired, replaced or cleared alerts', () => {
  notices.show({ offers, talks: [lee, scout] }, 2);
  vi.advanceTimersByTime(10000);
  notices.readTalk(lee.who);
  notices.readTalk(scout.who);
  vi.advanceTimersByTime(2000);
  expect(links()).toEqual([]);
  notices.show({ offers: [], talks: [lee, scout] }, 0);
  vi.advanceTimersByTime(12000);
  notices.readTalk(lee.who);
  expect(links()).toEqual([]);
  notices.show({ offers: [], talks: [lee, scout] }, 0);
  notices.show(alerts, 2);
  notices.readTalk(lee.who);
  expect(links()).toEqual(['#/trades/offers/compare', '#/talk/a%2Fb']);
  notices.clear();
  notices.readTalk(scout.who);
  expect(links()).toEqual([]);
  expect(vi.getTimerCount()).toBe(0);
});

it('never infers clearance from a change of club', () => {
  const gone = { ...cleared, departed: true as const };
  notices.show({ offers: [], talks: [], injuries: [gone] }, 0);
  expect(links()).toEqual(['#/game/g%2F2']);
  expect(notices.el.textContent).not.toMatch(/cleared|still out/i);
  notices.show({ offers: [], talks: [], injuries: [gone, injury] }, 0);
  expect(notices.el.textContent).toContain('1 still out');
  expect(notices.el.textContent).not.toMatch(/cleared/i);
});
