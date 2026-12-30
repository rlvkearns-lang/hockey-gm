/** Owner comment on Stats: filtered to one club, the number in the first column is the league place, not 1..n in the club. */
import { beforeAll, describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import { newLeague, type LeagueFile } from '@hockey/league';
import { home } from './views';
import { statsView } from './views-stats';
import type { FromWorker, Request, StatsQuery, StatsView } from './protocol';
import { createHandler } from './worker';

const FILE = leagueJson as unknown as LeagueFile;

it.each(['faceoffPct', 'shootingPct'])('keeps blank %s after measured zeroes in both directions', sort => {
  const st = newLeague(FILE, 'VAN', 7);
  const line = { club: 'VAN', gp: 1, g: 0, a: 0, pm: 0, pim: 0, ppg: 0, ppa: 0, shg: 0, sha: 0, gwg: 0,
    s: 2, hits: 0, blk: 0, fow: 0, fol: 2, gv: 0, tk: 0, toi: 900, toiPp: 0, toiSh: 0 };
  st.stats.regular.skaters = {
    blank: { ...line, a: 2, ...(sort === 'faceoffPct' ? { fol: 0 } : { s: 0 }) },
    zero: line,
    half: { ...line, club: 'EDM', g: 1, fow: 1, fol: 1 },
    full: { ...line, g: 2, fow: 2, fol: 0 },
  };
  for (const desc of [true, false]) {
    const query = { who: 'skaters', sort, desc, playoffs: false, page: 0 } as const;
    const measured = desc ? ['full', 'half', 'zero'] : ['zero', 'half', 'full'];
    expect(statsView(st, query).rows.map(r => r.id)).toEqual([...measured, 'blank']);
    const team = statsView(st, { ...query, club: 'VAN' });
    expect(team.rows.map(r => r.id)).toEqual([measured[0], measured[2], 'blank']);
    expect(team.ranks.slice(0, 2)).toEqual([1, 3]);
  }
});

it('keeps the same fifth goalie on Home and in Stats when save percentages tie', () => {
  const st = newLeague(FILE, 'VAN', 7);
  const pair = st.clubs.find(c => c.id === 'VAN')!.players.filter(p => p.position === 'G').slice(0, 2);
  const leaders = st.clubs.filter(c => c.id !== 'VAN').slice(0, 4).map(c => c.players.find(p => p.position === 'G')!);
  for (const [i, player] of [...leaders, ...pair].entries()) {
    const gp = i === 5 ? 4 : 6;
    const w = i === 4 ? 1 : 3;
    const ga = i < 4 ? 9 : 15;
    st.stats.regular.goalies[player.id] = {
      club: st.clubs.find(c => c.players.includes(player))!.id, gp, gs: gp, w, l: gp - w, otl: 0,
      ga, sa: 150, sv: 150 - ga, so: 0, toi: 3600 * gp,
    };
  }
  const board = home(st);
  const query = { who: 'goalies', sort: 'savePct', desc: true, playoffs: false, page: 0, minGp: 1 } as const;
  expect(board.leaders.savePct[4]?.id).toBe(pair[0]!.id);
  expect(statsView(st, query).rows.slice(0, 5).map(r => r.id)).toEqual(board.leaders.savePct.map(r => r.id));
  const team = statsView(st, { ...query, club: 'VAN' });
  expect(team.rows.map(r => r.id)).toEqual(board.teamLeaders.savePct.map(r => r.id));
  expect(team.ranks).toEqual([5, 6]);
});

const handler = createHandler(undefined, FILE);
let id = 0;
const call = <T,>(msg: Request): T => {
  let reply: FromWorker | undefined;
  handler.handle({ ...msg, id: ++id } as never, (m) => { if (m.type === 'reply') reply = m; });
  if (reply === undefined || reply.type !== 'reply' || !reply.ok) throw new Error('no reply');
  return reply.data as T;
};
const stats = (query: Partial<StatsQuery> & Pick<StatsQuery, 'who' | 'sort' | 'desc'>, page = 0) =>
  call<StatsView>({ type: 'get', view: { kind: 'stats', query: { playoffs: false, page, ...query } } } as never);

/** Every row of the league list (all pages) with its place as the page numbers it with no club filter: page * 50 + i + 1. */
function league(query: Partial<StatsQuery> & Pick<StatsQuery, 'who' | 'sort' | 'desc'>): Map<string, number> {
  const out = new Map<string, number>();
  for (let page = 0; ; page++) {
    const v = stats(query, page);
    v.rows.forEach((r, i) => out.set(r.id, page * 50 + i + 1));
    if (page >= v.pages - 1) break;
  }
  return out;
}

beforeAll(() => {
  call({ type: 'new', club: 'VAN', seed: 21 } as never);
  call({ type: 'sim', stop: 'week' } as never);
  call({ type: 'sim', stop: 'week' } as never);
  call({ type: 'sim', stop: 'week' } as never);
});

describe('Stats: league rank with a club filter', () => {
  it('with no club filter the ranks are the plain places (nothing changes)', () => {
    const v = stats({ who: 'skaters', sort: 'p', desc: true }, 1);
    expect(v.ranks).toEqual(v.rows.map((_, i) => 50 + i + 1));
  });

  it("a club's skaters sorted by points carry their league places, not 1..n", () => {
    const places = league({ who: 'skaters', sort: 'p', desc: true });
    const v = stats({ who: 'skaters', sort: 'p', desc: true, club: 'VAN' });
    expect(v.rows.length).toBeGreaterThan(10);
    expect(v.ranks).toHaveLength(v.rows.length);
    v.rows.forEach((r, i) => expect(v.ranks[i], r.name).toBe(places.get(r.id)));
    // Ascending in the club list, and not the within-club count (the club's best man is not 1 unless he leads the league).
    const best = Math.min(...v.ranks);
    const leader = stats({ who: 'skaters', sort: 'p', desc: true }).rows[0]!;
    expect(best === 1).toBe(leader.club === 'VAN');
    expect(v.ranks).not.toEqual(v.rows.map((_, i) => i + 1));
  });

  it('the same player has the same number with and without the club filter, in every filter combination', () => {
    for (const extra of [{}, { pos: 'D' }, { pos: 'F' }, { minGp: 3 }]) {
      const q = { who: 'skaters' as const, sort: 'p', desc: true, ...extra };
      const places = league(q);
      const v = stats({ ...q, club: 'VAN' });
      v.rows.forEach((r, i) => expect(v.ranks[i], `${r.name} ${JSON.stringify(extra)}`).toBe(places.get(r.id)));
    }
  });

  it('re-sorting by goals re-ranks against the league by goals, in the direction sorted', () => {
    for (const desc of [true, false]) {
      const places = league({ who: 'skaters', sort: 'g', desc });
      const v = stats({ who: 'skaters', sort: 'g', desc, club: 'VAN' });
      v.rows.forEach((r, i) => expect(v.ranks[i], `${r.name} ${desc}`).toBe(places.get(r.id)));
    }
  });

  it('goalies by save percentage likewise, with the minimum-games filter applied to the ranking', () => {
    for (const minGp of [undefined, 1, 3]) {
      const q = { who: 'goalies' as const, sort: 'savePct', desc: true, minGp };
      const places = league(q);
      const v = stats({ ...q, club: 'VAN' });
      expect(v.rows.length, `minGp ${minGp}`).toBeGreaterThan(0);
      v.rows.forEach((r, i) => expect(v.ranks[i], `${r.name} ${minGp}`).toBe(places.get(r.id)));
    }
    // A higher minimum drops league goalies from the ranking, so a club goalie's place can only improve.
    const loose = stats({ who: 'goalies', sort: 'savePct', desc: true, club: 'VAN', minGp: 1 });
    const strict = stats({ who: 'goalies', sort: 'savePct', desc: true, club: 'VAN', minGp: 3 });
    for (const [i, r] of strict.rows.entries()) {
      const j = loose.rows.findIndex((x) => x.id === r.id);
      expect(strict.ranks[i]!).toBeLessThanOrEqual(loose.ranks[j]!);
    }
  });
});
