import { beforeAll, expect, it } from 'vitest';
import { interviewTurn, interviewView, loadFromJson, newLeague, saveToJson, simUntil, startNextSeason, type LeagueState } from '../src/index';
import { askCoach, coachOffer } from '../src/coach-request';
import { promiseRole, roleOffer } from '../src/role-promise';
import { arrive } from '../src/rookies';
import { privateVoiceKey, type Message } from '../src/talk';
import { TUNING } from '../src/tuning';
import { addDays, dayNumber } from '../src/util';
import { fakeSim, leagueFile } from './helpers';

const who = 'coach:VAN';
const reload = (s: LeagueState) => loadFromJson(saveToJson(s));
let id: string, fall: LeagueState, review: Message;
const ask = (s: LeagueState) => askCoach(s, id, coachOffer(s, id)!.key);
const answer = (s: LeagueState) => ask(s).talk!.messages.at(-1)!.voice!;

// Keep the same young centre just outside the coach's twelve both years.
function reserve(s: LeagueState) {
  const team = s.clubs.find(c => c.id === s.userClub)!;
  team.scratches = [id];
  const promised = promiseRole(s, id, roleOffer(s, id)!.key);
  team.scratches = [];
  team.players = team.players.map(p => p.position === 'G' || p.position.endsWith('D') ? p : { ...p, overall: p.id === id ? 77 : 78 });
  return promised;
}

beforeAll(() => {
  const draft = newLeague(leagueFile(), 'VAN', 7, { growth: true, talk: true });
  const p = draft.prospects!.find(q => q.club === null && q.position === 'C')!;
  id = p.id;
  const met = interviewTurn(draft, id, interviewView(draft, p).choices[0]!.key);
  const team = draft.clubs.find(c => c.id === draft.userClub)!;
  const kid = arrive({ ...p, picked: [1, 5], club: team.id }, team, '2027-28', draft.seed);
  const players = [kid, ...team.players.filter(q => q.position === 'G' || q.position.endsWith('D')),
    ...team.players.filter(q => q.position !== 'G' && !q.position.endsWith('D')).slice(0, 12)];
  const clubs = leagueFile().clubs.map(c => c.id === team.id ? { ...c, players } : c);
  const schedule = Array.from({ length: 10 }, (_, i) => ({
    id: 'trial-' + i, date: addDays('2028-03-04', 2 * i), home: 'VAN', away: 'NYI',
  }));
  const s = newLeague({ ...leagueFile(), clubs, season: '2027-28', schedule }, 'VAN', 7, { growth: true });
  const sim = fakeSim();
  const march = { ...s, talk: met.talk };
  const trial = simUntil(ask(reserve(march)), setup => {
    const box = sim(setup);
    const line = box.skaters.find(q => q.id === id);
    if (line) Object.assign(line, { goals: 0, assists: 0, giveaways: 2 });
    return box;
  }, 'nextUserGame');
  review = trial.talk!.messages.find(m => m.voice?.event === 'coachReview')!;
  expect(review.voice!.facts.play).toBe('giveaways');
  let summer = trial;
  for (let n = 1; n < 10; n++) summer = simUntil(summer, sim, 'nextUserGame');
  // Isolate rollover from contract and draft choices.
  summer.offseason = { season: s.season, next: '2028-29', champion: 'VAN', finalist: 'NYI',
    retired: [], risers: [], fallers: [], rookies: [], resigned: [], holes: [] };
  fall = reserve(reload(startNextSeason(summer)));
});

it('recalls his own March trial after summer and reload without changing the call or sharing private words', () => {
  const next = reload(ask(fall));
  const voice = next.talk!.messages.at(-1)!.voice!;
  const without = ask({ ...fall, talk: { ...fall.talk!, messages: [] } });
  expect(voice.event).toBe('coachRequest');
  expect(voice.facts).toEqual({ ...without.talk!.messages.at(-1)!.voice!.facts, priorBenchExperience: 'concerning trial',
    priorTrialDate: review.date, priorTrialOpponent: review.voice!.facts.opponent, priorTrialPlay: 'giveaways' });
  expect(JSON.stringify(voice)).not.toMatch(/promise|interview|weight/i);
  expect(JSON.stringify(voice)).not.toContain(review.text);
  expect(next.talk!.roles).toEqual(without.talk!.roles);
  expect(next.talk!.memory).toEqual(without.talk!.memory);
});

// Change individual parts of the saved record without touching the original.
function history() {
  const talk = structuredClone(fall.talk!);
  const state = { ...fall, talk };
  const message = talk.messages.find(m => m.id === review.id)!;
  const request = talk.messages.find(m => m.voice?.event === 'coachRequest')!;
  const memo = talk.memory[who]!.find(m => m.what === 'trial')!;
  return { state, talk, message, request, memo, prior: talk.roles![0]!, facts: message.voice!.facts };
}

function noTrial(s: LeagueState) {
  expect(Object.keys(answer(s).facts).filter(k => k.startsWith('priorTrial'))).toEqual([]);
}

