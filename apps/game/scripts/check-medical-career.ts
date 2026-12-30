// node --import tsx apps/game/scripts/check-medical-career.ts
// Follow a simulated injury across a calendar and a summer with no fabricated box scores.
import assert from 'node:assert/strict';
import { simulateQuick, type GameSimulator } from '@hockey/sim';
import { createHandler } from '../src/worker';
import { leagueFile } from '../src/league-file';
import { prospectsFile } from '../src/prospects-file';
import { recordsFile } from '../src/records-file';
import { careersFile } from '../src/careers-file';
import { picksFile } from '../src/picks-file';
import { compsFile } from '../src/comps-file';
import { socialPosts } from '../src/social';
import type { Request, FromWorker, Views, ViewRequest, SimReply } from '../src/protocol';

const fresh = (sim?: GameSimulator) => createHandler(sim, leagueFile, careersFile, recordsFile, prospectsFile, compsFile, picksFile);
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
call({ type: 'new', seed: 7, club: 'NYI', injuries: true });
const mine = () => state().clubs.find(c => c.id === 'NYI')!;
let pregame = '';
for (let n = 0; n < 30; n++) {
  pregame = save();
  const step = call<SimReply>({ type: 'sim', stop: 'nextUserGame', archiveSpecialTeams: true });
  const injuries = state().health!.cases.filter(c => c.team === 'NYI' && c.game === step.game);
  assert.deepEqual(step.alerts?.injuries ?? [], injuries.map(({ id, name, game }) => ({ id, name, game, out: true })));
  if (state().health!.cases.some(c => c.team === 'NYI' && c.cleared - state().day > 6)) break;
}
const c = state().health!.cases.find(c => c.team === 'NYI' && c.cleared - state().day > 6)!;
assert.ok(c);
const id = c.id;
const roster = () => get({ kind: 'roster' }).rows;
const player = () => get({ kind: 'player', id });
const game = () => get({ kind: 'box', id: c.game }).injuries!.find(e => e.id === id)!;
const hit = game();
console.log(state().season, state().schedule.find(s => s.id === c.game)?.date, hit, 'days', c.cleared - c.day);
const cap = mine().players.find(p => p.id === id)!.contract;
assert.equal(hit.region, c.region);
// Same medical stream, same bench, same night. Replay without this one exit
// to distinguish a skater actually leaving from a label on the final box.
assert.ok(c.exit && hit.exit);
assert.ok(!JSON.stringify(hit).includes(c.diagnosis));
const ice = () => {
  const box = state().results[c.game]!;
  assert.ok(!box.trimmed);
  return box.result.skaters.find(p => p.id === id)!.toi;
};
const actual = save(), time = ice();
h = fresh(setup => simulateQuick({ ...setup, onContact(play) {
  setup.onContact?.(play);
  if (play.id === id) setup.withdrawals?.pending.delete(id);
} }));
call({ type: 'load', json: pregame });
call({ type: 'sim', stop: 'nextUserGame', archiveSpecialTeams: true });
const control = game();
assert.ok(control);
assert.equal(control.exit, undefined);
assert.deepEqual({ ...control, exit: hit.exit }, hit);
assert.ok(ice() > time);
console.log('Ice time in seconds', { withExit: time, withoutExit: ice() });
reload(actual);
assert.equal(ice(), time);
assert.deepEqual(game(), hit);
assert.equal(player().status, 'injured');
reload();
call({ type: 'sim', stop: 'nextUserGame', archiveSpecialTeams: true });
reload();
assert.equal(player().status, 'injured');
assert.ok(player().medical?.includes(c.diagnosis));
assert.equal(roster().find(p => p.id === id)?.medical, player().medical);
assert.equal(get({ kind: 'lines' }).injured!.find(p => p.id === id)?.medical, player().medical);
assert.deepEqual(mine().players.find(p => p.id === id)!.contract, cap);
assert.ok(!JSON.stringify(socialPosts(state(), 100)).includes(c.diagnosis));
assert.deepEqual(game(), hit);
console.log('Medical', player().medical, 'cover', roster().filter(p => p.recall).map(p => p.name));
while (state().day < c.cleared && state().phase === 'regular') call({ type: 'sim', stop: 'week', archiveSpecialTeams: true });
reload();
assert.equal(player().medical, undefined);
const injury = state().health!.cases.find(a => a.id === id && a.game === c.game)!;
for (const missed of injury.missed) {
  const box = state().results[missed]!;
  assert.ok(!box.trimmed);
  assert.ok(![...box.result.skaters, ...box.result.goalies].some(p => p.id === id));
}
console.log('Missed', injury.missed.length, 'cleared', player().status);
call({ type: 'sim', stop: 'end', archiveSpecialTeams: true });
reload();
call({ type: 'lotteryReveal', all: true });
call({ type: 'startDraft' });
call({ type: 'draftAuto', on: true });
call({ type: 'draftSim', until: 'end' });
call({ type: 'autoContracts', on: true });
call({ type: 'marketSim' });
reload();
const pool = Object.values(state().health!.reserves).flat();
const played = pool.filter(p => {
  const key = p.position === 'G' ? 'goalies' : 'skaters';
  return Object.values(state().stats).some(book => (book[key][p.id]?.gp ?? 0) > 0);
});
const reserve = played.find(p => p.position === 'G')!;
assert.ok(reserve);
const career = get({ kind: 'player', id: reserve.id }).career;
assert.ok(career.regular.length || career.playoffs.length);
call({ type: 'nextSeason' });
reload();
assert.ok(state().health);
assert.equal(state().season, '2027-28');
for (const p of played) {
  const a = state().alumni?.[p.id];
  assert.ok(a?.left === 'reserve' && a.name === p.name && a.position === p.position);
}
for (const p of pool) if (!played.includes(p)) assert.equal(state().alumni?.[p.id], undefined);
const returned = get({ kind: 'player', id: reserve.id });
assert.equal(returned.assignment, 'Minors');
assert.equal(returned.name, reserve.name);
assert.ok(!returned.retired && !returned.contract && !returned.freeAgent);
assert.deepEqual(returned.career, career);
console.log('Returned recalls', played.length, 'of', pool.length, reserve.name, career.regular);
console.log('Carryovers', state().health!.cases.length);
advance('2027-11-10');
reload();
assert.ok(state().health!.cases.some(c => c.season === state().season));
console.log('After rollover', state().season, state().records.NYI?.gp, 'games', roster().length, 'players');

