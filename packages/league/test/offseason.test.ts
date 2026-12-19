/** The off-season: closeSeason and startNextSeason (fake simulator, growth on, the real league file). */
import { beforeAll, describe, expect, it } from 'vitest';
import { GOALIE_ATTRS, SKATER_ATTRS } from '@hockey/engine';
import { simulateQuick } from '@hockey/sim';
import { GOALIE_KIND, KIND_OF } from '../src/growth';
import { TUNING, goalieTotals, skaterTotals, closeSeason, coachSetup, startNextSeason, standings, loadFromJson, lockAge, newLeague, saveToJson, simUntil, type LeagueState, type LeaguePlayer } from '../src/index';
import { resignHit } from '../src/offseason';
import { drawName } from '../src/names';
import { drawNumber } from '../src/rookies';
import { streamOf } from '../src/growth';
import { gamesOf, shiftScores } from '../src/potential';
import { COUNTRIES } from '../src/names';
import { hashString } from '../src/util';
import { fakeSim, leagueFile } from './helpers';

const sim = fakeSim();
let mid: LeagueState, done: LeagueState;
const players = (st: LeagueState) => st.clubs.flatMap((c) => c.players);

beforeAll(() => {
  const start = newLeague(leagueFile(), 'TOR', 7, { growth: true });
  mid = simUntil(start, sim, { date: '2027-01-15' });
  done = simUntil(mid, sim, 'end');
}, 120000);

describe('the finished season\'s books after the summer', () => {
  it('name the men who retired (they are on no roster) instead of falling back to their ids', () => {
    const c = closeSeason(done);
    const gone = new Map(c.offseason!.retired.map((r) => [r.id, r]));
    const rows = [...skaterTotals(c), ...goalieTotals(c)];
    const seen = rows.filter((r) => gone.has(r.id));
    expect(seen.length).toBeGreaterThan(0);
    for (const r of seen) expect(r.name).toBe(gone.get(r.id)!.name);
    expect(rows.some((r) => r.name === r.id)).toBe(false);
  });
});

describe('closeSeason: history and summer growth', () => {
  it('closeSeason needs the final to be over', () => {
    expect(mid.phase).not.toBe('done');
    expect(() => closeSeason(mid)).toThrow();
  });

  it('with growth off it throws', () => {
    const off = simUntil(newLeague(leagueFile(), 'TOR', 7), sim, 'end');
    expect(() => closeSeason(off)).toThrow(/growth is off/);
  });

  it('closeSeason twice is closeSeason once', () => {
    const once = closeSeason(done);
    expect(closeSeason(once)).toBe(once);
    expect(closeSeason(closeSeason(done))).toEqual(closeSeason(done));
  });

  it('does not change the state it is given', () => {
    const before = saveToJson(done);
    closeSeason(done);
    expect(saveToJson(done)).toBe(before);
  });

  it('writes the history entry: champion, finalist, a line per team, ten scorers', () => {
    const c = closeSeason(done);
    expect(c.history).toHaveLength(1);
    const h = c.history[0]!;
    expect(h.season).toBe('2026-27');
    expect(h.champion).toBe(done.playoffs!.champion);
    expect(h.finalist).not.toBe(h.champion);
    expect(done.clubs.map((x) => x.id)).toContain(h.finalist);
    expect(h.clubs).toHaveLength(32);
    for (const l of h.clubs) { const r = done.records[l.id]!; expect(l).toEqual({ id: l.id, w: r.w, l: r.l, otl: r.otl, pts: 2 * r.w + r.otl }); }
    expect(h.scorers).toHaveLength(10);
    for (let i = 1; i < 10; i++) expect(h.scorers[i - 1]!.p).toBeGreaterThanOrEqual(h.scorers[i]!.p);
  });

  it('summer growth: trend holds the overalls before it, and the same save gives the same summer', () => {
    const c = closeSeason(done);
    expect(c.trend).not.toBeNull();
    for (const p of players(done)) expect(c.trend!.overall[p.id]).toBe(p.overall);
    expect(saveToJson(closeSeason(loadFromJson(saveToJson(done), leagueFile())))).toBe(saveToJson(c));
  });
});

const valuesOf = (p: LeaguePlayer): number[] => (p.position === 'G' && p.goalie !== null ? GOALIE_ATTRS.map((k) => p.goalie![k]) : SKATER_ATTRS.map((k) => p.attrs[k]));
const rungOf = (p: LeaguePlayer, tier: string): number => {
  const l = p.position === 'G' ? TUNING.potential.ladders.G : p.position === 'LD' || p.position === 'RD' ? TUNING.potential.ladders.D : TUNING.potential.ladders.F;
  return l.findIndex(([t]) => t === tier);
};

