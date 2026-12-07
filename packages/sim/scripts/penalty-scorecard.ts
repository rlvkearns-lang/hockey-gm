/**
 * The penalty scorecard: plays N games (default 20,000) between the stats scorecard's clubs (scorecard.ts league()) and
 * prints every bar of the design's table (docs/superpowers/specs/2026-12-07-penalties-real-design.md, "The bars") with the
 * real number, the band, the sim's reading, and in or out. A bar that needs what a later task builds (fights, the penalty
 * shot, the season rows) is printed marked "not yet due" and does not count.
 *
 *   npm run sim:penalties -- [games=20000] [name=value ...]
 *
 * `name=value` sets a TUNING.penalties number for the run (a dotted path: `rough.perSecond=0.0001`), to fit by hand.
 *
 * The share of each call and the calls by period are read on the part of the real table the sim draws so far: moments of
 * the call and scrum families with no penalty shot ("the basis"; fights come in Task 3, when it becomes the whole table).
 */
import { pathToFileURL } from 'node:url';
import { simulateQuick } from '../src/game';
import { callLabel, MOMENTS, PENALTY_FACTS, type CallItem, type CallType } from '../src/penalty-data';
import { referenceRow } from '../src/reference';
import { TUNING } from '../src/tuning';
import { league, round } from './scorecard';

export type Bar = { name: string; real: number; low: number; high: number; sim: number; due: boolean; unit: string };

const F = PENALTY_FACTS;
const hasShot = (m: { a: CallItem[]; b: CallItem[] }): boolean => [...m.a, ...m.b].some((c) => c.type === 'PS');
const keyOf = (c: CallItem): string => `${c.key}|${c.type}|${c.minutes}`;
const NOT_BY_SHARE = new Set(['fighting|MAJ|5', 'instigator|MIN|2', 'instigator-misconduct|MIS|10', 'misconduct|MIS|10']);

/** The real count of each call, in total and by period, in the moments the sim draws (the basis). */
function basis(): { byKey: Record<string, number>; total: number; byPeriod: number[] } {
  const byKey: Record<string, number> = {};
  const byPeriod = [0, 0, 0, 0];
  let total = 0;
  for (const m of [...MOMENTS.call, ...MOMENTS.scrum]) {
    if (hasShot(m)) continue;
    for (const c of [...m.a, ...m.b]) {
      byKey[keyOf(c)] = (byKey[keyOf(c)] ?? 0) + m.n;
      total += m.n;
      for (let i = 0; i < 4; i++) byPeriod[i]! += m.byPeriod[i]!;
    }
  }
  return { byKey, total, byPeriod };
}

