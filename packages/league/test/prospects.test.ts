/** Prospects in the league: the real pools, a generated class, season lines, the staff's estimate, the save. */
import { beforeAll, describe, expect, expectTypeOf, it } from 'vitest';
import prospectsJson from '@hockey/data/prospects.json';
import { closeSeason, estimate, isRealProspect, leagueGrade, loadFromJson, makeClass, newLeague, prospectAge, shownAge, prospectFacts, prospectMonth, publicRank, saveToJson, seedProspects, simUntil, startNextSeason, withProspects, type LeagueState, type Prospect, type ProspectFacts, type ProspectsFile } from '../src/index';
import { BIRTHPLACES, JOINT, NA_JUNIOR, displayLeague, displayTeam } from '../src/places';
import { isReady, levelAt, prospectRows } from '../src/prospects';
import { TUNING } from '../src/tuning';
import { fakeSim, leagueFile } from './helpers';

const file = prospectsJson as unknown as ProspectsFile;
const fresh = (seed: number, withFile = true): LeagueState => newLeague(leagueFile(), 'TOR', seed, { growth: true, ...(withFile ? { prospects: file } : {}) });
const share = (n: number, of: number): number => (100 * n) / of;

let a: LeagueState, b: LeagueState;
beforeAll(() => { a = fresh(1); b = fresh(2); }, 60000);

describe('a new league with the real file', () => {
  it('holds every real prospect once, with his real drafting team, plus a class of 300', () => {
    const real = a.prospects!.filter(isRealProspect);
    expect(real).toHaveLength(file.players.length);
    expect(new Set(real.map((p) => p.id)).size).toBe(real.length);
    for (const rp of file.players) {
      const p = real.find((q) => q.id === String(rp.nhlId))!;
      expect(p.club).toBe(rp.club);
      expect(p.picked).toEqual([rp.round, rp.pick]);
      expect(p.name).toBe(rp.name);
      expect(p.lines).toEqual([]);
    }
    const cls = a.prospects!.filter((p) => !isRealProspect(p));
    expect(cls).toHaveLength(300);
    expect(new Set(cls.map((p) => p.id)).size).toBe(300);
    expect(cls.every((p) => p.year === 2027 && p.club === null && p.picked === null)).toBe(true);
    // A real prospect may share a name with a league player (real names repeat); a generated name never repeats.
    const others = new Set(a.prospects!.filter(isRealProspect).map((p) => p.name).concat(a.clubs.flatMap((c) => c.players.map((p) => p.name))));
    expect(cls.some((p) => others.has(p.name))).toBe(false);
    expect(new Set(cls.map((p) => p.name)).size).toBe(300);
  });

  it('gives two seeds the same facts and different levels for the same real prospect', () => {
    const pa = a.prospects!.filter(isRealProspect), pb = b.prospects!.filter(isRealProspect);
    expect(pa.map(prospectFacts)).toEqual(pb.map(prospectFacts));
    const differ = pa.filter((p, i) => p.level !== pb[i]!.level).length;
    expect(differ).toBeGreaterThan(pa.length * 0.9);
    expect(pa.filter((p, i) => p.ceil !== pb[i]!.ceil).length).toBeGreaterThan(pa.length * 0.9);
  });

  it('marks the league players the file drafted, and nobody else', () => {
    const players = a.clubs.flatMap((c) => c.players);
    const drafted = players.filter((p) => p.drafted !== undefined);
    expect(drafted.length).toBe(players.filter((p) => file.drafted[String(p.nhlId)] !== undefined).length);
    expect(drafted.length).toBeGreaterThan(400);
    for (const p of drafted) expect(p.drafted).toEqual(file.drafted[String(p.nhlId)]);
    expect(newLeague(leagueFile(), 'TOR', 1, { growth: true }).clubs.flatMap((c) => c.players).some((p) => p.drafted !== undefined)).toBe(false);
  });

  it('reads a real prospect at 20 or older in a North American junior league as an AHL player under his team name', () => {
    const old = a.prospects!.filter((p) => isRealProspect(p) && prospectAge(p, a.season) >= 20);
    expect(old.length).toBeGreaterThan(100);
    const raw = new Map(file.players.map((p) => [String(p.nhlId), p]));
    for (const p of old) {
      const league = displayLeague(raw.get(p.id)!.league);
      if (NA_JUNIOR.has(league)) { expect(p.league).toBe('AHL'); expect(p.team).toBe(a.clubs.find((c) => c.id === p.club)!.name); } else expect(p.league).toBe(league);
    }
    const young = a.prospects!.filter((p) => isRealProspect(p) && prospectAge(p, a.season) < 20 && NA_JUNIOR.has(p.league));
    expect(young.length).toBeGreaterThan(20);
  });
});

