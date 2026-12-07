/**
 * Penalties, power plays and penalty kills, the pulled goalie and empty-net goals (Task 2). The league-wide bands are
 * measured over 2,000 games between two average clubs; the printed line is the task report's table.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import type { PlayerDef, Side } from '@hockey/engine';
import { coachUnits, simulateQuick } from '../src/index';
import { buildLineup } from '../src/deploy';
import { composeUnit, teamUnits } from '../src/units';
import { trace, type TraceStretch } from '../src/trace';
import { referenceRow, type ReferenceKey } from '../src/reference';
import { league, round } from '../scripts/scorecard';
import { newBox, release, type Penalty } from '../src/penalties';
import { TUNING } from '../src/tuning';
import type { SimResult, SimTeam } from '../src/types';
import { averageTeam, withAttr } from './helpers';

const HOME = averageTeam(1, 'Home', 'HOM');
const AWAY = averageTeam(2, 'Away', 'AWY');
const N = 2000;
const SIDES: Side[] = ['home', 'away'];
const other = (s: Side): Side => (s === 'home' ? 'away' : 'home');

let games: SimResult[] = [];
beforeAll(() => {
  games = [];
  for (let seed = 1; seed <= N; seed++) games.push(simulateQuick({ home: HOME, away: AWAY, seed, kind: 'regular' }));
});

const withAll = (team: SimTeam, attr: string, value: number): SimTeam => ({
  ...team, players: team.players.map((p) => (p.position === 'G' ? p : { ...p, attrs: { ...p.attrs, [attr]: value } })),
});

/** Power-play opportunities and goals of the home side over `n` games against AWAY. */
function powerPlay(home: SimTeam, n: number): { opp: number; goals: number; pct: number } {
  let opp = 0, goals = 0;
  for (let seed = 1; seed <= n; seed++) {
    const r = simulateQuick({ home, away: AWAY, seed, kind: 'regular' });
    opp += r.team.home.ppOpportunities;
    goals += r.team.home.ppGoals;
  }
  return { opp, goals, pct: goals / opp };
}

