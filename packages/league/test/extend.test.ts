/** Signing a man to his next deal before the summer: who can, what it does to the year he is playing, the summer after it, and the other teams doing the same. */
import prospectsJson from '@hockey/data/prospects.json';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  askAfterTalks, capNext, dealSay, extendDay, letGo, mayExtend, newLeague, nextBooks, nextUpper, offerResign, offerTo, openSummer, releaseExpiring, resignRoom, sayables, simUntil, talkResign, talkTo, threadOf,
  type LeaguePlayer, type LeagueState, type ProspectsFile,
} from '../src/index';
import { nextSeasonLabel } from '../src/labels';
import { fakeSim, leagueFile } from './helpers';

let start: LeagueState, end: LeagueState;
const team = (st: LeagueState) => st.clubs.find((c) => c.id === st.userClub)!;
const man = (st: LeagueState, id: string) => team(st).players.find((p) => p.id === id)!;
const lastYear = (st: LeagueState): LeaguePlayer[] => team(st).players.filter((p) => mayExtend(st, p)).sort((a, b) => b.overall - a.overall);
/** A lot of room under next season's limit. */
const roomy = (st: LeagueState): LeagueState => ({ ...st, clubs: st.clubs.map((c) => (c.id !== st.userClub ? c : { ...c, players: c.players.map((p) => (p.contract === null || p.contract.through === st.season ? p : { ...p, contract: { ...p.contract, years: p.contract.years.map((y) => (y.season === st.season ? y : { ...y, capHit: 1_000_000 })) } })) })) });
beforeAll(() => {
  start = roomy(newLeague(leagueFile(), 'VAN', 5, { growth: true, prospects: prospectsJson as unknown as ProspectsFile, market: true, talk: true, people: true }));
  end = simUntil(start, fakeSim(), 'end');
}, 240000);

