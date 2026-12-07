/**
 * The penalty scorecard: plays N games (default 20,000) between the stats scorecard's clubs (scorecard.ts league()) and
 * prints every bar of the design's table (docs/superpowers/specs/2026-12-07-penalties-real-design.md, "The bars") with the
 * real number, the band, the sim's reading, and in or out. The test (test/penalty-mix.test.ts) asserts the same bars from the
 * same function (`playPenalties`), so the tally and the tolerances live here only. The rows about a season of the real league
 * (most fights by a player, ...) are read by packages/league/scripts/penalty-leaders.ts (`npm run season:penalties`); here they
 * are printed "not yet due" with their ranges.
 *
 *   npm run sim:penalties -- [games=20000] [name=value ...]
 *
 * `name=value` sets a TUNING number for the run (a dotted path under TUNING.penalties, or `heat.`/`fights.` from the top:
 * `rough.perSecond=0.0001`, `fights.chance=0.9`), to fit by hand.
 */
import { pathToFileURL } from 'node:url';
import { simulateQuick } from '../src/game';
import { callLabel, MOMENTS, PENALTY_FACTS, type CallItem, type CallType } from '../src/penalty-data';
import { referenceRow } from '../src/reference';
import { TUNING } from '../src/tuning';
import type { SimResult } from '../src/types';
import { league, round } from './scorecard';

export type Bar = { name: string; real: number; low: number; high: number; sim: number; due: boolean; unit: string };

const F = PENALTY_FACTS;
const keyOf = (c: CallItem): string => `${c.key}|${c.type}|${c.minutes}`;

/** The real count of each call, in total and by period, over the whole table of moments. */
function real(): { byKey: Record<string, number>; total: number } {
  const byKey: Record<string, number> = {};
  let total = 0;
  for (const m of [...MOMENTS.call, ...MOMENTS.scrum, ...MOMENTS.fight]) for (const c of [...m.a, ...m.b]) { byKey[keyOf(c)] = (byKey[keyOf(c)] ?? 0) + m.n; total += m.n; }
  return { byKey, total };
}

/** The design's rows about a season of the real league (packages/league/scripts/penalty-leaders.ts reads them): the real number and the range. */
export const SEASON_ROWS = [
  { key: 'mostFights', name: 'most fights by a player', real: F.mostFights, low: 8, high: 13 },
  { key: 'withFight', name: 'players with a fight', real: F.playersWithFight, low: 230, high: 340 },
  { key: 'withFive', name: 'players with five or more', real: F.playersWithFiveFights, low: 25, high: 50 },
  { key: 'mostPim', name: 'most penalty minutes', real: F.mostPim, low: 120, high: 185 },
  { key: 'tenthPim', name: 'tenth most', real: F.tenthPim, low: 90, high: 125 },
] as const;

/** Whether a bar's reading is inside its band. */
export const inBand = (b: Bar): boolean => b.sim >= b.low && b.sim <= b.high;

/** The scrums of a game: whistles at which both sides were called and nobody fought. */
export function scrumsIn(r: SimResult): number {
  const sides = new Map<string, Set<string>>(), fought = new Set<string>();
  for (const p of r.penalties) {
    const k = `${p.period}:${p.clock}`;
    (sides.get(k) ?? sides.set(k, new Set()).get(k)!).add(p.side);
    if (p.kind === 'fight') fought.add(k);
  }
  let n = 0;
  for (const [k, s] of sides) if (s.size === 2 && !fought.has(k)) n++;
  return n;
}