describe('special teams over 2,000 games between average clubs', () => {
  it('gives NHL-like power plays, short-handed and empty-net goals', () => {
    // Task 3 fix round 1: this check ran on HOME against AWAY, a pair that draws 7% more power plays than the league; it
    // now runs on 20,000 games of the scorecard's league of average clubs (the scorecard's spread), with the NHL
    // reference bands. 20,000 games because at 2,000 short-handed goals vary by about as much as their band. The other
    // tests here stay on the HOME-AWAY games.
    const clubs = league();
    let pp = 0, ppGoals = 0, sh = 0, en = 0, pim = 0, n = 0;
    for (let k = 0; n < 20000; k++) {
      for (const [hi, ai] of round(k)) {
        const r = simulateQuick({ home: clubs[hi]!, away: clubs[ai]!, seed: ++n, kind: 'regular' });
        for (const s of SIDES) {
          pp += r.team[s].ppOpportunities; ppGoals += r.team[s].ppGoals; sh += r.team[s].shGoals; en += r.team[s].enGoals; pim += r.team[s].pim;
        }
      }
    }
    const perTeam = (x: number) => x / (2 * n);
    console.log(`league: power plays ${perTeam(pp).toFixed(2)}, PP% ${((100 * ppGoals) / pp).toFixed(1)}, SH goals ${perTeam(sh).toFixed(3)}, EN goals ${perTeam(en).toFixed(3)}, PIM ${perTeam(pim).toFixed(2)} a team a game over ${n} games`);
    const inBand = (key: ReferenceKey, x: number) => {
      const ref = referenceRow(key);
      expect(x, key).toBeGreaterThanOrEqual(ref.low);
      expect(x, key).toBeLessThanOrEqual(ref.high);
    };
    inBand('powerPlays', perTeam(pp));
    inBand('powerPlayPct', (100 * ppGoals) / pp);
    inBand('shortHandedGoals', perTeam(sh));
    inBand('emptyNetGoals', perTeam(en));
  });

  it('keeps penalty minutes equal to the penalties called', () => {
    for (const r of games) for (const s of SIDES) {
      const mine = r.penalties.filter((p) => p.side === s);
      expect(r.team[s].pim).toBe(mine.reduce((a, p) => a + p.minutes, 0));
      // Skaters' minutes, the goalie's and the bench's make up the team's (the last two are zero until goalies and benches are called).
      const skaters = r.skaters.filter((l) => l.side === s).reduce((a, l) => a + l.pim, 0);
      const goalies = r.goalies.filter((l) => l.side === s).reduce((a, l) => a + l.pim, 0);
      expect(skaters + goalies + r.team[s].benchPim).toBe(r.team[s].pim);
      for (const p of mine) {
        if (p.player === '') continue; // the bench
        expect([...r.skaters, ...r.goalies].find((l) => l.id === p.player)?.side).toBe(s);
      }
    }
  });

  it('counts power-play opportunities exactly as the design\'s rules give them, whistle by whistle', () => {
    // Computed here from the calls of each whistle (the trace's), not from the engine's books. Per whistle: each side's
    // minor units (a minor and a bench minor one, a double minor two) cancel one for one against the other side's; what is
    // left, and each major other than fighting and each match penalty, is a power play for the other side, unless both
    // sides have one (then nobody is short). One minor a side cancels (four on four, no opportunity). A fighting major, a
    // misconduct, a game misconduct and a penalty shot give none.
    let compared = 0, withMajor = 0;
    for (let seed = 1; seed <= N; seed++) {
      const setup = { home: HOME, away: AWAY, seed, kind: 'regular' as const };
      const stretches: TraceStretch[] = [];
      trace.hook = (x) => { stretches.push(x); };
      let r: SimResult;
      try { r = simulateQuick(setup); } finally { trace.hook = null; }
      const expected = { home: 0, away: 0 };
      for (const x of stretches) {
        if (x.penalties.length === 0) continue;
        const units = { home: 0, away: 0 }, majors = { home: 0, away: 0 };
        for (const p of x.penalties) {
          const k = p.kind ?? 'minor';
          if (k === 'minor' || k === 'double' || k === 'bench') units[p.side] += p.minutes / 2;
          else if (k === 'major' || k === 'match') majors[p.side]++;
        }
        const cancel = Math.min(units.home, units.away);
        const left = { home: units.home - cancel + majors.home, away: units.away - cancel + majors.away };
        if (majors.home + majors.away > 0) withMajor++;
        if (left.home > 0 && left.away > 0) continue;
        expected.away += left.home;
        expected.home += left.away;
      }
      expect(r.team.home.ppOpportunities, `seed ${seed} home`).toBe(expected.home);
      expect(r.team.away.ppOpportunities, `seed ${seed} away`).toBe(expected.away);
      compared++;
    }
    expect(compared).toBe(N);
    expect(withMajor).toBeGreaterThan(0);
  });

  it('calls coincidental minors in pairs: one man a side at the same moment, two minutes each, counting no power play', () => {
    let pairs = 0, calls = 0;
    for (const r of games) {
      calls += r.penalties.length;
      const co = r.penalties.filter((p) => p.coincidental);
      expect(co.length % 2).toBe(0);
      for (let k = 0; k < co.length; k += 2) {
        const [x, y] = [co[k]!, co[k + 1]!];
        expect(x.side).not.toBe(y.side);
        expect([x.period, x.clock, x.minutes]).toEqual([y.period, y.clock, 2]);
        expect(y.minutes).toBe(2);
        pairs++;
      }
    }
    console.log(`coincidental pairs ${(pairs / N).toFixed(3)} a game, ${((200 * pairs) / calls).toFixed(1)}% of penalties`);
    expect(pairs).toBeGreaterThan(0);
  });

  it('never ends a coincidental minor on a power-play goal: the newer minor ends', () => {
    // A coincidental pair (one man a side), then a second home minor (4-on-3 for away), then an away power-play goal:
    // the NHL ends the second home minor (back to 4-on-4), not the home coincidental minor (which would give 4-on-4 and
    // then an extra 5-on-4 when the away coincidental minor ran out).
    const home = newBox(18);
    const pair: Penalty = { who: 3, left: 90, coincidental: true };
    const second: Penalty = { who: 7, left: 115 };
    home.serving.push(pair, second);
    home.count[3] = 1;
    home.count[7] = 1;
    release(home);
    expect(home.serving).toEqual([pair]);
    expect(home.count[7]).toBe(0);
    expect(home.count[3]).toBe(1);
    // With only coincidental minors serving there is no power play, so nothing to release: it stays as it was.
    const only = newBox(18);
    only.serving.push({ who: 2, left: 50, coincidental: true });
    only.count[2] = 1;
    release(only);
    expect(only.serving).toHaveLength(1);
  });

  it('gives power-play time only to a side the other side gave a power play, and short-handed time only to a side that took a penalty', () => {
    for (const r of games) for (const s of SIDES) {
      const took = r.penalties.some((p) => p.side === s), drew = r.penalties.some((p) => p.side === other(s));
      for (const l of r.skaters.filter((x) => x.side === s)) {
        if (!drew) expect(l.toiPp).toBe(0);
        if (!took) expect(l.toiSh).toBe(0);
        expect(l.toiPp + l.toiSh).toBeLessThanOrEqual(l.toi + 1e-6);
      }
    }
  });

  it('labels goals by strength, counts them in the team lines, and moves no plus/minus on a power-play goal', () => {
    let allPp = 0;
    for (const r of games) {
      for (const s of SIDES) {
        const mine = r.goals.filter((g) => g.side === s);
        expect(r.team[s].ppGoals).toBe(mine.filter((g) => g.strength === 'powerPlay').length);
        expect(r.team[s].shGoals).toBe(mine.filter((g) => g.strength === 'shortHanded').length);
        expect(r.team[s].enGoals).toBe(mine.filter((g) => g.emptyNet).length);
        const lines = r.skaters.filter((l) => l.side === s);
        expect(lines.reduce((a, l) => a + l.ppGoals, 0)).toBe(r.team[s].ppGoals);
        expect(lines.reduce((a, l) => a + l.shGoals, 0)).toBe(r.team[s].shGoals);
        // A power-play or short-handed goal comes after a penalty to the other side or to this one.
        for (const g of mine) {
          const at = g.period * 10000 + g.clock;
          if (g.strength === 'powerPlay') expect(r.penalties.some((p) => p.side === other(s) && p.period * 10000 + p.clock <= at)).toBe(true);
          if (g.strength === 'shortHanded') expect(r.penalties.some((p) => p.side === s && p.period * 10000 + p.clock <= at)).toBe(true);
        }
      }
      if (r.goals.length > 0 && r.goals.every((g) => g.strength === 'powerPlay')) {
        allPp++;
        for (const l of r.skaters) expect(l.plusMinus).toBe(0);
      }
    }
    expect(allPp).toBeGreaterThan(0);
  });

  it('charges no goalie for an empty-net goal', () => {
    for (const r of games) for (const s of SIDES) {
      const against = r.goals.filter((g) => g.side === other(s));
      const goalie = r.goalies.find((g) => g.side === s)!;
      expect(goalie.goalsAgainst).toBe(against.filter((g) => !g.emptyNet).length);
      // A goalie pulled for an extra attacker is in net less than the game.
      if (against.some((g) => g.emptyNet) && r.decidedIn === 'regulation') expect(goalie.toi).toBeLessThan(3600);
    }
  });

  it('calls more penalties on a club of all-30 discipline than on one of all-90', () => {
    const count = (home: SimTeam) => {
      let n = 0;
      for (let seed = 1; seed <= 1000; seed++) n += simulateQuick({ home, away: AWAY, seed, kind: 'regular' }).penalties.filter((p) => p.side === 'home').length;
      return n / 1000;
    };
    const lo = count(withAll(HOME, 'discipline', 30)), hi = count(withAll(HOME, 'discipline', 90));
    console.log(`penalties a game: discipline 30 ${lo.toFixed(2)}, 90 ${hi.toFixed(2)}`);
    expect(lo).toBeGreaterThan(1.5 * hi);
  });
});

