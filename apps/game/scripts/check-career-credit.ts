// node --import tsx apps/game/scripts/check-career-credit.ts
// A controlled legal trade, not a prediction of either GM's willingness.
// No live save. Follow the original public credit even after a later move.
import assert from 'node:assert/strict';
import {
  loadFromJson, makeTrade, newLeague, openSummer, saveToJson, simDay, simUntil, type LeagueState,
} from '@hockey/league';
import { simulateQuick } from '@hockey/sim';
import { careersFile } from '../src/careers-file';
import { leagueFile } from '../src/league-file';
import { picksFile } from '../src/picks-file';
import { prospectsFile } from '../src/prospects-file';
import { socialPosts } from '../src/social';

const reload = (s: LeagueState) => loadFromJson(saveToJson(s));
let league = newLeague(leagueFile, 'NYI', 7, {
  growth: true, careers: careersFile, prospects: prospectsFile, market: true, trades: true,
  picks: picksFile, injuries: true,
});
const id = '8477950';
const post = (s: LeagueState, includeArchive = true) => socialPosts(s, 500, includeArchive ? careersFile : undefined)
  .filter(p => p.id.startsWith('milestone:2026020308:' + id + ':'));
for (let i = 0; i < 18; i++) league = simUntil(league, simulateQuick, 'nextUserGame');
const before = reload(league);
assert.equal(before.careerBase![id]![0], 482);
assert.equal(before.stats.regular.skaters[id]!.gp, 18);
const original = post(before);
assert.equal(original.length, 1);
assert.match(original[0]!.text, /500 career games/);
const other = before.clubs.find(c => c.id === 'CGY')!.players.find(p => p.name === 'Simon Nemec')!;
const moved = reload(makeTrade(before, {
  from: 'NYI', to: 'CGY', gives: [{ kind: 'player', id }], gets: [{ kind: 'player', id: other.id }],
}));
assert.ok(moved.clubs.find(c => c.id === 'CGY')!.players.some(p => p.id === id));
assert.deepEqual(post(moved), original);
assert.deepEqual(post(moved, false), []);

for (const start of [before, moved]) {
  let state = start;
  const shared = new Set<string>();
  while (state.phase === 'regular') {
    const prior = state;
    state = simDay(state, simulateQuick);
    for (const game of prior.schedule) {
      if (game.day !== prior.day || prior.results[game.id]) continue;
      const box = state.results[game.id];
      assert.ok(box && !box.trimmed);
      for (const side of ['home', 'away'] as const) {
        const pair: typeof box.result.goalies = box.result.goalies.filter(g => g.side === side);
        if (pair.length < 2 || box.result.team[side === 'home' ? 'away' : 'home'].goals) continue;
        shared.add(game.id);
        for (const g of pair) {
          assert.equal(g.shutout, false);
          assert.equal(state.stats.regular.goalies[g.id]!.so, prior.stats.regular.goalies[g.id]?.so ?? 0);
          assert.ok(!state.news.some(n => n.game === game.id && n.player === g.id &&
            (n.kind === 'shutout' || n.careerMark?.stat === 'shutouts')));
        }
      }
    }
  }
  assert.ok(shared.size > 0);
  const summer = reload(openSummer(simUntil(state, simulateQuick, 'end')));
  const rows = summer.careers![id]!.r.filter(r => r[0] === 2026);
  assert.equal(rows.length, 1);
  const row = rows[0]!;
  assert.equal(row[1].split(',').includes('CGY'), start === moved);
  assert.deepEqual(summer.careerBase![id], [0, 1, 2].map(i => before.careerBase![id]![i]! + Number(row[i + 2])));
  console.log(row[1], row[2], 'GP, career', summer.careerBase![id]![0], 'shared shutouts checked after decision', shared.size);
}
