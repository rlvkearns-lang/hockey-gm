import { beforeAll, expect, it } from 'vitest';
import { interviewTurn, interviewView, loadFromJson, newLeague, saveToJson, simUntil, type LeagueState } from '../src/index';
import { promiseRole, roleOffer, settleRoles } from '../src/role-promise';
import { arrive } from '../src/rookies';
import { privateVoiceKey } from '../src/talk';
import { fakeSim, leagueFile } from './helpers';

let id: string, start: LeagueState, offered: LeagueState, ninth: LeagueState, finished: LeagueState;
let reserve: LeagueState;
const reload = (st: LeagueState) => loadFromJson(saveToJson(st));
const reply = (st: LeagueState) => st.talk!.messages.at(-1)!;
const facts = (st: LeagueState) => reply(st).voice!.facts;
function play(st: LeagueState, dress: boolean, games = 1) {
  const clubs = st.clubs.map(c => c.id === st.userClub ? { ...c, scratches: dress ? [] : [id] } : c);
  st = { ...st, clubs };
  for (let i = 0; i < games; i++) st = simUntil(st, fakeSim(), 'nextUserGame');
  return st;
}

beforeAll(() => {
  const draft = newLeague(leagueFile(), 'VAN', 7, { growth: true, talk: true });
  const p = draft.prospects!.find(q => q.club === null && q.position === 'C')!;
  id = p.id;
  const { talk } = interviewTurn(draft, id, interviewView(draft, p).choices[0]!.key);
  const st = newLeague({ ...leagueFile(), season: '2027-28', schedule: null }, 'VAN', 7);
  const team = st.clubs.find(c => c.id === st.userClub)!;
  const kid = arrive({ ...p, picked: [1, 5], club: team.id }, team, st.season, st.seed);
  const players = [kid, ...team.players.filter(q => q.position === 'G' || q.position.endsWith('D')),
    ...team.players.filter(q => q.position !== 'G' && !q.position.endsWith('D')).slice(0, 11)];
  const clubs = st.clubs.map(c => c === team ? { ...c, players, scratches: [id] } : c);
  // Open against Anaheim, then play a home-and-home with them to close the ten.
  const teamGames = st.schedule.filter(g => g.home === team.id || g.away === team.id);
  const schedule = teamGames.slice(0, 12);
  schedule[8] = { ...schedule[8]!, home: 'ANA', away: team.id };
  schedule[9] = { ...schedule[9]!, home: team.id, away: 'ANA' };
  start = { ...st, schedule, clubs, talk };
  // Keep October 11 open after Vancouver plays and leave ten games after the fourth.
  const other = { ...teamGames[2]!, id: 'other', home: 'OTT', away: 'BUF' };
  reserve = { ...start, schedule: [...teamGames.slice(0, 3), other, ...teamGames.slice(3, 14)] };
  offered = promiseRole(start, id, roleOffer(start, id)!.key);
  ninth = reload(play(play(offered, false, 4), true, 5));
  finished = play(ninth, false);
}, 60_000);

it('dates the next matchup on an off day without promising the player that game', () => {
  expect(facts(offered).gameDate).toBe('2027-10-07');
  const offDay = play(start, false);
  const made = reload(promiseRole(offDay, id, roleOffer(offDay, id)!.key));
  expect(reply(made)).toMatchObject({ date: '2027-10-08', who: 'player:' + id, voice: { event: 'promise-made' } });
  expect(reply(made).k).toBe(privateVoiceKey(made, reply(made)));
  expect(facts(made)).toEqual({ promised: 6, games: 10, opponent: 'Kings', gameDate: '2027-10-10' });
  expect(made.talk!.roles![0]).toMatchObject({ played: 0, dressed: 0 });
  for (const dress of [false, true]) {
    const later = reload(play(made, dress));
    expect(later.talk!.roles![0]).toMatchObject({ played: 1, dressed: Number(dress) });
    expect(later.talk!.messages.find(m => m.id === reply(made).id)).toEqual(reply(made));
  }
});