describe('the potential shift and the shown potential for next season', () => {
  it('no pot is below its attribute or above max(99, attribute); a man who will be locked has pot = attributes and a locked shown', () => {
    const c = closeSeason(done);
    let locked = 0, open = 0;
    for (const p of players(c)) {
      const d = c.dev[p.id]!, v = valuesOf(p);
      expect(d.pot).toHaveLength(v.length);
      v.forEach((x, i) => { expect(d.pot[i]!).toBeGreaterThanOrEqual(x); expect(d.pot[i]!).toBeLessThanOrEqual(Math.max(99, x)); });
      if (p.age + 1 >= lockAge(d)) { locked++; expect(d.pot).toEqual(v); expect(c.shown[p.id]!.locked).toBe(true); } else { open++; expect(c.shown[p.id]!.locked).toBe(false); }
    }
    expect(locked).toBeGreaterThan(300);
    expect(open).toBeGreaterThan(50);
  });

  it('a young man whose production beats his overall gains potential, and one who falls short loses it (on average)', () => {
    const c = closeSeason(done);
    const book = done.stats.regular;
    const rows: { d: number; moved: number }[] = [];
    for (const p of players(done)) {
      const s = book.skaters[p.id];
      const dv = done.dev[p.id]!;
      if (s === undefined || s.gp < 40 || p.age + 1 >= lockAge(dv) || p.position === 'G') continue;
      const after = players(c).find((q) => q.id === p.id)!;
      const gain = c.dev[p.id]!.pot.reduce((a, x, i) => a + x - dv.pot[i]!, 0) / dv.pot.length - (valuesOf(after).reduce((a, x, i) => a + x - valuesOf(p)[i]!, 0) / dv.pot.length);
      rows.push({ d: (s.g + s.a) / s.gp, moved: gain });
    }
    expect(rows.length).toBeGreaterThan(30);
    // The fake simulator gives almost all goals to one man a side, so points a game ranks the same as ice time: the
    // best producers are the ones moved up, the rest down.
    rows.sort((a, b) => b.d - a.d);
    const top = rows.slice(0, 10).reduce((a, r) => a + r.moved, 0), bottom = rows.slice(-10).reduce((a, r) => a + r.moved, 0);
    expect(top).toBeGreaterThan(bottom);
  });

  it('a tier moved at most one rung (rungs taken on the same ladder)', () => {
    const c = closeSeason(done);
    for (const p of players(c)) {
      const a = done.shown[p.id], b = c.shown[p.id]!;
      if (a === undefined || a.locked || b.locked) continue;
      expect(Math.abs(rungOf(p, a.tier) - rungOf(p, b.tier)), p.id).toBeLessThanOrEqual(1);
    }
  });
});

/** The state with these players' ages set (a new state). */
const withAges = (st: LeagueState, ages: Record<string, number>): LeagueState => ({
  ...st, clubs: st.clubs.map((c) => ({ ...c, players: c.players.map((p) => (ages[p.id] === undefined ? p : { ...p, age: ages[p.id]! })) })),
});
const idsIn = (c: LeagueState['clubs'][number]): string[] => [
  ...c.players.map((p) => p.id), ...(c.lines === null ? [] : [...c.lines.forwards.flat(), ...c.lines.defence.flat(), c.lines.goalie]),
  ...(c.units == null ? [] : Object.values(c.units).flat(2)), ...Object.values(c.locks ?? {}), ...(c.goalie === null ? [] : [c.goalie]), ...c.scratches,
];

describe('retirements', () => {
  it('retires everyone aged 45 and nobody under 32; league-wide 40 to 130', () => {
    const c = closeSeason(done);
    const n = c.offseason!.retired.length;
    expect(n).toBeGreaterThanOrEqual(40);
    expect(n).toBeLessThanOrEqual(130);
    for (const r of c.offseason!.retired) expect(r.age).toBeGreaterThanOrEqual(32);
    const old = ['A', 'B', 'C'].map((_, i) => done.clubs[i]!.players[0]!.id);
    const c45 = closeSeason(withAges(done, Object.fromEntries(old.map((id) => [id, 45]))));
    const gone = new Set(c45.offseason!.retired.map((r) => r.id));
    for (const id of old) expect(gone.has(id)).toBe(true);
    expect(c45.history[0]!.retired).toHaveLength(c45.offseason!.retired.length);
    expect(c45.history[0]!.retired).toContain(done.clubs[0]!.players[0]!.name);
  });

  it('a retired man is in no roster, line, unit, lock, goalie choice or scratch list, dev or shown', () => {
    const club = done.clubs.find((c) => c.id === 'TOR')!;
    const F = club.players.filter((p) => ['C', 'LW', 'RW'].includes(p.position)).map((p) => p.id);
    const D = club.players.filter((p) => ['LD', 'RD'].includes(p.position)).map((p) => p.id);
    const G = club.players.filter((p) => p.position === 'G').map((p) => p.id);
    const crafted: LeagueState = {
      ...done,
      clubs: done.clubs.map((c) => c.id !== 'TOR' ? c : {
        ...c,
        lines: { forwards: [[F[0]!, F[1]!, F[2]!], [F[3]!, F[4]!, F[5]!]], defence: [[D[0]!, D[1]!]], goalie: G[0]! },
        units: { powerPlay: [[F[0]!, F[1]!, F[2]!, D[0]!, D[1]!]], penaltyKill: [[F[3]!, F[4]!, D[0]!, D[1]!]], overtime: [[F[0]!, F[1]!, D[0]!]] },
        locks: { 'forwards:2:0': F[6]!, 'forwards:2:1': F[7]! },
        goalie: G[0]!, scratches: [F[8]!, F[9]!],
      }),
    };
    const out = [F[0]!, F[7]!, F[8]!, D[0]!, G[0]!];
    // The men who must stay are made 26 so no retirement draw can take them (the fitted retirement rates reach 32-year-olds).
    const stay = [F[1]!, F[2]!, F[3]!, F[4]!, F[5]!, F[6]!, F[9]!, D[1]!];
    const c = closeSeason(withAges(crafted, { ...Object.fromEntries(stay.map((id) => [id, 26])), ...Object.fromEntries(out.map((id) => [id, 45])) }));
    const t = c.clubs.find((x) => x.id === 'TOR')!;
    for (const id of out) {
      expect(idsIn(t)).not.toContain(id);
      expect(c.dev[id]).toBeUndefined();
      expect(c.shown[id]).toBeUndefined();
    }
    // The men still there stay where the owner put them; the empty slots are the coach's.
    expect(t.lines!.forwards[0]).toEqual(['', F[1], F[2]]);
    expect(t.lines!.forwards[1]).toEqual([F[3], F[4], F[5]]);
    expect(t.lines!.defence[0]).toEqual(['', D[1]]);
    expect(t.lines!.goalie).toBe('');
    expect(t.goalie).toBeNull();
    expect(t.units!.powerPlay[0]).toEqual(['', F[1], F[2], '', D[1]]);
    expect(t.locks).toEqual({ 'forwards:2:0': F[6] });
    expect(t.scratches).toEqual([F[9]]);
    const name = (id: string) => club.players.find((p) => p.id === id)!.name;
    expect(c.offseason!.holes).toContain(`Line 1 LW: ${name(F[0]!)} retired`);
    expect(c.offseason!.holes).toContain(`Pair 1 LD: ${name(D[0]!)} retired`);
    expect(c.offseason!.holes).toContain(`Goalie: ${name(G[0]!)} retired`);
    expect(c.offseason!.holes.filter((h) => h.startsWith('Goalie'))).toHaveLength(1);
  });
});

