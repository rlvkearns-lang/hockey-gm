// node --import tsx apps/game/scripts/check-line-choice.ts
// Continue the Islanders career from check-living-league through the lineup
// decision. All branches run in disposable workers with the same quick sim.
import assert from 'node:assert/strict';
import { createHandler } from '../src/worker';
import { leagueFile } from '../src/league-file';
import { prospectsFile } from '../src/prospects-file';
import { recordsFile } from '../src/records-file';
import { careersFile } from '../src/careers-file';
import { picksFile } from '../src/picks-file';
import { compsFile } from '../src/comps-file';
import { privateLines } from '../src/people-voice';
import { socialPosts } from '../src/social';
import type { Request, FromWorker, Views, ViewRequest } from '../src/protocol';

const fresh = () => createHandler(undefined, leagueFile, careersFile, recordsFile, prospectsFile, compsFile, picksFile);
let h = fresh(), seq = 0;
const state = () => h.state()!;
function call(req: Request) {
  const replies: FromWorker[] = [];
  h.handle({ ...req, id: ++seq }, m => { if (m.type === 'reply') replies.push(m); });
  const r = replies[0];
  if (r?.type !== 'reply') throw Error('no response');
  if (!r.ok) throw Error(r.error);
  return r.data;
}
const get = <V extends ViewRequest>(view: V) => call({ type: 'get', view }) as Views[V['kind']];
const save = () => get({ kind: 'save' });
function reload(json = save()) { h = fresh(); call({ type: 'load', json }); }
const advance = (date: string) => call({ type: 'sim', stop: { date }, archiveSpecialTeams: true });

const rookie = 'p2027-199', veteran = '8478115';
const thread = (id: string) => get({ kind: 'talkThread', who: 'player:' + id });
const profile = () => get({ kind: 'player', id: rookie });
const lock = (slot: string) => call({ type: 'setClub', club: 'NYI', patch: { locks: { [slot]: rookie } } });
call({ type: 'new', club: 'NYI', seed: 7 });
advance('2026-12-14');
for (const id of ['p2027-19', rookie]) {
  const key = get({ kind: 'prospectPanel', id }).interview!.choices[0]!.key;
  call({ type: 'interview', prospect: id, key });
}
call({ type: 'sim', stop: 'end', archiveSpecialTeams: true });
call({ type: 'lotteryReveal', all: true });
call({ type: 'startDraft' });
call({ type: 'draftSim', until: 'mine' });
call({ type: 'draftPick', prospect: 'p2027-19' });
call({ type: 'draftAuto', on: true });
call({ type: 'draftSim', until: 'end' });
call({ type: 'autoContracts', on: true });
call({ type: 'marketSim' });
reload();
call({ type: 'nextSeason' });
advance('2027-11-10');
assert.equal(profile().name, 'Joel Lindgren');
call({ type: 'promiseRole', player: rookie, key: profile().roleOffer!.key });
lock('forwards:3:2');
// After the first game, leave the next lineup to the coach. Ask for
// Lindgren or say nothing. The two branches start from the same save.
const locked = save();
const next = () => call({ type: 'sim', stop: 'nextUserGame', archiveSpecialTeams: true });
next();
reload();
call({ type: 'setClub', club: 'NYI', patch: { locks: {} } });
const role = () => state().talk!.roles!.find(r => r.id === rookie)!;
const first = state().results[role().games[0]!]!;
assert.ok(!first.trimmed);
const shift = first.result.skaters.find(p => p.id === rookie)!;
assert.equal(Math.round(shift.toi), 447);
const ask = save();
const coach = () => privateLines(state(), 'coach:NYI')[0]?.context;
for (const consult of [true, false]) {
  reload(ask);
  if (consult) call({ type: 'askCoach', player: rookie, key: thread(rookie).coachOffer!.key });
  reload();
  const decision = coach();
  if (consult) {
    assert.equal(decision!.event, 'coachRequest');
    assert.equal(decision!.date, '2027-11-11');
    const { facts } = decision!;
    assert.equal(facts.accepted, true);
    assert.equal(facts.opponent, 'the Seattle Kraken');
    assert.equal(facts.gameDate, '2027-11-12');
    assert.equal(facts.lastShiftDate, '2027-11-11');
    assert.equal(facts.lastShiftOpponent, 'the Philadelphia Flyers');
    assert.equal(facts.lastShiftTOI, '7:27');
    assert.deepEqual([facts.lastShiftShots, facts.lastShiftGoals, facts.lastShiftAssists, facts.lastShiftGiveaways,
      facts.lastShiftTakeaways], [shift.shots, shift.goals, shift.assists, shift.giveaways, shift.takeaways]);
    assert.deepEqual([facts.recentFiveOnFiveAttemptsFor, facts.recentFiveOnFiveAttemptsAgainst], [21, 35]);
    assert.doesNotMatch(JSON.stringify(decision), /draftConversation|promise|interview/i);
  } else assert.equal(decision, undefined);
  for (let i = 1; i < 10; i++) next();
  reload();
  assert.deepEqual(coach(), decision);
  assert.equal(role().settled, '2027-11-29');
  assert.equal(role().outcome, 'broken');
  assert.equal(role().dressed, consult ? 2 : 1);
  const game = state().results[role().games[1]!]!;
  assert.ok(!game.trimmed);
  assert.equal(game.result.skaters.some(p => p.id === rookie && p.toi > 0), consult);
  const player = JSON.stringify(privateLines(state(), 'player:' + rookie));
  const feed = JSON.stringify(socialPosts(state(), 100));
  assert.doesNotMatch(player, /coachRequest|recentFiveOnFive|lastShiftTOI/);
  for (const m of state().talk!.messages.filter(m => m.who === 'coach:NYI')) {
    assert.ok(!feed.includes(m.text) && !player.includes(m.text));
  }
  console.log('Seattle', { consult, dressed: role().dressed, outcome: role().outcome });
}
reload(locked);
advance('2027-12-10');
reload();
const invitation = thread(rookie).filmOffer!;
assert.equal(invitation.veteran, veteran);
const skipped = save();
call({ type: 'askFilm', player: rookie, key: invitation.key });
assert.equal(thread(veteran).name, 'Pierre Engvall');
const attack = thread(veteran).filmOptions!.find(o => o.key.endsWith('|for'))!;
call({ type: 'reviewFilm', player: veteran, key: attack.key });
advance('2028-01-08');
reload();
const compare = thread(rookie).filmOptions![0]!;
call({ type: 'reviewFilm', player: rookie, key: compare.key });
reload();
const frozen = profile().film!.review!;
assert.ok(frozen.checked && frozen.after);
// Both speakers have the same sample and only their own earlier words.
for (const id of [rookie, veteran]) {
  const who = 'player:' + id;
  const messages = state().talk!.messages.filter(m => m.who === who);
  const line = privateLines(state(), who, messages.slice(0, -1).map(m => m.id))[0]!;
  const { facts, history, event } = line.context;
  assert.equal(event, 'filmFollowup');
  assert.equal(facts.reviewedOn, frozen.date);
  assert.equal(facts.filmDate, frozen.played);
  assert.equal(facts.attemptsBefore, profile().film!.run.for);
  assert.equal(facts.attemptsSince, frozen.after.for);
  assert.equal(facts.gamesTogetherSince, frozen.after.games);
  assert.ok(!('filmSession' in facts));
  const own = messages.find(m => m.voice?.event === 'filmReview')!;
  assert.ok(history.some(h => h.text === own.text));
  const other = state().talk!.messages.find(m => m.who !== who && m.voice?.event === 'filmReview')!;
  assert.ok(!JSON.stringify(line.context).includes(other.text));
}
const replies = [rookie, veteran].map(p => thread(p).lines.at(-1)!.text);
console.log(attack.label, frozen.after, replies);
const before = save();
const played = new Set(Object.keys(state().results));

