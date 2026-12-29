import { expect, it } from 'vitest';
import { simulateQuick, type GameSimulator } from '@hockey/sim';
import { trace, type TraceStretch } from '../../sim/src/trace';
import { goalieTotals, injuryFor, loadFromJson, medicalReport, newLeague, saveToJson, simUntil } from '../src';
import { assessGame, newHealth, nextHealth } from '../src/injuries';
import { addDays } from '../src/util';
import { leagueFile } from './helpers';

// The Toronto opener is on a split day, before any of the other games.
function opener(seed: number, sim: GameSimulator = simulateQuick) {
  const st = simUntil(newLeague(leagueFile(), 'TOR', seed, { injuries: true }), sim, 'nextUserGame');
  const c = st.health!.cases.find(p => p.kind === 'save')!;
  const box = st.results[c.game]!;
  if (box.trimmed) throw Error('Missing opening-night box');
  return { st, c, result: box.result };
}

it('keeps the credited save and one start, then credits the replacement with the decision', () => {
  const { st, c, result } = opener(9);
  const starter = result.goalies.find(p => p.id === c.id)!;
  const relief = result.goalies.find(p => p.id === c.exit?.replacement)!;
  expect(c).toMatchObject({ team: 'TOR', period: 2, exit: { period: 2, elapsed: 120 }, missed: [] });
  expect(c.elapsed).toBeLessThan(c.exit!.elapsed);
  expect(starter).toMatchObject({ toi: 1320, saves: 10, decision: null });
  expect(relief).toMatchObject({ side: starter.side, relief: true, decision: 'L' });
  expect(result.team.away.enGoals).toBe(1);
  expect(starter.shotsAgainst + relief.shotsAgainst + result.team.away.enGoals).toBe(result.team.away.shots);
  expect(starter.goalsAgainst + relief.goalsAgainst + result.team.away.enGoals).toBe(result.team.away.goals);
  expect(result.goalies.filter(p => p.decision)).toHaveLength(2);
  const loaded = loadFromJson(saveToJson(st));
  expect(loaded.results[c.game]!.result).toEqual(result);
  expect(injuryFor(loaded, c.id)).toEqual(c);
  const totals = goalieTotals(loaded, { club: c.team });
  expect(totals.find(p => p.id === c.id)).toMatchObject({ gp: 1, gs: 1, l: 0, saves: starter.saves });
  expect(totals.find(p => p.id === relief.id)).toMatchObject({ gp: 1, gs: 0, l: 1, saves: relief.saves });
  expect(medicalReport(loaded, c.id)).toBe(c.region);
  const after = simUntil(loaded, simulateQuick, 'nextUserGame');
  expect(medicalReport(after, c.id)).toContain(c.diagnosis);
  expect(medicalReport({ ...after, userClub: 'MTL' }, c.id)).toBe(c.region);
  const again = injuryFor(after, c.id)!;
  expect(again.exit).toEqual(c.exit);
  expect(again.missed).toHaveLength(1);
  expect(again.missed).not.toContain(c.game);
});

it('waits through the empty net and records the first stretch the backup actually plays', () => {
  const shifts: TraceStretch[] = [];
  const { c, result } = opener(445, setup => {
    trace.hook = s => shifts.push(s);
    try { return simulateQuick(setup); } finally { trace.hook = null; }
  });
  const contact = shifts.findIndex(s => s.period === c.period && s.start <= c.elapsed && s.start + s.played > c.elapsed);
  const rest = shifts.slice(contact + 1);
  expect(rest[0]!.homePulled).toBe(true);
  const next = rest.find(s => !s.homePulled)!;
  expect(c.exit).toMatchObject({ period: next.period, elapsed: next.start });
  const toi = rest.reduce((sum, s) => sum + (s.homePulled ? 0 : s.played), 0);
  expect(result.goalies.find(g => g.id === c.exit!.replacement)).toMatchObject({ relief: true, toi, decision: null });
  expect(result.goalies.find(g => g.id === c.id)!.decision).toBe('L');
});