describe('contracts and the cap', () => {
  it('contracts moved a year: through stays, the first year is next season; nobody is without a contract', () => {
    const c = closeSeason(done);
    const before = new Map(players(done).map((p) => [p.id, p]));
    let kept = 0;
    for (const p of players(c)) {
      expect(p.contract, p.id).not.toBeNull();
      const k = p.contract!;
      expect(k.years.length).toBeGreaterThan(0);
      expect(k.years[0]!.season).toBe('2027-28');
      expect(k.capHit).toBe(k.years[0]!.capHit);
      expect(k.clause).toBe(k.years[0]!.clause);
      expect(k.through).toBe(k.years[k.years.length - 1]!.season);
      const old = before.get(p.id)?.contract;
      if (old !== undefined && old !== null && old.years.length > 1) { kept++; expect(k.through).toBe(old.through); expect(k.expiry).toBe(old.expiry); expect(k.years).toEqual(old.years.slice(1)); }
    }
    expect(kept).toBeGreaterThan(200);
  });

  it('a man with no year left signs again with his team: 1 year at 33 or older, 2 at 28 to 32, 3 below; UFA at 27 or older', () => {
    const club = done.clubs[0]!;
    const pick = club.players.slice(0, 4);
    const ages = [34, 30, 24, 27];
    const one = { years: [{ season: '2026-27', capHit: 1000000, salary: 1000000, clause: null }], through: '2026-27' };
    const crafted: LeagueState = { ...done, clubs: done.clubs.map((c, i) => (i > 0 ? c : { ...c, players: c.players.map((p) => { const j = pick.indexOf(p); return j < 0 ? p : { ...p, age: ages[j]!, contract: { ...p.contract!, ...one, capHit: 1000000, expiry: 'RFA' as const, clause: null } }; }) })) };
    const c = closeSeason(crafted);
    const after = pick.map((p) => c.clubs[0]!.players.find((q) => q.id === p.id));
    const out = after.map((p, j) => (p === undefined ? null : [p.contract!.years.length, p.contract!.expiry, p.contract!.capHit]));
    for (const [j, o] of out.entries()) {
      if (o === null) continue; // retired
      const [years, expiry] = o;
      expect(years, `age ${ages[j]}`).toBe(ages[j]! >= 33 ? 1 : ages[j]! >= 28 ? 2 : 3);
      expect(expiry).toBe(ages[j]! >= 27 ? 'UFA' : 'RFA');
      expect(c.clubs[0]!.players.find((q) => q.id === pick[j]!.id)!.contract!.capHit).toBe(resignHit(after[j]!.overall));
    }
    expect(c.offseason!.resigned.filter((r) => pick.some((p) => p.id === r.id)).length).toBeGreaterThanOrEqual(2);
    expect(resignHit(70)).toBe(900000);
    expect(resignHit(76)).toBe(900000);
    expect(resignHit(95)).toBe(13500000);
    expect(resignHit(99)).toBe(13500000);
    expect(resignHit(85.5)).toBe(7200000);
  });

  it('club cap is the sum of cap hits; the upper limit rose 5% and the lower is 74% of it', () => {
    const c = closeSeason(done);
    expect(Math.abs(c.capLimits.upper - done.capLimits.upper * 1.05)).toBeLessThanOrEqual(250000);
    expect(c.capLimits.upper % 500000).toBe(0);
    expect(Math.abs(c.capLimits.lower - c.capLimits.upper * 0.74)).toBeLessThan(100000);
    for (const club of c.clubs) {
      const hit = club.players.reduce((a, p) => a + p.contract!.capHit, 0);
      expect(club.cap).toEqual({ hit, dead: 0, space: c.capLimits.upper - hit });
    }
  });
});

const counts = (c: LeagueState['clubs'][number]) => ({
  F: c.players.filter((p) => ['C', 'LW', 'RW'].includes(p.position)).length,
  D: c.players.filter((p) => ['LD', 'RD'].includes(p.position)).length,
  G: c.players.filter((p) => p.position === 'G').length,
});

