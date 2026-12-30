// node --import tsx apps/game/scripts/check-living-league.ts
// Play a disposable GM career through the real command boundary. No UI caches,
// persisted browser state or hand-built player stats can carry the story.
import { moodOf } from '@hockey/league';
import assert from 'node:assert/strict';
import { createHandler } from '../src/worker';
import { leagueFile } from '../src/league-file';
import { prospectsFile } from '../src/prospects-file';
import { recordsFile } from '../src/records-file';
import { careersFile } from '../src/careers-file';
import { picksFile } from '../src/picks-file';
import { compsFile } from '../src/comps-file';
import { socialPosts } from '../src/social';
import type { Request, FromWorker, ProspectPanelView, Views, ViewRequest } from '../src/protocol';

const fresh = () => createHandler(undefined, leagueFile, careersFile, recordsFile, prospectsFile, compsFile, picksFile);
let h = fresh(), seq = 0;
const state = () => h.state()!;
function call<T = unknown>(req: Request): T {
  const out: FromWorker[] = [];
  h.handle({ ...req, id: ++seq }, m => { if (m.type === 'reply') out.push(m); });
  const r = out[0];
  if (!r || r.type !== 'reply') throw Error('no response');
  if (!r.ok) throw Error(r.error);
  return r.data as T;
}
function get<V extends ViewRequest>(view: V) { return call<Views[V['kind']]>({ type: 'get', view }); }
const save = () => get({ kind: 'save' });
function reload(json = save()) { h = fresh(); call({ type: 'load', json }); }
const advance = (date: string) => call({ type: 'sim', stop: { date }, archiveSpecialTeams: true });
call({ type: 'new', seed: 7, club: 'VAN' });
advance('2026-12-14');
const from = save();
const rank = Number(process.argv[2] ?? 1);
const { id, name } = get({ kind: 'draftBoard' }).rows.filter(p => !p.real)[rank - 1]!;
const panel = () => get({ kind: 'prospectPanel', id });
const ask = (key: string, check = false) => call<ProspectPanelView>({ type: 'interview', prospect: id, key, check });
const messages = () => state().talk!.messages.filter(m => m.prospect?.id === id && m.interviewCheck);
console.log(state().season, 'VAN', name, id, 'rank', rank);
advance('2027-01-15');
assert.equal(messages().length, 0);
assert.ok(!panel().interview?.turns.length);
const skipped = panel().row.seen;
const skipScores = state().records;
reload(from);
const social = socialPosts(state(), 30);
const first = ask(panel().interview!.choices[Number(process.argv[3] ?? 0)]!.key);
assert.deepEqual(socialPosts(state(), 30), social);
assert.equal(messages().length, 0);
reload();
const after = ask(panel().interview!.choices[0]!.key);
const turns = after.interview!.turns;
assert.deepEqual(turns[0], first.interview!.turns[0]);
assert.equal(turns.length, 2);
console.log(turns);
const check = after.interview!.check!;
console.log(check.label);
ask(check.key, true);
assert.throws(() => ask(check.key, true));
assert.equal(messages().length, 1);
assert.ok(state().sent?.includes(id));
reload();
advance('2027-01-15');
assert.deepEqual(state().records, skipScores);
assert.equal(messages().length, 2);
const reply = messages()[1]!;
assert.equal(reply.who, check.who);
assert.equal(reply.from, 'them');
const thread = get({ kind: 'talkThread', who: check.who });
assert.ok(thread.lines.some(l => l.id === reply.id && l.text === reply.text && l.ai === null));
console.log(thread.name, reply.date, reply.text, 'Views', skipped, 'vs', panel().row.seen);
call({ type: 'sim', stop: 'end', archiveSpecialTeams: true });
call({ type: 'lotteryReveal', all: true });
assert.deepEqual(panel().interview?.turns, turns);
assert.ok(panel().interview?.choices.length);
call({ type: 'startDraft' });
reload();
assert.equal(panel().interview?.choices.length, 0);
assert.deepEqual(panel().interview?.turns, turns);
call({ type: 'draftAuto', on: true });
call({ type: 'draftSim', until: 'end' });
const picked = state().draft!.picks.find(p => p.prospect === id)!;
assert.ok(picked);
const publicCall = state().publicPicks?.find(t => t.id === id);
if (picked.overall === 1) assert.ok(publicCall);
console.log('Public call', publicCall?.text);
if (publicCall) assert.ok(socialPosts(state(), 500).some(post => post.text === publicCall.text));
console.log('Pick', picked.overall, picked.club, 'Calls', state().talk!.calls.filter(c => c.prospect === id));
assert.deepEqual(panel().interview?.turns, turns);
call({ type: 'autoContracts', on: true });
call({ type: 'marketSim' });
reload();
call({ type: 'nextSeason' });
advance('2027-11-10');
reload();
const stillJunior = state().prospects?.find(p => p.id === id);
const team = state().clubs.find(c => c.players.some(p => p.id === id))?.id ?? stillJunior?.club;
const notes = stillJunior ? panel().interview?.turns : get({ kind: 'player', id }).interview;
assert.deepEqual(notes, turns);
const later = get({ kind: 'talkThread', who: check.who }).lines.find(l => l.id === reply.id);
assert.equal(later?.text, reply.text);
assert.equal(later?.prospect?.id, id);
const staff = get({ kind: 'staff' });
const record = state().talk!.calls.find(c => c.prospect === id && c.scout === check.who);
if (record?.said) assert.ok(JSON.stringify(staff).includes(JSON.stringify(record.said)));
for (const t of turns) assert.ok(!JSON.stringify(socialPosts(state(), 100)).includes(t.reply));
console.log(state().season, team, stillJunior ? 'junior' : 'NHL', 'GP', (state().stats.regular.skaters[id] ?? state().stats.regular.goalies[id])?.gp ?? 0, 'Notes and private thread verified');
call({ type: 'sim', stop: 'end', archiveSpecialTeams: true });
reload();
const publicRecap = socialPosts(state(), 100).find(p => p.id === 'again:2027:1');
if (picked.overall === 1 && state().careers?.[id]?.r.some(l => l[0] === 2027 && l[2] > 0)) {
  assert.ok(publicRecap);
  assert.equal(publicRecap.handle, publicCall?.handle);
  assert.ok(publicRecap.text.includes(name));
  console.log('One year later', publicRecap.handle, publicRecap.text);
}
for (const t of turns) assert.ok(!JSON.stringify(socialPosts(state(), 100)).includes(t.reply));