describe('places', () => {
  it('reads leagues and teams as a person does', () => {
    expect(['SWEDEN-JR.', 'RUSSIA-JR.', 'FINLAND-JR.', 'FINLAND', 'SWEDEN', 'RUSSIA', 'NTDP', 'NTDP - USHL', 'HIGH-MN', 'BIG10', 'OHL', 'MYSTERY'].map(displayLeague))
      .toEqual(['J20 Nationell', 'MHL', 'U20 SM-sarja', 'Liiga', 'SHL', 'KHL', 'USHL', 'USHL', 'USHS-MN', 'NCAA', 'OHL', 'MYSTERY']);
    expect(displayTeam('BRANTFORD')).toBe('Brantford');
    expect(displayTeam('USA U-18', 'NTDP - USHL')).toBe('U.S. National U18 Team');
    expect(displayTeam('Frolunda Jr.')).toBe('Frolunda Jr.');
    expect(['KHL', 'SHL', 'Liiga', 'AHL', 'NCAA', 'OHL', 'WHL', 'QMJHL', 'USHL', 'J20 Nationell', 'MHL', 'U20 SM-sarja', 'BCHL', 'USHS-MN', 'Nowhere'].map(leagueGrade))
      .toEqual(['A', 'A', 'A', 'A', 'A', 'B', 'B', 'B', 'B', 'C', 'C', 'C', 'C', 'D', 'D']);
  });
});

