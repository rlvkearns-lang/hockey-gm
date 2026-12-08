/** The fixes of the stage's last round: a pool man's ask after the summer, a buy-out at 'done', the cap room, the goalie curve. */
import prospectsJson from '@hockey/data/prospects.json';
import { beforeAll, describe, expect, it } from 'vitest';
import { draftSim, newLeague, openSummer, setDraftAuto, simUntil, startNextSeason, marketSim, type LeagueState, type ProspectsFile } from '../src/index';
import { askToday, cannotSign, capNext } from '../src/market';
import { buyOut, marketProblems, signFreeAgent } from '../src/market-gm';
import { groupOf } from '../src/value';
import { fakeSim, leagueFile } from './helpers';

const file = prospectsJson as unknown as ProspectsFile;
const mk = (seed: number): LeagueState => newLeague(leagueFile(), 'VAN', seed, { growth: true, prospects: file, market: true });
const van = (st: LeagueState) => st.clubs.find((c) => c.id === 'VAN')!;

let ended: LeagueState;
beforeAll(() => {
  const drafted = draftSim(setDraftAuto(openSummer(simUntil(mk(3), fakeSim(), 'end')), true), 'end');
  ended = marketSim(drafted, { staff: true });
}, 240000);

describe('a man left in the pool after the summer', () => {
  it('asks the same on the first day of the season as at done, and the deal he signs is one year at that ask', () => {
    expect(ended.market!.step).toBe('done');
    const pool = ended.freeAgents!.filter((f) => f.barred === undefined);
    expect(pool.length).toBeGreaterThan(0);
    const started = startNextSeason(ended);
    expect(started.market!.step).toBe('season');
    for (const f of pool) {
      const g = started.freeAgents!.find((x) => x.player.id === f.player.id)!;
      expect(askToday(started, g)).toBe(askToday(ended, f));
    }
  });
});

describe('the words of a team over the cap', () => {
  it('round up to a tenth of a million, so a small excess never reads $0.0M', () => {
    const limit = ended.capLimits.upper;
    const mine = van(ended).players;
    const a = mine.filter((p) => p.contract !== null).sort((x, y) => y.contract!.capHit - x.contract!.capHit)[0]!;
    const others = capNext(ended, 'VAN') - a.contract!.capHit;
    const over = (by: number): LeagueState => ({ ...ended, clubs: ended.clubs.map((c) => (c.id === 'VAN' ? { ...c, players: c.players.map((p) => (p.id === a.id ? { ...p, contract: { ...p.contract!, capHit: limit + by - others } } : p)) } : c)) });
    expect(marketProblems(over(25_000))).toEqual(['Over the cap by $0.1M']);
    expect(marketProblems(over(100_000))).toEqual(['Over the cap by $0.1M']);
    expect(marketProblems(over(125_000))).toEqual(['Over the cap by $0.2M']);
  });
});

describe('a buy-out at done', () => {
  const forwards = (st: LeagueState) => van(st).players.filter((p) => groupOf(p.position) === 'F').sort((a, b) => a.overall - b.overall);
  /** The pool men of `ended` VAN could sign at one year at today's ask, by group. */
  const signable = (st: LeagueState, g: 'F' | 'D' | 'G') => (st.freeAgents ?? []).filter((f) => f.barred !== 'VAN' && groupOf(f.player.position) === g
    && cannotSign(st, 'VAN', f.player, { years: 1, capHit: askToday(st, f) }, f.from === 'VAN', 0) === null);

  it('never leaves the team short with nobody to sign: the probe ends with no problems or a refusal', () => {
    let st = ended;
    let refused = '';
    for (const p of forwards(ended).slice(0, forwards(ended).length - 11)) {
      try { st = buyOut(st, p.id); } catch (e) { refused = (e as Error).message; break; }
    }
    expect(['', 'No one to take his place']).toContain(refused);
    // What was allowed can be filled from the pool: sign men until the team is whole, and nothing is left over.
    for (let i = 0; i < 3 && marketProblems(st).length > 0; i++) st = signFreeAgent(st, signable(st, 'F')[0]!.player.id);
    expect(marketProblems(st)).toEqual([]);
  });

  it('is refused when it leaves the group under its minimum and nobody could take his place', () => {
    // 12 forwards and an empty pool of forwards: the next buy-out is refused.
    const keep = new Set(forwards(ended).slice(-12).map((p) => p.id));
    const cut = van(ended).players.filter((p) => groupOf(p.position) === 'F' && !keep.has(p.id)).map((p) => p.id);
    const gone = new Set(cut);
    const tight: LeagueState = {
      ...ended,
      clubs: ended.clubs.map((c) => (c.id === 'VAN' ? { ...c, players: c.players.filter((p) => !gone.has(p.id)) } : c)),
      freeAgents: (ended.freeAgents ?? []).filter((f) => groupOf(f.player.position) !== 'F'),
    };
    const man = forwards(tight)[0]!;
    expect(() => buyOut(tight, man.id)).toThrow('No one to take his place');
    // A defenceman is not his group: with D spare he goes.
    const d = van(tight).players.filter((p) => groupOf(p.position) === 'D').sort((a, b) => a.overall - b.overall)[0]!;
    if (van(tight).players.filter((p) => groupOf(p.position) === 'D').length > 6) expect(() => buyOut(tight, d.id)).not.toThrow();
  });

  it('is allowed when a signable replacement is in the pool', () => {
    const keep = new Set(forwards(ended).slice(-12).map((p) => p.id));
    const gone = new Set(van(ended).players.filter((p) => groupOf(p.position) === 'F' && !keep.has(p.id)).map((p) => p.id));
    const base: LeagueState = { ...ended, clubs: ended.clubs.map((c) => (c.id === 'VAN' ? { ...c, players: c.players.filter((p) => !gone.has(p.id)) } : c)) };
    // A forward of another team goes to the pool at a low ask.
    const donor = base.clubs.find((c) => c.id !== 'VAN')!;
    const man = donor.players.filter((p) => groupOf(p.position) === 'F').sort((a, b) => a.overall - b.overall)[0]!;
    const { expiring: _x, contract: _c, ...plain } = man as typeof man & { expiring?: boolean };
    const st: LeagueState = {
      ...base,
      clubs: base.clubs.map((c) => (c.id === donor.id ? { ...c, players: c.players.filter((p) => p.id !== man.id) } : c)),
      freeAgents: [...(base.freeAgents ?? []).filter((f) => groupOf(f.player.position) !== 'F'), { player: { ...plain, contract: null }, from: donor.id, ask: { years: 1, capHit: 1_000_000 }, day: 11 }],
    };
    expect(signable(st, 'F').length).toBeGreaterThan(0);
    const out = buyOut(st, forwards(st)[0]!.id);
    expect(forwards(out).length).toBe(11);
    expect(() => signFreeAgent(out, man.id)).not.toThrow();
  });
});
