import { beforeAll, expect, it } from 'vitest';
import { interviewTurn, interviewView, loadFromJson, newLeague, saveToJson, simUntil } from '../src/index';
import { lockKey } from '../src/coach';
import { askCoach, coachOffer } from '../src/coach-request';
import { promiseRole, roleOffer } from '../src/role-promise';
import { arrive } from '../src/rookies';
import type { LeagueState } from '../src/types';
import { fakeSim, leagueFile } from './helpers';

const who = 'coach:VAN';
const reload = (s: LeagueState) => loadFromJson(saveToJson(s));
const ask = (s: LeagueState, id: string) => {
  const promised = promiseRole(s, id, roleOffer(s, id)!.key);
  return askCoach(promised, id, coachOffer(promised, id)!.key);
};
const reply = (s: LeagueState) => s.talk!.messages.filter(m => m.who === who && m.from === 'them').at(-1)!.voice!;
let before: LeagueState, first: string, second: string;

beforeAll(() => {
  let draft = newLeague(leagueFile(), 'VAN', 7, { growth: true, talk: true });
  const prospects = draft.prospects!.filter(p => p.club === null && p.position === 'C').slice(0, 2);
  first = prospects[0]!.id;
  second = prospects[1]!.id;
  for (const p of prospects) draft = interviewTurn(draft, p.id, interviewView(draft, p).choices[0]!.key);
  const s = newLeague({ ...leagueFile(), season: '2027-28', schedule: null }, 'VAN', 7);
  const team = s.clubs.find(c => c.id === s.userClub)!;
  const players = team.players.map(p => p.position === 'G' || p.position.endsWith('D') ? p : { ...p, overall: 78 });
  for (const [i, p] of prospects.entries()) {
    players.push({ ...arrive({ ...p, picked: [1, i + 1], club: team.id }, team, s.season, s.seed), overall: i ? 71.5 : 77 });
  }
  before = { ...s, talk: draft.talk, clubs: s.clubs.map(c => c === team ? { ...c, players } : c) };
  for (let n = 0; n < 3; n++) before = simUntil(before, fakeSim(), 'nextUserGame');
});

function trial(stat: { assists?: number; giveaways?: number }) {
  const sim = fakeSim();
  return simUntil(ask(before, first), setup => {
    const box = sim(setup);
    const kid = box.skaters.find(p => p.id === first);
    if (kid) Object.assign(kid, stat);
    return box;
  }, 'nextUserGame');
}

it('grounds a second decision in the actual earlier trial without passing along the first player’s conversation', () => {
  expect(reply(ask(before, first)).facts).not.toHaveProperty('priorBenchExperience');
  for (const [stat, priorBenchExperience, accepted] of [
    [{ assists: 1 }, 'encouraging trial', true],
    [{ giveaways: 3 }, 'concerning trial', false],
  ] as const) {
    const reviewed = reload(trial(stat));
    const next = ask(reviewed, second);
    const voice = reply(next);
    expect(voice).toMatchObject({ event: 'coachRequest', facts: { priorBenchExperience, accepted } });
    expect(JSON.stringify(voice)).not.toContain(reviewed.talk!.roles![0]!.name);
    expect(JSON.stringify(voice)).not.toContain(reviewed.talk!.interviews![0]!.turns[0]!.reply);
    expect(reply(reload(next))).toEqual(voice);
    const withoutReview = { ...reviewed, talk: { ...reviewed.talk!, messages: [] } };
    const ordinary = reply(ask(withoutReview, second)).facts;
    expect(voice.facts).toEqual({ ...ordinary, priorBenchExperience });
    expect(ordinary).not.toHaveProperty('priorBenchExperience');
  }
  expect(reply(ask(trial({}), second)).facts).not.toHaveProperty('priorBenchExperience');
});