describe('a generated class', () => {
  const cls = (seed: number): Prospect[] => makeClass(seed, 2030, undefined, new Set());
  it('meets the real shares of positions, countries and leagues within 4 points', () => {
    const c = cls(5), n = c.length;
    const S = file.shares;
    for (const [pos, s] of S.positions) expect(Math.abs(share(c.filter((p) => p.position === pos).length, n) - 100 * s)).toBeLessThan(4);
    const named = new Set(S.countries.map(([k]) => k));
    for (const [k, s] of S.countries) expect(Math.abs(share(c.filter((p) => (named.has(p.country) ? p.country : 'Other') === k).length, n) - 100 * s)).toBeLessThan(4);
    const shown = (raw: string): string => displayLeague(raw);
    const byName = new Map<string, number>();
    for (const [k, s] of S.leagues) if (k !== 'Other') byName.set(shown(k), (byName.get(shown(k)) ?? 0) + s);
    for (const [name, s] of byName) expect(Math.abs(share(c.filter((p) => p.league === name).length, n) - 100 * s), name).toBeLessThan(4);
    const other = S.leagues.find(([k]) => k === 'Other')![1];
    expect(Math.abs(share(c.filter((p) => !byName.has(p.league)).length, n) - 100 * other)).toBeLessThan(4);
    const age = (p: Prospect) => prospectAge(p, '2029-30') + 1;
    for (const [ag, s] of S.ages) expect(Math.abs(share(c.filter((p) => age(p) === ag).length, n) - 100 * s)).toBeLessThan(4);
  });

  it('puts every birthplace and league in his country\'s lists, with a three-letter code and a fitting build', () => {
    const c = cls(6);
    const rawOf = (league: string): string[] => Object.keys(JOINT).flatMap((k) => JOINT[k]!.map(([raw]) => raw)).filter((raw) => displayLeague(raw) === league);
    for (const p of c) {
      expect(p.country).toMatch(/^[A-Z]{3}$/);
      expect(BIRTHPLACES[p.country], p.country).toContain(p.birthplace);
      expect(JOINT[p.country]!.some(([raw]) => rawOf(p.league).includes(raw)), `${p.country} ${p.league}`).toBe(true);
      expect(p.height).toBeGreaterThanOrEqual(64); expect(p.height).toBeLessThanOrEqual(80);
      expect(p.weight).toBeGreaterThanOrEqual(140);
      expect(p.born).toMatch(/^\d{4}-\d\d-\d\d$/);
      expect(p.team.length).toBeGreaterThan(0);
    }
    expect(c.filter((p) => p.position === 'G').reduce((s, p) => s + p.height, 0) / c.filter((p) => p.position === 'G').length).toBeGreaterThan(c.filter((p) => p.position === 'C').reduce((s, p) => s + p.height, 0) / c.filter((p) => p.position === 'C').length);
  });

  it('is the same for the same seed and differs between seeds; ids and names are unique and not taken', () => {
    expect(cls(5)).toEqual(cls(5));
    expect(cls(5).map((p) => p.name)).not.toEqual(cls(7).map((p) => p.name));
    const taken = new Set(cls(5).slice(0, 100).map((p) => p.name));
    const again = makeClass(5, 2030, undefined, taken);
    expect(again.some((p) => taken.has(p.name))).toBe(false);
    expect(new Set(again.map((p) => p.name)).size).toBe(300);
  });

  it('ranks its ceilings on the curve', () => {
    const c = cls(8).map((p) => p.ceil).sort((x, y) => y - x);
    expect(c[0]!).toBeGreaterThan(85); expect(c[0]!).toBeLessThan(96);
    // The 32nd best of a noisy class sits a little above the curve's value at rank 32 (the best of the noise is kept).
    expect(Math.abs(c[31]! - TUNING.prospects.ceilAt[3]![1])).toBeLessThan(3);
    expect(c[299]!).toBeLessThan(TUNING.prospects.ceilAt[8]![1] + 1);
    // A kid the ready draw fired for arrives nearly ready on purpose (R.12): the rule below holds for everyone else, with the same 5.
    const ready = cls(8).filter((p) => isReady(8, p.id, p.ceil, p.position));
    expect(cls(8).filter((p) => !isReady(8, p.id, p.ceil, p.position)).every((p) => p.level < p.ceil - 5)).toBe(true);
    // The other half: a ready kid's level is within the ready gap of his ceiling. levelAt widens the gap by at most a fifth before 18 (the share
    // closed is clamped at -0.2; a class is made a year before its draft) and rounds the level to one decimal (0.05).
    const R = TUNING.prospects.gap.ready;
    expect(ready.length).toBeGreaterThan(0);
    for (const p of ready) {
      expect(p.ceil - p.level).toBeGreaterThanOrEqual(R.gap[0] - 0.05);
      expect(p.ceil - p.level).toBeLessThanOrEqual(R.gap[1] * 1.2 + 0.05);
    }
  });
});