describe('special-teams units', () => {
  it('gives the first power-play and kill units their TUNING share of the special-teams time', () => {
    const u = coachUnits(HOME);
    const time = { pp: [0, 0], pk: [0, 0] };
    /** Which of two units `on` is (the one it shares more men with). */
    const which = (on: string[], units: string[][]) => (on.filter((id) => units[0]!.includes(id)).length >= on.filter((id) => units[1]!.includes(id)).length ? 0 : 1);
    trace.hook = (x) => {
      if (x.homePulled || x.awayPulled) return;
      if (x.homeStrength === 'powerPlay' && x.home.length === 5) time.pp[which(x.home, u.powerPlay)]! += x.played;
      if (x.homeStrength === 'shortHanded' && x.home.length === 4) time.pk[which(x.home, u.penaltyKill)]! += x.played;
    };
    try {
      for (let seed = 1; seed <= 1000; seed++) simulateQuick({ home: HOME, away: AWAY, seed, kind: 'regular' });
    } finally { trace.hook = null; }
    const pp1 = time.pp[0]! / (time.pp[0]! + time.pp[1]!), pk1 = time.pk[0]! / (time.pk[0]! + time.pk[1]!);
    console.log(`first unit's share: power play ${pp1.toFixed(3)} (TUNING ${TUNING.units.shares.powerPlay[0]}), kill ${pk1.toFixed(3)} (TUNING ${TUNING.units.shares.penaltyKill[0]})`);
    expect(Math.abs(pp1 - TUNING.units.shares.powerPlay[0])).toBeLessThan(0.02);
    expect(Math.abs(pk1 - TUNING.units.shares.penaltyKill[0])).toBeLessThan(0.02);
  });

  it('has the coach pick two power-play units of five, two kill units of four and three overtime trios, nobody twice in a unit', () => {
    const u = coachUnits(HOME);
    const pos = new Map(HOME.players.map((p) => [p.id, p.position]));
    const isD = (id: string) => pos.get(id) === 'LD' || pos.get(id) === 'RD';
    expect(u.powerPlay.map((x) => x.length)).toEqual([5, 5]);
    expect(u.penaltyKill.map((x) => x.length)).toEqual([4, 4]);
    expect(u.overtime.map((x) => x.length)).toEqual([3, 3, 3]);
    for (const unit of [...u.powerPlay, ...u.penaltyKill, ...u.overtime]) expect(new Set(unit).size).toBe(unit.length);
    expect(u.powerPlay[0]!.filter(isD)).toHaveLength(1);
    expect(u.powerPlay[1]!.filter(isD)).toHaveLength(2);
    for (const unit of u.penaltyKill) expect(unit.filter(isD)).toHaveLength(2);
    for (const unit of u.overtime) expect(unit.filter(isD)).toHaveLength(1);
    for (const id of [...u.powerPlay.flat(), ...u.penaltyKill.flat(), ...u.overtime.flat()]) expect(pos.get(id)).not.toBe('G');
  });

  it("keeps the club's own units when usable, replaces a man not dressed, and falls back to the coach for a misshapen list", () => {
    const coach = coachUnits(HOME);
    const own = { powerPlay: [coach.powerPlay[1]!, coach.powerPlay[0]!], penaltyKill: coach.penaltyKill, overtime: coach.overtime };
    const kept = teamUnits({ ...HOME, units: own }, buildLineup(HOME));
    const lineup = buildLineup(HOME);
    const ids = (u: number[][]) => u.map((x) => x.map((i) => lineup.skaters[i]!.id));
    expect(ids(kept.pp)).toEqual(own.powerPlay);
    expect(kept.notes).toEqual([]);

    const gone = own.powerPlay[0]![0]!;
    const scratched: SimTeam = { ...HOME, scratches: [gone], units: { ...own, penaltyKill: [['x', 'y']] } };
    const l2 = buildLineup(scratched);
    const fixed = teamUnits(scratched, l2);
    const pp = fixed.pp.map((x) => x.map((i) => l2.skaters[i]!.id));
    expect(pp[0]).not.toContain(gone);
    expect(new Set(pp[0]).size).toBe(5);
    expect(fixed.pk.map((x) => x.length)).toEqual([4, 4]);
    expect(fixed.notes.join(' ')).toMatch(/power play/);
    expect(fixed.notes.join(' ')).toMatch(/penalty kill/);
  });

  it('ices a legal kill with two men in the box and only five defencemen dressed', () => {
    const fwd = HOME.players.filter((p) => ['C', 'LW', 'RW'].includes(p.position)).slice(0, 11);
    const def = HOME.players.filter((p) => ['LD', 'RD'].includes(p.position)).slice(0, 5);
    const g = HOME.players.filter((p) => p.position === 'G').slice(0, 1);
    const short: SimTeam = { ...HOME, players: [...fwd, ...def, ...g] as PlayerDef[], lines: { forwards: [], defence: [], goalie: '' } };
    const lineup = buildLineup(short);
    const units = teamUnits(short, lineup);
    const isD = lineup.skaters.map((p) => p.position === 'LD' || p.position === 'RD');
    // Box both defencemen of the first kill unit: the kill of three still has two defencemen, nobody twice, nobody boxed.
    for (const unit of units.pk) {
      const box = new Array<number>(lineup.skaters.length).fill(0);
      for (const i of unit.filter((x) => isD[x]!)) box[i] = 1;
      const on = composeUnit(unit, 3, box, units.rank.pk, isD, 'pk');
      expect(on).toHaveLength(3);
      expect(new Set(on).size).toBe(3);
      for (const i of on) expect(box[i]).toBe(0);
      expect(on.filter((i) => isD[i]!)).toHaveLength(2);
    }
    for (let seed = 1; seed <= 300; seed++) {
      const r = simulateQuick({ home: short, away: AWAY, seed, kind: seed % 2 === 0 ? 'regular' : 'playoff' });
      expect(r.score.home).not.toBe(r.score.away);
    }
  });

  it('plays on with only five skaters, undisciplined, three of them in the box at times', () => {
    const five: SimTeam = withAll({
      ...HOME,
      players: [...HOME.players.filter((p) => ['C', 'LW', 'RW'].includes(p.position)).slice(0, 3), ...HOME.players.filter((p) => ['LD', 'RD'].includes(p.position)).slice(0, 2), ...HOME.players.filter((p) => p.position === 'G').slice(0, 1)],
      lines: { forwards: [], defence: [], goalie: '' },
    }, 'discipline', 1);
    let pens = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const r = simulateQuick({ home: five, away: AWAY, seed, kind: seed % 2 === 0 ? 'regular' : 'playoff' });
      expect(r.score.home).not.toBe(r.score.away);
      pens += r.penalties.filter((p) => p.side === 'home').length;
      for (const l of r.skaters.filter((x) => x.side === 'home')) expect(l.toi).toBeLessThanOrEqual(3600 + 1200 * Math.max(0, r.periods - 3) + 1e-6);
    }
    expect(pens / 300).toBeGreaterThan(4);
  });

  it("gives the power play's point man a part: his passing and slap shot raise its success", () => {
    const units = coachUnits(HOME);
    const pos = new Map(HOME.players.map((p) => [p.id, p.position]));
    const d = units.powerPlay[0]!.find((id) => pos.get(id) === 'LD' || pos.get(id) === 'RD')!;
    const at = (v: number) => powerPlay({ ...withAttr(withAttr(withAttr(HOME, d, 'passing', v), d, 'slapAccuracy', v), d, 'slapPower', v), units }, 4000);
    const lo = at(50), hi = at(95);
    console.log(`PP% with the first unit's defenceman's passing and slap ratings at 50: ${(100 * lo.pct).toFixed(1)}, at 95: ${(100 * hi.pct).toFixed(1)}`);
    expect(hi.pct - lo.pct).toBeGreaterThan(0.015);
  });

  it('converts more power plays with a first unit of stars than with a unit of checkers', () => {
    const skaters = HOME.players.filter((p) => p.position !== 'G');
    const isD = (p: PlayerDef) => p.position === 'LD' || p.position === 'RD';
    const off = (p: PlayerDef) => p.attrs.wristAccuracy + p.attrs.passing + p.attrs.vision + p.attrs.handEye + p.attrs.puckHandling + p.attrs.slapAccuracy;
    const by = (f: (p: PlayerDef) => boolean, dir: 1 | -1) => skaters.filter(f).sort((a, b) => dir * (off(b) - off(a))).map((p) => p.id);
    const coach = coachUnits(HOME);
    const unit = (dir: 1 | -1) => [...by((p) => !isD(p), dir).slice(0, 4), ...by(isD, dir).slice(0, 1)];
    const stars = powerPlay({ ...HOME, units: { ...coach, powerPlay: [unit(1), unit(1)] } }, N);
    const checkers = powerPlay({ ...HOME, units: { ...coach, powerPlay: [unit(-1), unit(-1)] } }, N);
    console.log(`PP% stars ${(100 * stars.pct).toFixed(1)} (${stars.goals}/${stars.opp}), checkers ${(100 * checkers.pct).toFixed(1)} (${checkers.goals}/${checkers.opp})`);
    expect(stars.pct).toBeGreaterThan(checkers.pct * 1.25);
  });
});
