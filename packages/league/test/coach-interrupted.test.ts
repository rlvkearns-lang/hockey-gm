import { beforeAll, expect, it } from 'vitest';
import { interviewTurn, interviewView, loadFromJson, newLeague, saveToJson, type LeagueState } from '../src/index';
import { askCoach, coachOffer, interruptedPlan } from '../src/coach-request';
import { promiseRole, roleOffer } from '../src/role-promise';
import { arrive } from '../src/rookies';
import { privateVoiceKey, todayOf } from '../src/talk';
import type { TradeRecord } from '../src/types';
import { addDays } from '../src/util';
import { leagueFile } from './helpers';

const who = 'coach:VAN', request = '2028-02-28', game = '2028-03-02';
const reload = (s: LeagueState) => loadFromJson(saveToJson(s));
let id: string, spring: LeagueState, fall: LeagueState;
const ask = (s: LeagueState) => askCoach(s, id, coachOffer(s, id)!.key);

beforeAll(() => {
  const draft = newLeague(leagueFile(), 'VAN', 7, { growth: true, talk: true });
  const p = draft.prospects!.find(q => q.club === null && q.position === 'C')!;
  id = p.id;
  const met = interviewTurn(draft, id, interviewView(draft, p).choices[0]!.key);
  const team = draft.clubs.find(c => c.id === draft.userClub)!;
  const kid = arrive({ ...p, picked: [1, 5], club: team.id }, team, '2027-28', draft.seed);
  const players = [{ ...kid, overall: 77 }, ...team.players.map(q => ({ ...q, overall: 78 }))];
  const clubs = leagueFile().clubs.map(c => c.id === team.id ? { ...c, players } : c);
  const schedule = [{ id: 'other', date: request, home: 'EDM', away: 'SEA' },
    ...Array.from({ length: 10 }, (_, i) => ({
      id: 'trial-' + i, date: addDays(game, 2 * i), home: 'VAN', away: 'NYI',
    }))];
  const march = newLeague({ ...leagueFile(), clubs, season: '2027-28', schedule }, 'VAN', 7);
  function reserve(s: LeagueState) {
    const home = s.clubs.find(c => c.id === team.id)!;
    home.scratches = [id];
    const promised = promiseRole({ ...s, talk: met.talk }, id, roleOffer({ ...s, talk: met.talk }, id)!.key);
    home.scratches = [];
    return promised;
  }
  spring = ask(reserve(march));
  expect(spring.talk!.roles![0]!.coach?.accepted).toBe(true);
  fall = reserve(newLeague({ ...leagueFile(), clubs, season: '2028-29', schedule: null }, 'VAN', 7));
}, 30000);

// Two possible saved records after the same approval. Even ten appearances
// in the incumbent's absence don't establish that the coach tried the swap.
function returning(moved: 'player' | 'incumbent' = 'player') {
  const talk = structuredClone(spring.talk!);
  const role = talk.roles![0]!, answer = talk.messages.at(-1)!;
  const player = moved === 'player';
  const asset = { kind: 'player' as const, id: player ? id : role.coach!.out,
    text: player ? role.name : String(answer.voice!.facts.incumbent) };
  const deal: TradeRecord = { id: 1, from: 'SEA', to: 'VAN', gets: [asset], gives: [], season: role.season,
    date: '2028-02-29', day: 1, stamp: 1, step: 'season' };
  role.played = role.dressed = player ? 0 : 10;
  role.outcome = player ? 'traded' : 'kept';
  role.settled = player ? deal.date : addDays(game, 18);
  talk.roles!.push(...fall.talk!.roles!);
  const state: LeagueState = { ...fall, talk, trade: { picks: [], offers: [], block: [], done: [deal], got: {},
    refused: { day: -1, keys: [] }, next: 2 } };
  return { state, role, answer, deal, talk };
}

it.each(['player', 'incumbent'] as const)('remembers agreeing before the %s left, without crediting a trial', moved => {
  const { state } = returning(moved);
  const result = reload(ask(reload(state)));
  const voice = result.talk!.messages.at(-1)!.voice!;
  const skip = ask({ ...state, trade: undefined });
  expect(voice.facts).toEqual({ ...skip.talk!.messages.at(-1)!.voice!.facts,
    priorPlanDate: request, priorPlanGameDate: game, priorPlanMoved: moved, priorPlanOpponent: 'the New York Islanders' });
  expect(JSON.stringify(voice)).not.toMatch(/priorTrial|priorOverride|priorBenchExperience|interview|promise|SEA/);
  expect(result.talk!.memory).toEqual(skip.talk!.memory);
  expect(result.talk!.roles).toEqual(skip.talk!.roles);
});

it('recognizes a single departure on the approval date but cannot order a trade on game day', () => {
  const { state, role, deal } = returning();
  role.settled = deal.date = request;
  deal.day = deal.stamp = 0;
  expect(interruptedPlan(state, role, todayOf(state))?.facts.priorPlanMoved).toBe('player');
  role.settled = deal.date = game;
  deal.day = deal.stamp = 3;
  expect(interruptedPlan(state, role, todayOf(state))).toBeUndefined();
});

it('cannot recall an agreement before this rookie was drafted even when all the saved IDs match', () => {
  const { state, role, answer, deal, talk } = returning();
  const future = 'p2028-123';
  role.id = future;
  deal.gets[0]!.id = future;
  talk.memory[who]![0]!.about = future;
  for (const m of talk.messages.filter(m => m.who === who)) m.prospect!.id = future;
  answer.k = privateVoiceKey(state, answer);
  expect(interruptedPlan(state, role, todayOf(state))).toBeUndefined();
});

it('withholds the agreement after a conflict, an old undated ask or a missing or ambiguous trade', () => {
  const changes: ((h: ReturnType<typeof returning>) => void)[] = [
    h => { h.talk.roles!.push(h.role); },
    h => { h.role.name = 'Someone else'; },
    h => { h.role.coach!.accepted = false; },
    h => { h.role.played = 1; },
    h => { h.answer.who = 'coach:EDM'; },
    h => { h.answer.voice!.facts.accepted = false; },
    h => { delete h.answer.voice!.facts.gameDate; },
    h => { h.answer.off = true; },
    h => { h.talk.messages.push(h.answer); },
    h => { h.talk.messages.push({ ...h.answer, voice: { ...h.answer.voice!, event: 'coachReview' } }); },
    h => { delete h.talk.memory[who]; },
    h => { h.talk.memory[who]!.push({ what: 'trial', date: game, about: id, weight: 0.3 }); },
    h => { h.state.trade!.done = []; },
    h => { h.deal.gets[0]!.text = 'Wrong skater'; },
    h => { h.deal.gets[0]!.id = 'p2027-12345'; },
    h => { h.deal.to = 'NYI'; },
    h => { h.state.trade!.done.push(returning('incumbent').deal); },
    h => { h.state.day += 45; },
  ];
  for (const change of changes) {
    const h = returning();
    change(h);
    h.answer.k = privateVoiceKey(h.state, h.answer);
    expect(interruptedPlan(h.state, { id, name: h.answer.prospect!.name }, todayOf(h.state)), String(change)).toBeUndefined();
  }
  const { state, role, answer } = returning();
  delete answer.k;
  expect(interruptedPlan(state, role, todayOf(state))).toBeUndefined();
});
