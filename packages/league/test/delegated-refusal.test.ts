import prospects from '@hockey/data/prospects.json';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  advanceMarket, draftSim, loadFromJson, moodOf, newLeague, offerResign, openSummer,
  saveToJson, setAutoContracts, setDraftAuto, setQualify, simUntil, skipResign, talkResign,
  type LeagueState, type ProspectsFile,
} from '../src/index';
import { nextUpper } from '../src/market';
import { minimumHit, preferredYears } from '../src/value';
import { fakeSim, leagueFile } from './helpers';

let summer: LeagueState;
beforeAll(() => {
  const st = newLeague(leagueFile(), 'VAN', 3, { growth: true, talk: true, market: true, prospects: prospects as unknown as ProspectsFile });
  summer = draftSim(setDraftAuto(openSummer(simUntil(st, fakeSim(), 'end')), true), 'end');
}, 240000);

const player = (st: LeagueState, id: string) => st.clubs.find(c => c.id === st.userClub)!.players.find(p => p.id === id);
const signed = (st: LeagueState, id: string) => st.market!.signed.find(s => s.id === id);
const lowOffer = (st: LeagueState, id: string) =>
  offerResign(st, id, { years: preferredYears(player(st, id)!, st), capHit: minimumHit(nextUpper(st)) });
const day = (st: LeagueState, n: number) => {
  for (let i = 1; i < n; i++) st = advanceMarket(st);
  return st;
};
const staff = (st: LeagueState) => skipResign(st, { staff: true });

describe('delegating the last day of re-signing', () => {
  it('keeps a failed last offer closed through reload with either form of delegation', () => {
    const id = '8481032';
    expect(signed(staff(summer), id)?.kind).toBe('resign');
    const broken = talkResign(lowOffer(summer, id), id, 'last');
    const back = loadFromJson(saveToJson(broken));
    expect(back.market!.talks.find(t => t.player === id)?.broke).toBe(true);
    for (const result of [skipResign(back), staff(back), skipResign(setAutoContracts(back, true))]) {
      expect(signed(result, id)).toBeUndefined();
      expect(result.freeAgents!.some(f => f.player.id === id)).toBe(true);
      expect(result.offseason!.resigned.some(p => p.id === id)).toBe(false);
    }
  });

  it('reserves a cold restricted player for free agency unless the GM declined to qualify him', () => {
    const id = '8484798';
    expect(signed(staff(summer), id)?.kind).toBe('resign');
    const cold = lowOffer(summer, id);
    expect(moodOf(cold, id)).toBe(-2);
    const kept = staff(cold);
    expect(signed(kept, id)).toBeUndefined();
    expect(player(kept, id)?.expiring).toBe(true);
    expect(kept.freeAgents!.some(f => f.player.id === id)).toBe(false);
    expect(staff(setQualify(cold, id, false)).freeAgents!.some(f => f.player.id === id)).toBe(true);
  });

  it('respects a cold opening from a broken rookie promise without sharing it with other teams', () => {
    // A fictional defenceman on the same expiring contract. His ordinary opening is Cool.
    const id = 'p2024-18', name = 'Test Rookie';
    const clubs = summer.clubs.map(c => c.id !== summer.userClub ? c : {
      ...c, players: c.players.map(p => p.id !== '8484798' ? p : { ...p, id, name, real: null, nhlId: 0 }),
    });
    const before = { ...summer, clubs };
    const slots = before.schedule.filter(g => g.home === before.userClub || g.away === before.userClub).slice(0, 10);
    const role = {
      id, name, team: before.userClub, season: before.season, date: slots[0]!.date, games: slots.map(g => g.id),
      played: 10, dressed: 2, outcome: 'broken' as const, settled: slots[9]!.date,
    };
    const after = { ...before, talk: { ...before.talk!, roles: [role] } };
    expect(moodOf(before, id)).toBe(-1);
    expect(signed(staff(before), id)?.kind).toBe('resign');
    expect(moodOf(after, id)).toBe(-2);
    expect(signed(staff(after), id)).toBeUndefined();
    expect(signed(staff({ ...after, userClub: 'CGY' }), id)?.kind).toBe('resign');
  });

  it('waits out the day he asked for and cannot make a second offer on the last day', () => {
    const id = '8484234';
    const s = { ...summer, userClub: 'CGY' };
    const earlier = talkResign(day(s, 3), id, 'stay');
    const later = talkResign(day(s, 4), id, 'stay');
    expect(later.market!.talks.find(t => t.player === id)?.off).toBe(5);
    expect(moodOf(later, id)).toBe(-1);
    expect(signed(staff(earlier), id)?.kind).toBe('resign');
    expect(signed(staff(later), id)).toBeUndefined();
    const last = lowOffer(day(summer, 5), '8481032');
    expect(moodOf(last, '8481032')).toBe(-1);
    expect(signed(staff(last), '8481032')).toBeUndefined();
  });
});