function follow() {
  advance('2028-02-01');
  reload();
  const games = state().schedule.filter(g => !played.has(g.id) && state().results[g.id] && (g.home === 'NYI' || g.away === 'NYI'));
  const shared = { games: 0, seconds: 0, for: 0, against: 0 };
  // The game sums fractional shift lengths one night at a time.
  let cumulativeSeconds = frozen.after!.seconds;
  for (const game of games) {
    const box = state().results[game.id]!;
    assert.ok(!box.trimmed);
    assert.ok(box.result.skaters.some(s => s.id === rookie && s.toi > 0));
    const shifts = box.result.units!.filter(u => u.ids.includes(rookie) && u.ids.includes(veteran) && u.seconds > 0);
    if (!shifts.length) continue;
    shared.games++;
    const seconds = shifts.reduce((s, u) => s + u.seconds, 0);
    cumulativeSeconds += seconds;
    shared.seconds += seconds;
    for (const u of shifts) {
      shared.for += u.attemptsFor;
      shared.against += u.attemptsAgainst;
    }
  }
  assert.ok(games.length >= 5);
  // Notes keeps the comparison as heard. Lineup should still show the new
  // trio's own work once it reaches ten shared minutes, even on the skip path.
  const { deployment, film } = profile();
  const ids = deployment!.members.map(p => p.id).sort();
  const lines = get({ kind: 'lines' });
  const trio = lines.together!.regular.find(u => u.ids.join('|') === ids.join('|'));
  assert.ok(trio && trio.ids.every(id => lines.skaters.some(p => p.id === id)));
  const nights = state().schedule.flatMap(game => {
    const box = state().results[game.id];
    if (!box || box.trimmed) return [];
    return box.result.units?.filter(u => u.ids.join('|') === ids.join('|')).map(u => ({ game, u })) ?? [];
  });
  assert.ok(nights.some(n => !played.has(n.game.id)));
  for (const key of ['seconds', 'attemptsFor', 'attemptsAgainst'] as const) {
    assert.equal(trio[key], nights.reduce((sum, n) => sum + n.u[key], 0));
  }
  if (film) {
    assert.deepEqual(film.review, frozen);
    assert.equal(thread(rookie).filmOptions, undefined);
    const initial = frozen.after!;
    assert.equal(film.since!.seconds, cumulativeSeconds);
    for (const key of ['games', 'for', 'against'] as const) {
      assert.equal(film.since![key], initial[key] + shared[key]);
    }
    const feed = JSON.stringify(socialPosts(state(), 100));
    for (const reply of replies) assert.ok(!feed.includes(reply));
  }
  console.log(deployment!.label, games.length, 'GP, shared five-on-five', shared,
    'Current trio', deployment!.members.map(p => p.name), trio.attemptsFor, trio.attemptsAgainst);
  return shared;
}

const stay = follow();
assert.equal(profile().deployment?.label, 'Line 4');
const sameLines = state();
reload(skipped);
advance('2028-01-08');
assert.deepEqual(follow(), stay);
assert.equal(profile().film, undefined);
assert.deepEqual(state().stats, sameLines.stats);
assert.deepEqual(state().records, sameLines.records);
reload(before);
lock('forwards:2:2');
const split = follow();
assert.equal(profile().deployment?.label, 'Line 3');
assert.ok(split.seconds < stay.seconds);
