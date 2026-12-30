import { expect, it } from 'vitest';
import { newLeague, type Injury } from '@hockey/league';
import { boxView } from '../views';
import type { BoxView } from '../protocol';
import type { App } from './app';
import { boxScorePage } from './box-score';
import { FILE } from './test-rig';

function archive(kind: Injury['kind']) {
  const st = newLeague(FILE, 'VAN', 7, { injuries: true });
  const slot = st.schedule.find(s => s.home === st.userClub)!;
  const player = st.clubs.find(t => t.id === slot.home)!.players.find(p => (p.position === 'G') === (kind === 'save'))!;
  const other = st.clubs.find(t => t.id === slot.away)!.players.find(p => p.position !== 'G')!;
  st.results[slot.id] = { id: slot.id, trimmed: true, result: {
    score: { home: 1, away: 0 }, winner: 'home', decidedIn: 'shootout', periods: 4, goals: [], stars: [], seed: 7,
  } };
  const injury: Injury = {
    id: player.id, name: player.name, team: slot.home, season: st.season, game: slot.id, day: slot.day,
    kind, period: 2, elapsed: 1197, other: other.id, region: 'Lower body', diagnosis: 'Knee sprain',
    cleared: slot.day + 30, missed: [],
  };
  st.day = slot.day + 10;
  st.health!.cases.push(injury);
  st.health!.latest[player.id] = 0;
  return { st, slot, injury, other };
}

async function incident(box: BoxView) {
  const root = document.createElement('div');
  await boxScorePage({ client: { get: async () => box } } as unknown as App, root, [box.id]);
  return [...root.querySelectorAll('section')].find(s => s.querySelector('h2')?.textContent === 'Injuries')!.querySelector('li')!;
}

it('keeps the hit and next-period departure distinct and the medical finding private', async () => {
  const { st, slot, injury, other } = archive('hit');
  injury.exit = { period: 3, elapsed: 0 };
  const box = boxView(st, slot.id);
  expect(box.injuries).toEqual([{
    id: injury.id, name: injury.name, team: slot.home, period: '2nd', clock: '19:57',
    play: 'Hit by', region: 'Lower body', other: other.id, otherName: other.name,
    exit: { period: '3rd', clock: '0:00' },
  }]);
  expect(boxView({ ...st, userClub: slot.away }, slot.id)).toEqual(box);
  expect(JSON.stringify(box)).not.toContain(injury.diagnosis);
  const row = await incident(box);
  expect(row.querySelector('.when')!.textContent).toBe('2nd 19:57');
  expect(row.textContent).toContain('Left game · 3rd 0:00');
  expect(row.innerHTML).not.toContain(injury.diagnosis);
  expect([...row.querySelectorAll('a')].map(a => a.hash)).toEqual([`#/player/${injury.id}`, `#/player/${other.id}`]);
});

it('shows a withdrawal before the shootout at the end of OT', async () => {
  const { st, slot, injury } = archive('block');
  injury.period = 4;
  injury.elapsed = 292;
  injury.exit = { period: 4, elapsed: 300 };
  const row = await incident(boxView(st, slot.id));
  expect(row.querySelector('.when')!.textContent).toBe('OT 4:52');
  expect(row.textContent).toContain('Blocked a shot by');
  expect(row.textContent).toContain('Left game · OT 5:00');
});

it.each(['hit', 'save'] as const)('keeps a %s on the sheet without inferring a departure', async kind => {
  const { st, slot, injury } = archive(kind);
  if (kind === 'save') injury.exit = { period: 3, elapsed: 0 };
  const box = boxView(st, slot.id);
  expect(box.injuries![0]).not.toHaveProperty('exit');
  const row = await incident(box);
  expect(row.textContent).toContain(kind === 'save' ? 'Save on' : 'Hit by');
  expect(row.textContent).not.toContain('Left game');
});
