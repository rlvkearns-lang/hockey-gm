/** The big alerts: only new things, only what is worth stopping for, the biggest first, and a line that is quoted stays his line (loud.ts, worker's `stopFor`). */
import { beforeAll, describe, expect, it } from 'vitest';
import { threadOf, type LeagueState } from '@hockey/league';
import type { LoudAlert, SimReply, Summary, TalkThreadView } from './protocol';
import { loudAlerts } from './loud';
import { rig } from './ui/test-rig';

const r = rig();
let before: LeagueState, after: LeagueState;
const seen: { a: LoudAlert; st: LeagueState; before: LeagueState }[] = [];
beforeAll(() => {
  r.call({ type: 'new', club: 'VAN', seed: 7, injuries: true } as never);
  for (let i = 0; i < 30; i++) {
    before = r.handler.state()!;
    const reply = r.call<SimReply>({ type: 'sim', stop: 'nextUserGame' });
    after = r.handler.state()!;
    for (const a of reply.summary.loud ?? []) seen.push({ a, st: after, before });
  }
}, 60_000);

const reserves = (st: LeagueState) => (st.health?.reserves.VAN ?? []).map((p) => p.id);
const mine = (st: LeagueState, id: string) => st.clubs.find((c) => c.id === 'VAN')!.players.some((p) => p.id === id) || reserves(st).includes(id);

describe('what he is stopped for', () => {
  it('his own men hurt for a week or more, and a man who has come to talk; not every game', () => {
    const hurt = seen.filter((x) => x.a.kind === 'hurt');
    expect(hurt.length).toBeGreaterThan(0);
    for (const { a, st } of hurt) {
      expect(mine(st, a.face!.id)).toBe(true);
      const c = st.health!.cases.filter((x) => x.id === a.face!.id).at(-1)!;
      expect(c.cleared - c.day).toBeGreaterThanOrEqual(7);
      expect(a.go.href).toBe('#/lines');
      expect(a.medical).toBeTruthy();
    }
    const talks = seen.filter((x) => x.a.kind === 'talk');
    expect(talks.length).toBeGreaterThan(0);
    for (const { a, st } of talks) expect(threadOf(st, `player:${a.face!.id}`).some((m) => m.id === a.message)).toBe(true);
    for (const { a } of seen) if (a.kind === 'star' || a.kind === 'trade') expect(a.team).not.toBe('');
  });

  it('nothing twice, and nothing when nothing has been played', () => {
    const keys = seen.map(({ a, st }) => `${a.kind}:${a.title}:${st.day}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(loudAlerts(after, after)).toEqual([]);
    expect(r.call<Summary>({ type: 'talkAuto', on: false } as never)).not.toHaveProperty('loud');
  });

  it('what he said on the card is what stands in the talk', () => {
    const x = [...seen].reverse().find((y) => y.a.kind === 'talk')!;
    const v = r.call<TalkThreadView>({ type: 'get', view: { kind: 'talkThread', who: `player:${x.a.face!.id}` } } as never);
    const said = v.lines.find((l) => l.id === x.a.message);
    expect(said).toMatchObject({ text: x.a.quote, ai: null });
    const reply = r.call<{ kept: boolean }>({ type: 'talkAi', msg: x.a.message!, k: 'x', text: 'Something else.' } as never);
    expect(reply.kept).toBe(false);
  });

  it('a big trade between two others is told by its biggest name; his own trades and small ones are not', () => {
    const [a, b] = after.clubs.filter((c) => c.id !== 'VAN');
    const star = [...b!.players].filter((p) => p.position !== 'G').sort((x, y) => y.overall - x.overall)[0]!, small = [...b!.players].sort((x, y) => x.overall - y.overall)[0]!;
    const big = { ...star, overall: 91 }, deal = (id: number, from: string, to: string, p: typeof star) => ({ id, day: after.day, date: '2026-12-01', season: after.season, from, to, gives: [{ kind: 'player' as const, id: p.id, text: p.name }], gets: [{ kind: 'pick' as const, text: '2027 1st' }] });
    const next = (d: ReturnType<typeof deal>): LeagueState => ({ ...after, clubs: after.clubs.map((c) => (c.id === b!.id ? { ...c, players: c.players.map((p) => (p.id === star.id ? big : p)) } : c)), trade: { ...after.trade!, done: [...after.trade!.done, d] } });
    expect(loudAlerts(after, next(deal(9001, a!.id, b!.id, star)))).toMatchObject([{ kind: 'trade', team: b!.id, title: `${star.name} is traded`, trade: [{ team: b!.id, gets: [star.name] }, { team: a!.id, gets: ['2027 1st'] }] }]);
    expect(loudAlerts(after, next(deal(9002, a!.id, b!.id, small)))).toEqual([]);
    expect(loudAlerts(after, next(deal(9003, 'VAN', b!.id, star)))).toEqual([]);
  });
});
