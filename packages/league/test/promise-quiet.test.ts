import { beforeAll, expect, it } from 'vitest';
import { interviewTurn, interviewView, loadFromJson, newLeague, saveToJson, simUntil, standingWith, type LeagueState } from '../src/index';
import { carryRoles, promiseRole, roleMood, roleOffer, settleRoles, silentUsage, validUsage, type RolePromise } from '../src/role-promise';
import { arrive } from '../src/rookies';
import { personalityOf } from '../src/makeup';
import { privateVoiceKey } from '../src/talk';
import { hashString } from '../src/util';
import { fakeSim, leagueFile } from './helpers';

const id = 'p2027-6', who = 'player:' + id;
const usage = { openingRunDressed: 0, longestRunDressed: 6, gamesBeforeFirstAppearance: 3, healthyGamesOutSince: 1 };
const reload = (s: LeagueState) => loadFromJson(saveToJson(s));
const role = (s: LeagueState) => s.talk!.roles![0]!;
let start: LeagueState, offered: LeagueState, ninth: LeagueState, finished: LeagueState;

function play(s: LeagueState, dress: boolean, games = 1) {
  const clubs = s.clubs.map(c => c.id === s.userClub ? { ...c, scratches: dress ? [] : [id] } : c);
  s = { ...s, clubs };
  for (let i = 0; i < games; i++) s = simUntil(s, fakeSim(), 'nextUserGame');
  return s;
}

beforeAll(() => {
  const draft = newLeague(leagueFile(), 'NYI', 7, { growth: true, talk: true });
  const p = draft.prospects!.find(q => q.id === id)!;
  const { talk } = interviewTurn(draft, id, interviewView(draft, p).choices[0]!.key);
  const s = newLeague({ ...leagueFile(), season: '2027-28', schedule: null }, 'NYI', 7);
  const team = s.clubs.find(c => c.id === s.userClub)!;
  const rookie = arrive({ ...p, picked: [1, 5], club: team.id }, team, s.season, s.seed);
  const players = [rookie, ...team.players.filter(q => q.position === 'G' || q.position.endsWith('D')),
    ...team.players.filter(q => q.position !== 'G' && !q.position.endsWith('D')).slice(0, 11)];
  const clubs = s.clubs.map(c => c === team ? { ...c, players, scratches: [id] } : c);
  const schedule = s.schedule.filter(g => g.home === team.id || g.away === team.id).slice(0, 12);
  start = { ...s, schedule, clubs, talk };
  offered = promiseRole(start, id, roleOffer(start, id)!.key);
  ninth = reload(play(play(offered, false, 3), true, 6));
  finished = reload(play(ninth, false));
}, 60_000);

it('keeps six games worth of trust and evidence without inventing a reply', () => {
  expect(role(ninth).silent).toBeUndefined();
  expect(role(finished)).toMatchObject({ outcome: 'kept', dressed: 6, played: 10 });
  expect(silentUsage(finished, role(finished))).toEqual(usage);
  expect(finished.talk!.messages.filter(m => m.who === who)).toEqual(offered.talk!.messages.filter(m => m.who === who));
  expect(standingWith(finished, who)).toBeGreaterThan(0);
  expect(roleMood(finished, id)).toBe(1);
  expect(settleRoles(finished)).toBe(finished);
  const skip = play(play(play(start, false, 3), true, 6), false);
  expect(skip.talk!.roles).toBeUndefined();
  expect(skip.news).toEqual(finished.news);
  expect(skip.results).toEqual(finished.results);
  const later = reload({ ...finished, season: '2028-29', start: '2028-10-01', results: {},
    talk: { ...finished.talk!, roles: carryRoles(finished, 2028) } });
  expect(silentUsage(later, role(later))).toEqual(usage);
}, 60_000);

