/** The Staff page's views: the scouts with their viewings and trips, the totals, and the picker of a scout's region. Nothing of a scout's hidden fields reaches either. */
import { beforeAll, describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import prospectsJson from '@hockey/data/prospects.json';
import compsJson from '@hockey/data/comps.json';
import { TUNING, cancelSend, newLeague, isRealProspect, regionOfLeague, sendScout, setSendFocus, simUntil, type CompPlayer, type LeagueFile, type LeagueState, type ProspectsFile } from '@hockey/league';
import { simulateQuick } from '@hockey/sim';
import { staffPageView, staffPickerView } from './views-staff';

const FILE = leagueJson as unknown as LeagueFile;
const PROS = prospectsJson as unknown as ProspectsFile;
const PAST = (compsJson as unknown as { players: CompPlayer[] }).players;
const fresh = (): LeagueState => newLeague(FILE, 'VAN', 1, { growth: true, prospects: PROS });
const keysDeep = (x: unknown, out = new Set<string>()): Set<string> => {
  if (Array.isArray(x)) x.forEach((e) => keysDeep(e, out));
  else if (x !== null && typeof x === 'object') for (const [k, v] of Object.entries(x)) { out.add(k); keysDeep(v, out); }
  return out;
};
const WORDS = ['Western Canada', 'Ontario', 'Quebec and Maritimes', 'United States', 'Sweden and Finland', 'Russia and central Europe', 'Head scout'];

let four: LeagueState;
const byClass = (st: LeagueState, id: string): boolean => st.prospects!.find((q) => q.id === id)!.club === null;
beforeAll(() => { four = simulateAt(fresh()); }, 120000);
function simulateAt(st: LeagueState): LeagueState { return simUntil(st, simulateQuick, { date: '2027-02-10' }); }

describe('the staff page view', () => {
  it('lists the seven scouts with their region words, and zeros before anything is watched', () => {
    const v = staffPageView(fresh());
    expect(v.scouts.map((s) => s.region)).toEqual(WORDS);
    expect(v.scouts.map((s) => s.id)).toEqual(['scout1', 'scout2', 'scout3', 'scout4', 'scout5', 'scout6', 'scout7']);
    expect(v.scouts.every((s) => s.views === 0 && s.players === 0 && s.trips.length === 0 && s.name.length > 3)).toBe(true);
    expect(v.season).toEqual({ views: 0, players: 0, gems: 0 });
    expect(v.auto).toBe(true);
    expect(v.scouts.every((s) => s.owed === 0 && s.month === TUNING.scouting.perMonth)).toBe(true);
  });
  it('has exactly these keys, at any depth: no ability, leaning, sure or value', () => {
    const st = sendScout(four, four.prospects!.find((p) => p.club === null)!.id, 'type');
    const keys = [...keysDeep(staffPageView(st))].sort();
    expect(keys).toEqual(['auto', 'calls', 'canSend', 'focus', 'gems', 'id', 'canPick', 'month', 'name', 'owed', 'players', 'region', 'scouts', 'season', 'trips', 'views'].sort());
  });
  it('after four months the viewings are counted, and the season totals add up', () => {
    const v = staffPageView(four);
    expect(v.season.views).toBeGreaterThan(300);
    expect(v.season.views).toBe(v.scouts.reduce((a, s) => a + s.views, 0));
    expect(v.scouts.every((s) => s.views > 0 && s.players > 0 && s.players <= s.views)).toBe(true);
    expect(v.season.players).toBeGreaterThan(20);
    expect(v.season.gems).toBeGreaterThanOrEqual(0);
  });
  it('a trip is listed under the scout of the prospect\'s region (the head scout for a league nobody covers), with his focus', () => {
    let st = four;
    const pool = st.prospects!;
    const west = pool.find((p) => p.club === null && regionOfLeague(p.league) === 'west')!, any = pool.find((p) => p.club === st.userClub && regionOfLeague(p.league) === 'any')!, held = pool.find((p) => p.club !== null && p.club !== st.userClub && regionOfLeague(p.league) === 'any')!;
    st = sendScout(sendScout(st, west.id, 'comp'), any.id);
    const v = staffPageView(st);
    expect(v.scouts[0]!.trips).toEqual([{ id: west.id, name: west.name, focus: 'comp' }]);
    expect(v.scouts[6]!.trips).toEqual([{ id: any.id, name: any.name, focus: null }]);
    expect(v.scouts.slice(1, 6).every((s) => s.trips.length === 0)).toBe(true);
    // A man another team holds is not listed (the league skips him), under no scout.
    expect(staffPageView({ ...st, sent: [...st.sent!, held.id] }).scouts.flatMap((s) => s.trips).map((t) => t.id)).not.toContain(held.id);
    st = setSendFocus(st, west.id, 'potential');
    expect(staffPageView(st).scouts[0]!.trips[0]!.focus).toBe('potential');
    st = cancelSend(st, west.id);
    expect(staffPageView(st).scouts[0]!.trips).toEqual([]);
  });
  it('a save from before scouting (no scouts) has a staff and zeros; one from before focus shows its trips with none', () => {
    const old = JSON.parse(JSON.stringify(fresh())) as Record<string, unknown>;
    for (const k of ['scouts', 'viewings', 'seenIn', 'sent', 'autoScout', 'sentFor', 'learned']) delete old[k];
    const st = old as unknown as LeagueState;
    const v = staffPageView(st);
    expect(v.scouts).toEqual([]);
    expect(v.season).toEqual({ views: 0, players: 0, gems: 0 });
    const nofocus = { ...sendScout(four, four.prospects!.find((p) => p.club === null)!.id) } as Record<string, unknown>;
    delete nofocus.sentFor; delete nofocus.learned;
    const t = staffPageView(nofocus as unknown as LeagueState).scouts.flatMap((s) => s.trips);
    expect(t).toHaveLength(1);
    expect(t[0]!.focus).toBeNull();
  });
});

describe('a scout\'s calls', () => {
  const call = (scout: string, prospect: string, name: string, feeling: 'must' | 'for' | 'fine' | 'against' | 'bust', year: number, overall: number, team = 'TOR') => ({ scout, prospect, name, feeling, date: `${year}-03-01`, pick: { year, round: 1, overall, team } });
  /** The league with a skater of the first team and the man of another with `lines` as NHL seasons, and calls of one scout on them and on a man who is gone. */
  function withCalls() {
    const clubs = four.clubs;
    const skater = clubs[0]!.players.find((p) => p.position !== 'G')!;
    const goalie = clubs[1]!.players.find((p) => p.position === 'G')!;
    const held = four.prospects!.find((p) => p.club !== null && !clubs.some((c) => c.players.some((x) => x.id === p.id)))!;
    const scout = four.scouts![0]!.id;
    const calls = [
      call(scout, skater.id, skater.name, 'must', 2023, 14, clubs[2]!.id),
      call(scout, 'gone-1', 'Gone Man', 'bust', 2023, 8),
      call(scout, goalie.id, goalie.name, 'fine', 2024, 40),
      call(scout, held.id, held.name, 'for', 2026, 60),
      call('other', skater.id, skater.name, 'for', 2022, 3),
    ];
    const careers = {
      ...(four.careers ?? {}),
      [skater.id]: { r: [[2024, clubs[0]!.id, 150, 40, 90, 0, 0, 0, 0]] },
      [goalie.id]: { r: [[2024, clubs[1]!.id, 58, 31, 20, 2, 0, 0, 0, 0]] },
    } as never;
    return { st: { ...four, careers, talk: { ...four.talk!, calls } } as LeagueState, skater, goalie, held, scout };
  }
  it('each scout has his calls newest first: the man, how he felt, where he went as text, what he is now, and a mark only when it came good or went bad', () => {
    const { st, skater, goalie, held, scout } = withCalls();
    const v = staffPageView(st).scouts;
    expect(v.find((s) => s.id === 'other')).toBeUndefined();
    const mine = v.find((s) => s.id === scout)!.calls;
    expect(mine.map((c) => c.name)).toEqual([held.name, goalie.name, 'Gone Man', skater.name]);
    const [h, g, gone, sk] = mine as [typeof mine[0], typeof mine[0], typeof mine[0], typeof mine[0]];
    expect(sk.feeling).toBe('must');
    expect(sk.pick).toMatch(/^2023 R1 #14 [A-Z]{3}$/);
    // His seasons in the league (150 games, 130 points) and this season's books so far.
    expect(sk.now).toMatch(/^\d+ GP, \d+ PTS, \d+$/);
    expect(Number(sk.now!.split(' ')[0])).toBeGreaterThanOrEqual(150);
    expect(sk.nowTeam).toBe(st.clubs[0]!.id);
    expect(sk.mark).toBe('good');
    expect(g.now).toMatch(/^\d+ GP, \d+ W, \d+$/);
    expect(Number(g.now!.split(' ')[0])).toBeGreaterThanOrEqual(58);
    expect(g.mark).toBeNull();
    expect([gone.now, gone.nowTeam, gone.mark]).toEqual([null, null, 'good']);
    // A prospect a team still holds: that team, no games line; only a man who is gone has neither.
    expect([h.now, h.nowTeam, h.mark]).toEqual([null, held.club, null]);
  });
  it('pins the goalie\'s line: his games, wins and overall, with no points', () => {
    const { st, goalie, scout } = withCalls();
    const bare = { ...st, stats: { ...st.stats, regular: { skaters: {}, goalies: {} } } } as LeagueState;
    const g = staffPageView(bare).scouts.find((s) => s.id === scout)!.calls.find((c) => c.name === goalie.name)!;
    expect(g.now).toBe(`58 GP, 31 W, ${Math.round(goalie.overall)}`);
  });
  it('a scout with no calls has none, and a league with no talk has none for anyone', () => {
    const { st } = withCalls();
    expect(staffPageView(st).scouts.filter((s) => s.calls.length === 0).length).toBeGreaterThan(0);
    const bare = { ...four } as Record<string, unknown>;
    delete bare.talk;
    expect(staffPageView(bare as unknown as LeagueState).scouts.every((s) => s.calls.length === 0)).toBe(true);
  });
  it('has no score for the scout, no hidden number and no club', () => {
    const { st } = withCalls();
    const keys = [...keysDeep(staffPageView(st).scouts.flatMap((s) => s.calls))].sort();
    expect(keys).toEqual(['feeling', 'mark', 'name', 'now', 'nowTeam', 'pick'].sort());
    expect(JSON.stringify(staffPageView(st))).not.toMatch(/\bclubs?\b|ability|leaning|sure/i);
  });
});

describe('the picker of a scout', () => {
  it('lists the undrafted class of his region, his own staff\'s order first, then the consensus; sent men are left out', () => {
    const v = staffPickerView(four, 'scout1', PAST);
    expect(v.scout).toBe('scout1');
    expect(v.rows.length).toBeGreaterThan(5);
    const byId = new Map(four.prospects!.map((p) => [p.id, p] as const));
    expect(v.rows.every((r) => regionOfLeague(byId.get(r.id)!.league) === 'west' && byId.get(r.id)!.club === null)).toBe(true);
    const ours = v.rows.filter((r) => r.ourRank !== null), rest = v.rows.filter((r) => r.ourRank === null);
    expect(v.rows.slice(0, ours.length)).toEqual(ours);
    expect(ours.map((r) => r.ourRank)).toEqual([...ours.map((r) => r.ourRank!)].sort((a, b) => a - b));
    expect(rest.map((r) => r.rank)).toEqual([...rest.map((r) => r.rank)].sort((a, b) => a - b));
    const sent = sendScout(four, v.rows[0]!.id);
    expect(staffPickerView(sent, 'scout1', PAST).rows.map((r) => r.id)).not.toContain(v.rows[0]!.id);
  });
  it('each line has rank, name, position, what is known and what can be learned (Potential always; never a part already known)', () => {
    const v = staffPickerView(four, 'scout4', PAST);
    expect(v.rows.length).toBeGreaterThan(0);
    for (const r of v.rows) {
      expect(r.menu[0]).toBe('potential');
      for (const k of r.known) expect(r.menu).not.toContain(k);
      expect(r.rank).toBeGreaterThan(0);
      expect(r.known.length + r.menu.length).toBe(5);
    }
    expect(v.rows.filter((r) => r.known.length > 0).length).toBeGreaterThan(0);
    expect(v.rows.filter((r) => r.known.length === 0 && r.ourRank === null).every((r) => r.menu.length === 5)).toBe(true);
  });
  it('the head scout covers leagues the class does not use: his list is our own prospects there (with a part left to learn), none from the class', () => {
    const rows = staffPickerView(four, 'scout7', PAST).rows;
    const byId = new Map(four.prospects!.map((p) => [p.id, p] as const));
    expect(rows.every((r) => byId.get(r.id)!.club === four.userClub && r.menu.length > 1)).toBe(true);
  });
  it('after the class come our own prospects of his region who have a part left to learn (a real one has none); canPick follows the list', () => {
    const class1 = staffPickerView(four, 'scout1', PAST).rows.map((r) => r.id);
    const ours = four.prospects!.find((p) => p.club === null && regionOfLeague(p.league) === 'west' && !class1.slice(0, 1).includes(p.id) && !isRealProspect(p))!;
    const st = { ...four, prospects: four.prospects!.map((p) => (p.id === ours.id ? { ...p, club: four.userClub } : p)) };
    const v = staffPickerView(st, 'scout1', PAST);
    expect(v.rows.map((r) => r.id).slice(-1)).toEqual([ours.id]);
    expect(v.rows.slice(0, -1).every((r) => st.prospects!.find((p) => p.id === r.id)!.club === null)).toBe(true);
    expect(v.rows.find((r) => r.id === ours.id)!.menu.length).toBeGreaterThan(1);
    const real = st.prospects!.filter((p) => p.club === st.userClub && isRealProspect(p));
    expect(real.length).toBeGreaterThan(0);
    expect(real.every((p) => !Object.values(['scout1', 'scout2', 'scout3', 'scout4', 'scout5', 'scout6', 'scout7']).some((id) => staffPickerView(st, id, PAST).rows.some((r) => r.id === p.id)))).toBe(true);
    const pv = staffPageView(four, PAST);
    expect(pv.scouts.map((s) => s.canPick)).toEqual(pv.scouts.map((s) => staffPickerView(four, s.id, PAST).rows.length > 0));
    const none = { ...four, prospects: four.prospects!.filter((p) => p.club !== null && p.club !== four.userClub) };
    expect(staffPageView(none, PAST).scouts.some((s) => s.canPick)).toBe(false);
    const only = { ...none, prospects: [{ ...ours, club: four.userClub }, ...none.prospects] };
    expect(staffPageView(only, PAST).scouts.filter((s) => s.canPick).map((s) => s.id)).toEqual(['scout1']);
  });
  it('has exactly these keys: nothing hidden', () => {
    const keys = [...keysDeep(staffPickerView(four, 'scout1', PAST))].sort();
    expect(keys).toEqual(['id', 'known', 'menu', 'name', 'ourRank', 'position', 'rank', 'rows', 'scout'].sort());
  });
  it('a scout that is not on the staff is an error', () => {
    expect(() => staffPickerView(four, 'scout99', PAST)).toThrow(/no scout/);
  });
});