/** Plays `n` games (whole rounds, at least n) from seed 1; returns every bar. */
export function playPenalties(n = 20000): { games: number; bars: Bar[] } {
  const clubs = league();
  const goalie = new Set<string>(), defence = new Set<string>();
  for (const c of clubs) for (const p of c.players) {
    if (p.position === 'G') goalie.add(p.id);
    if (p.position === 'LD' || p.position === 'RD') defence.add(p.id);
  }
  const labels = new Map<string, number>();
  const t = { pp: 0, pim: 0, minor: 0, bench: 0, doubles: 0, majors: 0, gam: 0, mis: 0, shots: 0, goalies: 0, d: 0, f: 0, calls: 0, fights: 0, withFight: 0, twoFights: 0 };
  const byPeriod = [0, 0, 0, 0];
  const fightPeriod = [0, 0, 0];
  let g = 0;
  const rounds = Math.ceil(n / 16);
  for (let r = 0; r < rounds; r++) {
    for (const [hi, ai] of round(r)) {
      const res = simulateQuick({ home: clubs[hi]!, away: clubs[ai]!, seed: ++g, kind: 'regular' });
      for (const s of ['home', 'away'] as const) { t.pp += res.team[s].ppOpportunities; t.pim += res.team[s].pim; }
      let fights = 0;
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
        if (kind === 'fight') { fights++; if (p.period <= 3) fightPeriod[p.period - 1]!++; }
        if (p.player !== '') { if (goalie.has(p.player)) t.goalies++; else if (defence.has(p.player)) t.d++; else t.f++; }
      }
      // A fight is two fighting majors.
      fights = Math.floor(fights / 2);
      t.fights += fights;
      if (fights >= 1) t.withFight++;
      if (fights >= 2) t.twoFights++;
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
  rel('All penalty minutes', F.pimPerTeamGame, 0.06, t.pim / tg, false);
  rel('Fights a game', F.fights, 0.1, t.fights / g, false);
  pts('Games with a fight', F.gamesWithFight, 2.5, (100 * t.withFight) / g, false);
  pts('Games with two or more fights', F.gamesWithTwoFights, 1.5, (100 * t.twoFights) / g, false);
  const fp = fightPeriod.reduce((x, y) => x + y, 0);
  for (let p = 0; p < 3; p++) pts(`Fights in period ${p + 1}`, F.fightsByPeriod[p]!, 4, fp === 0 ? 0 : (100 * fightPeriod[p]!) / fp, false);
  rel('Misconducts a game', F.misconducts, 0.15, t.mis / g, false);
  rel('Bench minors a game', F.benchMinors, 0.12, t.bench / g, true);
  rel('Double minors a game', F.doubleMinors, 0.2, t.doubles / g, true);
  rel('Majors other than fighting, and match penalties, a 100 games', F.otherMajorsPer100, 0.35, (100 * t.majors) / g, true);
  rel('Game misconducts a 100 games', F.gameMisconductsPer100, 0.35, (100 * t.gam) / g, false);
  rel('Penalty shots a 100 games', F.penaltyShotsPer100, 0.35, (100 * t.shots) / g, false);
  rel('Goalies\' penalties a 100 games', F.goalieCallsPer100, 0.35, (100 * t.goalies) / g, true);

  const b = basis();
  for (const key of Object.keys(F.callShares)) {
    const [k, type, min] = key.split('|') as [string, CallType, string];
    const label = callLabel(k, type, Number(min));
    const real = (100 * (b.byKey[key] ?? 0)) / b.total;
    rel(`Call: ${label}`, real, 0.12, (100 * (labels.get(label) ?? 0)) / t.calls, !NOT_BY_SHARE.has(key), '%');
  }
  for (let p = 0; p < 3; p++) pts(`Calls in period ${p + 1}`, F.callsByPeriod[p]!, 1.5, (100 * byPeriod[p]!) / t.calls, true);
  pts('Defencemen\'s share of players\' calls', F.defenceShare, 2, (100 * t.d) / (t.d + t.f), true);
  const season = (name: string, real: number, low: number, high: number) => bar(`A season of the real league: ${name}`, real, low, high, NaN, false);
  season('most fights by a player', F.mostFights, 8, 13);
  season('players with a fight', F.playersWithFight, 230, 340);
  season('players with five or more', F.playersWithFiveFights, 25, 50);
  season('most penalty minutes', F.mostPim, 120, 185);
  season('tenth most', F.tenthPim, 90, 125);
  return { games: g, bars };
}

const num = (x: number): string => (Number.isNaN(x) ? 'n/a' : Math.abs(x) >= 100 ? x.toFixed(0) : Math.abs(x) >= 10 ? x.toFixed(1) : x.toFixed(3));

/** The bars as a markdown table. */
export function table(bars: Bar[]): string {
  const out = ['| bar | real | band | sim | status |', '|---|---:|---:|---:|:-:|'];
  for (const b of bars) {
    const inBand = b.sim >= b.low && b.sim <= b.high;
    out.push(`| ${b.name} | ${num(b.real)}${b.unit} | ${num(b.low)}–${num(b.high)} | ${num(b.sim)}${b.unit && !Number.isNaN(b.sim) ? b.unit : ''} | ${b.due ? (inBand ? 'in' : '**OUT**') : `not yet due${inBand ? ' (in)' : ''}`} |`);
  }
  return out.join('\n');
}

/** Sets a TUNING.penalties number by dotted path (`rough.perSecond`). */
function setTuning(path: string, value: number): void {
  const parts = path.split('.');
  let o = TUNING.penalties as unknown as Record<string, unknown>;
  for (const p of parts.slice(0, -1)) o = o[p] as Record<string, unknown>;
  const last = parts[parts.length - 1]!;
  if (typeof o[last] !== 'number') throw new Error(`TUNING.penalties.${path} is not a number`);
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
  const { games, bars } = playPenalties(n);
  console.log(`Penalty scorecard: ${games} games, NHL ${PENALTY_FACTS.games} real games${set.length ? `; set: ${set.join(' ')}` : ''}; ${((performance.now() - t0) / 1000).toFixed(1)} s\n`);
  console.log(table(bars));
  const due = bars.filter((b) => b.due), out = due.filter((b) => !(b.sim >= b.low && b.sim <= b.high));
  console.log(`\n${due.length - out.length} of ${due.length} due bars in${out.length ? `; out: ${out.map((b) => b.name).join('; ')}` : ''} (${bars.length - due.length} not yet due)`);
}
