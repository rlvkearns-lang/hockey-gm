import { expect, it, vi } from 'vitest';
import { newLeague, setClub, simUntil, type ClubPatch, type Injury } from '@hockey/league';
import { prepareReserves } from '@hockey/league/src/medical-roster';
import { simulateQuick } from '@hockey/sim';
import { boxView } from '../views';
import { contractsView } from '../views-market';
import { marketPlayer } from './market';
import { linesView, playerCard, playerView, rosterView, scratch } from '../views-club';
import { linesPage } from './lines';
import { boxScorePage } from './box-score';
import type { App } from './app';
import { FILE } from './test-rig';

it('shows the same incident from the player and box, but keeps the medical finding off the public sheet', async () => {
  const st = simUntil(newLeague(FILE, 'VAN', 7, { injuries: true }), simulateQuick, 'week');
  const c = st.health!.cases.find(i => i.cleared > st.day && i.day < st.day && !i.id.startsWith('emergency-'))!;
  const own = { ...st, userClub: c.team };
  const rival = { ...st, userClub: st.clubs.find(t => t.id !== c.team)!.id };
  const box = boxView(own, c.game);
  const incident = box.injuries!.find(x => x.id === c.id)!;
  expect(incident).toMatchObject({ name: c.name, other: c.other, region: c.region });
  expect(incident.otherName).not.toBe(c.other);
  expect(JSON.stringify(box)).not.toContain(c.diagnosis);
  expect(boxView(rival, c.game)).toEqual(box);
  const root = document.createElement('div');
  await boxScorePage({ client: { get: async () => box } } as unknown as App, root, [c.game]);
  const report = [...root.querySelectorAll('li')].find(x => x.textContent?.includes(incident.play) && x.textContent.includes(c.name))!;
  expect(report.textContent).toContain(incident.otherName);
  expect(report.textContent).toContain(c.name);
  expect(playerView({ ...own, day: c.day }, c.id).medical).toBe(c.region);
  const p = playerView(own, c.id);
  expect(p.medical).toContain(c.diagnosis);
  expect(p.injuryGame?.game).toBe(c.game);
  expect(playerCard(own, c.id).medical).toBe(p.medical);
  const contract = contractsView(own).rows.find(r => r.id === c.id)!;
  expect(marketPlayer(contract).title).toBe(p.medical);
  expect(rosterView(own).rows.find(x => x.id === c.id)).toMatchObject({ status: 'injured', medical: p.medical, slot: null });
  expect(linesView(own).injured).toContainEqual({ id: c.id, name: c.name, medical: p.medical });
  expect(playerView(rival, c.id).medical).toBe(c.region);
  expect(playerCard(rival, c.id).medical).toBe(c.region);
  expect(linesView(rival, c.team).injured?.find(x => x.id === c.id)?.medical).toBe(c.region);
  expect(rosterView(rival, c.team).rows.find(x => x.id === c.id)?.medical).toBe(c.region);
  expect(() => scratch(own, c.id, true)).toThrow(/injured/);
});

it('keeps the starter job on file while the coach covers, and retires temporary slots on clearance', async () => {
  const fresh = newLeague(FILE, 'VAN', 1, { injuries: true });
  const team = fresh.clubs.find(t => t.id === fresh.userClub)!;
  const goalie = team.players.find(p => p.position === 'G')!;
  const assigned = setClub(fresh, team.id, { goalie: goalie.id });
  const cases: Injury[] = team.players.map(p => ({
    name: p.name, id: p.id, team: team.id, game: 'fixture', season: fresh.season, day: 0, period: 1,
    elapsed: 0, kind: 'hit', region: 'Upper body', other: 'fixture', diagnosis: 'Shoulder bruise', cleared: 10, missed: [],
  }));
  assigned.health = { cases, latest: Object.fromEntries(cases.map((c, i) => [c.id, i])), reserves: {} };
  const st = assigned;
  prepareReserves(st, st.clubs.find(t => t.id === team.id)!);
  const lines = linesView(st);
  const recalled = lines.goalies[0]!;
  expect(recalled.recall).toBe(true);
  expect(lines.goalie.returning).toBe(goalie.id);
  expect(lines.goalie.own).toBeNull();
  expect(lines.goalies).toHaveLength(2);
  expect(lines.skaters).toHaveLength(18);
  expect(rosterView(st).dressed).toEqual({ skaters: 18, goalies: 2 });
  expect(playerView(st, recalled.id).assignment).toBe('Emergency recall');
  const submit = vi.fn(async (_team: string, _patch: ClubPatch) => null);
  const app = { client: { get: async () => lines, setClub: submit }, statusEl: document.createElement('div'),
    summary: null, status() {}, setSummary() {} } as unknown as App;
  const root = document.createElement('div');
  await linesPage(app, root);
  expect(root.textContent).toContain('Emergency recall');
  expect(root.querySelector(`[data-scratch="${goalie.id}"]`)).toBeNull();
  expect(root.querySelector(`[data-goalie="${goalie.id}"]`)).toBeNull();
  root.querySelector<HTMLButtonElement>(`[data-goalie="${recalled.id}"]`)!.click();
  expect(submit).not.toHaveBeenCalled();
  const control = root.querySelector<HTMLSelectElement>('[data-line-control]')!;
  control.value = 'manual';
  control.dispatchEvent(new Event('change'));
  const patch = submit.mock.calls[0]![1];
  expect(JSON.stringify(patch)).not.toContain('emergency-');
  expect(patch.goalie).toBe(goalie.id);
  const recovered = { ...setClub(st, team.id, patch), day: 10 };
  expect(linesView(recovered).goalie.own).toBe(goalie.id);
  expect(playerView(recovered, recalled.id).assignment).toBe('Minors');
  expect(rosterView(recovered).rows.some(r => r.recall || r.medical)).toBe(false);
});