describe('rookies', () => {
  it('every team ends with at least 14 forwards, 8 defencemen and 3 goalies', () => {
    const c = closeSeason(done);
    for (const club of c.clubs) { const n = counts(club); expect(n.F, club.id).toBeGreaterThanOrEqual(14); expect(n.D, club.id).toBeGreaterThanOrEqual(8); expect(n.G, club.id).toBeGreaterThanOrEqual(3); }
  });

  it('a team whose goalies all retired, or left with nine forwards, is filled up', () => {
    const tor = done.clubs.find((c) => c.id === 'TOR')!;
    const out = [...tor.players.filter((p) => p.position === 'G'), ...tor.players.filter((p) => ['C', 'LW', 'RW'].includes(p.position)).slice(0, tor.players.filter((p) => ['C', 'LW', 'RW'].includes(p.position)).length - 9)];
    const c = closeSeason(withAges(done, Object.fromEntries(out.map((p) => [p.id, 45]))));
    const t = c.clubs.find((x) => x.id === 'TOR')!;
    const n = counts(t);
    expect(n.F).toBeGreaterThanOrEqual(14);
    expect(n.D).toBeGreaterThanOrEqual(8);
    expect(n.G).toBeGreaterThanOrEqual(3);
    expect(c.offseason!.rookies.filter((r) => r.club === 'TOR' && r.position === 'G').length).toBeGreaterThanOrEqual(3);
  });

  it('records automatic renewals once in leagues without a market', () => {
    const closed = closeSeason(done);
    const reloaded = loadFromJson(saveToJson(startNextSeason(closed)));
    expect(closed.offseason!.resigned.length).toBeGreaterThan(0);
    for (const r of closed.offseason!.resigned) {
      expect(reloaded.contractHistory?.filter(entry => entry.id === r.id && entry.season === reloaded.season))
        .toEqual([{ id: r.id, team: r.club, years: r.years, capHit: r.capHit, season: reloaded.season }]);
    }
  });

  it('keeps each rookie’s actual agreement through rollover and reload', () => {
    const closed = closeSeason(done);
    const next = loadFromJson(saveToJson(startNextSeason(closed)));
    expect(closed.offseason!.rookies.length).toBeGreaterThan(0);
    for (const rookie of closed.offseason!.rookies) {
      const p = players(closed).find(man => man.id === rookie.id)!;
      expect(next.contractHistory?.filter(entry => entry.id === rookie.id)).toEqual([{
        id: rookie.id, season: next.season, team: rookie.club, years: p.contract!.years.length, capHit: p.contract!.capHit,
      }]);
    }
  });

  it('new players are free agents (19 to 23, an id r{year}-n, no draft slot) or arrivals from the prospects (18 to 23, their own id, a draft slot), with unique ids and names, a dev, a shown potential and a three-year contract', () => {
    const c = closeSeason(done);
    const rookies = c.offseason!.rookies;
    expect(rookies.length).toBeGreaterThan(20);
    const ids = players(c).map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    const rookieIds = new Set(rookies.map((r) => r.id));
    const others = new Set(players(c).filter((p) => !rookieIds.has(p.id)).map((p) => p.name));
    const seen = new Set<string>();
    for (const r of rookies) {
      const p = players(c).find((q) => q.id === r.id)!;
      const free = /^r2027-\d+$/.test(r.id);
      if (free) {
        expect(p.age).toBeGreaterThanOrEqual(19);
        expect(p.nhlId).toBe(0);
        expect(p.drafted).toBeUndefined();
      } else {
        expect(r.id).toMatch(/^(p\d{4}-\d+|\d+)$/);
        expect(p.age).toBeGreaterThanOrEqual(18);
        expect(p.drafted).toBeDefined();
      }
      expect(p.age).toBeLessThanOrEqual(23);
      expect(p.real).toBeNull();
      expect(c.dev[p.id]).toBeDefined();
      expect(c.shown[p.id]).toBeDefined();
      expect(p.contract!.years).toHaveLength(3);
      expect(p.contract!.expiry).toBe('RFA');
      // A free agent's name is new to the league; an arrival keeps his own (a real prospect may share a name with a league man).
      if (free) {
        expect(others.has(p.name), p.name).toBe(false);
        expect(seen.has(p.name)).toBe(false);
        seen.add(p.name);
      }
      expect(r).toEqual({ id: p.id, name: p.name, club: c.clubs.find((x) => x.players.includes(p))!.id, age: p.age, position: p.position, overall: p.overall });
    }
    // Numbers are free on their team.
    for (const club of c.clubs) expect(new Set(club.players.map((p) => p.number)).size, club.id).toBe(club.players.length);
    // A new man's number is drawn from the numbers his kind wears: goalies 1 and 29-98, skaters 2-98 (not a goalie's usual).
    for (const r of rookies) {
      const p = players(c).find((q) => q.id === r.id)!;
      if (p.position === 'G') expect(p.number === 1 || p.number >= 29, p.name).toBe(true);
      else expect([30, 31, 35, 1, 29, 33, 34, 39, 40, 41, 70]).not.toContain(p.number);
    }
  });

  it('the worst teams fill their holes first: with no prospects the free agents go in reverse order of the standings', () => {
    const bare = { ...done };
    delete bare.prospects;
    const c = closeSeason(bare);
    const reversed = c.history[0]!.clubs.map((x) => x.id).reverse();
    const firstRound = [...new Set(c.offseason!.rookies.map((r) => r.club))].map((id) => reversed.indexOf(id));
    expect(firstRound).toEqual([...firstRound].sort((a, b) => a - b));
  });
});

describe('the new fields are filled everywhere (P2)', () => {
  it('newLeague, a version 2 conversion and a version 3 save without them', () => {
    const st = newLeague(leagueFile(), 'TOR', 7, { growth: true });
    expect([st.offseason, st.history]).toEqual([null, []]);
    const { growth: _g, dev: _d, trend: _t, shown: _s, gamesBefore: _gb, offseason: _o, history: _h, ...rest } = st;
    const v2 = loadFromJson(JSON.stringify({ ...rest, version: 2 }), leagueFile());
    expect([v2.offseason, v2.history]).toEqual([null, []]);
    const { offseason: _o2, history: _h2, gamesBefore: _gb2, ...v3 } = st;
    const old = loadFromJson(JSON.stringify(v3), leagueFile());
    expect([old.offseason, old.history]).toEqual([null, []]);
    expect(old.gamesBefore).toEqual(st.gamesBefore);
    expect(v2.gamesBefore).toEqual(st.gamesBefore);
    expect(newLeague(leagueFile(), 'TOR', 7).gamesBefore).toEqual({});
  });
});

