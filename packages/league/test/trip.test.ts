import { beforeAll, describe, expect, it } from 'vitest';
import prospectsJson from '@hockey/data/prospects.json';
import { newLeague, TUNING, tripGames, tripScout, type LeagueState, type ProspectsFile } from '../src/index';
import { stepDays } from '../src/season';
import { regionOfLeague, scoutMonth, sendScout } from '../src/scouting';
import { leagueFile } from './helpers';

let st0: LeagueState;
beforeAll(() => { st0 = newLeague(leagueFile(), 'TOR', 5, { growth: true, prospects: prospectsJson as unknown as ProspectsFile }); }, 60000);
const atMonth = (st: LeagueState, m: number): LeagueState => ({ ...st, trend: { day: stepDays(st.start, -1, 400)[m]!, overall: {}, attrs: {} } });

describe('tripScout and tripGames', () => {
  it('names the scout of his region, the head scout for a league nobody covers, and null for an unknown or held man', () => {
    const st = st0, scouts = st.scouts!;
    const members = st.prospects!.filter((p) => p.club === null);
    const head = scouts.find((s) => s.region === 'any')!;
    const regions = new Set<string>();
    for (const p of members) {
      const r = regionOfLeague(p.league);
      const want = scouts.find((s) => s.region === r) ?? head;
      expect(tripScout(st, p.id)).toBe(want.id);
      regions.add(r);
    }
    expect(regions.size).toBeGreaterThan(2);
    expect(tripScout(st, 'nobody')).toBeNull();
    const held = { ...st, prospects: st.prospects!.map((p, i) => (i === 0 ? { ...p, club: 'OTT' } : p)) };
    expect(tripScout(held, st.prospects![0]!.id)).toBeNull();
    const mine = { ...st, prospects: st.prospects!.map((p, i) => (i === 0 ? { ...p, club: st.userClub } : p)) };
    expect(tripScout(mine, st.prospects![0]!.id)).not.toBeNull();
  });

  it('scoutMonth puts a trip on the scout tripScout names, one trip in each region', () => {
    const st = atMonth(st0, 0);
    const seen = new Set<string>();
    let s = st;
    const ids: string[] = [];
    for (const p of st.prospects!.filter((q) => q.club === null && q.year === 2027)) {
      const key = regionOfLeague(p.league);
      if (seen.has(key)) continue;
      seen.add(key); ids.push(p.id); s = sendScout(s, p.id);
    }
    const r = scoutMonth({ ...s, autoScout: false, starred: [] });
    for (const id of ids) {
      const who = tripScout(s, id)!, i = s.scouts!.findIndex((x) => x.id === who);
      expect(r.viewings![id]![i]).toBeGreaterThanOrEqual(1);
      expect(r.viewings![id]!.reduce((a, b) => a + b, 0)).toBe(r.viewings![id]![i]);
    }
  });

  it('owes the focus its games', () => {
    expect(tripGames(undefined)).toBe(TUNING.scouting.sentViews);
    expect(tripGames(null)).toBe(TUNING.scouting.sentViews);
    for (const f of ['type', 'game', 'comp', 'character'] as const) expect(tripGames(f)).toBe(TUNING.scouting.sentViews);
    expect(tripGames('potential')).toBe(TUNING.scouting.focus.potentialViews);
  });
});
