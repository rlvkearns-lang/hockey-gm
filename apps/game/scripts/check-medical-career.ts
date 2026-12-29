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
import type { Request, FromWorker, Views, ViewRequest } from '../src/protocol';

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
  call({ type: 'sim', stop: 'nextUserGame', archiveSpecialTeams: true });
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
call({ type: 'nextSeason' });
reload();
assert.ok(state().health);
assert.equal(state().season, '2027-28');
console.log('Carryovers', state().health!.cases.length);
advance('2027-11-10');
reload();
assert.ok(state().health!.cases.some(c => c.season === state().season));
console.log('After rollover', state().season, state().records.NYI?.gp, 'games', roster().length, 'players');