/** Every club can dress 12 forwards, 6 defencemen and 2 goalies from lines of its own men. */
function expectLegal(st: LeagueState, why: string, minimums = true): void {
  for (const c of st.clubs) {
    const n = counts(c);
    if (minimums) {
      expect(n.F, `${why} ${c.id} F`).toBeGreaterThanOrEqual(14);
      expect(n.D, `${why} ${c.id} D`).toBeGreaterThanOrEqual(8);
      expect(n.G, `${why} ${c.id} G`).toBeGreaterThanOrEqual(3);
    }
    const team = coachSetup(c, { backToBack: false, gameSeed: 1 });
    const ids = new Set(c.players.map((p) => p.id));
    const f = team.lines.forwards.flat(), d = team.lines.defence.flat();
    expect([f.length, d.length], `${why} ${c.id}`).toEqual([12, 6]);
    expect(new Set([...f, ...d]).size).toBe(18);
    for (const id of [...f, ...d, team.lines.goalie]) expect(ids.has(id), `${why} ${c.id} ${id}`).toBe(true);
    expect(c.players.filter((p) => p.position === 'G').length).toBeGreaterThanOrEqual(2);
  }
}

describe('startNextSeason', () => {
  it('needs a closed season; with growth off it throws', () => {
    expect(() => startNextSeason(done)).toThrow();
    const off = simUntil(newLeague(leagueFile(), 'TOR', 7), sim, 'end');
    expect(() => startNextSeason(off)).toThrow(/growth is off/);
  });

  it('ages +1, 84 games a team, empty books and records, season label and start a year on', () => {
    const closed = closeSeason(done);
    const next = startNextSeason(closed);
    expect(next.season).toBe('2027-28');
    expect(next.start).toBe('2027-10-07');
    expect(next.day).toBe(0);
    expect(next.phase).toBe('regular');
    expect(next.playoffs).toBeNull();
    expect(next.offseason).toBeNull();
    expect(next.trend).toBeNull();
    expect(next.results).toEqual({});
    expect(next.stats.regular).toEqual({ skaters: {}, goalies: {} });
    expect(next.stats.playoffs).toEqual({ skaters: {}, goalies: {} });
    for (const c of next.clubs) {
      expect(next.records[c.id]).toEqual({ gp: 0, w: 0, l: 0, otl: 0, rw: 0, row: 0, gf: 0, ga: 0, homeW: 0, homeL: 0, homeOtl: 0, awayW: 0, awayL: 0, awayOtl: 0, last: '' });
      expect(next.schedule.filter((g) => g.home === c.id || g.away === c.id)).toHaveLength(84);
    }
    expect(next.schedule[0]!.date >= '2027-10-07').toBe(true);
    expect(next.schedule.every((g) => g.id.startsWith('2027-G'))).toBe(true);
    const was = new Map(players(closed).map((p) => [p.id, p.age]));
    const fresh = new Set(closed.offseason!.rookies.map((r) => r.id));
    for (const p of players(next)) expect(p.age, p.id).toBe(fresh.has(p.id) ? was.get(p.id)! : was.get(p.id)! + 1);
    expect(next.history).toEqual(closed.history);
    expect(next.capLimits).toEqual(closed.capLimits);
    expect(next.shown).toEqual(closed.shown);
    expect(next.dev).toEqual(closed.dev);
  });

  it('the owner’s lines keep the men still there; a hole gets a news line naming the man', () => {
    const club = done.clubs.find((c) => c.id === 'TOR')!;
    const F = club.players.filter((p) => ['C', 'LW', 'RW'].includes(p.position)).map((p) => p.id);
    const D = club.players.filter((p) => ['LD', 'RD'].includes(p.position)).map((p) => p.id);
    const G = club.players.filter((p) => p.position === 'G').map((p) => p.id);
    const crafted: LeagueState = {
      ...done,
      clubs: done.clubs.map((c) => c.id !== 'TOR' ? c : { ...c, lines: { forwards: [[F[0]!, F[1]!, F[2]!], [F[3]!, F[4]!, F[5]!]], defence: [[D[0]!, D[1]!]], goalie: G[0]! }, goalie: G[0]! }),
    };
    // The men who must stay are made 26 so no retirement draw can take them.
    const closed = closeSeason(withAges(crafted, { ...Object.fromEntries([F[0]!, F[2]!, F[3]!, F[4]!, F[5]!, D[0]!, D[1]!, G[0]!].map((id) => [id, 26])), [F[1]!]: 45 }));
    const next = startNextSeason(closed);
    const t = next.clubs.find((c) => c.id === 'TOR')!;
    expect(t.lines!.forwards[0]).toEqual([F[0], '', F[2]]);
    expect(t.lines!.forwards[1]).toEqual([F[3], F[4], F[5]]);
    const name = club.players.find((p) => p.id === F[1])!.name;
    expect(next.news).toContainEqual({ day: 0, date: '2027-10-07', kind: 'lineup', text: `Line 1 C: ${name} retired`, club: 'TOR' });
    expect(next.news.every((n) => n.kind === 'lineup' && n.club === 'TOR' && n.text.endsWith(' retired'))).toBe(true);
    // The coach fills the slot and the team plays.
    const team = coachSetup(t, { backToBack: false, gameSeed: 3 });
    expect(team.lines.forwards[0]).toContain(F[0]!);
    expect(team.lines.forwards.flat()).not.toContain(F[1]!);
    expect(team.lines.forwards).toHaveLength(4);
  });

  it('a team whose goalies all retired, or left with nine forwards, dresses a legal line-up on day 0', () => {
    const tor = done.clubs.find((c) => c.id === 'TOR')!;
    const fw = tor.players.filter((p) => ['C', 'LW', 'RW'].includes(p.position));
    const out = [...tor.players.filter((p) => p.position === 'G'), ...fw.slice(0, fw.length - 9)];
    const next = startNextSeason(closeSeason(withAges(done, Object.fromEntries(out.map((p) => [p.id, 45])))));
    expectLegal(next, 'short');
  });

  it('game ids of the new season do not repeat the old ones', () => {
    const next = startNextSeason(closeSeason(done));
    const old = new Set(done.schedule.map((g) => g.id));
    expect(next.schedule.some((g) => old.has(g.id))).toBe(false);
  });

  it('save in the off-season, load, start: equals starting straight away', () => {
    const closed = closeSeason(done);
    const loaded = loadFromJson(saveToJson(closed), leagueFile());
    expect(loaded).toEqual(closed);
    expect(saveToJson(startNextSeason(loaded))).toBe(saveToJson(startNextSeason(closed)));
  });

  it('closeSeason and startNextSeason together take under 2 s on the real file', () => {
    const t0 = performance.now();
    startNextSeason(closeSeason(done));
    const secs = (performance.now() - t0) / 1000;
    console.log(`closeSeason + startNextSeason: ${secs.toFixed(2)} s`);
    expect(secs).toBeLessThan(2);
  });

  it('a player past his lock age has a locked shown potential; a 20-year-old’s tier moved at most one step', () => {
    const closed = closeSeason(done);
    const next = startNextSeason(closed);
    let locked = 0;
    for (const p of players(next)) {
      const d = next.dev[p.id]!, sh = next.shown[p.id]!;
      if (p.age >= lockAge(d)) { locked++; expect(sh.locked, p.id).toBe(true); expect(sh.pot).toBeNull(); expect(sh.tier).toBeDefined(); } else expect(sh.locked, `${p.id} age ${p.age}`).toBe(false);
      if (p.age === 20 && done.shown[p.id] !== undefined && !done.shown[p.id]!.locked) expect(Math.abs(rungOf(p, done.shown[p.id]!.tier) - rungOf(p, sh.tier))).toBeLessThanOrEqual(1);
    }
    expect(locked).toBeGreaterThan(300);
  });
});

