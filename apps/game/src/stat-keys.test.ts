/** One order and one set of names for the stats, everywhere (stat-keys.ts), and the in-depth pages on top of them. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { PlayerView, StatsQuery, StatsView, TeamStatsView } from './protocol';
import { GOALIE, GOALIE_SETS, SKATER, SKATER_SETS, TEAM_SETS, shown, skaterStats } from './stat-keys';
import { rig } from './ui/test-rig';

const r = rig();
beforeAll(() => { r.call({ type: 'new', club: 'VAN', seed: 7 } as never); r.call({ type: 'sim', stop: { date: '2026-11-20' }, archiveSpecialTeams: true } as never); }, 60_000);
const stats = (q: Partial<StatsQuery>) => r.call<StatsView>({ type: 'get', view: { kind: 'stats', query: { who: 'skaters', playoffs: false, sort: 'p', desc: true, page: 0, ...q } } } as never);

describe('the stat line', () => {
  it('is in the owner’s order, whatever order a page asks in', () => {
    const at = (k: string) => SKATER.findIndex((x) => x.key === k);
    const order = ['gp', 'g', 'a', 'p', 'plusMinus', 'pPerGp', 'shots', 'shootingPct', 'hits', 'blocks', 'toiPerGame', 'ppg', 'ppp', 'shg', 'shp', 'gwg', 'faceoffPct', 'takeaways', 'giveaways', 'pim', 'fights'];
    expect(order.map(at)).toEqual([...order.map(at)].sort((a, b) => a - b));
    expect(skaterStats('p', 'gp', 'g').map((x) => x.key)).toEqual(['gp', 'g', 'p']);
    for (const list of [SKATER, GOALIE]) expect(new Set(list.map((x) => x.label)).size).toBe(list.length);
    // A goalie is not a man with goals and assists.
    expect(GOALIE.map((x) => x.key)).not.toContain('g');
  });
  it('writes a number one way', () => {
    expect([shown({ as: 'pct' }, 0.513), shown({ as: 'sv' }, 0.913), shown({ as: 'pm' }, 12), shown({ as: 's1' }, -1.24), shown({ as: 'n' }, null)]).toEqual(['51.3', '.913', '+12', '−1.2', '—']);
  });
});

describe('in depth', () => {
  it('every column of every page has numbers behind it', () => {
    for (const [who, sets] of [['skaters', SKATER_SETS], ['goalies', GOALIE_SETS]] as const) for (const set of sets) {
      const v = stats({ who, set: set.id, sort: set.lead ?? 'gp' });
      expect(v.rows.length, set.id).toBeGreaterThan(10);
      for (const x of set.stats) expect(v.rows.some((row, i) => { const n = (v.deep![i] as Record<string, unknown>)[x.key] ?? (row as unknown as Record<string, unknown>)[x.key]; return typeof n === 'number'; }), `${set.id}.${x.key}`).toBe(true);
    }
    const teams = r.call<TeamStatsView>({ type: 'get', view: { kind: 'teamStats', playoffs: false } } as never);
    expect(teams.rows).toHaveLength(32);
    for (const set of TEAM_SETS) for (const x of set.stats) expect(teams.rows.every((t) => typeof t.deep[x.key] === 'number'), x.key).toBe(true);
  });
  it('sorts by one of them, best first', () => {
    const v = stats({ set: SKATER_SETS[0]!.id, sort: SKATER_SETS[0]!.lead ?? 'gp' }), key = v.query.sort;
    const list = v.rows.map((row, i) => (v.deep![i]![key] ?? (row as unknown as Record<string, number>)[key]) as number);
    expect(list).toEqual([...list].sort((a, b) => b - a));
  });
  it('a player’s page has them with his place in the league', () => {
    const id = stats({}).rows[0]!.id, v = r.call<PlayerView>({ type: 'get', view: { kind: 'player', id } } as never);
    const d = v.deep!.regular!;
    expect(d.places.p).toBeLessThanOrEqual(3);
    expect(d.of).toBeGreaterThan(100);
    expect((d.row.a1 ?? 0) + (d.row.a2 ?? 0)).toBe((d.plain as { a: number }).a);
  });
});
