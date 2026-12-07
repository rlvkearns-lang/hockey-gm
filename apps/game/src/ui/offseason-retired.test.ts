/** The off-season page's Retired list: last-season stats, points first, sortable. */
import { describe, expect, it } from 'vitest';
import type { OffseasonView } from '../protocol';
import { offseasonPage } from './offseason';
import type { App } from './app';

type R = OffseasonView['retired'][number];
const man = (id: string, club: string, position: string, last: R['last'], mine = false): R => ({ id, name: `Man ${id}`, club, age: 36, position, overall: 70, mine, ...(last === undefined ? {} : { last }) });
const line = (gp: number, g: number, a: number) => ({ gp, g, a, p: g + a });

async function render(retired: R[], released?: R[]): Promise<HTMLElement> {
  const view = {
    season: '2026-27', next: '2027-28', champion: { id: 'TOR', name: 'Toronto Team', colour: '#000', conference: '', division: '' }, finalist: { id: 'VAN', name: 'Vancouver Team', colour: '#000', conference: '', division: '' },
    club: { record: '1-0-0', rank: '1st Atlantic', playoffs: 'Missed' }, retired, ...(released === undefined ? {} : { released }), risers: [], fallers: [], rookies: [], resigned: [], holes: [],
  } as unknown as OffseasonView;
  const root = document.createElement('div');
  await offseasonPage({ client: { get: async () => view }, startSeason: async () => {} } as unknown as App, root);
  return root;
}
const names = (t: Element) => [...t.querySelectorAll('tbody tr:not(.group)')].map((r) => r.children[0]!.textContent);
const cells = (t: Element, i: number) => [...t.querySelectorAll('tbody tr:not(.group)')].map((r) => r.children[i]!.textContent);
const click = (t: Element, key: string) => (t.querySelector(`th[data-key="${key}"] button`) as HTMLButtonElement).click();

const LIST = [
  man('a', 'VAN', 'LW', line(70, 10, 20)), man('b', 'TOR', 'C', line(80, 30, 40)), man('c', 'MTL', 'RD', line(60, 5, 25)),
  man('d', 'BOS', 'G', line(40, 0, 0)), man('e', 'EDM', 'RW', line(82, 40, 30), true), man('f', 'CGY', 'C', line(50, 20, 10)),
];

describe('Retired table', () => {
  it('headers are Player, Team, Pos, Age, OVR, GP, G, A, P, W', async () => {
    const root = await render(LIST);
    for (const t of root.querySelectorAll('table.os-retired')) expect([...t.querySelectorAll('th[data-key]')].map((x) => x.textContent)).toEqual(['Player', 'Team', 'Pos', 'Age', 'OVR', 'GP', 'G', 'A', 'P', 'W']);
    expect(root.querySelectorAll('table.os-retired').length).toBe(2);
  });
  it('starts points first, ties by goals then name; the league table too', async () => {
    const root = await render(LIST);
    const [mine, league] = [...root.querySelectorAll('table.os-retired')];
    expect(names(mine!)).toEqual(['Man e']);
    // b 70, e is mine; a 30, c 30 (a has 10 g, c 5), f 30 (20 g): f, a, c; d 0.
    expect(names(league!)).toEqual(['Man b', 'Man f', 'Man a', 'Man c', 'Man d']);
    expect(cells(league!, 8)[0]).toBe('70');
    expect(league!.querySelector('td:nth-child(9)')!.classList.contains('strong')).toBe(true);
  });
  it('clicking Team sorts by team, Pos by position', async () => {
    const league = [...(await render(LIST)).querySelectorAll('table.os-retired')][1]!;
    click(league, 'team');
    expect(cells(league, 1)).toEqual(['BOS', 'CGY', 'MTL', 'TOR', 'VAN']);
    click(league, 'pos');
    expect(cells(league, 2)).toEqual(['C', 'C', 'G', 'LW', 'RD']);
  });
  it('a row with no recorded season shows blank stats and sorts after the rest', async () => {
    const root = await render([man('x', 'VAN', 'C', undefined), man('y', 'TOR', 'C', line(10, 0, 0)), man('z', 'MTL', 'C', undefined)]);
    const t = root.querySelector('table.os-retired')!;
    expect(names(t)[0]).toBe('Man y');
    const row = [...t.querySelectorAll('tbody tr')].find((r) => r.children[0]!.textContent === 'Man x')!;
    expect([5, 6, 7, 8].map((i) => row.children[i]!.textContent)).toEqual(['', '', '', '']);
    click(t, 'p'); click(t, 'p');
    expect(names(t)[0]).toBe('Man y');
  });
});

describe('Retired table by career', () => {
  const career = (gp: number, g: number, a: number, w?: number) => ({ gp, g, a, p: g + a, ...(w === undefined ? {} : { w }) });
  it('sorts by career points, shows career numbers, a goalie\'s wins, and no "undefined"', async () => {
    const withCareer = [
      { ...man('a', 'VAN', 'LW', line(70, 10, 20)), career: career(900, 300, 400) },
      { ...man('b', 'TOR', 'C', line(80, 30, 40)), career: career(500, 100, 150) },
      { ...man('c', 'MTL', 'G', line(40, 0, 0)), career: career(600, 0, 0, 280) },
      man('d', 'BOS', 'C', line(82, 60, 60)),
    ];
    const root = await render(withCareer);
    const t = root.querySelector('table.os-retired')!;
    expect(names(t)).toEqual(['Man a', 'Man b', 'Man d', 'Man c']);
    expect(cells(t, 5)[0]).toBe('900');
    expect(cells(t, 9)[3]).toBe('280');
    expect(root.textContent).not.toMatch(/undefined|NaN/);
  });
});

describe('Released list', () => {
  const heads = (root: Element) => [...root.querySelectorAll('h2')].map((e) => e.textContent);
  it('is drawn after Retired with the men listed, mine apart from the league', async () => {
    const root = await render([man('a', 'VAN', 'LW', line(70, 10, 20))], [man('r1', 'TOR', 'C', line(10, 1, 1)), man('r2', 'MTL', 'G', line(5, 0, 0), true)]);
    expect(heads(root).filter((t) => t === 'Released')).toEqual(['Released']);
    expect(heads(root).indexOf('Released')).toBe(heads(root).indexOf('Retired') + 1);
    const tables = [...root.querySelectorAll('table.os-released')];
    expect(tables.map((t) => names(t))).toEqual([['Man r2'], ['Man r1']]);
    expect(root.textContent).not.toMatch(/club|undefined|NaN/i);
  });
  it('is not drawn for an empty list or none', async () => {
    for (const released of [[], undefined]) {
      const root = await render([man('a', 'VAN', 'LW', line(70, 10, 20))], released);
      expect(heads(root)).not.toContain('Released');
      expect(root.querySelector('.os-released')).toBeNull();
    }
  });
});