describe('a kid who arrives nearly ready', () => {
  const R = TUNING.prospects.gap.ready;
  const share = (ceil: number, n = 20000): number => {
    let near = 0;
    for (let i = 0; i < n; i++) if (ceil - levelAt(7, `t${i}`, ceil, 18, 'C') <= R.gap[1]) near++;
    return near / n;
  };
  it('has the chance of the tuning at a ceiling of 92, within a third (the old rule adds a sliver)', () => {
    const s = share(92);
    expect(Math.abs(s - R.chance)).toBeLessThan(R.chance / 3);
  });
  it('has none from the ready draw under the ceiling bar (only the old rule\'s thin tail)', () => {
    expect(R.ceil).toBeGreaterThan(86);
    expect(share(R.ceil - 1)).toBeLessThan(0.01);
  });
  it('gives the same level for the same seed and id', () => {
    for (let i = 0; i < 50; i++) expect(levelAt(3, `q${i}`, 92, 18, 'C')).toBe(levelAt(3, `q${i}`, 92, 18, 'C'));
  });
  it('leaves goalies out (R.13): a goalie of 92 is never ready, a skater of 92 is ready at about the chance', () => {
    const n = 5000;
    let g = 0, s = 0;
    for (let i = 0; i < n; i++) { if (isReady(7, `t${i}`, 92, 'G')) g++; if (isReady(7, `t${i}`, 92, 'C')) s++; }
    expect(g).toBe(0);
    expect(Math.abs(s / n - R.chance)).toBeLessThan(0.03);
  });
  it('gives a goalie the level he has with the ready draw off', () => {
    const levels = (pos: string) => Array.from({ length: 300 }, (_, i) => levelAt(7, `t${i}`, 92, 18, pos));
    const on = levels('G');
    const keep = R.chance;
    (R as { chance: number }).chance = 0;
    try { expect(on).toEqual(levels('G')); } finally { (R as { chance: number }).chance = keep; }
  });
});

describe('the staff\'s estimate', () => {
  const sample = (): Prospect => ({ ...a.prospects!.find((p) => !isRealProspect(p))!, league: 'OHL' });
  const born = (p: Prospect, age: number): Prospect => ({ ...p, born: `${2026 - age}-01-01` });
  it('is the same when asked twice, differs between viewers and carries nothing else', () => {
    const p = sample();
    expect(estimate(p, 'TOR', 1, '2026-27')).toEqual(estimate(p, 'TOR', 1, '2026-27'));
    const ids = ['TOR', 'MTL', 'EDM', 'BOS', 'public'];
    const ests = ids.map((v) => estimate(p, v, 1, '2026-27'));
    expect(new Set(ests.map((e) => e.range.join('-'))).size).toBeGreaterThan(1);
    for (const e of ests) { expect(Object.keys(e).sort()).toEqual(['range', 'role', 'stars', 'sure']); expect(e.range[0]).toBeLessThanOrEqual(e.range[1]); expect([1, 2, 3, 4, 5]).toContain(e.sure); }
  });
  it('narrows its range from age 18 to age 22', () => {
    const p = sample();
    const width = (age: number) => { let s = 0; for (const v of ['A', 'B', 'C', 'D', 'E', 'F']) { const e = estimate(born(p, age), v, 3, '2026-27'); s += e.range[1] - e.range[0]; } return s / 6; };
    expect(width(18)).toBeGreaterThan(width(22) + 3);
    expect(estimate(born(p, 18), 'TOR', 3, '2026-27').sure).toBeLessThan(estimate(born(p, 22), 'TOR', 3, '2026-27').sure);
  });
  it('sizes its error by the grade of his league and averages near the truth', () => {
    const p = sample();
    const err = (league: string) => { let s = 0; for (let i = 0; i < 200; i++) { const e = estimate({ ...born(p, 18), league }, `v${i}`, 1, '2026-27'); s += e.range[1] - e.range[0]; } return s / 200; };
    expect(err('NCAA')).toBeLessThan(err('OHL'));
    expect(err('OHL')).toBeLessThan(err('USHS-MN'));
  });
  it('names a role by position and ceiling', () => {
    const base = sample();
    const role = (position: string, ceil: number) => estimate({ ...born(base, 22), league: 'NCAA', position, ceil: ceil + 0 }, 'x', 1, '2026-27').role;
    const roles = (position: string) => [92, 80, 76, 72, 60].map((c) => role(position, c));
    expect(roles('C')[0]).toBe('Franchise player');
    expect(roles('G').filter((r) => r === 'Starting goalie' || r === 'Backup goalie' || r === 'Long shot').length).toBeGreaterThan(2);
    expect(roles('LD').some((r) => r.endsWith('defenceman'))).toBe(true);
  });
  it('ranks the public board: its top 32 holds at least 20 of the true top 32 by ceiling', () => {
    for (const st of [a, b]) {
      const cls = st.prospects!.filter((p) => p.year === 2027);
      const truth = new Set([...cls].sort((x, y) => y.ceil - x.ceil).slice(0, 32).map((p) => p.id));
      const top = publicRank(st, 2027);
      expect(top).toHaveLength(300);
      expect(top.slice(0, 32).filter((id) => truth.has(id)).length).toBeGreaterThanOrEqual(20);
    }
  });
});