it('starts a postgame promise with the Kings even while another team is still playing', () => {
  const [first, ...rest] = start.schedule;
  const other = { ...first!, id: 'other', home: 'OTT', away: 'BUF' };
  const open = play({ ...start, schedule: [first!, other, ...rest] }, false);
  const closed = simUntil(open, fakeSim(), 'day');
  const offer = (s: LeagueState) => promiseRole(s, id, roleOffer(s, id)!.key);
  const settle = (s: LeagueState) => reload(play(reload(s), false, 10));
  const now = offer(open), tomorrow = offer(closed);
  expect(reply(now).date).toBe('2027-10-07');
  expect(reply(tomorrow).date).toBe('2027-10-08');
  const sameDay = settle(now), nextDay = settle(tomorrow);
  expect(sameDay.talk!.roles![0]!.games).toEqual(nextDay.talk!.roles![0]!.games);
  expect(facts(sameDay)).toEqual(facts(nextDay));
  expect(facts(sameDay)).toMatchObject({
    openingDate: '2027-10-10', openingOpponent: 'Kings', playedOpener: false, healthyGamesOutSince: 10,
  });

  const legacy = reload(now);
  delete facts(legacy).gameDate;
  reply(legacy).k = privateVoiceKey(legacy, reply(legacy));
  const old = settle(legacy);
  expect(old.talk!.roles![0]).toEqual(sameDay.talk!.roles![0]);
  expect(facts(old)).not.toHaveProperty('openingDate');
  expect(facts(old)).not.toHaveProperty('healthyGamesOutSince');
});

it('distinguishes one recent appearance tonight from one earlier when considering the same offer', () => {
  for (const dressed of [true, false]) {
    const postgame = play(play(play(reserve, !dressed), false), dressed);
    const made = reload(promiseRole(postgame, id, roleOffer(postgame, id)!.key));
    expect(reply(made)).toMatchObject({ date: '2027-10-11', who: 'player:' + id, voice: { event: 'promise-made' } });
    expect(reply(made).k).toBe(privateVoiceKey(made, reply(made)));
    expect(facts(made)).toMatchObject({
      recentGames: 3, recentDressed: 1, recentPlayedLast: dressed, recentLastDate: '2027-10-11',
      recentLastOpponent: 'Flyers',
      gameDate: '2027-10-14', opponent: 'Avalanche', promised: 6, games: 10,
    });
    const later = reload(play(made, !dressed));
    expect(later.talk!.roles![0]).toMatchObject({ played: 1, dressed: Number(!dressed) });
    expect(later.talk!.messages.find(m => m.id === reply(made).id)).toEqual(reply(made));
  }
});

it('leaves a limited player eligible when recent evidence cannot support his words', () => {
  const postgame = play(play(reserve, false, 2), true);
  const slot = reserve.schedule[2]!, box = postgame.results[slot.id]!;
  if (box.trimmed) throw new Error('Expected full third game');
  const key = roleOffer(postgame, id)!.key;
  for (const changes of [
    { schedule: postgame.schedule.map(g => g.id === slot.id ? { ...g, date: '2027-10-09' } : g) },
    { results: { ...postgame.results, [slot.id]: { ...box, result: { ...box.result, seed: box.result.seed + 1 } } } },
  ]) {
    const st = { ...postgame, ...changes };
    expect(roleOffer(st, id)?.key).toBe(key);
    const made = promiseRole(st, id, key);
    expect(facts(made)).toEqual({ promised: 6, games: 10, gameDate: '2027-10-14', opponent: 'Avalanche' });
  }
});

it('does not call Philadelphia the last game if the later Colorado sheet is missing', () => {
  const after = play(play(play(reserve, false, 2), true), false);
  const key = roleOffer(after, id)!.key;
  expect(facts(promiseRole(after, id, key))).toMatchObject({
    recentGames: 4, recentDressed: 1, recentLastOpponent: 'Avalanche', recentLastDate: '2027-10-14', recentPlayedLast: false,
  });
  const results = { ...after.results };
  delete results[reserve.schedule[4]!.id];
  const gap = { ...after, results };
  expect(roleOffer(gap, id)?.key).toBe(key);
  expect(facts(promiseRole(gap, id, key))).toEqual({ promised: 6, games: 10, opponent: 'Jets', gameDate: '2027-10-15' });
});

