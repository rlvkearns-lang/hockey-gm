/** A box score's # column: a retired man (number 0) shows an empty cell. */
import { describe, expect, it } from 'vitest';
import type { BoxView } from '../protocol';
import { boxScorePage } from './box-score';
import type { App } from './app';

const skater = (id: string, number: number) => ({ id, name: `Man ${id}`, number, position: 'C', g: 0, a: 0, p: 0, plusMinus: 0, pim: 0, s: 0, hits: 0, blocks: 0, fow: 0, fol: 0, toi: 600, ppToi: 0, shToi: 0 });
const goalie = (id: string, number: number) => ({ id, name: `Goalie ${id}`, number, shotsAgainst: 20, saves: 18, goalsAgainst: 2, savePct: 0.9, toi: 3600, decision: 'W' as const });

describe('box score # column', () => {
  it('shows the number, and nothing for a retired man', async () => {
    const view = {
      id: 'g1', date: '2027-10-10', label: null, home: 'TOR', away: 'VAN', score: { home: 2, away: 1 }, decidedIn: 'regulation', trimmed: false,
      periods: ['1st'], byPeriod: { home: [2], away: [1] }, scoring: [], penalties: [], shootout: [], team: [],
      skaters: { home: [skater('a', 17), skater('b', 0)], away: [] }, goalies: { home: [goalie('c', 0)], away: [goalie('d', 31)] },
      stars: [], decisions: [], shots: null,
    } as unknown as BoxView;
    const root = document.createElement('div');
    await boxScorePage({ client: { get: async () => view } } as unknown as App, root, ['g1']);
    const all = [...root.querySelectorAll("table")].flatMap((t) => [...t.querySelectorAll("tbody tr")].map((r) => r.children[0]?.textContent ?? ""));
    expect(all).toContain('17');
    expect(all).toContain('31');
    expect(all).not.toContain('0');
    expect(all.filter((x) => x === '').length).toBeGreaterThanOrEqual(2);
  });
  it('the Three stars list is a three-stars list (not the star-rating class) with a team link, a player link and a line a man', async () => {
    const view = {
      id: 'g1', date: '2027-10-10', label: null, home: 'TOR', away: 'VAN', score: { home: 2, away: 1 }, decidedIn: 'regulation', trimmed: false,
      periods: ['1st'], byPeriod: { home: [2], away: [1] }, scoring: [], penalties: [], shootout: [], team: [],
      skaters: { home: [], away: [] }, goalies: { home: [], away: [] }, decisions: [], shots: null,
      stars: [1, 2, 3].map((i) => ({ id: `p${i}`, name: `Star ${i}`, club: i === 2 ? 'VAN' : 'TOR', line: `${i} G, 1 A` })),
    } as unknown as BoxView;
    const root = document.createElement('div');
    await boxScorePage({ client: { get: async () => view } } as unknown as App, root, ['g1']);
    const ol = [...root.querySelectorAll('ol')].find((o) => o.textContent?.includes('Star 1'))!;
    expect(ol.classList.contains('three-stars')).toBe(true);
    expect(ol.classList.contains('stars')).toBe(false);
    expect(root.querySelector('.stars')).toBeNull();
    const items = [...ol.querySelectorAll('li')];
    expect(items).toHaveLength(3);
    for (const li of items) {
      expect(li.querySelector('a[href^="#/club"], a.clink, a')).not.toBeNull();
      expect(li.querySelector('a[href^="#/player/"]')).not.toBeNull();
      expect(li.textContent).toMatch(/\d G, 1 A/);
    }
  });
});

describe('box score back link', () => {
  it('goes Home', async () => {
    const view = {
      id: 'g1', date: '2027-10-10', label: null, home: 'TOR', away: 'VAN', score: { home: 2, away: 1 }, decidedIn: 'regulation', trimmed: false,
      periods: ['1st'], byPeriod: { home: [2], away: [1] }, scoring: [], penalties: [], shootout: [], team: [],
      skaters: { home: [], away: [] }, goalies: { home: [], away: [] }, decisions: [], shots: null, stars: [],
    } as unknown as BoxView;
    const root = document.createElement('div');
    await boxScorePage({ client: { get: async () => view } } as unknown as App, root, ['g1']);
    const a = root.querySelector('.back a')!;
    expect(a.getAttribute('href')).toBe('#/home');
    expect(a.textContent).toBe('‹ Home');
  });
});

it('compares away and home counts while preserving fractions and empty totals', async () => {
  const view = {
    id: 'g1', date: '2027-10-10', label: null, home: 'TOR', away: 'VAN', score: { home: 2, away: 1 }, decidedIn: 'regulation', trimmed: false,
    periods: ['1st'], byPeriod: { home: [2], away: [1] }, scoring: [], penalties: [], shootout: [],
    team: [{ label: 'Shots', away: '10', home: '30' }, { label: 'PP', away: '1/3', home: '0/2' }, { label: 'Hits', away: '0', home: '0' }],
    skaters: { home: [], away: [] }, goalies: { home: [], away: [] }, decisions: [], shots: null, stars: [],
  } as unknown as BoxView;
  const root = document.createElement('div');
  await boxScorePage({ client: { get: async () => view } } as unknown as App, root, ['g1']);
  expect(root.querySelectorAll('.bh-share')).toHaveLength(1);
  expect(root.querySelector<HTMLElement>('.bh-share span')!.style.width).toBe('25%');
  expect(root.querySelector('.bh-totals')!.textContent).toContain('1/3');
});