describe('the season line', () => {
  it('moves forward month by month, never back, and reads the grade of his league', () => {
    let st = a;
    const first = prospectMonth(st, 1 / 6);
    st = { ...st, prospects: first };
    const second = prospectMonth(st, 1 / 6);
    for (let i = 0; i < first.length; i++) {
      const p = first[i]!, q = second[i]!;
      expect(p.lines.length).toBe(1);
      expect(q.lines.length).toBe(1);
      expect(q.lines[0]![2]).toBeGreaterThan(p.lines[0]![2]);
      if (p.position !== 'G') { expect(q.lines[0]![3]).toBeGreaterThanOrEqual(p.lines[0]![3]); expect(q.lines[0]![4]).toBeGreaterThanOrEqual(p.lines[0]![4]); }
    }
    // a level 60 forward: about a point a game in a grade B league, far less in the AHL.
    const mk = (league: string): LeagueState => ({ ...a, prospects: Array.from({ length: 200 }, (_, i) => ({ ...a.prospects!.find((p) => p.position === 'C')!, id: `t${i}`, level: 60, league, club: 'TOR', born: '2008-03-01' })) });
    const ppg = (league: string) => { let g = 0, pts = 0; for (const p of prospectMonth(mk(league), 1 / 2)) { g += p.lines[0]![2]; pts += p.lines[0]![3] + p.lines[0]![4]; } return pts / g; };
    expect(ppg('OHL')).toBeGreaterThan(0.85); expect(ppg('OHL')).toBeLessThan(1.15);
    expect(ppg('AHL')).toBeLessThan(0.6);
  });
  it('is played by the monthly growth step', () => {
    const mid = simUntil(fresh(3, false), fakeSim(), { date: '2027-02-05' });
    const lined = mid.prospects!.filter((p) => p.lines.length > 0);
    expect(lined.length).toBe(mid.prospects!.length);
    expect(lined.every((p) => p.lines[0]![0] === 2026)).toBe(true);
    const games = lined.filter((p) => p.position !== 'G').map((p) => p.lines[0]![2]);
    expect(Math.max(...games)).toBeGreaterThan(30);
  }, 60000);
});

