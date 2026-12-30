import { expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import { newLeague, type LeagueFile } from '@hockey/league';
import type { PlayerView } from '../protocol';
import { playerView } from '../views-club';
import type { App } from './app';
import { playerPage } from './player';

const state = newLeague(leagueJson as unknown as LeagueFile, 'VAN', 7);
const skater = state.clubs.find(c => c.id === 'VAN')!.players.find(p => p.position !== 'G')!;
const film = {
  veteran: 'senior/7', name: 'A. Partner', requested: '2026-11-10',
  run: { games: 4, seconds: 703, for: 10, against: 7 },
};

async function notes(overrides: Partial<PlayerView>) {
  const view = { ...playerView(state, skater.id), ...overrides };
  const root = document.createElement('div');
  await playerPage({ client: { get: async () => view }, summary: null } as unknown as App, root, [skater.id, 'notes']);
  return root.querySelector<HTMLElement>('[data-panel=notes]:not([hidden])');
}

it('shows only the observed trial and links to the veteran even without an interview transcript', async () => {
  const panel = (await notes({ film }))!;
  expect(panel.querySelector('h2')!.textContent).toBe('5v5 · A. Partner');
  expect(panel.querySelector('h2 a')!.getAttribute('href')).toBe('#/talk/player%3Asenior%2F7');
  expect(panel.querySelector('a[href="#/lines"]')).toBeNull();
  expect(panel.querySelectorAll('tbody tr')).toHaveLength(1);
  expect([...panel.querySelectorAll('td')].map(td => td.textContent)).toEqual(['Trial', '4', '11:43', '10 / 7']);
  expect(await notes({})).toBeNull();
});

it('keeps Lineup available and links the rookie’s own thread only while comparison is offered', async () => {
  const review = { game: 'game/1', played: '2026-11-04', opponent: 'TOR', date: '2026-11-16',
    focus: 'against' as const, after: { games: 4, seconds: 740, for: 8, against: 12 } };
  for (const ready of [undefined, false, true]) {
    const panel = (await notes({ id: 'young/1', film: { ...film, review: { ...review, ready } } }))!;
    expect(panel.querySelector('a[href="#/lines"]')?.textContent).toBe('Lineup');
    expect(panel.querySelector('a[href="#/talk/player%3Ayoung%2F1"]')?.textContent).toBe(ready ? 'Compare in Talk' : undefined);
  }
  const done = (await notes({ film: { ...film, review: { ...review, ready: true, checked: '2026-11-27' } } }))!;
  expect(done.textContent).not.toContain('Compare in Talk');
  expect(done.querySelector('a[href="#/lines"]')).not.toBeNull();
});

it('compares actual attempts after the request without losing the earlier interview', async () => {
  const panel = (await notes({
    film: { ...film, since: { games: 2, seconds: 305, for: 0, against: 6 } },
    interview: [{ key: 'first', date: '2025-04-01', focus: 'game', subject: 'practice',
      question: 'Which drill?', reply: 'Three on two.' }],
  }))!;
  expect(panel.querySelector('.interview-reply')!.textContent).toContain('Three on two.');
  expect(panel.querySelector('th[data-key=attempts]')!.textContent).toBe('Attempts F/A');
  expect(panel.querySelectorAll('tbody tr')).toHaveLength(2);
  expect([...panel.querySelectorAll('tbody tr:last-child td')].map(td => td.textContent))
    .toEqual(['After Nov 10', '2', '5:05', '0 / 6']);
});

it('links the chosen game and counts only games since review, even if the invitation was earlier', async () => {
  const since = { games: 6, seconds: 805, for: 7, against: 12 };
  const review = { game: 'game/1', played: '2026-11-04', opponent: 'TOR', date: '2026-11-16', focus: 'against' as const };
  const initial = (await notes({ film: { ...film, since, review } }))!;
  const game = initial.querySelector('a[href="#/game/game%2F1"]')!;
  expect(game.textContent).toBe('Nov 4 · TOR');
  expect(initial.textContent).toContain('Limiting attempts');
  expect(initial.textContent).toContain('Nov 16');
  expect(initial.textContent).not.toContain('Follow-up');
  expect(initial.querySelectorAll('tbody tr')).toHaveLength(1);
  const after = { games: 3, seconds: 411, for: 6, against: 4 };
  const later = (await notes({ film: { ...film, since,
    review: { ...review, focus: 'for', after, checked: '2026-11-27' } } }))!;
  expect(later.textContent).toContain('Creating attempts');
  expect(later.textContent).toContain('Follow-up');
  expect(later.textContent).toContain('Nov 27');
  expect([...later.querySelectorAll('tbody tr:last-child td')].map(td => td.textContent))
    .toEqual(['After Nov 16', '3', '6:51', '6 / 4']);
});