/** Plays `n` games (whole rounds, at least n) from seed 1; returns every bar, and the scrums a game. */
export function playPenalties(n = 20000): { games: number; bars: Bar[]; scrums: number; blowout: number } {
  const clubs = league();
  const goalie = new Set<string>(), defence = new Set<string>();
  for (const c of clubs) for (const p of c.players) {
    if (p.position === 'G') goalie.add(p.id);
    if (p.position === 'LD' || p.position === 'RD') defence.add(p.id);
  }
  const labels = new Map<string, number>();
  const t = { pp: 0, pim: 0, minor: 0, bench: 0, doubles: 0, majors: 0, gam: 0, mis: 0, shots: 0, goalies: 0, d: 0, f: 0, calls: 0, fights: 0, withFight: 0, twoFights: 0, scrums: 0 };
  const byPeriod = [0, 0, 0, 0];
  const fightPeriod = [0, 0, 0];
  const gapSecs = [0, 0], gapRough = [0, 0]; // third period: [gap 0 or 1, gap 3 or more]
  let g = 0;
  const rounds = Math.ceil(n / 16);
  for (let r = 0; r < rounds; r++) {
    for (const [hi, ai] of round(r)) {
      const res = simulateQuick({ home: clubs[hi]!, away: clubs[ai]!, seed: ++g, kind: 'regular' });
      for (const s of ['home', 'away'] as const) { t.pp += res.team[s].ppOpportunities; t.pim += res.team[s].pim; }
      let majors = 0;
      for (const p of res.penalties) {
        const kind = p.kind ?? 'minor';
        t.calls++;
        labels.set(p.call, (labels.get(p.call) ?? 0) + 1);
        byPeriod[Math.min(p.period, 4) - 1]!++;
        if (kind === 'minor' || kind === 'double' || kind === 'bench') t.minor += p.minutes;
        if (kind === 'bench') t.bench++;
        if (kind === 'double') t.doubles++;
        if (kind === 'major' || kind === 'match') t.majors++;
        if (kind === 'game') t.gam++;
        if (kind === 'misconduct') t.mis++;
        if (kind === 'shot') t.shots++;
        if (kind === 'fight') { majors++; if (p.period <= 3) fightPeriod[p.period - 1]! += 0.5; }
        if (p.player !== '') { if (goalie.has(p.player)) t.goalies++; else if (defence.has(p.player)) t.d++; else t.f++; }
      }
      // A fight is two fighting majors (a lone fighter, the table's rare one-sided moment, is a half; it still makes a game with a fight).
      t.fights += majors / 2;
      if (majors >= 1) t.withFight++;
      if (majors >= 3) t.twoFights++;
      t.scrums += scrumsIn(res);
      // The rough clock by the score's gap in the third period (information line, no band): seconds and whistles at a gap of 0 or 1, and 3 or more.
      const goals = res.goals.filter((x) => x.period <= 3).sort((x, y) => x.period - y.period || x.clock - y.clock);
      const gapAt = (time: number): number => { let a = 0, b = 0; for (const x of goals) { if (x.period * 10000 + x.clock <= time) { if (x.side === 'home') a++; else b++; } } return Math.abs(a - b); };
      const cuts = [30000, ...goals.filter((x) => x.period === 3).map((x) => 30000 + x.clock), 31200];
      for (let i = 0; i + 1 < cuts.length; i++) {
        const gap = gapAt(cuts[i]!);
        if (gap <= 1) gapSecs[0]! += cuts[i + 1]! - cuts[i]!; else if (gap >= 3) gapSecs[1]! += cuts[i + 1]! - cuts[i]!;
      }
      const seen = new Set<string>();
      for (const p of res.penalties) {
        if (p.period !== 3) continue;
        const k = `${p.clock}`;
        if (seen.has(k)) continue;
        const here = res.penalties.filter((q) => q.period === 3 && `${q.clock}` === k);
        const sidesHere = new Set(here.map((q) => q.side));
        if (!here.some((q) => q.kind === 'fight') && sidesHere.size < 2) continue;
        seen.add(k);
        const gap = gapAt(30000 + p.clock - 0.5);
        if (gap <= 1) gapRough[0]!++; else if (gap >= 3) gapRough[1]!++;
      }
    }
  }
  const tg = 2 * g;
  const bars: Bar[] = [];
  const bar = (name: string, real: number, low: number, high: number, sim: number, due: boolean, unit = '') => bars.push({ name, real, low, high, sim, due, unit });
  const rel = (name: string, real: number, tol: number, sim: number, due: boolean, unit = '') => bar(name, real, real * (1 - tol), real * (1 + tol), sim, due, unit);
  const pts = (name: string, real: number, tol: number, sim: number, due: boolean) => bar(name, real, real - tol, real + tol, sim, due, '%');

  const pp = referenceRow('powerPlays'), mm = referenceRow('penaltyMinutes');
  bar('Power plays (existing row)', pp.value, pp.low, pp.high, t.pp / tg, true);
  bar('Minor minutes (existing row)', mm.value, mm.low, mm.high, t.minor / tg, true);
  rel('All penalty minutes', F.pimPerTeamGame, 0.06, t.pim / tg, true);
  rel('Fights a game', F.fights, 0.1, t.fights / g, true);
  pts('Games with a fight', F.gamesWithFight, 2.5, (100 * t.withFight) / g, true);
  pts('Games with two or more fights', F.gamesWithTwoFights, 1.5, (100 * t.twoFights) / g, true);
  const fp = fightPeriod.reduce((x, y) => x + y, 0);
  for (let p = 0; p < 3; p++) pts(`Fights in period ${p + 1}`, F.fightsByPeriod[p]!, 4, fp === 0 ? 0 : (100 * fightPeriod[p]!) / fp, true);
  rel('Misconducts a game', F.misconducts, 0.15, t.mis / g, true);
  rel('Bench minors a game', F.benchMinors, 0.12, t.bench / g, true);
  rel('Double minors a game', F.doubleMinors, 0.2, t.doubles / g, true);
  rel('Majors other than fighting, and match penalties, a 100 games', F.otherMajorsPer100, 0.35, (100 * t.majors) / g, true);
  rel('Game misconducts a 100 games', F.gameMisconductsPer100, 0.35, (100 * t.gam) / g, true);
  rel('Penalty shots a 100 games', F.penaltyShotsPer100, 0.35, (100 * t.shots) / g, true);
  rel('Goalies\' penalties a 100 games', F.goalieCallsPer100, 0.35, (100 * t.goalies) / g, true);

  const re = real();
  for (const key of Object.keys(F.callShares)) {
    const [k, type, min] = key.split('|') as [string, CallType, string];
    const label = callLabel(k, type, Number(min));
    rel(`Call: ${label}`, (100 * (re.byKey[key] ?? 0)) / re.total, 0.12, (100 * (labels.get(label) ?? 0)) / t.calls, true, '%');
  }
  for (let p = 0; p < 3; p++) pts(`Calls in period ${p + 1}`, F.callsByPeriod[p]!, 1.5, (100 * byPeriod[p]!) / t.calls, true);
  pts('Defencemen\'s share of players\' calls', F.defenceShare, 2, (100 * t.d) / (t.d + t.f), true);
  for (const r of SEASON_ROWS) bar(`A season of the real league: ${r.name}`, r.real, r.low, r.high, NaN, false);
  return { games: g, bars, scrums: t.scrums / g, blowout: gapSecs[0]! > 0 && gapSecs[1]! > 0 && gapRough[0]! > 0 ? gapRough[1]! / gapSecs[1]! / (gapRough[0]! / gapSecs[0]!) : NaN };
}

