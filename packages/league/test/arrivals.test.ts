/** Drafted players arrive in the NHL (fake simulator, growth on, the real league and prospects files). */
import { beforeAll, describe, expect, it } from 'vitest';
import prospectsJson from '@hockey/data/prospects.json';
import { closeSeason, draftSim, finishSummer, isRookie, newLeague, openSummer, potentialOverall, setDraftAuto, simUntil, startNextSeason, TUNING, type LeagueState, type LeaguePlayer, type Prospect, type ProspectsFile } from '../src/index';
import { growProspects, prospectAge } from '../src/prospects';
import { fakeSim, leagueFile } from './helpers';

const file = prospectsJson as unknown as ProspectsFile;
const A = TUNING.prospects.arrive, R = TUNING.rookies;
let done: LeagueState, open: LeagueState;

beforeAll(() => {
  done = simUntil(newLeague(leagueFile(), 'TOR', 3, { growth: true, prospects: file }), fakeSim(), 'end');
  open = openSummer(done);
}, 120000);

const group = (p: { position: string }): 'F' | 'D' | 'G' => (p.position === 'G' ? 'G' : p.position === 'LD' || p.position === 'RD' ? 'D' : 'F');
const count = (c: { players: LeaguePlayer[] }, g: 'F' | 'D' | 'G'): number => c.players.filter((p) => group(p) === g).length;
const players = (st: LeagueState): LeaguePlayer[] => st.clubs.flatMap((c) => c.players);
/** The rest of the summer: the staff run the draft, every prospect grows, the new players arrive. */
const finish = (st: LeagueState): LeagueState => draftSim(setDraftAuto(st, true), 'end');
/** The rest of the summer with the draft over and no pick made (the class stays unpicked: no team gets a new prospect from it). */
const finishUnpicked = (st: LeagueState): LeagueState => finishSummer({ ...st, draft: { ...st.draft!, at: st.draft!.picks.length } });
/** A prospect held by `club` with the given level and ceiling, 19 next season, replacing nothing (the others keep their own). */
const prospect = (id: string, club: string, position: string, level: number, over: Partial<Prospect> = {}): Prospect => {
  const base = open.prospects!.find((p) => p.club === club && p.year < open.draft!.year)!;
  return { ...base, id, name: `Test ${id}`, position, club, level, ceil: Math.max(level, 90), born: '2008-03-01', year: 2025, picked: [1, 5], shoots: 'L', lines: [], ...over };
};
/** `open` with the team's forwards cut or filled to `n` and its own prospects removed, plus `add`. */
function tweak(club: string, n: { F?: number; D?: number; G?: number }, add: Prospect[]): LeagueState {
  const clubs = open.clubs.map((c) => {
    if (c.id !== club) return c;
    let players = c.players.slice();
    for (const g of ['F', 'D', 'G'] as const) {
      const want = n[g];
      if (want === undefined) continue;
      const mine = players.filter((p) => group(p) === g).sort((a, b) => b.overall - a.overall);
      const keep = new Set(mine.slice(0, want).map((p) => p.id));
      players = players.filter((p) => group(p) !== g || keep.has(p.id));
      for (let i = mine.length; i < want; i++) players.push({ ...mine[mine.length - 1]!, id: `fill-${g}-${i}`, name: `Fill ${g}${i}`, number: 90 + i });
    }
    return { ...c, players };
  });
  const prospects = [...open.prospects!.filter((p) => p.club !== club), ...add];
  return { ...open, clubs, prospects };
}
const team = (st: LeagueState, id: string) => st.clubs.find((c) => c.id === id)!;