// A second GM meets the same defenceman and another player from his class.
call({ type: 'new', seed: 7, club: 'NYI' });
advance('2026-12-14');
for (const prospect of ['p2027-19', 'p2027-199']) {
  const key = get({ kind: 'prospectPanel', id: prospect }).interview!.choices[0]!.key;
  call({ type: 'interview', prospect, key });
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
const rookie = 'p2027-199';
const person = 'player:' + rookie;
const profile = () => get({ kind: 'player', id: rookie });
assert.ok(profile().interview?.length);
assert.equal(profile().name, 'Joel Lindgren');
const offer = profile().roleOffer!;
assert.ok(offer);
assert.equal(get({ kind: 'player', id: 'p2027-19' }).roleOffer, undefined);
const autumn = save();
const base = moodOf(state(), rookie);
const promise = () => call({ type: 'promiseRole', player: rookie, key: offer.key });
console.log(profile().name, profile().interview, offer.label);
advance('2027-12-10');
assert.equal(moodOf(state(), rookie), base);
assert.throws(promise);
const normal = state().records;
// Ask, don't pin him. The coach uses his actual fourth line's last five
// games. Only the next game belongs to the request, not the ten-game promise.
reload(autumn);
promise();
const coach = 'coach:NYI';
const coachAsk = get({ kind: 'talkThread', who: person }).coachOffer!;
assert.ok(coachAsk);
const request = () => call({ type: 'askCoach', player: rookie, key: coachAsk.key });
// A choice left open while the GM takes charge cannot cost trust.
const pending = save();
call({ type: 'setClub', club: 'NYI', patch: { lineControl: 'manual' } });
reload();
assert.equal(get({ kind: 'lines' }).control, 'manual');
assert.equal(get({ kind: 'talkThread', who: person }).coachOffer, undefined);
assert.throws(request);
assert.equal(state().talk!.memory[coach], undefined);
reload(pending);
request();
assert.throws(request);
reload();
const talk = () => get({ kind: 'talkThread', who: coach });
assert.ok(state().talk!.roles!.at(-1)!.coach?.accepted);
assert.equal(profile().deployment?.label, 'Line 4');
assert.ok(get({ kind: 'lines' }).groups[0]!.units.some(u => u.slots.some(s => s.playing === rookie)));
call({ type: 'sim', stop: 'nextUserGame', archiveSpecialTeams: true });
reload();
const trialRole = state().talk!.roles!.at(-1)!;
const game = state().results[trialRole.coach!.game]!;
assert.ok(!game.trimmed);
const boxLine = game.result.skaters.find(p => p.id === rookie)!;
assert.equal(trialRole.dressed, 1);
assert.equal(boxLine.giveaways, 2);
assert.equal(talk().lines.length, 3);
assert.match(talk().lines[2]!.text, /2 giveaways/);
assert.ok(talk().lines.every(m => m.ai === null && !JSON.stringify(socialPosts(state(), 100)).includes(m.text)));
console.log('Coach', talk().lines.map(m => m.text));
advance('2027-12-10');
reload();
assert.equal(state().talk!.roles!.at(-1)!.dressed, 1);
assert.equal(state().talk!.roles!.at(-1)!.outcome, 'broken');
assert.equal(moodOf(state(), rookie), base - 1);
assert.equal(talk().lines.length, 3);
assert.equal(state().talk!.memory[coach]!.filter(m => m.what === 'trial').length, 1);
assert.ok(get({ kind: 'talkThread', who: person }).lines.every(m => !m.text.includes('giveaways')));
// Same reserve, same season, wait one game. It is a new decision,
// not a fixed speech triggered by identifying a particular prospect.
reload(autumn);
call({ type: 'sim', stop: 'nextUserGame', archiveSpecialTeams: true });
const laterOffer = profile().roleOffer!;
call({ type: 'promiseRole', player: rookie, key: laterOffer.key });
assert.throws(request);
const laterAsk = get({ kind: 'talkThread', who: person }).coachOffer!;
call({ type: 'askCoach', player: rookie, key: laterAsk.key });
reload();
call({ type: 'sim', stop: 'nextUserGame', archiveSpecialTeams: true });
reload();
const laterGame = state().results[state().talk!.roles!.at(-1)!.coach!.game]!;
assert.ok(!laterGame.trimmed);
assert.equal(laterGame.result.skaters.find(p => p.id === rookie)?.assists, 1);
assert.match(talk().lines.at(-1)!.text, /set one up against the Seattle Kraken/);
assert.ok(state().talk!.memory[coach]!.some(m => m.what === 'trial' && m.weight > 0));
console.log('Waiting a game', talk().lines.at(-1)!.text);
for (const deliver of [false, true]) {
  reload(autumn);
  promise();
  assert.throws(promise);
  reload();
  if (deliver) call({ type: 'setClub', club: 'NYI', patch: { locks: { 'forwards:3:2': rookie } } });
  advance('2027-11-17');
  reload();
  const interim = profile().roleStatus;
  assert.ok(interim);
  assert.equal(get({ kind: 'lines' }).skaters.find(p => p.id === rookie)?.roleStatus, interim);
  advance('2027-12-10');
  reload();
  const done = state().talk!.roles!.at(-1)!;
  const thread = get({ kind: 'talkThread', who: person });
  console.log(interim, done.dressed, done.outcome, thread.name, thread.lines.map(m => m.text), 'Mood', base, moodOf(state(), rookie));
  assert.equal(thread.name, profile().name);
  assert.equal(thread.job, 'Player');
  assert.equal(done.outcome, deliver ? 'kept' : 'broken');
  const requestText = thread.lines.at(-1)!.text;
  if (deliver) {
    // Verify the player's reference independently against the ten boxes.
    for (const id of done.games) {
      const box = state().results[id]!;
      assert.ok(!box.trimmed);
      assert.ok(box.result.units?.some(u => u.seconds > 0 && u.ids.includes(rookie) && u.ids.includes('8478115')));
    }
    assert.match(requestText, /Pierre Engvall in all ten games/);
    const skip = save();
    const film = thread.filmOffer!;
    assert.equal(film.veteran, '8478115');
    const ask = () => call({ type: 'askFilm', player: rookie, key: film.key });
    ask();
    reload();
    assert.throws(ask);
    assert.equal(get({ kind: 'talkThread', who: person }).filmOffer, undefined);
    const veteran = get({ kind: 'talkThread', who: 'player:' + film.veteran });
    assert.equal(veteran.name, 'Pierre Engvall');
    const reply = veteran.lines.at(-1)!;
    assert.equal(reply.mine, false);
    assert.ok(veteran.lines.every(m => m.ai === null && !m.text.includes(requestText)));
    assert.ok(!JSON.stringify(socialPosts(state(), 100)).includes(reply.text));
    const answer = state().talk!.roles!.at(-1)!.partner!.asked!;
    assert.equal(typeof answer.yes, 'boolean');
    console.log('Shift review', veteran.name, answer, reply.text);
    const asked = save();
    reload(skip);
    assert.equal(state().talk!.roles!.at(-1)!.partner!.asked, undefined);
    assert.equal(get({ kind: 'talkThread', who: person }).filmOffer?.key, film.key);
    advance('2028-01-08');
    reload();
    const skipped = state();
    assert.equal(profile().film, undefined);
    reload(asked);
    const trial = profile().film!;
    assert.equal(trial.veteran, film.veteran);
    assert.equal(trial.run.games, 10);
    assert.equal(trial.since, undefined);
    advance('2028-01-08');
    reload();
    const later = profile().film!;
    assert.deepEqual(later.run, trial.run);
    assert.ok(later.since && later.since.games > 0);
    assert.deepEqual(state().stats, skipped.stats);
    assert.deepEqual(state().records, skipped.records);
    console.log('Shared ice', later);
    assert.equal(later.review, undefined); // An invitation alone never becomes a meeting.
    const choices = veteran.filmOptions!;
    assert.equal(choices.length, 2);
    const review = (player: string, key: string) => call({ type: 'reviewFilm', player, key });
    assert.throws(() => review(film.veteran, choices[0]!.key));
    for (const option of choices.slice().reverse()) {
      reload(asked);
      assert.equal(option.destination, rookie);
      const feed = socialPosts(state(), 100);
      review(film.veteran, option.key);
      assert.deepEqual(socialPosts(state(), 100), feed);
      reload();
      assert.throws(() => review(film.veteran, option.key));
      const meeting = profile().film!.review!;
      assert.ok(done.games.includes(meeting.game));
      assert.equal(meeting.after, undefined);
      const view = (who: string) => get({ kind: 'talkThread', who: 'player:' + who });
      assert.ok(view(rookie).lines.every(l => l.ai === null));
      assert.equal(view(rookie).filmOptions, undefined);
      console.log('Reviewed', option.label, view(rookie).lines.at(-1)!.text);
      advance('2028-01-08');
      reload();
      const compared = profile().film!.review!;
      assert.deepEqual(compared.after, later.since);
      assert.ok(compared.ready);
      const question = view(rookie).filmOptions![0]!;
      assert.equal(question.destination, film.veteran);
      review(rookie, question.key);
      reload();
      assert.throws(() => review(rookie, question.key));
      assert.ok(profile().film!.review!.checked);
      assert.ok(!profile().film!.review!.ready);
      assert.equal(view(rookie).filmOptions, undefined);
      for (const who of [rookie, film.veteran]) {
        const message = view(who).lines.at(-1)!;
        console.log(who, message.text);
        assert.ok(!message.mine && !message.ai && !JSON.stringify(socialPosts(state(), 100)).includes(message.text));
      }
      assert.deepEqual(state().stats, skipped.stats);
      assert.deepEqual(state().records, skipped.records);
    }
  } else assert.doesNotMatch(requestText, /Engvall/);
  assert.equal(moodOf(state(), rookie), base + (deliver ? 1 : -1));
  if (!deliver) assert.deepEqual(state().records, normal);
  assert.ok(thread.lines.every(m => m.ai === null && !JSON.stringify(socialPosts(state(), 100)).includes(m.text)));
  assert.equal(profile().roleOffer, undefined);

  // Follow him to the first year in which he can negotiate an extension.
  for (let summer = 0; summer < 2; summer++) {
    call({ type: 'sim', stop: 'end', archiveSpecialTeams: true });
    call({ type: 'lotteryReveal', all: true });
    call({ type: 'startDraft' });
    call({ type: 'draftAuto', on: true });
    call({ type: 'draftSim', until: 'end' });
    call({ type: 'autoContracts', on: true });
    call({ type: 'marketSim' });
    call({ type: 'nextSeason' });
    reload();
  }
  // His contract is in its last year. Talks open after this year's draft.
  assert.equal(profile().club, 'NYI');
  call({ type: 'autoContracts', on: false });
  call({ type: 'sim', stop: 'end', archiveSpecialTeams: true });
  call({ type: 'lotteryReveal', all: true });
  call({ type: 'startDraft' });
  call({ type: 'draftAuto', on: true });
  call({ type: 'draftSim', until: 'end' });
  reload();
  const row = get({ kind: 'contracts' }).expiring.find(p => p.id === rookie);
  console.log(state().season, done.outcome, row?.name, row?.mood);
  assert.ok(row);
  assert.equal(!!state().talk!.roles!.find(r => r.id === rookie && r.season === '2027-28')?.partner?.asked, deliver);
  const reviewed = state().talk!.roles!.find(r => r.id === rookie && r.season === '2027-28')?.partner?.review;
  assert.equal(Boolean(reviewed?.checked), deliver);
  assert.equal(row.mood, deliver ? 'Warm' : 'Cool');
  assert.equal(moodOf(state(), rookie), base + (deliver ? 1 : -1));
}