const num = (x: number): string => (Number.isNaN(x) ? 'n/a' : Math.abs(x) >= 100 ? x.toFixed(0) : Math.abs(x) >= 10 ? x.toFixed(1) : x.toFixed(3));

/** The bars as a markdown table. */
export function table(bars: Bar[]): string {
  const out = ['| bar | real | band | sim | status |', '|---|---:|---:|---:|:-:|'];
  for (const b of bars) {
    const ok = inBand(b);
    out.push(`| ${b.name} | ${num(b.real)}${b.unit} | ${num(b.low)}–${num(b.high)} | ${num(b.sim)}${b.unit && !Number.isNaN(b.sim) ? b.unit : ''} | ${b.due ? (ok ? 'in' : '**OUT**') : 'read elsewhere'} |`);
  }
  return out.join('\n');
}

/** Sets a TUNING number by dotted path: under TUNING.penalties (`rough.perSecond`), or from the top when it starts with `heat.` or `fights.`. */
function setTuning(path: string, value: number): void {
  const parts = path.split('.');
  let o = (parts[0] === 'heat' || parts[0] === 'fights' ? TUNING : TUNING.penalties) as unknown as Record<string, unknown>;
  for (const p of parts.slice(0, -1)) o = o[p] as Record<string, unknown>;
  const last = parts[parts.length - 1]!;
  if (typeof o[last] !== 'number') throw new Error(`TUNING ${path} is not a number`);
  o[last] = value;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  let n = 20000;
  const set: string[] = [];
  for (const arg of process.argv.slice(2)) {
    const [k, v] = arg.split('=');
    if (k === undefined || v === undefined) { n = Number(arg); continue; }
    if (k === 'games') n = Number(v); else { setTuning(k, Number(v)); set.push(arg); }
  }
  const t0 = performance.now();
  const { games, bars, scrums, blowout } = playPenalties(n);
  console.log(`Penalty scorecard: ${games} games, NHL ${PENALTY_FACTS.games} real games${set.length ? `; set: ${set.join(' ')}` : ''}; ${((performance.now() - t0) / 1000).toFixed(1)} s\n`);
  console.log(table(bars));
  const due = bars.filter((b) => b.due), out = due.filter((b) => !inBand(b));
  console.log(`\n${due.length - out.length} of ${due.length} bars in${out.length ? `; out: ${out.map((b) => b.name).join('; ')}` : ''} (${bars.length - due.length} season rows read by npm run season:penalties); scrums ${scrums.toFixed(3)} a game (real ${(MOMENTS.scrum.reduce((x, m) => x + m.n, 0) / PENALTY_FACTS.games).toFixed(3)})`);
  console.log(`information (no band): in the third period the sim's rough whistles (scrums and fights) a second at a gap of three goals or more over the rate at a gap of 0 or 1: ${blowout.toFixed(2)} (the data's: 2.51)`);
}
