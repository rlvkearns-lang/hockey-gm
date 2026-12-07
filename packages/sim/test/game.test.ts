import { describe, expect, it } from 'vitest';
import type { Side } from '@hockey/engine';
import { simulateQuick, createRng } from '../src/index';
import { buildLineup, type Lineup } from '../src/deploy';
import type { SimResult, SimSetup, SimTeam } from '../src/types';
import { averageTeam, renamed } from './helpers';
import { trace, type TraceStretch } from '../src/trace';
import { referenceRow, type ReferenceKey } from '../src/reference';
import { league, round } from '../scripts/scorecard';

const HOME = averageTeam(1, 'Home', 'HOM');
const AWAY = averageTeam(2, 'Away', 'AWY');
const setup = (seed: number, home: SimTeam = HOME, away: SimTeam = AWAY): SimSetup => ({ home, away, seed, kind: 'regular' });
const SIDES: Side[] = ['home', 'away'];

/** The game of `s` played again with the stretch trace on. */
function traced(s: SimSetup): { result: SimResult; stretches: TraceStretch[] } {
  const stretches: TraceStretch[] = [];
  trace.hook = (x) => { stretches.push(x); };
  try { return { result: simulateQuick(s), stretches }; } finally { trace.hook = null; }
}

/** Every invariant one result must hold; ice time, plus/minus and goalie time are checked exactly against the stretch trace. */
function checkResult(r: SimResult, s: SimSetup): void {
  const { result, stretches } = traced(s);
  expect(result, 'the trace changes nothing').toEqual(r);
  for (const side of SIDES) {
    const team = s[side];
    const dressed = new Set(team.players.filter((p) => !(team.scratches ?? []).includes(p.id)).map((p) => p.id));
    const lines = r.skaters.filter((l) => l.side === side);
    for (const l of lines) expect(dressed.has(l.id), `${l.id} dressed`).toBe(true);
    const sum = (k: 'goals' | 'shots' | 'hits' | 'blocks' | 'attempts' | 'giveaways' | 'takeaways' | 'faceoffsWon') => lines.reduce((a, l) => a + l[k], 0);
    expect(r.team[side].goals).toBe(sum('goals'));
    expect(r.team[side].shots).toBe(sum('shots'));
    expect(r.team[side].hits).toBe(sum('hits'));
    expect(r.team[side].blocks).toBe(sum('blocks'));
    expect(r.team[side].attempts).toBe(sum('attempts'));
    expect(r.team[side].faceoffsWon).toBe(sum('faceoffsWon'));
    // A shootout win adds one to the score and to no player's goals.
    expect(r.score[side]).toBe(r.team[side].goals + (r.decidedIn === 'shootout' && r.winner === side ? 1 : 0));
  }

  // From the trace: each stretch has 3 to 6 different men a side; the game's clock adds up.
  const toi = new Map<string, { all: number; pp: number; sh: number; pm: number }>();
  for (const l of r.skaters) toi.set(l.id, { all: 0, pp: 0, sh: 0, pm: 0 });
  const goalieToi = { home: 0, away: 0 };
  const traceGoals = [];
  const perPeriod = new Map<number, number>();
  for (const x of stretches) {
    expect(x.start).toBeCloseTo(perPeriod.get(x.period) ?? 0, 6);
    perPeriod.set(x.period, (perPeriod.get(x.period) ?? 0) + x.played);
    for (const side of SIDES) {
      const on = x[side];
      expect(new Set(on).size).toBe(on.length);
      expect(on.length).toBeGreaterThanOrEqual(3);
      expect(on.length).toBeLessThanOrEqual(6);
      const strength = side === 'home' ? x.homeStrength : x.awayStrength;
      for (const id of on) {
        const t = toi.get(id)!;
        expect(t, `${id} on the ice is in the box score`).toBeDefined();
        t.all += x.played;
        if (strength === 'powerPlay') t.pp += x.played; else if (strength === 'shortHanded') t.sh += x.played;
      }
      if (!(side === 'home' ? x.homePulled : x.awayPulled)) goalieToi[side] += x.played;
    }
    if (x.goal !== null) {
      traceGoals.push(x.goal);
      const scorers = x[x.goal.side], against = x[x.goal.side === 'home' ? 'away' : 'home'];
      expect(scorers).toContain(x.goal.scorer);
      for (const a of x.goal.assists) expect(scorers).toContain(a);
      expect(x.goal.emptyNet).toBe(x.goal.side === 'home' ? x.awayPulled : x.homePulled);
      expect(x.goal.strength).toBe(x.goal.side === 'home' ? x.homeStrength : x.awayStrength);
      if (x.goal.strength !== 'powerPlay') {
        for (const id of scorers) toi.get(id)!.pm++;
        for (const id of against) toi.get(id)!.pm--;
      }
    }
  }
  // Goals of play end a stretch (the trace has them); a penalty shot's goal is scored at a whistle, so it is in r.goals only.
  expect(traceGoals).toEqual(r.goals.filter((g) => !g.penaltyShot));
  for (const g of r.goals.filter((x) => x.penaltyShot)) {
    expect(g.assists).toEqual([]);
    expect(g.strength).toBe('even');
  }
  // Sudden death: an overtime period holds one goal at most (a penalty shot's too), and the game ends with it.
  for (let p = 4; p <= r.periods; p++) expect(r.goals.filter((g) => g.period === p).length).toBeLessThanOrEqual(1);
  // A man ejected (game misconduct, match penalty) has no ice time after the whistle that ejected him.
  const gone = new Set<string>();
  for (const x of stretches) {
    for (const id of [...x.home, ...x.away]) expect(gone.has(id), `${id} on the ice after his ejection`).toBe(false);
    for (const p of x.penalties) if (p.ejected) gone.add(p.player);
  }
  expect(gone.size).toBe(r.penalties.filter((p) => p.ejected).length);
  // Regulation periods run twenty minutes; regular-season overtime at most five, a playoff one at most twenty, and an
  // overtime that ended on a goal ended at that goal.
  expect([...perPeriod.keys()]).toEqual(Array.from({ length: r.periods }, (_, i) => i + 1));
  for (const [p, secs] of perPeriod) {
    if (p <= 3) expect(secs).toBeCloseTo(1200, 6);
    else if (p < r.periods || r.decidedIn === 'shootout') expect(secs).toBeCloseTo(s.kind === 'regular' ? 300 : 1200, 6);
    else expect(secs).toBeLessThanOrEqual((s.kind === 'regular' ? 300 : 1200) + 1e-6);
  }
  for (const l of r.skaters) {
    const t = toi.get(l.id)!;
    expect(l.toi).toBeCloseTo(t.all, 6);
    expect(l.toiPp).toBeCloseTo(t.pp, 6);
    expect(l.toiSh).toBeCloseTo(t.sh, 6);
    expect(l.plusMinus, `${l.id} plus/minus`).toBe(t.pm);
  }
  for (const g of r.goalies) expect(g.toi).toBeCloseTo(goalieToi[g.side], 6);

  const ids = new Map(r.skaters.map((l) => [l.id, l.side]));
  for (const g of r.goals) {
    expect(ids.get(g.scorer)).toBe(g.side);
    expect(g.assists.length).toBeLessThanOrEqual(2);
    expect(new Set(g.assists).size).toBe(g.assists.length);
    expect(g.assists).not.toContain(g.scorer);
    for (const a of g.assists) expect(ids.get(a)).toBe(g.side);
  }
  expect(r.goals.length).toBe(r.score.home + r.score.away - (r.decidedIn === 'shootout' ? 1 : 0));
  for (const g of r.goalies) expect(g.saves + g.goalsAgainst).toBe(g.shotsAgainst);
  expect(r.score[r.winner]).toBeGreaterThan(r.score[r.winner === 'home' ? 'away' : 'home']);
  expect(r.stars).toHaveLength(3);
  const everyone = [...r.skaters.map((l) => l.id), ...r.goalies.map((l) => l.id)];
  expect(new Set(everyone).size, 'no man listed twice').toBe(everyone.length);
}

