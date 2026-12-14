/** The prospect views: the board in public rank order, a team's prospects, a card; no hidden field anywhere. */
import { describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import prospectsJson from '@hockey/data/prospects.json';
import { loadFromJson, newLeague, prospectAge, prospectFacts, publicRank, saveToJson, type LeagueFile, type LeagueState, type ProspectsFile } from '@hockey/league';
import { draftBoardView, prospectView, prospectsView, toggleStar } from './views-prospects';

const FILE = leagueJson as unknown as LeagueFile;
const PROS = prospectsJson as unknown as ProspectsFile;
const fresh = (withFile = true): LeagueState => newLeague(FILE, 'VAN', 1, { growth: true, ...(withFile ? { prospects: PROS } : {}) });
/** A league from before prospects: none in the state. */
const bare = (): LeagueState => { const { prospects: _p, ...rest } = fresh(); return rest as LeagueState; };
const HIDDEN = ['level', 'ceil'];
const keysDeep = (x: unknown, out = new Set<string>()): Set<string> => {
  if (Array.isArray(x)) x.forEach((e) => keysDeep(e, out));
  else if (x !== null && typeof x === 'object') for (const [k, v] of Object.entries(x)) { out.add(k); keysDeep(v, out); }
  return out;
};

describe('draftBoardView', () => {
  const st = fresh();
  const v = draftBoardView(st);
  it('lists the undrafted class of this summer in public rank order', () => {
    expect(v.year).toBe(2027);
    expect(v.rows).toHaveLength(300);
    expect(v.rows.map((r) => r.id)).toEqual(publicRank(st, 2027));
    expect(v.rows.map((r) => r.rank)).toEqual(v.rows.map((_, i) => i + 1));
    expect(v.rows.every((r) => r.club === null && r.picked === null)).toBe(true);
  });
  it('carries what the staff knows (nothing, on a fresh board) and nothing hidden', () => {
    expect(v.rows[0]).toMatchObject({ scouted: false, stars: null, range: null, sure: null, role: null });
    expect(keysDeep(v).has('level')).toBe(false);
    expect(keysDeep(v).has('ceil')).toBe(false);
    expect(JSON.stringify(v)).not.toMatch(/"(level|ceil)"/);
    const keys = new Set(Object.keys(v.rows[0]!));
    expect([...keys].sort()).toEqual(['a', 'age', 'bust', 'call', 'club', 'comp', 'country', 'g', 'gem', 'gemKind', 'gp', 'grade', 'id', 'league', 'mine', 'name', 'now', 'ourRank', 'p', 'picked', 'pim', 'plusMinus', 'position', 'range', 'rank', 'real', 'role', 's', 'savePct', 'scouted', 'seen', 'sent', 'sentFor', 'starred', 'stars', 'sure', 'team', 'type', 'word'].sort());
    for (const h of HIDDEN) expect(keys.has(h)).toBe(false);
  });
  it('lists the leagues present and shows a dash-ready zero line before any game', () => {
    expect(v.leagues.length).toBeGreaterThan(3);
    expect(new Set(v.leagues).size).toBe(v.leagues.length);
    expect(v.rows.every((r) => r.gp === 0 && r.p === 0)).toBe(true);
  });
  it('shows no age under 18 on a fresh board, and a held man his real age', () => {
    expect(v.rows.some((r) => prospectAge(st.prospects!.find((q) => q.id === r.id)!, st.season) === 17)).toBe(true);
    expect(v.rows.every((r) => r.age >= 18)).toBe(true);
    const held = prospectsView(st, 'VAN').rows;
    expect(held.length).toBeGreaterThan(0);
    for (const r of held) expect(r.age).toBe(prospectAge(st.prospects!.find((q) => q.id === r.id)!, st.season));
  });
  it('a league with no prospects gives an empty board, not an error', () => {
    const none = draftBoardView(bare());
    expect(none.rows).toEqual([]);
    expect(none.leagues).toEqual([]);
    expect(prospectsView(bare(), 'VAN').rows).toEqual([]);
  });
});

describe('this season\'s line', () => {
  it('a goalie\'s save percentage is a fraction, a skater\'s is null, and points are goals plus assists', () => {
    const st0 = fresh();
    const rows = draftBoardView(st0).rows;
    const g = rows.find((r) => r.position === 'G')!, sk = rows.find((r) => r.position !== 'G')!;
    const st = { ...st0, prospects: st0.prospects!.map((p) => (p.id === g.id ? { ...p, lines: [[2026, 'OHL', 20, 912, 0] as [number, string, number, number, number]] } : p.id === sk.id ? { ...p, lines: [[2026, 'OHL', 20, 5, 7] as [number, string, number, number, number]] } : p)) };
    const b = draftBoardView(st).rows;
    expect(b.find((r) => r.id === g.id)).toMatchObject({ gp: 20, savePct: 0.912 });
    expect(b.find((r) => r.id === sk.id)).toMatchObject({ gp: 20, g: 5, a: 7, p: 12, savePct: null });
  });
});

describe('starring', () => {
  it('toggles an id in the state, marks the row and survives a save round trip', () => {
    let st = fresh();
    const id = draftBoardView(st).rows[3]!.id;
    st = toggleStar(st, id);
    expect(draftBoardView(st).rows.filter((r) => r.starred).map((r) => r.id)).toEqual([id]);
    const back = loadFromJson(saveToJson(st), FILE, undefined, PROS);
    expect(draftBoardView(back).rows.find((r) => r.id === id)!.starred).toBe(true);
    expect(draftBoardView(toggleStar(back, id)).rows.some((r) => r.starred)).toBe(false);
  });
  it('refuses an id that is no prospect', () => {
    expect(() => toggleStar(fresh(), 'nobody')).toThrow();
  });
});

describe('prospectsView', () => {
  const st = fresh();
  it('holds only that team\'s prospects, with the pick, the ones the staff has read first', () => {
    const v = prospectsView(st, 'TOR');
    expect(v.club).toBe('TOR');
    expect(v.name).toBe(st.clubs.find((c) => c.id === 'TOR')!.name);
    expect(v.rows.length).toBeGreaterThan(3);
    const held = new Set(st.prospects!.filter((p) => p.club === 'TOR').map((p) => p.id));
    expect(new Set(v.rows.map((r) => r.id))).toEqual(held);
    expect(v.rows.every((r) => r.club === 'TOR' && r.rank === null && r.picked !== null)).toBe(true);
    // Nobody has been watched yet: newest pick first.
    const when = (r: { picked: { year: number; overall: number } | null }) => r.picked!.year * 1000 - r.picked!.overall;
    for (let i = 1; i < v.rows.length; i++) expect(when(v.rows[i - 1]!)).toBeGreaterThanOrEqual(when(v.rows[i]!));
    expect(v.rows.some((r) => r.mine)).toBe(false);
    expect(prospectsView(st, 'VAN').rows.every((r) => r.mine)).toBe(true);
    expect(JSON.stringify(v)).not.toMatch(/"(level|ceil)"/);
  });
  it('a team of no id gives the user\'s own team', () => { expect(prospectsView(st, 'XXX').club).toBe('VAN'); });
});

describe('prospectView', () => {
  const st = fresh();
  it('a real prospect shows his real birth facts and pick, and no season line on a new save', () => {
    const rp = PROS.players[0]!;
    const v = prospectView(st, String(rp.nhlId));
    expect(v).toMatchObject({ name: rp.name, born: rp.born, birthplace: rp.birthplace, height: rp.height, weight: rp.weight, shoots: rp.shoots, club: rp.club, picked: { year: rp.year, round: rp.round, overall: rp.pick } });
    expect(v.lines).toEqual([]);
    expect(keysDeep(v).has('level')).toBe(false);
    expect(keysDeep(v).has('ceil')).toBe(false);
  });
  it('a class member has a rank and no pick; an unknown id throws', () => {
    const id = draftBoardView(st).rows[0]!.id;
    const v = prospectView(st, id);
    expect(v.rank).toBe(1);
    expect(v.picked).toBeNull();
    expect(() => prospectView(st, 'nobody')).toThrow();
  });
  it('built from facts: no hidden field is in prospectFacts', () => {
    const p = st.prospects![0]!;
    expect(Object.keys(prospectFacts(p))).not.toContain('level');
  });
});

describe('a save from before this version', () => {
  it('gets prospects on load and shows a board and pools', () => {
    const old = JSON.parse(saveToJson(bare())) as Record<string, unknown>;
    expect(old.prospects).toBeUndefined();
    const st = loadFromJson(JSON.stringify(old), FILE, undefined, PROS);
    expect(draftBoardView(st).rows).toHaveLength(300);
    expect(prospectsView(st, 'TOR').rows.length).toBeGreaterThan(3);
  });
});