describe('a new league without the file, and old saves', () => {
  it('generates a pool of 18 for each team and a class', () => {
    const st = fresh(4, false);
    for (const c of st.clubs) expect(st.prospects!.filter((p) => p.club === c.id)).toHaveLength(18);
    expect(st.prospects!.filter((p) => p.club === null)).toHaveLength(300);
    expect(st.prospects!.some(isRealProspect)).toBe(false);
    const ages = st.prospects!.filter((p) => p.club !== null).map((p) => prospectAge(p, st.season));
    expect(Math.min(...ages)).toBeGreaterThanOrEqual(18); expect(Math.max(...ages)).toBeLessThanOrEqual(23);
    expect(new Set(st.prospects!.map((p) => p.id)).size).toBe(st.prospects!.length);
  });
  it('fills a save that has none, on load, with or without the file', () => {
    const old = JSON.parse(saveToJson(fresh(4, false))) as Record<string, unknown>;
    delete old.prospects;
    const plain = loadFromJson(JSON.stringify(old), leagueFile());
    expect(plain.prospects!.filter((p) => p.club !== null)).toHaveLength(18 * 32);
    expect(plain.prospects!.filter((p) => p.club === null)).toHaveLength(300);
    const withFile = loadFromJson(JSON.stringify(old), leagueFile(), undefined, file);
    expect(withFile.prospects!.filter(isRealProspect)).toHaveLength(file.players.length);
    expect(withFile.clubs.flatMap((c) => c.players).some((p) => p.drafted !== undefined)).toBe(true);
    expect(withProspects(withFile, file)).toBe(withFile);
  });
  it('gives real names only to a save in the file\'s own season; a later old save gets a generated pool and still its drafted slots', () => {
    const first = JSON.parse(saveToJson(fresh(4, false))) as Record<string, unknown>;
    delete first.prospects;
    const inFirst = loadFromJson(JSON.stringify(first), leagueFile(), undefined, file);
    expect(inFirst.season).toBe('2026-27');
    expect(inFirst.prospects!.filter(isRealProspect)).toHaveLength(file.players.length);
    const later = JSON.parse(saveToJson(startNextSeason(closeSeason(simUntil(fresh(4, false), fakeSim(), 'end'))))) as Record<string, unknown>;
    delete later.prospects;
    const out = loadFromJson(JSON.stringify(later), leagueFile(), undefined, file);
    expect(out.season).toBe('2027-28');
    const real = new Set(file.players.map((p) => String(p.nhlId)));
    expect(out.prospects!.some((p) => isRealProspect(p) || real.has(p.id))).toBe(false);
    expect(out.prospects!.filter((p) => p.club !== null).length).toBe(18 * 32);
    expect(out.prospects!.filter((p) => p.club === null)).toHaveLength(300);
    expect(out.clubs.flatMap((c) => c.players).some((p) => p.drafted !== undefined)).toBe(true);
    const ages = out.prospects!.filter((p) => p.club !== null).map((p) => prospectAge(p, out.season));
    expect(Math.max(...ages)).toBeLessThanOrEqual(23);
    const kept = loadFromJson(saveToJson(inFirst), leagueFile(), undefined, file);
    expect(kept.prospects).toEqual(inFirst.prospects);
    expect(withProspects(inFirst, file).prospects).toBe(inFirst.prospects);
  }, 120000);
  it('shows a class member his draft-year age at least, and a drafted man his real age', () => {
    const st = fresh(1);
    const cls = st.prospects!.filter((p) => p.club === null);
    expect(cls.some((p) => prospectAge(p, st.season) === 17)).toBe(true);
    for (const p of cls) expect(shownAge(p, st.season)).toBe(Math.max(prospectAge(p, st.season), Number(p.born.slice(0, 4)) === 0 ? 0 : p.year - Number(p.born.slice(0, 4)) - (p.born.slice(5) > '09-15' ? 1 : 0)));
    expect(cls.every((p) => shownAge(p, st.season) >= 18)).toBe(true);
    const old = st.prospects!.find((p) => p.club !== null && p.year === 2024)!;
    expect(shownAge(old, st.season)).toBe(prospectAge(old, st.season));
    const born17 = cls.find((p) => prospectAge(p, st.season) === 17)!;
    expect(shownAge(born17, st.season)).toBe(18);
  });
  it('is the same league however it is made (the same prospects from the same seed)', () => {
    expect(fresh(4, false).prospects).toEqual(fresh(4, false).prospects);
    expect(seedProspects(undefined, fresh(4, false).clubs, 4, 2027)).toEqual(fresh(4, false).prospects!.filter((p) => p.club !== null));
  });
});

