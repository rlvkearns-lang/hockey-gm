/** Controlled comparison. Five fictional rookies on one team, the same ten
 * games and one private promise per player. Run with node --import tsx. */
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import {
  interviewTurn, interviewView, isRealProspect, loadFromJson, moodOf, newLeague, saveToJson, simUntil, standingWith, type LeagueState,
} from '@hockey/league';
import { arrive } from '@hockey/league/src/rookies';
import { promiseRole, roleMood, roleOffer, type RolePromise } from '@hockey/league/src/role-promise';
import { simulateQuick } from '@hockey/sim';
import { leagueFile } from '../src/league-file';
import { prospectsFile } from '../src/prospects-file';

export function promiseExamples(): { st: LeagueState; role: RolePromise }[] {
  const team = 'NYI', seed = 7;
  let old = newLeague(leagueFile, team, seed, { growth: true, talk: true, prospects: prospectsFile });
  const prospects = [6, 7, 12, 39, 48].map(i => old.prospects!.find(q => q.id === 'p2027-' + i)!);
  for (const p of prospects) {
    assert.ok(/^p2027-\d+$/.test(p.id) && p.club === null);
    old = interviewTurn(old, p.id, interviewView(old, p).choices[0]!.key);
  }
  const next = newLeague({ ...leagueFile, season: '2027-28', schedule: null }, team, seed);
  const here = next.clubs.find(c => c.id === team)!;
  // Force only the arrivals and lineup choices. The sim decides every result.
  const forwards = here.players.filter(q => q.position !== 'G' && !q.position.endsWith('D')).slice(0, 12);
  const players = [...forwards, ...here.players.filter(q => q.position === 'G' || q.position.endsWith('D'))];
  for (const [i, p] of prospects.entries()) {
    players.push(arrive({ ...p, picked: [i + 1, 5 + i * 32], club: team }, { ...here, players }, next.season, seed));
  }
  const kids = prospects.map(p => p.id);
  let st: LeagueState = { ...next, talk: old.talk, clubs: next.clubs.map(c => c === here
    ? { ...c, players, scratches: kids, lineControl: 'manual' } : c) };
  for (const id of kids) st = promiseRole(st, id, roleOffer(st, id)!.key);
  for (let i = 0; i < 10; i++) {
    const scratches = i < 3 ? forwards.slice(-5).map(p => p.id) : kids;
    st = simUntil({ ...st, clubs: st.clubs.map(c => c.id === team ? { ...c, scratches } : c) }, simulateQuick, 'nextUserGame');
  }
  st = loadFromJson(saveToJson(st));
  return kids.map(id => {
    const role = st.talk!.roles!.find(r => r.id === id)!;
    assert.equal(role.outcome, 'broken');
    assert.equal(role.dressed, 3);
    assert.deepEqual(role.games.map(g => {
      const box = st.results[g]!;
      return !box.trimmed && box.result.skaters.some(s => s.id === id);
    }), [true, true, true, false, false, false, false, false, false, false]);
    return { st, role };
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const { st, role } of promiseExamples()) {
    const who = 'player:' + role.id;
    const plain = { ...st, talk: { ...st.talk!, roles: [] } };
    console.log(role.name, role.id, role.dressed, 'of', role.played, 'standing', standingWith(st, who).toFixed(2),
      'opening mood without promise', moodOf(plain, role.id), 'with', moodOf(st, role.id),
      'season-by-season change', ['2027-28', '2028-29', '2029-30', '2030-31', '2031-32'].map(season =>
        roleMood({ ...st, season }, role.id)));
    console.log(st.talk!.messages.filter(m => m.who === who).at(-1)?.voice);
  }
}
