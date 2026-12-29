import { expect, it } from 'vitest';
import { simulateQuick, type ContactPlay } from '@hockey/sim';
import { trace, type TraceStretch } from '../../sim/src/trace';
import { coachPlan, injuryFor, loadFromJson, medicalReport, newLeague, saveToJson, simUntil } from '../src';
import { assessGame, nextHealth } from '../src/injuries';
import { addDays } from '../src/util';
import { leagueFile } from './helpers';

const start = newLeague(leagueFile(), 'TOR', 7, { injuries: true });

it('credits the shift of the hit or block, then takes the skater out and keeps the appearance', () => {
  const shifts = new Map<number, TraceStretch[]>();
  const day = simUntil(start, setup => {
    const game: TraceStretch[] = [];
    shifts.set(setup.seed, game);
    trace.hook = s => game.push(s);
    try { return simulateQuick(setup); } finally { trace.hook = null; }
  }, 'day');
  const cases = day.health!.cases;
  expect(cases.map(c => c.kind)).toEqual(expect.arrayContaining(['hit', 'block']));
  for (const c of cases.filter(c => c.kind !== 'save')) {
    const box = day.results[c.game]!;
    if (box.trimmed) throw Error('Missing opening-night box');
    const line = box.result.skaters.find(p => p.id === c.id)!;
    const game = shifts.get(box.result.seed)!;
    const at = game.findIndex(s => s.period === c.period && s.start <= c.elapsed && c.elapsed < s.start + s.played);
    expect(game[at]![line.side]).toContain(c.id);
    const next = game[at + 1]!;
    expect(c.exit).toEqual({ period: next.period, elapsed: next.start });
    expect(game.slice(at + 1).some(s => s[line.side].includes(c.id))).toBe(false);
    const toi = game.slice(0, at + 1).reduce((sum, s) => sum + (s[line.side].includes(c.id) ? s.played : 0), 0);
    expect(line.toi).toBe(toi);
    expect(day.stats.regular.skaters[c.id]).toMatchObject({ gp: 1, toi });
    expect(c.missed).toEqual([]);
    expect(JSON.stringify(box)).not.toContain(c.diagnosis);
  }
  const c = cases.find(c => c.team === day.userClub)!;
  expect(medicalReport({ ...day, day: c.day }, c.id)).toBe(c.region);
  expect(medicalReport(day, c.id)).toContain(c.diagnosis);
  expect(medicalReport({ ...day, userClub: 'MTL' }, c.id)).toBe(c.region);
  const after = simUntil(loadFromJson(saveToJson(day)), simulateQuick, 'nextUserGame');
  const again = injuryFor(after, c.id)!;
  expect(again.exit).toEqual(c.exit);
  expect(again.missed).toHaveLength(1);
  expect(again.missed).not.toContain(c.game);
  expect(after.stats.regular.skaters[c.id]).toEqual(day.stats.regular.skaters[c.id]);
});

it('leaves a last-stretch incident unconfirmed and a goalie in net', () => {
  const slot = start.schedule[0]!;
  const team = (id: string) => coachPlan(start.clubs.find(t => t.id === id)!, { backToBack: false, gameSeed: 1 }).team;
  const home = team(slot.home), away = team(slot.away);
  for (const kind of ['save', 'hit', 'block'] as const) {
    const st = structuredClone(start);
    // The first medical draw for this seed is below the minimum risk for every contact.
    const assessment = assessGame(st, slot, 2844, home, away);
    const { pending, onExit } = assessment.withdrawals;
    const id = kind === 'save' ? home.lines.goalie : home.lines.forwards[0]![0];
    const play: ContactPlay = { kind, id, side: 'home', other: away.lines.forwards[0]![0], period: 3, elapsed: 1199 };
    assessment.observe(play);
    expect([...pending]).toEqual(kind === 'save' ? [] : [id]);
    if (kind === 'save') onExit(id, 4, 0);
    const [c] = assessment.finish();
    onExit(id, 4, 0);
    expect(c).toMatchObject({ kind, id, period: 3, elapsed: 1199, missed: [] });
    expect(c!.exit).toBeUndefined();
  }
});

it('loads old cases without inferring a departure, repairs stale indexes and keeps carryovers', () => {
  const day = simUntil(start, simulateQuick, 'day');
  const h = day.health!, c = h.cases[0]!;
  expect(c.exit).toBeDefined();
  const old = JSON.parse(saveToJson(day));
  old.health.latest[c.id] = 999;
  delete old.health.cases[0].exit;
  const loaded = loadFromJson(JSON.stringify(old));
  expect(injuryFor(loaded, c.id)).toMatchObject({ game: c.game, elapsed: c.elapsed });
  expect(injuryFor(loaded, c.id)!.exit).toBeUndefined();
  const next = { ...start, season: '2027-28', health: nextHealth(day, addDays(day.start, c.cleared - 1)) };
  expect(injuryFor(loadFromJson(saveToJson(next)), c.id)).toMatchObject({ exit: c.exit, missed: [] });
});

it('refuses malformed, premature, wrongly attributed or stale departures', () => {
  const saved = JSON.parse(saveToJson(simUntil(start, simulateQuick, 'day')));
  const c = saved.health.cases[0];
  for (const patch of [
    { exit: null }, { exit: [] }, { exit: { period: 1 } }, { exit: { period: 1.5, elapsed: 700 } },
    { exit: { period: 1, elapsed: '700' } }, { exit: { period: 1, elapsed: c.elapsed - 1 } },
    { exit: { period: 1, elapsed: 1200 } }, { exit: { period: 2, elapsed: 3 } }, { exit: { period: 3, elapsed: 0 } },
    { exit: { ...c.exit, diagnosis: 'Private' } }, { kind: 'save' }, { id: 'absent' }, { other: 'absent' },
    { game: 'unplayed' }, { missed: [c.game] }, { period: 3, exit: { period: 4, elapsed: 0 } },
  ]) {
    saved.health.cases[0] = { ...c, ...patch };
    expect(() => loadFromJson(JSON.stringify(saved))).toThrow(/health/);
  }
});
