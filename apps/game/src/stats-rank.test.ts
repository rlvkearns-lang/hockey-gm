/** Owner comment on Stats: filtered to one club, the number in the first column is the league place, not 1..n in the club. */
import { statsPage } from "./ui/stats";
import type { App } from "./ui/app";
import { beforeAll, describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import type { LeagueFile } from '@hockey/league';
import type { FromWorker, Request, StatsQuery, StatsView } from './protocol';
import { createHandler } from './worker';

const FILE = leagueJson as unknown as LeagueFile;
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

it('finds players across teams independently of stats filters', () => {
  const search = (name: string) => call<{ rows: { name: string; team: string }[] }>({
    type: 'get', view: { kind: 'playerSearch', name },
  } as never).rows;
  expect(search('MCDÁV')).toContainEqual(expect.objectContaining({ name: 'Connor McDavid', team: 'EDM' }));
  expect(search('   ')).toEqual([]);
  expect(search('zxxyyzz')).toEqual([]);
});

it('opens skater profiles from goalie stats and clears results without replacing the table', async () => {
  const root = document.createElement('div');
  const client = { get: async (view: unknown) => call({ type: 'get', view } as Request) };
  await statsPage({ client, summary: null } as unknown as App, root, ['goalies']);
  const table = root.querySelector('table');
  const field = root.querySelector<HTMLInputElement>('input[type="search"]')!;
  field.value = 'mcdavid';
  field.dispatchEvent(new Event('input'));
  await Promise.resolve();
  const link = root.querySelector('[aria-live] a.plink');
  expect(link?.textContent).toBe('Connor McDavid');
  expect(link?.getAttribute('href')).toMatch(/^#\/player\/.+/);
  field.value = '';
  field.dispatchEvent(new Event('input'));
  expect(root.querySelector('[aria-live] a')).toBeNull();
  expect(root.querySelector('table')).toBe(table);
});