it('keeps the second injured goalie in net when neither dressed goalie can relieve him', () => {
  const { st, c, result } = opener(129);
  const after = loadFromJson(saveToJson(st));
  const second = injuryFor(after, c.exit!.replacement!)!;
  expect(second.kind).toBe('save');
  expect(second.exit).toBeUndefined();
  expect(result.goalies.filter(g => g.side === 'home')).toHaveLength(2);
  expect(after.stats.regular.goalies[second.id]).toMatchObject({ gp: 1, gs: 0, otl: 1 });
});

it('keeps the final overtime save without adding a shootout-only goalie', () => {
  const st = newLeague(leagueFile(), 'TOR', 132);
  const slot = st.schedule.find(g => g.home === 'TOR')!;
  simUntil(st, setup => {
    // Assess just the real save in the last OT stretch with a known injury draw.
    const a = assessGame({ ...st, health: newHealth() }, slot, 2844, setup.home, setup.away);
    const result = simulateQuick({ ...setup, relief: a.relief, onContact(play) {
      if (play.kind === 'save' && play.period === 4 && play.elapsed > 280) a.observe(play);
    } });
    expect(result.decidedIn).toBe('shootout');
    expect(result.goalies).toHaveLength(2);
    expect([...a.relief.pending]).toEqual([setup.home.lines.goalie]);
    const [c] = a.finish();
    expect(c!.exit).toBeUndefined();
    return result;
  }, 'nextUserGame');
});

it('keeps the winning starter and gives neither goalie a personal shutout for a shared one', () => {
  const { st, c, result } = opener(803);
  expect(result.team.home.goals).toBe(0);
  const totals = goalieTotals(loadFromJson(saveToJson(st)), { club: c.team });
  expect(totals).toHaveLength(2);
  expect(totals.every(g => g.shutouts === 0 && g.ga === 0)).toBe(true);
  expect(totals.find(p => p.id === c.id)).toMatchObject({ w: 1, gs: 1 });
  expect(totals.find(p => p.id === c.exit!.replacement)).toMatchObject({ w: 0, gs: 0 });
});

it('keeps both IDs in the trimmed archive and carries the absence when the old archive expires', () => {
  const { c } = opener(9);
  const other = newLeague(leagueFile(), 'NYI', 9, { injuries: true });
  const later = simUntil(other, simulateQuick, { date: addDays(other.start, 10) });
  const loaded = loadFromJson(saveToJson(later));
  const box = loaded.results[c.game]!;
  if (!box.trimmed) throw Error('Expected a trimmed box');
  expect(box.relief).toEqual([[c.id, c.exit!.replacement]]);
  expect(injuryFor(loaded, c.id)!.exit).toEqual(c.exit);
  const start = addDays(later.start, c.cleared - 1);
  const next = { ...other, season: '2027-28', start, health: nextHealth(later, start) };
  expect(injuryFor(loadFromJson(saveToJson(next)), c.id)).toMatchObject({ exit: c.exit, missed: [], cleared: 1 });
  delete box.relief;
  expect(() => loadFromJson(saveToJson(loaded))).toThrow(/health/);
});

it('rejects substitutions without evidence and leaves older injury reports unchanged', () => {
  const { st, c, result } = opener(9);
  const exit = c.exit!;
  for (const replacement of [undefined, '', c.id, c.other, result.goalies.find(p => p.side === 'away')!.id]) {
    c.exit = { ...exit, replacement };
    expect(() => loadFromJson(saveToJson(st))).toThrow(/health/);
  }
  c.exit = exit;
  const backup = result.goalies.find(p => p.relief)!;
  delete backup.relief;
  expect(() => loadFromJson(saveToJson(st))).toThrow(/health/);
  const old = opener(9, ({ relief: _, ...s }) => simulateQuick(s));
  expect(old.result.goalies).toHaveLength(2);
  expect(injuryFor(loadFromJson(saveToJson(old.st)), old.c.id)!.exit).toBeUndefined();
});