it.each([
  ['goal', { goals: 1, assists: 0 }, 0.3],
  ['assist', { goals: 0, assists: 1 }, 0.3],
  ['block', { shooter: 'Opponent', situation: 'in overtime' }, 0.15],
] as const)('keeps the documented %s separate from a later concern about another player', (play, detail, weight) => {
  const { state, talk, message, memo, facts } = history();
  message.voice!.facts = { player: facts.player!, opponent: facts.opponent!, play, ...detail };
  message.k = privateVoiceKey(state, message);
  memo.weight = weight;
  const other = { ...review, id: talk.next++, date: addDays(review.date, 1), prospect: { id: 'p2027-999', name: 'Other' },
    voice: { ...review.voice!, facts: { ...review.voice!.facts, player: 'Other' } } };
  other.k = privateVoiceKey(state, other);
  talk.messages.push(other);
  talk.memory[who]!.push({ ...memo, date: other.date, about: other.prospect.id, weight: -0.1 });
  expect(answer(state).facts).toMatchObject({ priorBenchExperience: 'concerning trial', priorTrialPlay: play, priorTrialDate: review.date });
});

it('forgets the specific play once the coach’s memory fades', () => {
  const limit = dayNumber(review.date) + TUNING.talk.fade.halfDays - dayNumber(fall.start);
  expect(answer({ ...fall, day: limit }).facts.priorTrialPlay).toBe('giveaways');
  noTrial({ ...fall, day: limit + 1 });
});

it('preserves the trial if its approval was pruned or predates scheduled dates', () => {
  const pruned = history();
  pruned.talk.messages = pruned.talk.messages.filter(m => m.id > pruned.request.id);
  const legacy = history();
  delete legacy.request.voice!.facts.gameDate;
  legacy.request.k = privateVoiceKey(legacy.state, legacy.request);
  for (const h of [pruned, legacy]) {
    expect(answer(reload(h.state)).facts).toMatchObject({ priorTrialDate: '2028-03-04', priorTrialPlay: 'giveaways' });
  }
});

it('checks the trial date against its place in the run and any retained approval, even for a rematch', () => {
  const changes: ((h: ReturnType<typeof history>) => void)[] = [
    h => { h.prior.coach!.game = 'trial-9'; },
    h => { h.memo.date = h.message.date = '2028-03-21'; delete h.request.voice!.facts.gameDate; },
    h => { h.memo.date = h.message.date = '2028-03-06'; },
    h => { h.request.date = '2028-03-05'; },
    h => { h.request.date = '2028-03-03'; },
    h => { h.request.id = h.talk.next++; },
    h => { h.request.voice!.facts.gameDate = '2028-03-06'; },
    h => { h.request.voice!.facts.accepted = false; },
    h => { h.request.voice!.facts.opponent = 'the Toronto Maple Leafs'; },
    h => { h.request.voice!.facts.player = 'Someone else'; },
    h => { h.talk.messages.push({ ...h.request, id: h.talk.next++ }); },
  ];
  for (const change of changes) {
    const h = history();
    change(h);
    for (const message of [h.message, h.request]) message.k = privateVoiceKey(h.state, message);
    noTrial(h.state);
  }
  const stale = history();
  delete stale.request.k;
  noTrial(stale.state);
});

it('requires the coach’s own keyed review, same subject, dated memory and completed substitution', () => {
  const changes: ((h: ReturnType<typeof history>) => void)[] = [
    h => { delete h.talk.memory[who]; },
    h => { h.memo.about = 'p2027-999'; },
    h => { h.memo.weight = 0.3; },
    h => { h.memo.date = addDays(h.memo.date, 1); },
    h => { h.memo.date = h.message.date = addDays(fall.start, 1); },
    h => { h.message.kind = 'reply'; },
    h => { h.message.from = 'me'; },
    h => { h.message.who = 'coach:NYI'; },
    h => { h.message.prospect!.id = 'p2027-999'; },
    h => { h.message.prospect!.name = 'Other'; },
    h => { h.message.voice!.event = 'coachOverride'; },
    h => { h.facts.player = 'Other'; },
    h => { h.facts.opponent = 'the Vancouver Canucks'; },
    h => { h.facts.play = 'turnover'; },
    h => { h.prior.coach!.accepted = false; },
    h => { h.prior.season = '2026-27'; },
    h => { h.prior.dressed = 0; },
    h => {
      const conflicting = { ...h.message, id: h.talk.next++, voice: {
        ...h.message.voice!, facts: { ...h.facts, opponent: 'the Toronto Maple Leafs' },
      } };
      conflicting.k = privateVoiceKey(h.state, conflicting);
      h.talk.messages.push(conflicting);
    },
    h => { h.talk.memory[who]!.push({ ...h.memo, what: 'overruled' }); },
  ];
  for (const change of changes) {
    const h = history();
    change(h);
    h.message.k = privateVoiceKey(h.state, h.message);
    noTrial(h.state);
  }
  const stale = history();
  stale.facts.opponent = 'the Toronto Maple Leafs';
  noTrial(stale.state);
  delete stale.message.k;
  noTrial(stale.state);
});

it.each([
  ['goal', { goals: 0 }],
  ['assist', { goals: 1, assists: 1 }],
  ['assist', { assists: 0 }],
  ['giveaways', { giveaways: 1 }],
  ['giveaways', { giveaways: 2, takeaways: 1 }],
  ['block', { assists: 1 }],
  ['block', { giveaways: 2, takeaways: 0 }],
] as const)('rejects a keyed %s when recorded totals disagree', (play, totals) => {
  const { state, message, facts, memo } = history();
  message.voice!.facts = { player: facts.player!, opponent: facts.opponent!, play, ...totals };
  message.k = privateVoiceKey(state, message);
  memo.weight = play === 'giveaways' ? -0.1 : play === 'block' ? 0.15 : 0.3;
  noTrial(state);
});
