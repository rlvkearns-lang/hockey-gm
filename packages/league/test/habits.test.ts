/**
 * Habits follow growth (fix round 2, T5.6): a file skater's shoot and pass habits were solved for his file ratings, so as
 * his overall rises past the overall they were set at they move toward the league's usual habit for his new level
 * (TUNING.growth.habits: `rise` points to move fully, keeping `floor` of his own difference). At or below that overall
 * they are exactly his own.
 */
import { describe, expect, it } from 'vitest';
import { habitLineOf, habitsAt, makeDev, usualHabit } from '../src/growth';
import { closeSeason, loadFromJson, newLeague, saveToJson, simUntil, type LeagueState } from '../src/index';
import { potentialOverall } from '../src/potential';
import { TUNING } from '../src/tuning';
import type { LeaguePlayer } from '../src/types';
import { fakeSim, leagueFile } from './helpers';

const H = TUNING.growth.habits;
const skaters = (st: LeagueState) => st.clubs.flatMap((c) => c.players).filter((p) => p.position !== 'G');

describe('habits follow growth', () => {
  it('growth off: no habit line, no remembered habits', () => {
    const st = newLeague(leagueFile(), 'TOR', 7);
    expect('habitLine' in st).toBe(false);
  });

  it('day 0 of a growth-on league: every file skater has the file\'s habits, and remembers them at his overall', () => {
    const st = newLeague(leagueFile(), 'TOR', 7, { growth: true });
    const file = new Map(leagueFile().clubs.flatMap((c) => c.players).map((p) => [p.id, p] as const));
    expect(st.habitLine).toBeDefined();
    for (const p of skaters(st)) {
      expect(p.tendencies).toEqual(file.get(p.id)!.tendencies);
      expect(st.dev[p.id]!.habits).toEqual({ at: p.overall, shoot: p.tendencies.shoot, pass: p.tendencies.pass });
    }
    for (const p of st.clubs.flatMap((c) => c.players).filter((q) => q.position === 'G')) expect(st.dev[p.id]!.habits).toBeUndefined();
  });

  it('a league with no defencemen gets the forwards\' line for them (never NaN)', () => {
    const fwd = leagueFile().clubs.flatMap((c) => c.players).filter((p) => ['C', 'LW', 'RW'].includes(p.position));
    const line = habitLineOf(fwd);
    expect(line.D).toEqual(line.F);
    expect(habitLineOf([]).F.shoot.mean).toBe(0.5);
    expect(JSON.parse(JSON.stringify(line))).toEqual(line);
  });

  it('the usual habit is a line per group on overall, inside the habits seen', () => {
    const line = habitLineOf(leagueFile().clubs.flatMap((c) => c.players));
    // Forwards shoot less often the better they are (their ratings make the chances); the line falls.
    expect(usualHabit(line, 'F', 'shoot', 94)).toBeLessThan(usualHabit(line, 'F', 'shoot', 80));
    for (const g of ['F', 'D'] as const) for (const k of ['shoot', 'pass'] as const) for (const ov of [40, 70, 99]) {
      expect(usualHabit(line, g, k, ov)).toBeGreaterThanOrEqual(line[g][k].min);
      expect(usualHabit(line, g, k, ov)).toBeLessThanOrEqual(line[g][k].max);
    }
  });

  it('at or below the remembered overall his habits are exactly his own, also after falling back', () => {
    const line = habitLineOf(leagueFile().clubs.flatMap((c) => c.players));
    const p0 = leagueFile().clubs[0]!.players.find((p) => p.position === 'C')! as LeaguePlayer;
    const d = makeDev(p0, 7);
    for (const ov of [p0.overall - 3, p0.overall]) {
      const q = habitsAt({ ...p0, overall: ov }, d, line);
      expect(q.tendencies).toEqual(p0.tendencies);
    }
    const up = habitsAt({ ...p0, overall: p0.overall + 4 }, d, line);
    const back = habitsAt({ ...up, overall: p0.overall - 0.5 }, d, line);
    expect(back.tendencies).toEqual(p0.tendencies);
  });

  it('a forward with shoot 0.88 at 85 who reaches 94 has the usual habit of a 94, within the floor', () => {
    const line = habitLineOf(leagueFile().clubs.flatMap((c) => c.players));
    const base = leagueFile().clubs[0]!.players.find((p) => p.position === 'C')! as LeaguePlayer;
    const p = { ...base, overall: 85, tendencies: { ...base.tendencies, shoot: 0.88 } };
    const d = makeDev(p, 7);
    expect(d.habits!.at).toBe(85);
    const q = habitsAt({ ...p, overall: 94 }, d, line);
    const usual = usualHabit(line, 'F', 'shoot', 94);
    expect(Math.abs(q.tendencies.shoot - usual)).toBeLessThanOrEqual(H.floor * Math.abs(0.88 - usual) + 1e-9);
    // Part of the way after part of the rise; nothing but shoot and pass moves.
    const half = habitsAt({ ...p, overall: 85 + H.rise / 2 }, d, line);
    expect(half.tendencies.shoot).toBeLessThan(0.88);
    expect(half.tendencies.shoot).toBeGreaterThan(usualHabit(line, 'F', 'shoot', 85 + H.rise / 2));
    expect({ ...q.tendencies, shoot: 0, pass: 0 }).toEqual({ ...p.tendencies, shoot: 0, pass: 0 });
  });

  it('the same save gives the same habits; a save without the new fields loads and gets them', () => {
    const sim = fakeSim();
    const st = simUntil(newLeague(leagueFile(), 'TOR', 7, { growth: true }), sim, 'end');
    const again = loadFromJson(saveToJson(st));
    expect(again.habitLine).toEqual(st.habitLine);
    expect(JSON.stringify(skaters(again).map((p) => p.tendencies))).toBe(JSON.stringify(skaters(st).map((p) => p.tendencies)));
    expect(saveToJson(simUntil(newLeague(leagueFile(), 'TOR', 7, { growth: true }), sim, 'end'))).toBe(saveToJson(st));
    // An older save: no habit line, no remembered habits.
    const { habitLine: _h, ...rest } = st;
    const old = { ...rest, dev: Object.fromEntries(Object.entries(st.dev).map(([id, d]) => { const { habits: _x, ...r } = d; return [id, r]; })) };
    const loaded = loadFromJson(JSON.stringify(old));
    expect(loaded.habitLine).toBeDefined();
    for (const p of skaters(loaded)) expect(loaded.dev[p.id]!.habits).toEqual({ at: p.overall, shoot: p.tendencies.shoot, pass: p.tendencies.pass });
    expect(saveToJson(loadFromJson(JSON.stringify(old)))).toBe(saveToJson(loaded));
  });

  it('a month step moves a risen skater\'s habits (season.ts wiring)', () => {
    const st = newLeague(leagueFile(), 'TOR', 7, { growth: true });
    const p = skaters(st).find((q) => q.position === 'C')!;
    // His habits remembered 10 points lower and far from usual: every step finds him risen.
    st.dev = { ...st.dev, [p.id]: { ...st.dev[p.id]!, habits: { at: p.overall - 10, shoot: 0.97, pass: 0.11 } } };
    const after = simUntil(st, fakeSim(), { date: `${st.start.slice(0, 4)}-11-03` });
    const q = skaters(after).find((x) => x.id === p.id)!;
    expect(q.tendencies).toEqual(habitsAt(q, after.dev[p.id]!, after.habitLine!).tendencies);
    expect(q.tendencies.shoot).not.toBe(p.tendencies.shoot);
    expect(q.tendencies.shoot).toBeLessThan(0.97);
  });

  it('a summer step moves a risen skater\'s habits, and signed rookies remember theirs at their potential overall (offseason.ts wiring)', () => {
    const done = simUntil(newLeague(leagueFile(), 'TOR', 7, { growth: true }), fakeSim(), 'end');
    const p = skaters(done).find((q) => q.position === 'LW')!;
    const st = { ...done, dev: { ...done.dev, [p.id]: { ...done.dev[p.id]!, habits: { at: p.overall - 10, shoot: 0.97, pass: 0.11 } } } };
    const closed = closeSeason(st);
    const q = skaters(closed).find((x) => x.id === p.id)!;
    expect(q.tendencies.shoot).not.toBe(p.tendencies.shoot);
    expect(q.tendencies).toEqual(habitsAt(q, closed.dev[q.id]!, closed.habitLine!).tendencies);
    const before = new Set(skaters(done).map((y) => y.id));
    const rookies = skaters(closed).filter((x) => !before.has(x.id));
    // The men a rookie takes habits from: the league's skaters after the summer step, before any rookie is signed.
    const pool = skaters(closed).filter((x) => before.has(x.id));
    expect(rookies.length).toBeGreaterThan(5);
    for (const r of rookies) {
      const d = closed.dev[r.id]!;
      expect(d.habits, r.id).toEqual({ at: potentialOverall(r, d), shoot: r.tendencies.shoot, pass: r.tendencies.pass });
      expect(pool.some((y) => y.tendencies.shoot === r.tendencies.shoot && y.tendencies.pass === r.tendencies.pass), r.id).toBe(true);
    }
  }, 120_000);
});