/** The ids of everyone in a line-up (skaters in lines and pairs, and the goalie). */
const lineupIds = (l: Lineup): string[] => [...l.forwards.flat(), ...l.defence.flat()].map((i) => l.skaters[i]!.id).concat(l.goalie.id);

describe('simulateQuick', () => {
  it('gives the same result for the same setup and seed', () => {
    expect(simulateQuick(setup(7))).toEqual(simulateQuick(setup(7)));
  });

  it('gives different games for different seeds', () => {
    expect(simulateQuick(setup(7))).not.toEqual(simulateQuick(setup(8)));
  });

  it('keeps its box score consistent', () => {
    for (let seed = 1; seed <= 200; seed++) checkResult(simulateQuick(setup(seed)), setup(seed));
  });

  it('passes every invariant over 2,000 games, ejections, fights and penalty shots included', () => {
    let fights = 0, ejections = 0, shots = 0;
    for (let seed = 1; seed <= 2000; seed++) {
      const s = setup(seed);
      const r = simulateQuick(s);
      checkResult(r, s);
      fights += r.penalties.filter((p) => p.kind === 'fight').length;
      ejections += r.penalties.filter((p) => p.ejected).length;
      shots += r.penalties.filter((p) => p.kind === 'shot').length;
    }
    expect(fights).toBeGreaterThan(0);
    expect(ejections).toBeGreaterThan(0);
    expect(shots).toBeGreaterThan(0);
  });

  it('gives NHL-like numbers over 20,000 games in the scorecard league', () => {
    // Task 3 fix round 1: this check ran on HOME against its twin, the most high-event of 40 generated clubs (twin pairs
    // run 2.64 to 3.67 goals a team a game, median 3.15); it now runs on the scorecard's league of average clubs with the
    // scorecard's spread, with the NHL reference bands. 20,000 games because at fewer the home-win share's sampling
    // noise is as wide as its band. The schedule gives every club as many home as away games, so the home-win share
    // still measures home ice.
    const clubs = league();
    let goals = 0, shots = 0, homeWins = 0, firstToi = 0, fourthToi = 0, n = 0;
    const toiOf = (r: SimResult, ids: string[]) => ids.reduce((a, id) => a + (r.skaters.find((l) => l.id === id)?.toi ?? 0), 0) / ids.length;
    const N = 20000;
    for (let k = 0; n < N; k++) {
      for (const [hi, ai] of round(k)) {
        const home = clubs[hi]!, away = clubs[ai]!;
        const r = simulateQuick(setup(++n, home, away));
        goals += r.team.home.goals + r.team.away.goals;
        shots += r.team.home.shots + r.team.away.shots;
        if (r.winner === 'home') homeWins++;
        if (n <= 500) for (const c of [home, away]) { firstToi += toiOf(r, c.lines.forwards[0]!); fourthToi += toiOf(r, c.lines.forwards[3]!); }
      }
    }
    const perTeam = (x: number) => x / (2 * n);
    const inBand = (key: ReferenceKey, x: number) => {
      const ref = referenceRow(key);
      expect(x, key).toBeGreaterThanOrEqual(ref.low);
      expect(x, key).toBeLessThanOrEqual(ref.high);
    };
    console.log(`league: goals ${perTeam(goals).toFixed(3)}, shots ${perTeam(shots).toFixed(2)}, home wins ${((100 * homeWins) / n).toFixed(1)}% over ${n} games`);
    inBand('goals', perTeam(goals));
    inBand('shots', perTeam(shots));
    expect(firstToi).toBeGreaterThan(fourthToi);
    inBand('homeWins', (100 * homeWins) / n);
  });
});

