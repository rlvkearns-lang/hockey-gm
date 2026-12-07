/**
 * Task 12: a category's number weighs each rating by what it counts for in his overall (floor 0.1); its stars are his
 * standing among the league's players of his position group. Expected numbers are worked out here, not by the helper.
 */
import { describe, expect, it } from 'vitest';
import type { LeagueFile, LeaguePlayer } from '@hockey/league';
import { overallWeights, GOALIE as goalieWeights } from '@hockey/data/src/overall';
import leagueJson from '@hockey/data/league.json';
import type { FromWorker, PlayerCard, PlayerView, Request, RosterView } from './protocol';
import { STAR_SHARES, starsForShare, categoryBuilds } from './views-club';
import { createHandler } from './worker';

const FILE = leagueJson as unknown as LeagueFile;
const handler = createHandler(undefined, FILE);
let seq = 0;
const call = <T,>(msg: Request): T => {
  let reply: FromWorker | undefined;
  handler.handle({ ...msg, id: ++seq } as never, (m) => { if (m.type === 'reply') reply = m; });
  if (reply === undefined || reply.type !== 'reply') throw new Error('no reply');
  if (!reply.ok) throw new Error(reply.error);
  return reply.data as T;
};
const get = <T,>(view: unknown) => call<T>({ type: 'get', view } as never);
call({ type: 'new', club: 'VAN', seed: 12 });
const all = (): LeaguePlayer[] => handler.state()!.clubs.flatMap((c) => c.players);
const byId = (id: string) => all().find((p) => p.id === id)!;

const SKATER: Record<string, string[]> = {
  Shooting: ['wristAccuracy', 'wristPower', 'slapAccuracy', 'slapPower'], Playmaking: ['passing', 'vision', 'puckHandling', 'deking', 'handEye', 'faceoffs'],
  Skating: ['speed', 'acceleration', 'agility', 'balance', 'stamina'], Physical: ['strength', 'bodyChecking', 'aggression', 'fighting', 'durability'],
  Defence: ['defensivePositioning', 'stickChecking', 'shotBlocking'], Mental: ['iq', 'poise', 'compete', 'discipline', 'fortitude'],
};
const GOALIE: Record<string, string[]> = { Goaltending: ['reflexes', 'positioning', 'reboundControl', 'glove', 'blocker', 'lateral'], 'Puck and poise': ['puckHandling', 'poise'] };

/** The weighted mean written out: his overall's weights, 0.1 for a rating with none or under 0.1. */
function weighted(p: LeaguePlayer, keys: string[]): number {
  const goalie = p.position === 'G';
  const w = (goalie ? goalieWeights : overallWeights(p)) as Record<string, number | undefined>;
  const src = (goalie ? p.goalie : p.attrs) as unknown as Record<string, number>;
  let num = 0, den = 0;
  for (const k of keys) { const x = Math.max(0.1, w[k] ?? 0.1); num += x * src[k]!; den += x; }
  return Math.round(num / den);
}
const numbers = (p: LeaguePlayer) => Object.entries(p.position === 'G' ? GOALIE : SKATER).map(([g, keys]) => [g, weighted(p, keys)] as const);
const group = (p: LeaguePlayer) => (p.position === 'G' ? 'G' : p.position === 'LD' || p.position === 'RD' ? 'D' : 'F');

describe('category numbers', () => {
  const roster = get<RosterView>({ kind: 'roster' });
  const pickOf = (pos: string[]) => roster.rows.find((r) => pos.includes(r.position))!;
  for (const [label, pos] of [['a winger', ['LW', 'RW']], ['a centre', ['C']], ['a defenceman', ['LD', 'RD']], ['a goalie', ['G']]] as const) {
    it(`${label}: every category equals the weighted mean of his stored ratings, on the page and on the card`, () => {
      const r = pickOf([...pos]);
      const p = byId(r.id);
      const pv = get<PlayerView>({ kind: 'player', id: p.id });
      expect(pv.ratings.map((g) => [g.group, g.average])).toEqual(numbers(p));
      expect(get<PlayerCard>({ kind: 'playerCard', id: p.id }).categories).toEqual(pv.ratings.map((g) => [g.group, g.average]));
    });
  }
  it('a forward whose wrist ratings are above his slap ratings has a Shooting number above the plain mean', () => {
    const p = all().find((q) => ['LW', 'C', 'RW'].includes(q.position) && q.attrs.wristAccuracy > q.attrs.slapAccuracy + 10 && q.attrs.wristPower > q.attrs.slapPower + 10)!;
    const a = p.attrs;
    const plain = (a.wristAccuracy + a.wristPower + a.slapAccuracy + a.slapPower) / 4;
    const pv = get<PlayerView>({ kind: 'player', id: p.id });
    expect(pv.ratings[0]!.average).toBeGreaterThan(Math.round(plain));
  });
});

describe('category stars', () => {
  it('follow the table at each edge', () => {
    const want = [[0, 5], [0.0149, 5], [0.015, 4.5], [0.0499, 4.5], [0.05, 4], [0.1199, 4], [0.12, 3.5], [0.2499, 3.5], [0.25, 3], [0.3999, 3], [0.4, 2.5], [0.5999, 2.5], [0.6, 2], [0.7799, 2], [0.78, 1.5], [0.8999, 1.5], [0.9, 1], [0.9699, 1], [0.97, 0.5], [1, 0.5]];
    for (const [share, stars] of want) expect(starsForShare(share!), String(share)).toBe(stars);
    expect(STAR_SHARES).toHaveLength(9);
  });
  it("the league's best forward at Playmaking has five stars; the median defenceman at Defence has two and a half or three", () => {
    const fw = all().filter((p) => group(p) === 'F');
    const best = fw.reduce((a, b) => (weighted(b, SKATER.Playmaking!) > weighted(a, SKATER.Playmaking!) ? b : a));
    expect(get<PlayerView>({ kind: 'player', id: best.id }).ratings.find((g) => g.group === 'Playmaking')!.stars).toBe(5);
    const d = all().filter((p) => group(p) === 'D').sort((a, b) => weighted(a, SKATER.Defence!) - weighted(b, SKATER.Defence!));
    const mid = d[Math.floor(d.length / 2)]!;
    expect([2.5, 3]).toContain(get<PlayerView>({ kind: 'player', id: mid.id }).ratings.find((g) => g.group === 'Defence')!.stars);
  });
  it('are the share of his group with a higher number, worked out here', () => {
    for (const p of all().filter((_, i) => i % 40 === 0)) {
      const pv = get<PlayerView>({ kind: 'player', id: p.id });
      const peers = all().filter((q) => group(q) === group(p));
      for (const [g, n] of numbers(p)) {
        const share = peers.filter((q) => numbers(q).find(([x]) => x === g)![1] > n).length / peers.length;
        expect(pv.ratings.find((x) => x.group === g)!.stars, `${p.name} ${g}`).toBe(starsForShare(share));
      }
    }
  });
  it('two pages in the same state build the league-wide lists once', () => {
    call({ type: 'sim', stop: 'day' } as never);
    const ids = all().slice(0, 2).map((p) => p.id);
    const before = categoryBuilds.count;
    for (const id of ids) get<PlayerView>({ kind: 'player', id });
    get<PlayerCard>({ kind: 'playerCard', id: ids[0]! });
    expect(categoryBuilds.count - before).toBe(1);
  });
});
