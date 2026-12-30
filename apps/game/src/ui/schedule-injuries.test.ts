import { expect, it } from 'vitest';
import type { ClubScheduleView, GameLine } from '../protocol';
import type { App } from './app';
import { schedulePage } from './schedule';

const game: GameLine = { id: 'g/1', home: 'TOR', away: 'OTT', date: '2026-10-11', score: { home: 2, away: 1 }, decidedIn: 'regulation' };
const games = [game, { ...game, id: 'g/2', date: '2026-10-17' }];
const injuries = [
  { game: 'g/1', id: 'a', name: 'Alex Reed', missed: 2, out: false, departed: true as const },
  { game: 'g/2', id: 'b', name: 'Pat Bell', missed: 1, out: true },
  { game: 'g/2', id: 'c', name: 'Sam Dunn', missed: 0, out: false },
];

async function render(view: ClubScheduleView, args = ['club']) {
  const root = document.createElement('main');
  const app = { summary: { date: '2026-10-21', userClub: 'TOR' }, client: { get: async () => view } } as unknown as App;
  await schedulePage(app, root, args);
  return root;
}

const base = { club: 'TOR', games, keyDates: [] };

it('opens the injury notice at the actual games, newest first, keeping each player and the games missed for our team', async () => {
  const root = await render({ ...base, injuries }, ['club', 'injuries']);
  const details = root.querySelector('details')!;
  expect(details.open).toBe(true);
  expect(details.querySelector('summary')!.textContent).toBe('Injuries · 3');
  const rows = [...details.querySelectorAll('li')];
  expect(rows.map(row => row.querySelector('a')!.getAttribute('href'))).toEqual(['#/game/g%2F2', '#/game/g%2F2', '#/game/g%2F1']);
  expect(rows.map(row => row.querySelector('a')!.textContent)).toEqual(['Oct 17', 'Oct 17', 'Oct 11']);
  expect(rows.map(row => row.querySelector('span')!.textContent)).toEqual([
    'Pat Bell · 1 game missed for TOR · Still out',
    'Sam Dunn · 0 games missed for TOR',
    'Alex Reed · 2 games missed for TOR',
  ]);
});

it('keeps Whole season collapsed by default, with no empty list on old saves or details on the month grid', async () => {
  const view = { ...base, injuries };
  expect((await render(view)).querySelector('details')!.open).toBe(false);
  expect((await render(base)).querySelector('details')).toBeNull();
  expect((await render({ ...base, injuries: [] }, ['club', 'injuries'])).querySelector('details')).toBeNull();
  expect((await render(view, ['2026-10'])).querySelector('details')).toBeNull();
});