// Toronto's opener. Replay the identical save without this particular
// substitution, keeping the medical finding and every other change live.
h = fresh();
call({ type: 'new', seed: 9, club: 'TOR', injuries: true });
const toronto = save();
const opener = () => call({ type: 'sim', stop: 'nextUserGame', archiveSpecialTeams: true });
opener();
const pulled = state().health!.cases.find(x => x.team === 'TOR' && x.kind === 'save' && x.exit?.replacement);
assert.ok(pulled?.exit?.replacement);
const backup = pulled.exit.replacement;
const torBox = () => {
  const record = state().results[pulled.game]!;
  assert.ok(!record.trimmed);
  return record.result.goalies;
};
const goalieEvent = () => get({ kind: 'box', id: pulled.game }).injuries!.find(x => x.id === pulled.id)!;
const event = goalieEvent();
const lines = torBox();
const starter = lines.find(x => x.id === pulled.id)!;
const relief = lines.find(x => x.id === backup)!;
assert.ok(relief.relief && relief.toi > 0);
assert.equal(state().stats.regular.goalies[backup]?.gs, 0);
assert.equal(state().stats.regular.goalies[backup]?.gp, 1);
assert.equal(state().stats.regular.goalies[pulled.id]?.gs, 1);
assert.equal(event.region, pulled.region);
assert.ok(event.exit && !JSON.stringify(event).includes(pulled.diagnosis));
const withBackup = save();
h = fresh(setup => simulateQuick({ ...setup, onContact(play) {
  setup.onContact?.(play);
  if (play.id === pulled.id) setup.relief?.pending.delete(pulled.id);
} }));
call({ type: 'load', json: toronto });
opener();
const stayed = torBox().find(x => x.id === pulled.id)!;
assert.ok(stayed.toi > starter.toi);
assert.equal(torBox().some(x => x.id === backup), false);
assert.equal(goalieEvent().exit, undefined);
assert.deepEqual({ ...goalieEvent(), exit: event.exit }, event);
reload(withBackup);
assert.deepEqual(torBox(), lines);
assert.deepEqual(goalieEvent(), event);
console.log('Toronto', event, { starter, relief, stayed });
advance('2026-11-15');
reload();
assert.deepEqual(torBox(), lines);
const absence = state().health!.cases.find(x => x.game === pulled.game && x.id === pulled.id)!;
assert.ok(!absence.missed.includes(pulled.game));
for (const missed of absence.missed) {
  const record = state().results[missed]!;
  assert.ok(!record.trimmed && !record.result.goalies.some(g => g.id === pulled.id));
}
console.log('Toronto after reload', state().records.TOR?.gp, 'games, missed', absence.missed.length);