it('distinguishes an actual overrule from a refusal the GM respected', () => {
  const weak = before.clubs.map(c => c.id !== before.userClub ? c : {
    ...c, players: c.players.map(p => p.id === first ? { ...p, overall: 55 } : p),
  });
  const refused = ask({ ...before, clubs: weak }, first);
  expect(reply(refused).facts.accepted).toBe(false);
  const locked = weak.map(c => c.id !== before.userClub ? c : {
    ...c, lineControl: 'shared' as const, locks: { [lockKey('forwards', 3, 1)]: first },
  });
  const follow = (clubs: LeagueState['clubs']) => {
    const s = reload(simUntil({ ...refused, clubs }, fakeSim(), 'nextUserGame'));
    return reply(ask({ ...s, clubs: weak }, second)).facts;
  };
  expect(follow(weak)).not.toHaveProperty('priorBenchExperience');
  expect(follow(locked).priorBenchExperience).toBe('GM overrode a refusal');
});

it('can decline a different reserve weeks after being overruled without sharing the first dispute', () => {
  // One clear refusal and one close call. Keep both alternatives fixed
  // across all four replays, before either conversation takes place.
  const clubs = before.clubs.map(c => c.id !== before.userClub ? c : {
    ...c, lineControl: 'shared' as const, players: c.players.map(p =>
      p.id === first ? { ...p, overall: 55 } : p.id === second ? { ...p, overall: 72 } : p),
  });
  const start = { ...before, clubs };
  const offer = promiseRole(start, first, roleOffer(start, first)!.key);
  const refused = askCoach(offer, first, coachOffer(offer, first)!.key);
  expect(reply(refused).facts.accepted).toBe(false);
  function follow(s: LeagueState, force: boolean) {
    const replay = reload(s);
    const team = replay.clubs.find(c => c.id === replay.userClub)!;
    if (force) team.locks = { [lockKey('forwards', 3, 1)]: first };
    let played = reload(simUntil(replay, fakeSim(), 'nextUserGame'));
    played.clubs.find(c => c.id === played.userClub)!.locks = {};
    for (let i = 1; i < 10; i++) played = simUntil(played, fakeSim(), 'nextUserGame');
    expect(played.talk!.roles!.find(r => r.id === first)?.outcome).toBe('broken');
    const next = reply(reload(ask(reload(played), second)));
    return { next, records: played.records, games: played.results };
  }
  const dispute = follow(refused, true), respected = follow(refused, false);
  for (const [forced, consulted] of [[true, dispute], [false, respected]] as const) {
    const silent = follow(offer, forced);
    expect(consulted.records).toEqual(silent.records);
    expect(consulted.games).toEqual(silent.games);
    expect(silent.next.facts.accepted).toBe(true);
    expect(silent.next.facts).not.toHaveProperty('priorBenchExperience');
  }
  expect(respected.next.facts.accepted).toBe(true);
  expect(dispute.next.facts).toEqual({ ...respected.next.facts, accepted: false, priorBenchExperience: 'GM overrode a refusal' });
  expect(JSON.stringify(dispute.next)).not.toContain(String(reply(refused).facts.player));
}, 60_000);

it('does not use another coach’s memory, a forgotten trial, or an out-of-date review', () => {
  const reviewed = trial({ assists: 1 });
  const talk = reviewed.talk!;
  const past = talk.memory[who]!;
  const alternatives: (typeof talk.memory)[] = [{}, { 'coach:NYI': past }, { [who]: past.filter(m => m.what !== 'trial') }];
  for (const memory of alternatives) {
    expect(reply(ask({ ...reviewed, talk: { ...talk, memory } }, second)).facts).not.toHaveProperty('priorBenchExperience');
  }
  for (const date of ['2026-10-05', '2028-10-05']) {
    const memory = { [who]: past.map(m => ({ ...m, date })) };
    const messages = talk.messages.map(m => ({ ...m, date }));
    expect(reply(ask({ ...reviewed, talk: { ...talk, memory, messages } }, second)).facts).not.toHaveProperty('priorBenchExperience');
  }
});