it('does not move an earlier appearance onto the medically missed game before the offer', () => {
  const cleared = play(play(play(reserve, false, 2), true), false);
  const third = reserve.schedule[2]!, fourth = reserve.schedule[4]!;
  const st: LeagueState = { ...cleared, health: { latest: { [id]: 0 }, reserves: {}, cases: [{
    id, name: reply(offered).prospect!.name, team: 'VAN', season: cleared.season, game: third.id,
    day: third.day, period: 1, elapsed: 24, other: 'rival', kind: 'block', region: 'Upper body',
    diagnosis: 'Bruise', cleared: fourth.day + 1, missed: [fourth.id],
  }] } };
  const made = promiseRole(st, id, roleOffer(st, id)!.key);
  expect(facts(made)).toMatchObject({ recentGames: 3, recentDressed: 1 });
  for (const key of ['recentLastOpponent', 'recentLastDate', 'recentPlayedLast']) expect(facts(made)).not.toHaveProperty(key);
  expect(JSON.stringify(reply(made).voice)).not.toMatch(/Bruise|Upper body/);
});

it('omits an unavailable or ambiguous fixture date while keeping the six-in-ten offer', () => {
  const [first, ...rest] = start.schedule;
  for (const schedule of [
    [{ ...first!, date: '' }, ...rest],
    [{ ...first!, date: '2027-10-08' }, ...rest],
    [...start.schedule, { ...first!, id: 'same-day', away: 'SEA' }],
    [...start.schedule, { ...first!, day: 23, date: '2027-10-30' }],
  ]) {
    const st = { ...start, schedule };
    const made = promiseRole(st, id, roleOffer(st, id)!.key);
    expect(reply(made).voice!.event).toBe('promise-made');
    expect(facts(made)).toMatchObject({ promised: 6, games: 10 });
    expect(facts(made)).not.toHaveProperty('gameDate');
  }
});

it('keeps the opener, his last appearance and the final scratch distinct across reload', () => {
  expect(facts(offered)).not.toHaveProperty('openingDate');
  expect(facts(ninth)).not.toHaveProperty('lastAppearanceGame');
  const loaded = reload(finished);
  expect(reply(loaded)).toMatchObject({ date: '2027-10-26', who: 'player:' + id, voice: { event: 'promise-broken' } });
  expect(reply(loaded).k).toBe(privateVoiceKey(loaded, reply(loaded)));
  expect(facts(loaded)).toMatchObject({
    openingOpponent: 'Ducks', openingDate: '2027-10-07', playedOpener: false,
    lastAppearanceOpponent: 'Ducks', lastAppearanceDate: '2027-10-23', lastAppearanceGame: 9,
    lastAppearanceTOI: '16:40', lastAppearanceShots: 3, healthyGamesOutSince: 1,
    opponent: 'Ducks', playedLast: false, dressed: 5, games: 10,
  });
  expect(loaded.talk!.roles).toHaveLength(1);
  expect(loaded.talk!.roles![0]).not.toHaveProperty('lastAppearanceDate');
  expect(settleRoles(loaded)).toBe(loaded);
  const skipped = play(play(play(start, false, 4), true, 5), false);
  expect(skipped.results).toEqual(finished.results);
  expect(skipped.news).toEqual(finished.news);
  expect(skipped.talk!.roles).toBeUndefined();
});

it('can identify either end of the ten or no appearance at all', () => {
  expect(facts(play(play(offered, true), false, 9))).toMatchObject({
    playedOpener: true, lastAppearanceGame: 1, lastAppearanceDate: '2027-10-07', healthyGamesOutSince: 9,
  });
  expect(facts(play(play(offered, false, 9), true))).toMatchObject({
    playedLast: true, lastAppearanceGame: 10, lastAppearanceDate: '2027-10-26', healthyGamesOutSince: 0,
  });
  const none = facts(play(offered, false, 10));
  expect(none).toMatchObject({ playedOpener: false, openingDate: '2027-10-07', healthyGamesOutSince: 10 });
  expect(none).not.toHaveProperty('lastAppearanceDate');
  expect(none).not.toHaveProperty('lastAppearanceGame');
});

it('keeps an independently proved last game when the offer reply is missing', () => {
  const old = reload({ ...ninth, talk: { ...ninth.talk!, messages: [] } });
  const result = facts(play(old, false));
  expect(result).not.toHaveProperty('openingDate');
  expect(result).not.toHaveProperty('openingOpponent');
  expect(result).toMatchObject({ lastAppearanceGame: 9, lastAppearanceDate: '2027-10-23' });
});