it('discards incomplete evidence without erasing credit for the original commitment', () => {
  const game = role(ninth).games[1]!;
  const incomplete = play({ ...ninth, results: { ...ninth.results, [game]: { ...ninth.results[game]!, trimmed: true } } }, false);
  const messages = ninth.talk!.messages.map(m => {
    if (m.voice?.event !== 'promise-made') return m;
    const facts = { ...m.voice.facts };
    delete facts.gameDate;
    const undated = { ...m, voice: { ...m.voice, facts } };
    return { ...undated, k: privateVoiceKey(ninth, undated) };
  });
  const undated = play({ ...ninth, talk: { ...ninth.talk!, messages } }, false);
  const old = { ...role(finished) };
  delete old.silent;
  const legacy = reload({ ...finished, talk: { ...finished.talk!, roles: [old] } });
  for (const s of [incomplete, undated, legacy]) {
    expect(role(s).outcome).toBe('kept');
    expect(role(s).silent).toBeUndefined();
    expect(silentUsage(s, role(s))).toBeUndefined();
    expect(standingWith(s, who)).toBe(standingWith(finished, who));
    expect(roleMood(s, id)).toBe(roleMood(finished, id));
  }
});

it('allows exactly the summaries of ten available games with at least one appearance', () => {
  const possible = new Set<string>();
  for (let mask = 1; mask < 1024; mask++) {
    const games = mask.toString(2).padStart(10, '0');
    const runs = games.split('0').map(run => run.length);
    possible.add([games.replace(/0/g, '').length, runs[0], Math.max(...runs),
      games.indexOf('1'), 9 - games.lastIndexOf('1')].join());
  }
  const accepted = new Set<string>();
  for (let n = 1; n <= 10; n++) for (let first = 0; first <= 10; first++) for (let longest = 0; longest <= 10; longest++) {
    for (let before = 0; before <= 10; before++) for (let after = 0; after <= 10; after++) {
      if (validUsage(n, first, longest, before, after)) accepted.add([n, first, longest, before, after].join());
    }
  }
  expect(accepted).toEqual(possible);
});

it('rejects impossible imported runs even with a matching consistency key', () => {
  const old = role(finished);
  const forged = (counts: [number, number, number, number], change: Partial<RolePromise> = {}) => {
    const r = { ...old, ...change };
    const key = hashString(JSON.stringify([finished.seed, r.team, r.id, r.name, r.season, r.date, r.settled, r.games, r.dressed, counts]));
    r.silent = [...counts, key];
    return silentUsage({ ...finished, talk: { ...finished.talk!, roles: [r] } }, r);
  };
  expect(forged([0, 6, 3, 1])).toEqual(usage);
  expect(forged([0, 6, 3, 1], { date: old.settled! })).toBeUndefined();
  expect(forged([0, 6, 3, 1], { games: Array(10).fill(old.games[0]) })).toBeUndefined();
  const outspoken = Array.from({ length: 30 }, (_, i) => 'p2027-' + i).find(player => {
    const me = personalityOf(finished.seed, player);
    return me.quiet <= me.loyal;
  })!;
  expect(outspoken).toBeDefined();
  expect(forged([0, 6, 3, 1], { id: outspoken })).toBeUndefined();
  expect(forged([0, 6, -1, 5])).toBeUndefined();
  expect(forged([0, 6, 0, 4])).toBeUndefined();
  expect(forged([2, 5, 0, 1])).toBeUndefined();
  expect(forged([2, 2, 0, 3])).toBeUndefined();
  expect(forged([0, 5, 3, 1])).toBeUndefined();
  expect(forged([2, 4, 0, 3])).toMatchObject({ openingRunDressed: 2, longestRunDressed: 4 });
});

it('withholds a mixed, disputed or stale account of the ten', () => {
  const old = role(finished);
  const changes: Partial<RolePromise>[] = [
    { id: 'p2027-48' }, { name: 'Another rookie' }, { team: 'VAN' }, { date: '2027-10-01' },
    { season: '2026-27' }, { settled: '2027-10-20' }, { dressed: 7 }, { played: 9 }, { outcome: 'broken' },
    { games: [...old.games].reverse() }, { silent: [0, 6, 0, 4, old.silent![4]] },
  ];
  for (const change of changes) {
    const r = { ...old, ...change };
    expect(silentUsage({ ...finished, talk: { ...finished.talk!, roles: [r] } }, r)).toBeUndefined();
  }
  expect(silentUsage({ ...finished, userClub: 'VAN' }, old)).toBeUndefined();
  expect(silentUsage({ ...finished, seed: 8 }, old)).toBeUndefined();
  expect(silentUsage({ ...finished, talk: { ...finished.talk!, roles: [old, old] } }, old)).toBeUndefined();
});