describe('seasons in a row (the real sim)', () => {
  it('three seasons run without a throw; every team can dress 12 F, 6 D, 2 G on day 0 of each', () => {
    let st = newLeague(leagueFile(), 'TOR', 7, { growth: true });
    const seen = new Set<string>();
    for (let season = 0; season < 3; season++) {
      expectLegal(st, `season ${season + 1}`, season > 0);
      st = simUntil(st, simulateQuick, 'end');
      expect(st.phase).toBe('done');
      for (const id of Object.keys(st.results)) { expect(seen.has(id), id).toBe(false); seen.add(id); }
      for (const g of st.schedule) { expect(g.id).toBeDefined(); }
      const seeds = new Set(Object.values(st.results).map((r) => r.result.seed));
      expect(seeds.size).toBe(Object.keys(st.results).length);
      st = startNextSeason(closeSeason(st));
    }
    expect(st.season).toBe('2029-30');
    expect(st.history.map((h) => h.season)).toEqual(['2026-27', '2027-28', '2028-29']);
    expectLegal(st, 'after three');
  }, 120000);
});

describe('twenty summers', () => {
  /** A done state with nothing played (growth reads a club with no game yet as played in full). */
  const shell = (st: LeagueState): LeagueState => ({
    ...st, phase: 'done', day: 1,
    playoffs: { format: 'top16', round: 1, rounds: 1, order: [], champion: 'TOR', series: [{ id: 'R1-1', round: 1, conference: null, high: 'TOR', low: 'BOS', highSeed: '1', lowSeed: '2', winsHigh: 4, winsLow: 0, games: [], winner: 'TOR' }] },
  });

  /** Season stats for everyone (60 games, production spread by id) and 84 games a team, so the shift has something to rank. */
  const seasoned = (st: LeagueState): LeagueState => {
    const skaters: LeagueState['stats']['regular']['skaters'] = {}, goalies: LeagueState['stats']['regular']['goalies'] = {};
    for (const c of st.clubs) for (const p of c.players) {
      const h = hashString(p.id + st.season);
      if (p.position === 'G') goalies[p.id] = { club: c.id, gp: 40, gs: 40, w: 20, l: 15, otl: 5, ga: 100, sa: 1200 + (h % 200), sv: 1100 + (h % 100), so: 1, toi: 144000 };
      else skaters[p.id] = { club: c.id, gp: 60, g: h % 30, a: (h >>> 8) % 40, pm: 0, pim: 0, ppg: 0, ppa: 0, shg: 0, sha: 0, gwg: 0, s: 0, hits: 0, blk: 0, fow: 0, fol: 0, gv: 0, tk: 0, toi: 0, toiPp: 0, toiSh: 0 };
    }
    return { ...st, stats: { ...st.stats, regular: { skaters, goalies } }, records: Object.fromEntries(st.clubs.map((c) => [c.id, { ...st.records[c.id]!, gp: 84 }])) };
  };

  it('an 18-year-old, a 41-year-old, a goalie and a rookie: attributes stay in 40..99 (or no further out than they began), finite, the shown range never below the overall', () => {
    const base = newLeague(leagueFile(), 'TOR', 11, { growth: true });
    const tor = base.clubs.find((c) => c.id === 'TOR')!;
    const young = tor.players.find((p) => p.position === 'C')!.id, old = tor.players.find((p) => p.position === 'LD')!.id;
    let st = withAges(base, { [young]: 18, [old]: 41 });
    const bounds = new Map<string, [number, number]>();
    const note = (p: LeaguePlayer) => {
      const vals = [...SKATER_ATTRS.map((k) => p.attrs[k]), ...(p.goalie === null ? [] : GOALIE_ATTRS.map((k) => p.goalie![k]))];
      vals.forEach((v, i) => { const key = `${p.id}:${i}`; if (!bounds.has(key)) bounds.set(key, [Math.min(40, v), Math.max(99, v)]); });
    };
    const check = (p: LeaguePlayer, d: typeof st.dev[string]) => {
      const vals = [...SKATER_ATTRS.map((k) => p.attrs[k]), ...(p.goalie === null ? [] : GOALIE_ATTRS.map((k) => p.goalie![k]))];
      vals.forEach((v, i) => { const [lo, hi] = bounds.get(`${p.id}:${i}`)!; expect(Number.isFinite(v)).toBe(true); expect(v, `${p.id}:${i}`).toBeGreaterThanOrEqual(lo); expect(v).toBeLessThanOrEqual(hi); });
      expect(Number.isFinite(p.overall)).toBe(true);
      d.pot.forEach((x) => expect(Number.isFinite(x)).toBe(true));
    };
    for (const p of players(st)) note(p);
    let rookieId: string | null = null;
    let up = 0, down = 0;
    for (let summer = 0; summer < 20; summer++) {
      const before = st.dev;
      const closed = closeSeason(shell(seasoned(st)));
      for (const p of players(closed)) {
        const b = before[p.id], a = closed.dev[p.id]!;
        if (b === undefined || p.age + 1 >= lockAge(a)) continue;
        if (a.pot.some((x, i) => x > b.pot[i]! + 1e-9)) up++;
        if (a.pot.some((x, i) => x < b.pot[i]! - 1e-9)) down++;
      }
      if (rookieId === null) rookieId = closed.offseason!.rookies.find((r) => r.position === 'C')?.id ?? null;
      for (const p of players(closed)) { if (!bounds.has(`${p.id}:0`)) note(p); check(p, closed.dev[p.id]!); const sh = closed.shown[p.id]!; if (sh.range !== null) expect(sh.range[0]).toBeGreaterThanOrEqual(p.overall); }
      st = startNextSeason(closed);
      if (summer === 4) expectLegal(st, 'summer 5');
    }
    expect(rookieId).not.toBeNull();
    // The shift ran every summer on real season stats: some unlocked man's pot moved up and some moved down.
    expect(up).toBeGreaterThan(0);
    expect(down).toBeGreaterThan(0);
    expectLegal(st, 'after twenty');
  }, 120000);

  it('twenty seasons of history entries serialise under 150 KB', () => {
    let st = newLeague(leagueFile(), 'TOR', 13, { growth: true });
    for (let summer = 0; summer < 20; summer++) {
      const sk = Object.fromEntries(players(st).filter((p) => p.position !== 'G').slice(0, 12).map((p, i) => [p.id, { club: 'TOR', gp: 82, g: 40 - i, a: 60 - i, pm: 0, pim: 0, ppg: 0, ppa: 0, shg: 0, sha: 0, gwg: 0, s: 0, hits: 0, blk: 0, fow: 0, fol: 0, gv: 0, tk: 0, toi: 0, toiPp: 0, toiSh: 0 }]));
      st = startNextSeason(closeSeason(shell({ ...st, stats: { ...st.stats, regular: { skaters: sk, goalies: {} } }, records: Object.fromEntries(st.clubs.map((c) => [c.id, { gp: 84, w: 40, l: 30, otl: 14, rw: 30, row: 35, gf: 250, ga: 240, homeW: 20, homeL: 15, homeOtl: 7, awayW: 20, awayL: 15, awayOtl: 7, last: '' }])) })));
    }
    expect(st.history).toHaveLength(20);
    const size = JSON.stringify(st.history).length;
    console.log(`20 seasons of history: ${(size / 1000).toFixed(1)} KB`);
    expect(size).toBeLessThan(150000);
  }, 120000);
});