describe('arrivals', () => {
  it('a prospect above the weakest dressed forward by the margin arrives, the weakest forward who did not arrive is released and listed, a worse prospect stays', () => {
    const club = 'NSH';
    const before = tweak(club, { F: A.over.F + R.minimum.F }, [prospect('t-good', club, 'C', 99), prospect('t-weak', club, 'LW', 40, { ceil: 95 })]);
    const weakest = team(before, club).players.filter((p) => group(p) === 'F').sort((a, b) => a.overall - b.overall || (a.id < b.id ? -1 : 1))[0]!;
    const after = finish(before);
    expect(team(after, club).players.some((p) => p.id === 't-good')).toBe(true);
    expect(after.prospects!.some((p) => p.id === 't-good')).toBe(false);
    expect(after.prospects!.some((p) => p.id === 't-weak')).toBe(true);
    expect(team(after, club).players.some((p) => p.id === 't-weak')).toBe(false);
    expect(count(team(after, club), 'F')).toBe(R.minimum.F + A.over.F);
    // The weakest man of the group left: listed as released, in the alumni with his career, not retired.
    expect(team(after, club).players.some((p) => p.id === weakest.id)).toBe(false);
    const rel = after.offseason!.released!.find((r) => r.id === weakest.id)!;
    expect(rel).toMatchObject({ name: weakest.name, club, position: weakest.position, overall: weakest.overall });
    expect(rel.career).toBeDefined();
    expect(after.alumni![weakest.id]).toMatchObject({ name: weakest.name, club, last: after.season });
    expect(after.offseason!.retired.some((r) => r.id === weakest.id)).toBe(false);
    expect(after.dev[weakest.id]).toBeUndefined();
    expect(after.shown[weakest.id]).toBeUndefined();
    expect(after.careerBase![weakest.id]).toBeUndefined();
  });

  it('a goalie who earns a place takes it from the weakest goalie at once: a team always has exactly the minimum of goalies', () => {
    const club = 'NSH';
    const before = tweak(club, { F: R.minimum.F + A.over.F, D: R.minimum.D + A.over.D, G: R.minimum.G }, [prospect('t-gk', club, 'G', 99)]);
    const weakest = team(before, club).players.filter((p) => group(p) === 'G').sort((a, b) => a.overall - b.overall || (a.id < b.id ? -1 : 1))[0]!;
    const after = finish(before);
    expect(team(after, club).players.some((p) => p.id === 't-gk')).toBe(true);
    expect(count(team(after, club), 'G')).toBe(R.minimum.G);
    expect(team(after, club).players.some((p) => p.id === weakest.id)).toBe(false);
    expect(after.offseason!.released!.some((r) => r.id === weakest.id)).toBe(true);
  });

  it('a group already over its minimum plus `over` is trimmed to it even when nobody arrives, the weakest men leaving', () => {
    const club = 'NSH';
    const before = tweak(club, { F: R.minimum.F + A.over.F + 2 }, []);
    const weakest = team(before, club).players.filter((p) => group(p) === 'F').sort((a, b) => a.overall - b.overall || (a.id < b.id ? -1 : 1)).slice(0, 2).map((p) => p.id).sort();
    const after = finishUnpicked(before);
    expect(count(team(after, club), 'F')).toBe(R.minimum.F + A.over.F);
    expect(after.offseason!.released!.filter((r) => r.club === club).map((r) => r.id).sort()).toEqual(weakest);
  });

  it('a released man is not also in Re-signed', () => {
    const club = 'NSH';
    const before = tweak(club, { F: A.over.F + R.minimum.F }, [prospect('t-good', club, 'C', 99)]);
    const weakest = team(before, club).players.filter((p) => group(p) === 'F').sort((a, b) => a.overall - b.overall || (a.id < b.id ? -1 : 1))[0]!;
    // He is on the re-sign list as the summer opens (the list is made before the draft).
    const listed = { ...before, offseason: { ...before.offseason!, resigned: [...before.offseason!.resigned, { id: weakest.id, name: weakest.name, club, years: 1, capHit: 1 }] } };
    const after = finish(listed);
    expect(after.offseason!.released!.some((r) => r.id === weakest.id)).toBe(true);
    expect(after.offseason!.resigned.some((r) => r.id === weakest.id)).toBe(false);
    expect(after.offseason!.resigned.length).toBeGreaterThan(0);
  });

  it('the alumni record of a released man says so; a retired man\'s does not', () => {
    const club = 'NSH';
    const before = tweak(club, { F: A.over.F + R.minimum.F }, [prospect('t-good', club, 'C', 99)]);
    const weakest = team(before, club).players.filter((p) => group(p) === 'F').sort((a, b) => a.overall - b.overall || (a.id < b.id ? -1 : 1))[0]!;
    const after = finish(before);
    expect(after.alumni![weakest.id]!.left).toBe('released');
    for (const r of after.offseason!.retired) expect(after.alumni![r.id]!.left).toBeUndefined();
  });

  it('`starred` loses the ids of prospects who arrive, are released from the pool or are dropped with their class', () => {
    const club = 'NSH';
    const before = tweak(club, { F: A.over.F + R.minimum.F }, [prospect('t-good', club, 'C', 99), prospect('t-stay', club, 'C', 30, { ceil: 60 })]);
    const old = before.prospects!.find((p) => p.club !== null && p.id !== 't-good' && p.id !== 't-stay')!;
    const classId = before.prospects!.find((p) => p.club === null && p.year === before.draft!.year)!.id;
    const after = finish({ ...before, prospects: [...before.prospects!.filter((p) => p.id !== old.id), { ...old, born: '2001-01-01' }], starred: ['t-good', 't-stay', old.id, classId, 'ghost'] });
    expect(after.prospects!.some((p) => p.id === 't-stay')).toBe(true);
    expect(after.starred).toContain('t-stay');
    expect(after.starred).not.toContain('t-good');
    expect(after.starred).not.toContain(old.id);
    expect(after.starred).not.toContain('ghost');
    // The unpicked class goes when the season starts.
    const left = (after.starred ?? []).filter((id) => after.prospects!.some((p) => p.id === id && p.club === null && p.year === after.draft!.year));
    const next = startNextSeason({ ...after, starred: [...(after.starred ?? []), ...left] });
    for (const id of next.starred ?? []) expect(next.prospects!.some((p) => p.id === id)).toBe(true);
  });

  it('a released man keeps his draft slot among the alumni', () => {
    const club = 'NSH';
    const before = tweak(club, { F: A.over.F + R.minimum.F }, [prospect('t-good', club, 'C', 99)]);
    const weakest = team(before, club).players.filter((p) => group(p) === 'F').sort((a, b) => a.overall - b.overall || (a.id < b.id ? -1 : 1))[0]!;
    const drafted: [number, number, number, string] = [2019, 3, 70, club];
    const marked = { ...before, clubs: before.clubs.map((c) => (c.id !== club ? c : { ...c, players: c.players.map((p) => (p.id === weakest.id ? { ...p, drafted } : p)) })) };
    expect(finish(marked).alumni![weakest.id]!.drafted).toEqual(drafted);
  });

  it('a released man leaves the user\'s lines as a hole in words', () => {
    const club = open.userClub;
    const before = tweak(club, { F: A.over.F + R.minimum.F }, [prospect('t-good', club, 'C', 99)]);
    const weakest = team(before, club).players.filter((p) => group(p) === 'F').sort((a, b) => a.overall - b.overall || (a.id < b.id ? -1 : 1))[0]!;
    const lines = { forwards: [[weakest.id, '', '']], defence: [], goalie: '' } as unknown as NonNullable<LeagueState['clubs'][number]['lines']>;
    const withLines = { ...before, clubs: before.clubs.map((c) => (c.id !== club ? c : { ...c, lines })) };
    // The draft is over with no pick made: the user's own picks (made by his staff) cannot fill his holes before the test's prospect arrives.
    const after = finishUnpicked(withLines);
    expect(after.offseason!.holes.some((h) => /released/.test(h) && h.includes(weakest.name))).toBe(true);
    expect(after.offseason!.holes.every((h) => !/club/i.test(h))).toBe(true);
  });

  it('no more than maxPerTeam prospects arrive on one team, and no man who arrived is released', () => {
    const club = 'NSH';
    const many = Array.from({ length: 8 }, (_, i) => prospect(`t-m${i}`, club, i % 2 === 0 ? 'C' : 'LD', 99 - i * 0.1));
    const after = finish(tweak(club, { F: A.over.F + R.minimum.F, D: A.over.D + R.minimum.D }, many));
    const arrived = many.filter((p) => team(after, club).players.some((q) => q.id === p.id));
    expect(arrived).toHaveLength(A.maxPerTeam);
    // Best first: the four highest levels.
    expect(arrived.map((p) => p.id).sort()).toEqual(many.slice(0, A.maxPerTeam).map((p) => p.id).sort());
    for (const r of after.offseason!.released ?? []) expect(arrived.some((p) => p.id === r.id)).toBe(false);
  });

  it('a team short a goalie takes its goalie prospect of 66, or a free agent when it has none', () => {
    const withG = 'NSH', without = 'CGY';
    const mine = prospect('t-goalie', withG, 'G', 66, { ceil: 80 });
    const before = tweak(without, { G: R.minimum.G - 1 }, []);
    const s2 = { ...tweak(withG, { G: R.minimum.G - 1 }, [mine]) };
    const both: LeagueState = { ...s2, clubs: s2.clubs.map((c) => (c.id === without ? team(before, without) : c)), prospects: [...s2.prospects!.filter((p) => !(p.club === without && p.position === 'G'))] };
    const after = finishUnpicked(both);
    expect(team(after, withG).players.some((p) => p.id === 't-goalie')).toBe(true);
    expect(count(team(after, withG), 'G')).toBeGreaterThanOrEqual(R.minimum.G);
    const free = after.offseason!.rookies.filter((r) => r.club === without && r.position === 'G');
    expect(free).toHaveLength(1);
    expect(free[0]!.id).toMatch(/^r\d{4}-\d+$/);
    expect(after.dev[free[0]!.id]).toBeDefined();
  });

  it('leaves no team under the minimums, and no group over its minimum plus its own `over`, after ten summers', () => {
    let st = newLeague(leagueFile(), 'TOR', 11, { growth: true, prospects: file });
    for (let s = 0; s < 10; s++) {
      const op = openSummer(simUntil(st, fakeSim(), 'end'));
      const closed = finish(op);
      for (const c of closed.clubs) expect(count(c, 'G')).toBeLessThanOrEqual(R.minimum.G);
      for (const c of closed.clubs) for (const g of ['F', 'D', 'G'] as const) {
        expect(count(c, g)).toBeGreaterThanOrEqual(R.minimum[g]);
        expect(count(c, g)).toBeLessThanOrEqual(R.minimum[g] + A.over[g]);
      }
      const per = new Map<string, number>();
      for (const r of closed.offseason!.rookies) if (!/^r\d{4}-\d+$/.test(r.id)) per.set(r.club, (per.get(r.club) ?? 0) + 1);
      for (const n of per.values()) expect(n).toBeLessThanOrEqual(Math.max(A.maxPerTeam, R.minimum.F + R.minimum.D + R.minimum.G));
      st = startNextSeason(closed);
    }
  }, 300000);

  it('an arrival keeps his id and name, carries `drafted`, a contract and a potential at his ceiling, is a rookie, and is gone from the prospects; a real one has his NHL id', () => {
    const club = 'NSH';
    const real = open.prospects!.find((p) => /^\d+$/.test(p.id) && p.club !== null && p.club !== club && p.picked !== null)!;
    const moved = { ...real, club, level: 80, ceil: 94, position: 'C', born: '2007-05-05' };
    const gen = prospect('t-gen', club, 'RW', 80, { ceil: 93, picked: [2, 40], year: 2025, club });
    const before = tweak(club, { F: A.over.F + R.minimum.F }, [moved, gen]);
    const grown = growProspects(before);
    const after = finish(before);
    for (const [pr, nhl] of [[moved, Number(real.id)], [gen, 0]] as const) {
      const gp = grown.find((q) => q.id === pr.id)!;
      const p = team(after, club).players.find((q) => q.id === pr.id)!;
      expect(p.name).toBe(pr.name);
      expect(p.nhlId).toBe(nhl);
      expect(p.real).toBeNull();
      expect(p.drafted).toEqual([pr.year, pr.picked![0], pr.picked![1], club]);
      expect(p.contract).not.toBeNull();
      expect(p.contract!.years).toHaveLength(R.contract.years);
      expect(p.age).toBe(Math.max(A.minAge, prospectAge(pr, after.offseason!.next)));
      expect(after.prospects!.some((q) => q.id === pr.id)).toBe(false);
      expect(after.careerBase![pr.id]).toEqual([0, 0, 0]);
      expect(after.gamesBefore[pr.id]).toBe(0);
      expect(after.shown[pr.id]).toBeDefined();
      // His level is the prospect's as grown this summer (within 1), his ceiling the prospect's, within 1.
      expect(Math.abs(p.overall - gp.level)).toBeLessThanOrEqual(1);
      expect(Math.abs(potentialOverall(p, after.dev[pr.id]!) - gp.ceil)).toBeLessThanOrEqual(1);
      const next = startNextSeason(after);
      const q = players(next).find((x) => x.id === pr.id)!;
      expect(q.age).toBe(p.age);
      expect(isRookie(next, q)).toBe(true);
    }
    // The man's page id is his NHL id.
    expect(String(team(after, club).players.find((q) => q.id === real.id)!.nhlId)).toBe(real.id);
  });

  it('keeps the prospect\'s own timing (early or late developer) where the potential has one', () => {
    const club = 'NSH';
    const pr = prospect('t-time', club, 'C', 90, { ceil: 93 });
    const after = finish(tweak(club, { F: A.over.F + R.minimum.F }, [pr]));
    const T = TUNING.growth.timing;
    expect(Math.abs(after.dev['t-time']!.timing)).toBeLessThanOrEqual(T.limit);
    expect(after.dev['t-time']!.timing % 0.5).toBe(0);
  });

  it('lists the user\'s picks of the summer in the summary', () => {
    const after = finish(open);
    const mine = after.draft!.picks.filter((k) => k.club === after.userClub);
    expect(after.offseason!.drafted!.map((d) => [d.round, d.overall])).toEqual(mine.map((k) => [k.round, k.overall]));
    for (const d of after.offseason!.drafted!) expect(d.name.length).toBeGreaterThan(0);
  });

  it('keeps ids unique across the players, the prospects and the alumni over ten seasons', () => {
    let st = newLeague(leagueFile(), 'TOR', 5, { growth: true, prospects: file });
    for (let s = 0; s < 10; s++) {
      st = startNextSeason(closeSeason(simUntil(st, fakeSim(), 'end')));
      const ids = [...players(st).map((p) => p.id), ...st.prospects!.map((p) => p.id), ...Object.keys(st.alumni ?? {})];
      expect(new Set(ids).size).toBe(ids.length);
    }
  }, 300000);

  it('a team with one goalie and three goalie prospects ends with three goalies, the veteran one of them, and releases nobody at goalie', () => {
    const club = 'NSH';
    const gk = [1, 2, 3].map((i) => prospect(`t-bg${i}`, club, 'G', 66 + i * 0.1, { ceil: 80 }));
    const before = tweak(club, { F: R.minimum.F + A.over.F, D: R.minimum.D + A.over.D, G: 1 }, gk);
    const vet = team(before, club).players.find((p) => group(p) === 'G')!;
    expect(vet.overall).toBeGreaterThan(70);
    const after = finish(before);
    expect(count(team(after, club), 'G')).toBe(R.minimum.G);
    expect(team(after, club).players.some((p) => p.id === vet.id)).toBe(true);
    expect((after.offseason!.released ?? []).filter((r) => r.club === club && r.position === 'G')).toEqual([]);
  });

  it('two prospects who each earn a place but one weak man to push out: one arrives, not two', () => {
    const club = 'NSH';
    const base = tweak(club, { F: A.over.F + R.minimum.F, D: R.minimum.D + A.over.D, G: R.minimum.G + A.over.G }, [prospect('t-p1', club, 'C', 87), prospect('t-p2', club, 'LW', 87)]);
    const fw = team(base, club).players.filter((p) => group(p) === 'F').sort((a, b) => b.overall - a.overall);
    const weak = fw[fw.length - 1]!;
    const before: LeagueState = { ...base, clubs: base.clubs.map((c) => (c.id !== club ? c : { ...c, players: c.players.map((p) => (group(p) !== 'F' ? p : { ...p, overall: p.id === weak.id ? 50 : 90 })) })) };
    const after = finishUnpicked(before);
    const arrived = ['t-p1', 't-p2'].filter((id) => team(after, club).players.some((p) => p.id === id));
    expect(arrived).toHaveLength(1);
    expect(count(team(after, club), 'F')).toBe(R.minimum.F + A.over.F);
    expect((after.offseason!.released ?? []).filter((r) => r.club === club).map((r) => r.id)).toEqual([weak.id]);
  });

  it('over the real data no team ends a summer over a cap, and nobody released is better than every man of his group who arrived on his team', () => {
    for (const seed of [1, 2]) {
      let st = newLeague(leagueFile(), 'VAN', seed, { growth: true, prospects: file, market: true });
      for (let s = 0; s < 3; s++) {
        const closed = closeSeason(simUntil(st, fakeSim(), 'end'));
        for (const c of closed.clubs) for (const g of ['F', 'D', 'G'] as const) expect(count(c, g)).toBeLessThanOrEqual(R.minimum[g] + A.over[g]);
        const arrivals = closed.offseason!.rookies;
        for (const r of closed.offseason!.released ?? []) {
          const mine = arrivals.filter((a) => a.club === r.club && group(a) === group(r));
          if (mine.length > 0) expect(r.overall).toBeLessThanOrEqual(Math.max(...mine.map((a) => a.overall)));
        }
        st = startNextSeason(closed);
      }
    }
  }, 300000);
});