describe('the save', () => {
  it('round trips prospects exactly, writes rows, and loads rows or plain objects to the same objects', () => {
    const text = saveToJson(a);
    const parsed = JSON.parse(text) as { prospects: { keys: string[]; rows: unknown[][] } };
    expect(Array.isArray(parsed.prospects.keys)).toBe(true);
    expect(parsed.prospects.rows).toHaveLength(a.prospects!.length);
    const back = loadFromJson(text, leagueFile(), undefined, file);
    expect(back.prospects).toEqual(a.prospects);
    const objects = JSON.stringify({ ...a, prospects: a.prospects });
    expect(loadFromJson(objects, leagueFile(), undefined, file).prospects).toEqual(a.prospects);
    expect(saveToJson(back)).toBe(text);
  });
  it('takes at most 300 KB of a new league\'s save text', () => {
    const rows = JSON.stringify(prospectRows(a.prospects!)).length;
    expect(rows).toBeLessThan(300_000);
    const rest = saveToJson({ ...a, prospects: undefined }).length;
    expect(saveToJson(a).length - rest).toBeLessThan(300_000);
  });
});

describe('a season on', () => {
  it('drops the old class nobody holds (the draft picks 224 of it now), makes the next, keeps held men and the draft slots of the retired', () => {
    let st = fresh(9, false);
    // The class of 2027 is held by nobody except one man a team picked (the draft then picks 224 of the other 299).
    const held = st.prospects!.filter((p) => p.year === 2027).sort((a, b) => a.level - b.level)[0]!; // the weakest: he does not arrive in the NHL this summer
    st = { ...st, prospects: st.prospects!.map((p) => (p === held ? { ...p, club: 'TOR', picked: [1, 1] } : p)) };
    const next = startNextSeason(closeSeason(simUntil(st, fakeSim(), 'end')));
    const ps = next.prospects!;
    const drafted = ps.filter((p) => p.year === 2027);
    expect(drafted.every((p) => p.club !== null)).toBe(true);
    expect(drafted.some((p) => p.id === held.id)).toBe(true);
    expect(drafted.length).toBeLessThanOrEqual(225);
    expect(drafted.length).toBeGreaterThan(150);
    expect(ps.filter((p) => p.year === 2028)).toHaveLength(300);
    expect(new Set(ps.map((p) => p.id)).size).toBe(ps.length);
    const others = new Set(ps.filter((p) => p.year !== 2028).map((p) => p.name).concat(next.clubs.flatMap((c) => c.players.map((p) => p.name))));
    expect(ps.filter((p) => p.year === 2028).some((p) => others.has(p.name))).toBe(false);
    // the pool's men are a year older
    const pool = ps.find((p) => p.year === 2026)!;
    expect(prospectAge(pool, next.season)).toBe(prospectAge(pool, st.season) + 1);
  }, 120000);
  it('keeps a retired man\'s draft slot on the alumni record', () => {
    const st = newLeague(leagueFile(), 'TOR', 12, { growth: true, prospects: file });
    const closed = closeSeason(simUntil(st, fakeSim(), 'end'));
    const retired = closed.offseason!.retired;
    const alumni = closed.alumni!;
    const slots = new Map(st.clubs.flatMap((c) => c.players.map((p) => [p.id, p.drafted] as const)));
    expect(retired.length).toBeGreaterThan(0);
    for (const r of retired) expect(alumni[r.id]!.drafted).toEqual(slots.get(r.id));
    expect(retired.some((r) => slots.get(r.id) !== undefined)).toBe(true);
  }, 120000);
});

describe('what the page may see', () => {
  it('has no level or ceiling in the view type', () => {
    expectTypeOf<ProspectFacts>().not.toHaveProperty('level');
    expectTypeOf<ProspectFacts>().not.toHaveProperty('ceil');
    expectTypeOf<ProspectFacts>().toHaveProperty('league');
    expectTypeOf(prospectFacts).returns.toEqualTypeOf<ProspectFacts>();
    const f = prospectFacts(a.prospects![0]!);
    expect('level' in f || 'ceil' in f).toBe(false);
    expect(TUNING.prospects.classSize).toBe(300);
  });
});