describe('fix round 1', () => {
  it('career games: after two seasons a regular\'s games are the file\'s plus both seasons\'', () => {
    const closed1 = closeSeason(done);
    const s1 = (id: string, st: LeagueState) => (st.stats.regular.skaters[id]?.gp ?? 0) + (st.stats.playoffs.skaters[id]?.gp ?? 0);
    for (const p of players(closed1)) if (!closed1.offseason!.rookies.some((r) => r.id === p.id)) expect(closed1.gamesBefore[p.id]).toBe((p.real?.gp ?? 0) + (p.position === 'G' ? (done.stats.regular.goalies[p.id]?.gp ?? 0) + (done.stats.playoffs.goalies[p.id]?.gp ?? 0) : s1(p.id, done)));
    const next = startNextSeason(closed1);
    const done2 = simUntil(next, sim, 'end');
    const closed2 = closeSeason(done2);
    const regular = players(closed2).find((p) => p.position !== 'G' && s1(p.id, done) > 70 && s1(p.id, done2) > 70 && p.real !== null)!;
    expect(regular).toBeDefined();
    expect(closed2.gamesBefore[regular.id]).toBe(regular.real!.gp + s1(regular.id, done) + s1(regular.id, done2));
    expect(gamesOf(regular, { regular: { skaters: {}, goalies: {} }, playoffs: { skaters: {}, goalies: {} } }, closed2.gamesBefore[regular.id])).toBe(closed2.gamesBefore[regular.id]);
    // Rookies start at 0, the retired are gone.
    for (const r of closed2.offseason!.rookies) expect(closed2.gamesBefore[r.id]).toBe(0);
    for (const r of closed2.offseason!.retired) expect(closed2.gamesBefore[r.id]).toBeUndefined();
    // The next season's books do not count twice.
    expect(startNextSeason(closed2).gamesBefore).toEqual(closed2.gamesBefore);
  });

  it('the shift moves only attributes that grow; the mostly fixed ones and durability keep their pot', () => {
    const c = closeSeason(done);
    let checked = 0;
    for (const p of players(c)) {
      const b = done.dev[p.id], a = c.dev[p.id]!;
      if (b === undefined || p.age + 1 >= lockAge(a)) continue;
      const keys = p.position === 'G' ? GOALIE_ATTRS : SKATER_ATTRS;
      keys.forEach((k, i) => {
        const kind = p.position === 'G' ? GOALIE_KIND[k]! : KIND_OF[k]!;
        if (!(kind in TUNING.growth.peak)) { checked++; expect(a.pot[i], `${p.id} ${k}`).toBe(b.pot[i]); }
      });
    }
    expect(checked).toBeGreaterThan(200);
  });

  it('production ties share the average rank, not an order by id', () => {
    const base = done.clubs[0]!.players.filter((p) => p.position === 'C').slice(0, 3);
    // Ids a < b < c, overall falling with the id; all three produce the same.
    const three = base.map((p, i) => ({ ...p, id: `t${i}`, overall: 80 - 5 * i }));
    const line = { club: 'X', gp: 60, g: 20, a: 20, pm: 0, pim: 0, ppg: 0, ppa: 0, shg: 0, sha: 0, gwg: 0, s: 0, hits: 0, blk: 0, fow: 0, fol: 0, gv: 0, tk: 0, toi: 0, toiPp: 0, toiSh: 0 };
    const stats = { regular: { skaters: Object.fromEntries(three.map((p) => [p.id, { ...line }])), goalies: {} } };
    const d = shiftScores(three, stats);
    // Production ranks are all 1; overall ranks 2, 1, 0 (best last): d = (1 - rank) / 3.
    expect(d.get('t0')).toBeCloseTo(-1 / 3);
    expect(d.get('t1')).toBeCloseTo(0);
    expect(d.get('t2')).toBeCloseTo(1 / 3);
  });

  it('a name is never a current player\'s nor a retired man\'s; a country running out of names falls through to another', () => {
    const shares = TUNING.rookies.countries;
    const c0 = COUNTRIES[0]!;
    const him = `${c0.first[3]} ${c0.last[7]}`;
    // A stream forced to his country, first and last name.
    const fixed = (() => { let i = 0; const seq = [0.1, 3.5 / c0.first.length, 7.5 / c0.last.length]; return () => seq[i++ % 3]!; })();
    expect(drawName(fixed, shares)).toBe(him);
    const taken = new Set([him]);
    for (let i = 0; i < 500; i++) {
      const again = (() => { let k = 0; const seq = [0.1, 3.5 / c0.first.length, 7.5 / c0.last.length]; return () => seq[k++ % 3]!; })();
      expect(drawName(again, shares, taken)).not.toBe(him);
    }
    // All of Canada taken: a stream that always draws Canada still ends, with a name from another country.
    const canada = new Set(c0.first.flatMap((f) => c0.last.map((l) => `${f} ${l}`)));
    const n = drawName(() => 0.1, shares, canada);
    expect(canada.has(n)).toBe(false);
    expect(COUNTRIES.slice(1).some((c) => c.first.some((f) => n.startsWith(f + ' ')) && c.last.some((l) => n.endsWith(' ' + l)))).toBe(true);
  });

  it('a man who retired is not given back as a rookie\'s name', () => {
    const tor = done.clubs.find((c) => c.id === 'TOR')!;
    const old = tor.players[0]!;
    const c = closeSeason(withAges(done, { [old.id]: 45 }));
    expect(c.history[0]!.retired).toContain(old.name);
    for (const r of c.offseason!.rookies) expect(r.name).not.toBe(old.name);
  });
});