describe('in the season', () => {
  it('a man in the last year of his deal signs, and plays this year out on the old one', () => {
    const p = lastYear(start)[0]!, ask = askAfterTalks(start, p), next = nextSeasonLabel(start.season);
    const before = team(start).cap.hit, st = offerResign(start, p.id, { years: 3, capHit: Math.max(ask.capHit, Math.min(resignRoom(start, p), Math.round(ask.capHit * 1.4 / 25_000) * 25_000)) });
    const q = man(st, p.id);
    expect(q.contract!.capHit).toBe(p.contract!.capHit);
    expect(q.contract!.years.filter((y) => y.season <= start.season)).toEqual(p.contract!.years.filter((y) => y.season <= start.season));
    expect(q.contract!.years.filter((y) => y.season >= next)).toHaveLength(3);
    expect(q.contract!.ext).toBe(next);
    expect(team(st).cap.hit).toBe(before);
    expect(nextBooks(st, st.userClub).hit).toBeGreaterThan(nextBooks(start, st.userClub).hit);
    expect(st.market!.ahead!.at(-1)).toMatchObject({ id: p.id, team: st.userClub, years: 3 });
    expect(mayExtend(st, q)).toBe(false);
  });

  it('a man with more years left cannot, nor one of another team', () => {
    const signed = team(start).players.find((p) => p.contract !== null && p.contract.through > start.season)!;
    expect(() => offerResign(start, signed.id, { years: 2, capHit: 2_000_000 })).toThrow('Not expiring');
    expect(() => talkResign(start, signed.id, 'wants')).toThrow('Not expiring');
    expect(() => offerResign(start, start.clubs.find((c) => c.id !== start.userClub)!.players[0]!.id, { years: 2, capHit: 2_000_000 })).toThrow('Not your player');
  });

  it('an offer that is close is slept on, and the answer comes with the morning', () => {
    let slept = 0, answered = 0;
    for (const p of lastYear(start)) {
      const ask = askAfterTalks(start, p);
      if (ask.capHit < 2_000_000 || resignRoom(start, p) < ask.capHit) continue;
      for (const k of [0.98, 0.94, 0.9, 0.86]) {
        const st = offerTo(start, p.id, { years: ask.years, capHit: Math.round((ask.capHit * k) / 25_000) * 25_000 });
        if (st.market!.talks.find((t) => t.player === p.id)?.thinking === undefined) continue;
        slept++;
        expect(extendDay(st).market!.talks.find((t) => t.player === p.id)!.thinking).toBeDefined();
        const next = simUntil(st, fakeSim(), 'day');
        expect(next.market!.talks.find((t) => t.player === p.id)?.thinking).toBeUndefined();
        expect(threadOf(next, `player:${p.id}`).length).toBeGreaterThan(threadOf(st, `player:${p.id}`).length);
        answered++;
        break;
      }
    }
    expect(slept).toBeGreaterThan(0);
    expect(answered).toBe(slept);
  });

  it('the offer and what is said about the deal are in his thread, and he answers', () => {
    const p = lastYear(start)[0]!, who = `player:${p.id}`, ask = askAfterTalks(start, p);
    const st = talkTo(start, who, 'next');
    expect(sayables(st, who).some((x) => x.offer)).toBe(true);
    const low = offerTo(st, p.id, { years: ask.years, capHit: Math.max(1_000_000, Math.round((ask.capHit * 0.5) / 25_000) * 25_000) });
    expect(threadOf(low, who).slice(-2).map((m) => m.from)).toEqual(['me', 'them']);
    expect(threadOf(low, who).at(-1)!.text).not.toMatch(/\$|\d/);
    const say = dealSay(st, p.id, 'direction');
    expect(threadOf(say, who)).toHaveLength(threadOf(st, who).length + 2);
  });

  it('the other teams sign some of their own ahead of the summer, not most of them', () => {
    const ahead = end.market!.ahead!.filter((x) => x.team !== end.userClub), all = start.clubs.filter((c) => c.id !== start.userClub).flatMap((c) => c.players).filter((p) => p.contract?.through === start.season).length;
    expect(ahead.length).toBeGreaterThan(5);
    expect(ahead.length).toBeLessThan(all / 2);
  });
});

describe('the summer after', () => {
  it('a man signed ahead is not in the window, and his new deal starts with the season', () => {
    const p = lastYear(start)[0]!, ask = askAfterTalks(start, p), st = offerResign(start, p.id, { years: 3, capHit: Math.round(ask.capHit * 1.3 / 25_000) * 25_000 });
    const hit = st.market!.ahead!.at(-1)!.capHit, summer = openSummer(simUntil(st, fakeSim(), 'end')), q = man(summer, p.id);
    expect(q.expiring).toBeUndefined();
    expect(q.contract).toMatchObject({ capHit: hit });
    expect(q.contract!.ext).toBeUndefined();
    expect(q.contract!.years).toHaveLength(3);
    expect(capNext(summer, summer.userClub)).toBeLessThanOrEqual(nextUpper(summer));
  });

  it('a man whose deal is up can be let go at no cost, and hears it from the GM; one under contract cannot be let go this way', () => {
    const summer = openSummer(end), p = team(summer).players.find((x) => x.expiring === true)!, out = letGo(summer, p.id);
    expect(team(out).players.some((x) => x.id === p.id)).toBe(false);
    expect(out.freeAgents!.find((f) => f.player.id === p.id)).toMatchObject({ from: summer.userClub });
    expect(team(out).deadMoney ?? []).toEqual(team(summer).deadMoney ?? []);
    expect(threadOf(out, `player:${p.id}`).slice(-2).map((m) => m.from)).toEqual(['me', 'them']);
    const signed = team(summer).players.find((x) => x.expiring !== true)!;
    expect(() => releaseExpiring(summer, signed.id)).toThrow('His deal is not up');
    expect(() => releaseExpiring(start, lastYear(start)[0]!.id)).toThrow('His deal is not up');
  });
});
