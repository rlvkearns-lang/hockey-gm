import { beforeAll, expect, it } from 'vitest';
import { interviewTurn, interviewView, loadFromJson, newLeague, saveToJson, simUntil } from '../src/index';
import { lockKey } from '../src/coach';
import { askCoach, coachOffer } from '../src/coach-request';
import { promiseRole, roleOffer } from '../src/role-promise';
import { arrive } from '../src/rookies';
import type { GameSlot, LeagueState } from '../src/types';
import { fakeSim, leagueFile } from './helpers';

const team = (s: LeagueState) => s.clubs.find(c => c.id === s.userClub)!;
const reload = (s: LeagueState) => loadFromJson(saveToJson(s));
const next = (s: LeagueState) => simUntil(s, fakeSim(), 'nextUserGame');
const facts = (s: LeagueState) => s.talk!.messages.at(-1)!.voice!.facts;
let agreed: LeagueState, id: string, other: string, played: GameSlot, later: GameSlot;
const ask = (s: LeagueState, kid = id) => askCoach(s, kid, coachOffer(s, kid)!.key);
function sheet(s: LeagueState, g: GameSlot) {
  const box = s.results[g.id]!;
  if (box.trimmed) throw Error('missing game sheet');
  return box.result;
}

beforeAll(() => {
  let draft = newLeague(leagueFile(), 'VAN', 7, { growth: true, talk: true });
  const kids = draft.prospects!.filter(p => p.club === null && p.position === 'C').slice(0, 2);
  id = kids[0]!.id;
  other = kids[1]!.id;
  for (const p of kids) draft = interviewTurn(draft, p.id, interviewView(draft, p).choices[0]!.key);
  const s = newLeague({ ...leagueFile(), season: '2027-28', schedule: null }, 'VAN', 7);
  const club = team(s);
  kids.forEach((p, i) => {
    const rookie = arrive({ ...p, picked: [1, i + 1], club: club.id }, club, s.season, s.seed);
    club.players.push({ ...rookie, overall: 55 });
  });
  club.locks = { [lockKey('forwards', 3, 1)]: id };
  const simulate = fakeSim();
  const first = simUntil({ ...s, talk: draft.talk }, setup => {
    const result = simulate(setup);
    const kid = result.skaters.find(p => p.id === id);
    if (kid) Object.assign(kid, { toi: 603, shots: 3, giveaways: 1, takeaways: 2 });
    return result;
  }, 'nextUserGame');
  team(first).locks = {};
  const bench = next(next(first));
  const games = bench.schedule.filter(g => (g.home === club.id || g.away === club.id) && bench.results[g.id]);
  played = games[0]!;
  later = games[2]!;
  expect(sheet(bench, played).skaters.find(p => p.id === id)?.toi).toBe(603);
  agreed = promiseRole(bench, id, roleOffer(bench, id)!.key);
}, 30_000);

it('freezes only this rookie’s last game here when answering, through reload and later games', () => {
  const opponent = played.home === agreed.userClub ? played.away : played.home;
  const asked = reload(ask(reload(agreed)));
  expect(facts(asked)).toMatchObject({
    lastShiftDate: played.date, lastShiftOpponent: 'the ' + agreed.clubs.find(c => c.id === opponent)!.name,
    lastShiftTOI: '10:03', lastShiftShots: 3, lastShiftGoals: 0, lastShiftAssists: 0,
    lastShiftGiveaways: 1, lastShiftTakeaways: 2,
  });
  const again = reload(next(next(asked)));
  expect(again.talk!.messages.find(m => m.voice?.event === 'coachRequest')!.voice!.facts).toEqual(facts(asked));
  const second = promiseRole(agreed, other, roleOffer(agreed, other)!.key);
  expect(JSON.stringify(facts(ask(second, other)))).not.toContain('lastShift');
  expect(JSON.stringify(facts(ask(next(next(next(agreed))))))).not.toContain('lastShift');
});

it('stops at an incomplete newer sheet or disputed evidence without changing the decision', () => {
  const expected = ask(agreed).talk!.messages.at(-1)!;
  const cases: Array<(s: LeagueState) => void> = [
    s => { delete s.results[later.id]; },
    s => { s.schedule = s.schedule.filter(g => g.id !== later.id); },
    s => { s.results[later.id] = { id: later.id, trimmed: true, result: sheet(s, later) }; },
    s => { sheet(s, later).skaters.pop(); },
    s => { sheet(s, played).seed++; },
    s => { s.schedule.find(g => g.id === played.id)!.date = later.date; },
    s => { sheet(s, played).skaters.find(p => p.id === id)!.toi = 0; },
    s => { sheet(s, played).skaters.find(p => p.id === id)!.shots = -1; },
    s => { sheet(s, played).skaters.find(p => p.id === id)!.takeaways = 3; },
    s => { sheet(s, played).skaters.find(p => p.id === id)!.side = 'away'; },
    s => { sheet(s, later).skaters[0]!.id = id; },
    s => { sheet(s, played).skaters.find(p => p.id !== id)!.id = id; },
    s => { s.stats.regular.skaters[id]!.club = 'SEA'; },
  ];
  for (const change of cases) {
    const s = structuredClone(agreed);
    change(s);
    const coach = ask(s).talk!.messages.at(-1)!;
    expect(coach.text).toEqual(expected.text);
    expect(coach.voice!.facts.accepted).toEqual(expected.voice!.facts.accepted);
    expect(Object.keys(coach.voice!.facts).filter(k => k.startsWith('lastShift'))).toEqual([]);
  }
});

it('a completed game today supersedes the first appearance when asking for the next game', () => {
  const s = reload(agreed);
  team(s).locks = { [lockKey('forwards', 3, 1)]: id };
  const playedAgain = next(s);
  team(playedAgain).locks = {};
  const game = s.schedule.find(g => g.id === s.talk!.roles![0]!.games[0])!;
  expect(sheet(playedAgain, game).skaters.find(p => p.id === id)?.toi).toBe(1000);
  expect(facts(ask({ ...playedAgain, day: game.day }))).toMatchObject({
    lastShiftDate: game.date, lastShiftTOI: '16:40', lastShiftGiveaways: 0, lastShiftTakeaways: 0,
  });
});

it('does not reach back to a prior stint after a return, even without the acquisition marker', () => {
  const asset = { kind: 'player' as const, id, text: agreed.talk!.roles![0]!.name };
  const back = { id: 2, from: 'VAN', to: 'SEA', day: later.day, stamp: later.day, step: 'season' as const,
    date: later.date, season: agreed.season, gets: [asset], gives: [] };
  const trade = { done: [back], got: {}, next: 3, refused: { day: -1, keys: [] }, picks: [], block: [], offers: [] };
  expect(JSON.stringify(facts(ask({ ...agreed, trade })))).not.toContain('lastShift');
  expect(JSON.stringify(facts(ask({ ...agreed, trade: { ...trade, done: [],
    got: { [id]: { from: 'SEA', day: later.day, season: agreed.season } } } })))).not.toContain('lastShift');
});
