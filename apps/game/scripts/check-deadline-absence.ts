// node --import tsx apps/game/scripts/check-deadline-absence.ts
// Disposable deadline replay. The transfer must be legal. No claim that
// Pittsburgh would volunteer this trade or about the real players' health.
import assert from 'node:assert/strict';
import { loadFromJson, makeTrade, newLeague, saveToJson, simUntil, type LeagueState } from '@hockey/league';
import { simulateQuick } from '@hockey/sim';
import { careersFile } from '../src/careers-file';
import { leagueFile } from '../src/league-file';
import { picksFile } from '../src/picks-file';
import { prospectsFile } from '../src/prospects-file';
import { clubInjuries } from '../src/views';

const meeting = '2026021080';
const st = newLeague(leagueFile, 'NYI', 7, {
  growth: true, careers: careersFile, prospects: prospectsFile, picks: picksFile,
  market: true, trades: true, talk: true, injuries: true,
});
const until = (s: LeagueState, date: string) => simUntil(s, simulateQuick, { date });
const before = until(st, '2027-03-05');
const asset = (team: string, name: string) => ({
  kind: 'player' as const,
  id: before.clubs.find(c => c.id === team)!.players.find(p => p.name === name)!.id,
});
const defender = asset('NYI', 'Alexander Romanov');
const forward = asset('PIT', 'Justin Brazeau');
const traded = makeTrade(before, { from: 'NYI', to: 'PIT', gives: [defender], gets: [forward] });
const move = traded.trade!.done.at(-1)!;
assert.equal(move.date, '2027-03-05');
const finish = (s: LeagueState) => until(s, '2027-03-08');
const stayed = finish(before), moved = finish(traded);
const incident = (s: Pick<LeagueState, 'health'>) => s.health!.cases.find(c => c.id === defender.id && c.missed.includes(meeting))!;
const log = (s: LeagueState) => clubInjuries(s).find(c => c.id === defender.id && c.game === incident(s).game)!;

const control = loadFromJson(saveToJson(stayed));
assert.equal(log(control).missed, 48);
assert.equal(incident(control).missedElsewhere, undefined);
assert.deepEqual(incident(control).missed, incident(stayed).missed);

const json = saveToJson(moved);
const current = loadFromJson(json);
const actual = incident(moved);
assert.equal(actual.missed.length, 49);
assert.deepEqual(actual.missed.slice(-2), ['2026021071', meeting]); // PIT at BOS, then PIT at NYI
assert.deepEqual(incident(current), actual);
assert.deepEqual(actual.missedElsewhere, ['2026021071', meeting]);
assert.equal(log(current).missed, 47);
assert.equal(log(current).departed, true);

type Archive = Pick<LeagueState, 'health' | 'trade'>;
function legacy(change?: (archive: Archive, record: typeof move) => void) {
  const archive = JSON.parse(json) as Archive;
  delete incident(archive).missedElsewhere;
  change?.(archive, archive.trade!.done.find(d => d.id === move.id)!);
  const restored = loadFromJson(JSON.stringify(archive));
  assert.deepEqual(incident(restored).missed, actual.missed);
  return restored;
}

// Only a shared fixture needs a marker. March 6 isn't on NYI's schedule.
const recovered = legacy();
assert.deepEqual(incident(recovered).missedElsewhere, [meeting]);
assert.deepEqual(log(recovered), log(current));
const again = loadFromJson(saveToJson(recovered));
assert.deepEqual(incident(again), incident(recovered));
assert.deepEqual(log(again), log(current));

// Remove the evidence or make it ambiguous. The roster is unchanged and
// must not be used to assign historical absences to a different team.
const day = moved.schedule.find(g => g.id === meeting)!.day;
const absent = legacy(archive => { archive.trade!.done = []; });
const sameDay = legacy((_, d) => { d.day = d.stamp = day; d.date = '2027-03-07'; });
const conflicting = legacy((_, d) => { d.stamp = day; });
for (const unknown of [absent, sameDay, conflicting]) {
  assert.equal(incident(unknown).missedElsewhere, undefined);
}
console.log('NYI absences', log(control).missed, 'stayed,', log(current).missed, 'traded,', log(recovered).missed,
  'legacy. Total after trade', actual.missed.length, 'including both PIT games. Ambiguous records untouched.');