describe('drawNumber', () => {
  it('never returns a worn number, draws goalies from 1 and 29-98 and skaters mostly from 10 up', () => {
    const used = new Set([2, 3, 10, 11, 29, 1]);
    const skaters = Array.from({ length: 400 }, (_, i) => drawNumber(streamOf(5, `x${i}`, 'number:t'), 'C', used));
    const goalies = Array.from({ length: 400 }, (_, i) => drawNumber(streamOf(5, `g${i}`, 'number:t'), 'G', used));
    for (const n of [...skaters, ...goalies]) expect(used.has(n)).toBe(false);
    for (const n of skaters) { expect(n).toBeGreaterThanOrEqual(2); expect(n).toBeLessThanOrEqual(98); expect([30, 31, 35, 33, 34, 39, 40, 41, 70]).not.toContain(n); }
    for (const n of goalies) expect(n >= 29 && n <= 98).toBe(true);
    expect(skaters.filter((n) => n < 10).length).toBeLessThan(80);
    expect(skaters.filter((n) => n < 10).length).toBeGreaterThan(0);
    // The same stream gives the same number.
    expect(drawNumber(streamOf(5, 'a', 'number:t'), 'C', used)).toBe(drawNumber(streamOf(5, 'a', 'number:t'), 'C', used));
  });
  it('falls back to a free number when every usual one is worn', () => {
    const used = new Set(Array.from({ length: 98 }, (_, i) => i + 1));
    expect(drawNumber(() => 0, 'C', used)).toBe(99);
  });
});

describe('risers and fallers', () => {
  it('are men whose whole-number overall moved, five of them whenever five did', () => {
    for (const seed of [7, 8, 9]) {
      const start = newLeague(leagueFile(), 'TOR', seed, { growth: true });
      const c = closeSeason(simUntil(start, sim, 'end'));
      const mine = c.clubs.find((x) => x.id === c.userClub)!.players;
      const moved = (up: boolean) => mine.filter((p) => { const a = Math.round(c.trend!.overall[p.id] ?? p.overall), b = Math.round(p.overall); return up ? b > a : b < a; }).length;
      const o = c.offseason!;
      expect(o.risers.length, `risers ${seed}`).toBe(Math.min(5, moved(true)));
      expect(o.fallers.length, `fallers ${seed}`).toBe(Math.min(5, moved(false)));
      for (const m of o.risers) expect(Math.round(m.to)).toBeGreaterThan(Math.round(m.from));
      for (const m of o.fallers) expect(Math.round(m.to)).toBeLessThan(Math.round(m.from));
    }
  }, 120000);
});