it('accepts the undated legacy offer but never treats a dated Anaheim rematch as the opener', () => {
  for (const legacy of [true, false]) {
    const saved = reload(ninth);
    const offer = saved.talk!.messages.find(m => m.voice?.event === 'promise-made')!;
    if (legacy) delete offer.voice!.facts.gameDate;
    else offer.voice!.facts.gameDate = '2027-10-23';
    offer.k = privateVoiceKey(saved, offer);
    const settled = reload(play(reload(saved), false));
    expect(facts(settled)).toMatchObject({ lastAppearanceDate: '2027-10-23', dressed: 5 });
    if (legacy) expect(facts(settled)).toMatchObject({ openingDate: '2027-10-07', playedOpener: false });
    else expect(facts(settled)).not.toHaveProperty('openingDate');
  }
});

it('withholds the last line and run for ambiguous sheets without changing the settled tally', () => {
  const talk = ninth.talk!, role = talk.roles![0]!;
  const game = role.games[8]!, slot = ninth.schedule[8]!, box = ninth.results[game]!;
  if (box.trimmed) throw new Error('Expected full ninth game');
  const { skaters } = box.result;
  const line = skaters.find(s => s.id === id)!;
  const results = (lines: typeof skaters) => ({ ...finished.results, [game]: { ...box, result: { ...box.result, skaters: lines } } });
  const missing = { ...finished.results };
  delete missing[role.games[3]!];
  for (const changes of [
    { results: missing },
    { results: { ...finished.results, [game]: { ...box, trimmed: true } } },
    { results: { ...finished.results, [game]: { ...box, id: 'different' } } },
    { results: { ...finished.results, [game]: { ...box, result: { ...box.result, seed: box.result.seed + 1 } } } },
    { results: results([...skaters, line]) },
    { results: results(skaters.map(s => s === line ? { ...line, side: 'home' } : s)) },
    { results: results(skaters.map(s => s === line ? { ...line, shots: -1 } : s)) },
    { results: results(skaters.filter(s => s.side === 'home')) },
    { schedule: [...ninth.schedule, slot] },
    { schedule: ninth.schedule.map(g => g === slot ? { ...g, round: 1 } : g) },
    { schedule: ninth.schedule.map(g => g === slot ? { ...g, date: '2027-10-22' } : g) },
    { schedule: ninth.schedule.map(g => g === slot ? { ...g, day: 19, date: '2027-10-26' } : g) },
    { talk: { ...talk, roles: [{ ...role, games: [...role.games.slice(0, 7), game, role.games[7]!, role.games[9]!] }] } },
    { talk: { ...talk, roles: [{ ...role, name: 'Different player' }] } },
    { talk: { ...talk, roles: [{ ...role, dressed: 4 }] } },
  ] satisfies Partial<LeagueState>[]) {
    const replay = settleRoles({ ...finished, day: finished.schedule[9]!.day, talk, ...changes });
    expect(replay.talk!.roles![0]).toMatchObject({ played: 10, outcome: 'broken', dressed: changes.talk?.roles![0]!.dressed ?? 5 });
    expect(Object.keys(facts(replay)).some(k => k.startsWith('lastAppearance'))).toBe(false);
    expect(facts(replay)).not.toHaveProperty('healthyGamesOutSince');
    expect(facts(replay)).not.toHaveProperty('longestRunDressed');
  }
});

it('does not join appearances across a medically deferred date', () => {
  const r = ninth.talk!.roles![0]!;
  const injured: LeagueState = { ...ninth, health: { latest: { [id]: 0 }, reserves: {}, cases: [{
    id, name: r.name, team: r.team, season: r.season, game: r.games[8]!, day: 16, period: 1, elapsed: 24,
    other: 'rival', kind: 'block', region: 'Upper body', diagnosis: 'Bruise', cleared: 20, missed: [r.games[9]!],
  }] } };
  const out = settleRoles({ ...injured, day: 19, results: finished.results });
  expect(out.talk!.roles![0]!.games[9]).toBe(out.schedule[10]!.id);
  const result = facts(play({ ...out, day: 20 }, false));
  expect(result).toMatchObject({ openingDate: '2027-10-07', games: 10, dressed: 5 });
  expect(result).not.toHaveProperty('lastAppearanceGame');
  expect(result).not.toHaveProperty('lastAppearanceDate');
  expect(result).not.toHaveProperty('healthyGamesOutSince');
});
