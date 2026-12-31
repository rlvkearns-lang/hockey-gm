import { beforeAll, expect, it } from 'vitest';
import { loadFromJson, newLeague, saveToJson, simUntil, type Injury, type LeagueState } from '@hockey/league';
import { simulateQuick } from '@hockey/sim';
import { clock, periodLabel } from '../format';
import { boxView } from '../views';
import type { App } from './app';
import { boxScorePage } from './box-score';
import { FILE } from './test-rig';

let full: LeagueState, change: Injury;
beforeAll(() => {
  full = simUntil(newLeague(FILE, 'VAN', 7, { injuries: true }), simulateQuick, 'week');
  change = full.health!.cases.find(c => {
    const slot = full.schedule.find(g => g.id === c.game)!;
    return c.kind === 'save' && c.exit?.replacement && slot.home !== full.userClub && slot.away !== full.userClub;
  })!;
  expect(change).toBeDefined();
});

async function display(st: LeagueState) {
  const box = boxView(st, change.game);
  const root = document.createElement('div');
  await boxScorePage({ client: { get: async () => box } } as unknown as App, root, [box.id]);
  const row = root.querySelector(`.goals a[href="#/player/${change.id}"]`)!.closest('li')!;
  return { box, root, row };
}

it('links the goalie who took over and marks only his row in the box', async () => {
  const { box, root, row } = await display(full);
  const exit = change.exit!;
  const side = box.home === change.team ? 'home' : 'away';
  const [backup] = box.goalies[side].filter(g => g.relief);
  expect(backup!.id).toBe(exit.replacement);
  expect(box.goalies[side].find(g => g.id === change.id)).not.toHaveProperty('relief');
  expect(row.textContent).toContain(`Left game · ${periodLabel(exit.period, false)} ${clock(exit.elapsed)}`);
  expect(row.textContent).toContain(`In net · ${backup!.name}`);
  expect([...row.querySelectorAll('a')].map(a => a.hash)).toEqual([change.id, change.other, backup!.id].map(id => '#/player/' + id));
  const netminder = (id: string) => root.querySelector(`.box-goalies a[href="#/player/${id}"]`)!.closest('tr')!;
  expect(netminder(change.id).textContent).not.toContain('Relief');
  expect(netminder(backup!.id).textContent).toContain(backup!.name + ' Relief');
  expect(JSON.stringify(box)).not.toContain(change.diagnosis);
  expect(boxView({ ...full, userClub: change.team }, change.game)).toEqual(box);
});

it('requires the same team and an actual relief line to report the change', () => {
  const record = full.results[change.game]!;
  if (record.trimmed) throw Error('missing goalie lines');
  const backup = record.result.goalies.find(g => g.id === change.exit!.replacement)!;
  for (const invalid of [{ relief: undefined }, { toi: 0 }, { side: backup.side === 'home' ? 'away' as const : 'home' as const }]) {
    const goalies = record.result.goalies.map(g => g === backup ? { ...g, ...invalid } : g);
    const results = { ...full.results, [change.game]: { ...record, result: { ...record.result, goalies } } };
    const box = boxView({ ...full, results }, change.game);
    expect(box.injuries!.find(c => c.id === change.id)).not.toHaveProperty('exit');
  }
});

it('keeps the confirmed change after trimming and reload, and omits it without the matching pair', async () => {
  const saved = loadFromJson(saveToJson(simUntil(full, simulateQuick, 'week')));
  const record = saved.results[change.game]!;
  if (!record.trimmed) throw Error('expected an archived box');
  // Simulate an unrelated damaged pair preceding the confirmed change.
  const pairs: unknown[] = record.relief!;
  pairs.unshift(null);
  const { box, row } = await display(saved);
  expect(box.injuries).toEqual(boxView(full, change.game).injuries);
  expect(row.querySelector(`a[href="#/player/${change.exit!.replacement}"]`)).not.toBeNull();
  expect(row.innerHTML).not.toContain(change.diagnosis);
  record.relief = [[change.exit!.replacement!, change.id]];
  expect((await display(saved)).row.textContent).not.toContain('In net');
  delete record.relief;
  expect((await display(saved)).row.textContent).not.toContain('Left game');
});

it('leaves SV% blank with no shots and shows .000 when every shot went in', async () => {
  const record = full.results[change.game]!;
  if (record.trimmed) throw Error('missing goalie lines');
  const id = change.exit!.replacement!;
  for (const shotsAgainst of [0, 1]) {
    const goalies = record.result.goalies.map(g => g.id === id ? { ...g, shotsAgainst, saves: 0, goalsAgainst: shotsAgainst } : g);
    const results = { ...full.results, [change.game]: { ...record, result: { ...record.result, goalies } } };
    const { root } = await display({ ...full, results });
    const row = root.querySelector(`.box-goalies a[href="#/player/${id}"]`)!.closest('tr')!;
    const at = [...row.closest('table')!.querySelectorAll('thead th')].findIndex((th) => th.textContent === 'SV%');
    expect(row.children[at]!.textContent).toBe(shotsAgainst === 0 ? '' : '.000');
  }
});