describe('deploy', () => {
  it('falls back to a coach-built line-up when the club lines name missing or scratched players', () => {
    const scratched = HOME.lines.forwards[0]![1];
    const broken: SimTeam = {
      ...HOME,
      scratches: [scratched, HOME.lines.defence[1]![0]],
      lines: { ...HOME.lines, forwards: [['ghost-1', ...HOME.lines.forwards[0]!.slice(1)] as [string, string, string], ...HOME.lines.forwards.slice(1)], goalie: 'nobody' },
    };
    const lineup = buildLineup(broken);
    const used = [...lineup.forwards.flat(), ...lineup.defence.flat()].map((i) => lineup.skaters[i]!.id);
    expect(used).not.toContain('ghost-1');
    expect(used).not.toContain(scratched);
    // 16 skaters left (11 F, 5 D): four lines and two pairs, nobody twice.
    expect(lineup.forwards).toHaveLength(4);
    expect(lineup.defence).toHaveLength(2);
    expect(new Set(lineupIds(lineup)).size).toBe(lineupIds(lineup).length);
    for (const l of lineup.forwards) expect(new Set(l).size).toBe(3);
    for (const p of lineup.defence) expect(new Set(p).size).toBe(2);
    expect(lineup.goalie.goalie).not.toBeNull();
    expect(lineup.notes.length).toBeGreaterThan(0);
    const s = setup(3, broken);
    checkResult(simulateQuick(s), s);
  });

  it('plays a short roster (11 forwards, 5 defencemen, one goalie) without listing a man twice', () => {
    const fwd = HOME.players.filter((p) => ['C', 'LW', 'RW'].includes(p.position)).slice(0, 11);
    const def = HOME.players.filter((p) => ['LD', 'RD'].includes(p.position)).slice(0, 5);
    const g = HOME.players.filter((p) => p.position === 'G').slice(0, 1);
    const short: SimTeam = { ...HOME, players: [...fwd, ...def, ...g], lines: { forwards: [], defence: [], goalie: '' } };
    const lineup = buildLineup(short);
    const ids = lineupIds(lineup);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(17); // four lines and two pairs: all 16 skaters, plus the goalie
    for (let seed = 1; seed <= 20; seed++) {
      const s = setup(seed, short);
      const r = simulateQuick(s);
      checkResult(r, s);
      expect(r.skaters.filter((l) => l.side === 'home').length).toBe(16);
    }
  });

  it('puts a skater in net when both goalies are scratched, and he does not also skate', () => {
    const goalies = HOME.players.filter((p) => p.position === 'G').map((p) => p.id);
    const noGoalie: SimTeam = { ...HOME, scratches: goalies };
    const lineup = buildLineup(noGoalie);
    const ids = lineupIds(lineup);
    expect(new Set(ids).size).toBe(ids.length);
    expect(goalies).not.toContain(lineup.goalie.id);
    expect(lineup.notes.join(' ')).toMatch(/goalie/);
    for (let seed = 1; seed <= 20; seed++) {
      const s = setup(seed, noGoalie);
      const r = simulateQuick(s);
      checkResult(r, s);
      expect(r.goalies.find((g) => g.side === 'home')!.id).toBe(lineup.goalie.id);
    }
  });

  it('ices whoever exists (6 defencemen, 2 goalies, no forwards) as a legal line-up', () => {
    const team: SimTeam = { ...HOME, players: HOME.players.filter((p) => ['LD', 'RD', 'G'].includes(p.position)) };
    const lineup = buildLineup(team);
    const ids = lineupIds(lineup);
    expect(new Set(ids).size).toBe(ids.length);
    for (const l of lineup.forwards) expect(l).toHaveLength(3);
    for (const p of lineup.defence) expect(p).toHaveLength(2);
    const s = setup(6, team);
    checkResult(simulateQuick(s), s);
  });

  it('throws one clear error naming the club when fewer than five skaters or nobody is dressed', () => {
    const four: SimTeam = { ...HOME, players: HOME.players.filter((p) => p.position === 'G').concat(HOME.players.filter((p) => p.position === 'C').slice(0, 4)) };
    expect(() => simulateQuick(setup(1, four))).toThrow(/HOM.*4 skaters/);
    expect(() => simulateQuick(setup(1, { ...HOME, players: HOME.players.filter((p) => p.position === 'G') }))).toThrow(/HOM.*0 skaters/);
    expect(() => simulateQuick(setup(1, { ...HOME, scratches: HOME.players.map((p) => p.id) }))).toThrow(/HOM.*nobody dressed/);
  });

  it('keeps a club line-up when it is usable', () => {
    const lineup = buildLineup(HOME);
    expect(lineup.notes).toEqual([]);
    expect(lineup.forwards.map((l) => l.map((i) => lineup.skaters[i]!.id))).toEqual(HOME.lines.forwards);
  });
});

describe('createRng', () => {
  it('is deterministic and in range', () => {
    const a = createRng(42), b = createRng(42);
    for (let i = 0; i < 100; i++) {
      const x = a.next();
      expect(x).toBe(b.next());
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
    expect(a.int(5)).toBeLessThan(5);
    expect(a.pick(['x', 'y'], [0, 1])).toBe('y');
    let sum = 0;
    for (let i = 0; i < 20000; i++) sum += a.poisson(2.5);
    expect(sum / 20000).toBeCloseTo(2.5, 1);
  });
});
