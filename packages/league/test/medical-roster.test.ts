import { expect, it } from 'vitest';
import { setClub } from '../src/club';
import { coachPlan } from '../src/coach';
import { coachOffer, coachRoster } from '../src/coach-request';
import { newLeague, simUntil } from '../src/season';
import { availableTeam, prepareReserves, recallsFor } from '../src/medical-roster';
import { roleMood, roleOffer, settleRoles } from '../src/role-promise';
import { emptyTalk, talkFromSaved } from '../src/talk';
import type { ClubState, LeaguePlayer, LeagueState } from '../src/types';
import { groupOf, minimumHit } from '../src/value';
import { fakeSim, leagueFile } from './helpers';

const start = () => newLeague(leagueFile(), 'VAN', 7, { injuries: true });
const sheet = (team: ClubState) => coachPlan(team, { gameSeed: 0, backToBack: false });
function out(s: LeagueState, c: ClubState, p: LeaguePlayer, cleared = 9) {
  const h = s.health!;
  h.latest[p.id] = h.cases.length;
  h.cases.push({ id: p.id, name: p.name, team: c.id, season: s.season, game: 'earlier',
    day: 0, period: 1, elapsed: 1, kind: 'block', other: 'shooter', region: 'Lower body',
    diagnosis: 'Bruised foot', cleared, missed: [] });
}

it.each(['VAN', 'ANA'])('covers the actual holes on %s and sends the same men down when cleared', id => {
  const s = start();
  const c = s.clubs.find(q => q.id === id)!;
  const before = JSON.stringify(c);
  // All goalies unavailable, one short on defence, one forward short.
  for (const g of ['G', 'D', 'F']) {
    const men = c.players.filter(p => groupOf(p.position) === g);
    for (const p of men.slice(g === 'G' ? 0 : g === 'D' ? 5 : 11)) out(s, c, p);
  }
  const oldPool = s.health!.reserves[c.id] ?? [];
  const size = oldPool.length;
  prepareReserves(s, c);
  const extras = recallsFor(s, c);
  expect(oldPool).toHaveLength(size);
  expect(extras.map(p => groupOf(p.position)).sort()).toEqual(['D', 'F', 'G', 'G']);
  for (const p of extras) {
    expect(p.contract?.capHit).toBe(minimumHit(s.capLimits.upper));
    expect(p.contract?.through).toBe(s.season);
    expect(c.players.some(q => p.id === q.id || p.name === q.name || p.number === q.number)).toBe(false);
  }
  const playing = sheet(coachRoster(s, c)).team;
  expect(playing.players.filter(p => !playing.scratches?.includes(p.id))).toHaveLength(20);
  expect(extras.some(p => p.id === playing.lines.goalie)).toBe(true);
  expect(JSON.stringify(c)).toBe(before);
  const g = extras.find(p => p.position === 'G')!;
  out(s, c, g, 4);
  prepareReserves(s, c);
  expect(recallsFor(s, c)).not.toContain(g);
  expect(recallsFor({ ...s, day: 4 }, c)).toEqual(extras);
  expect(availableTeam({ ...s, day: 9 }, c)).toBe(c);
});

it('uses healthy spares first, keeps manual orders and rejects moving an injured man', () => {
  const s = start();
  const c = s.clubs.find(q => q.id === s.userClub)!;
  const lines = sheet(c).team.lines;
  const id = lines.forwards[0]![0];
  const locks = { 'forwards:0:0': id };
  const units = { powerPlay: [[id, '', '', '', '']], penaltyKill: [], overtime: [] };
  const owner = setClub(s, c.id, { lines, locks, units, goalie: lines.goalie, lineControl: 'manual' });
  const team = owner.clubs.find(q => q.id === c.id)!;
  for (const p of c.players.filter(q => q.id === id || q.id === lines.goalie)) out(owner, c, p);
  prepareReserves(owner, team);
  const ready = coachRoster(owner, team);
  expect(ready.players.filter(p => groupOf(p.position) === 'F').some(p => p.id.startsWith('emergency-'))).toBe(false);
  expect(ready.locks).toEqual({});
  expect(ready.units!.powerPlay.flat()).not.toContain(id);
  expect(ready.goalie).toBeNull();
  expect(sheet(ready).notes).toEqual([]);
  expect(sheet(ready).team.lines.forwards.flat()).not.toContain(id);
  expect(() => setClub(owner, c.id, { lines, locks, units, goalie: lines.goalie })).not.toThrow();
  expect(() => setClub(owner, c.id, { locks: { 'forwards:1:0': id } })).toThrow(/injured/);
  expect(() => setClub(owner, c.id, { units: { ...units, powerPlay: [['', id, '', '', '']] } })).toThrow(/injured/);
  expect(coachRoster({ ...owner, day: 9 }, team)).toBe(team);
});

it('counts the next available game, and excuses a promise if the season runs out', () => {
  const s = start();
  const c = s.clubs.find(q => q.id === s.userClub)!;
  const kid = { ...c.players.find(p => p.position === 'C')!, id: 'p2026-17', name: 'Test Centre', nhlId: 0, real: null, age: 21 };
  c.players = [kid, ...c.players];
  const slots = s.schedule.filter(g => c.id === g.home || c.id === g.away).sort((a, b) => a.day - b.day);
  const games = slots.slice(0, 10).map(g => g.id);
  const { id, name } = kid;
  s.talk = { ...emptyTalk(), roles: [{ id, name, team: c.id, date: s.start, season: s.season,
    games, played: 0, dressed: 0, coach: { game: games[0]!, out: 'other', accepted: true } }] };
  out(s, c, kid, slots[0]!.day + 1);
  expect(coachOffer(s, id)).toBeUndefined();
  expect(roleOffer({ ...s, talk: emptyTalk() }, id)).toBeUndefined();
  const next = simUntil(s, fakeSim(), 'nextUserGame');
  const r = talkFromSaved(next.talk).roles![0]!;
  expect(r.played).toBe(0);
  expect(r.coach).toBeUndefined();
  expect(r.games).toEqual(slots.slice(1, 11).map(g => g.id));
  const end = settleRoles({ ...next, schedule: slots.slice(0, 10), talk: s.talk });
  expect(talkFromSaved(end.talk).roles![0]!.outcome).toBe('excused');
  expect(roleMood(end, id)).toBe(0);
  expect(end.talk!.messages).toHaveLength(0);
});

it('does not give the GM cap-exempt players for choosing to sit healthy men', () => {
  const s = start();
  const c = s.clubs.find(q => q.id === s.userClub)!;
  const forwards = c.players.filter(p => groupOf(p.position) === 'F');
  const manual = setClub(s, c.id, { scratches: forwards.slice(8).map(p => p.id) });
  const team = manual.clubs.find(q => q.id === c.id)!;
  prepareReserves(manual, team);
  expect(recallsFor(manual, team)).toEqual([]);
  for (const p of forwards.slice(11)) out(manual, team, p);
  prepareReserves(manual, team);
  expect(recallsFor(manual, team)).toHaveLength(1);
});
