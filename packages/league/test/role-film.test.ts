import { expect, it } from 'vitest';
import { coachSetup } from '../src/coach';
import { askFilm, filmOffer, filmReport } from '../src/role-film';
import { rolePartner } from '../src/role-partner';
import type { RolePromise } from '../src/role-promise';
import { loadFromJson, saveToJson } from '../src/save';
import { newLeague, simUntil } from '../src/season';
import { emptyTalk, todayOf } from '../src/talk';
import type { LeagueState } from '../src/types';
import { fakeSim, leagueFile } from './helpers';

const id = 'p2025-1', veteran = 'p2018-2';
const reload = (st: LeagueState) => loadFromJson(saveToJson(st));
const role = (st: LeagueState) => st.talk!.roles![0]!;

// Dress two fictional skaters, settle the promise normally and let the
// rookie decide whether to mention his partner in his own conversation.
function run(seed = 1) {
  let st = newLeague(leagueFile(), 'VAN', seed);
  const team = st.clubs.find(c => c.id === st.userClub)!;
  const [first, second, wing] = coachSetup(team, { backToBack: false, gameSeed: seed }).lines.forwards.flat();
  team.players = team.players.map(p => p.id === first || p.id === second
    ? { ...p, id: p.id === first ? id : veteran, name: p.id === first ? 'Rookie' : 'Veteran', real: null, nhlId: 0 } : p);
  const games = st.schedule.filter(g => g.home === team.id || g.away === team.id).slice(0, 10).map(g => g.id);
  const promise: RolePromise = { id, name: 'Rookie', team: team.id, date: st.start, season: st.season, games, dressed: 0, played: 0 };
  st.talk = { ...emptyTalk(), roles: [promise] };
  st.careerBase = { [veteran]: [250, 0, 0] };
  const sim = fakeSim();
  for (const game of games) {
    st = simUntil(st, setup => {
      const box = sim(setup);
      if (setup.trackUnits) box.units = [{ ids: [id, veteran, wing!].sort(), seconds: 300, attemptsFor: 1,
        attemptsAgainst: 1, goalsFor: 0, goalsAgainst: 0 }];
      return box;
    }, 'nextUserGame', undefined, { archiveSpecialTeams: true });
    expect(st.results[game]).toBeDefined();
  }
  return st;
}

it.each([[1, true], [3, false]] as const)('records one private decision across reload, seed %i', (seed, yes) => {
  const before = reload(run(seed));
  expect(filmReport(before, id)).toBeUndefined();
  expect(role(before).partner).toMatchObject({ id: veteran, games: 10, seconds: 3000 });
  const offer = filmOffer(before, id)!;
  expect(offer.veteran).toBe(veteran);
  const next = askFilm(before, id, offer.key);
  expect(role(before).partner!.asked).toBeUndefined();
  expect(role(next).partner!.asked).toEqual({ date: todayOf(before), yes });
  const messages = next.talk!.messages.slice(before.talk!.messages.length);
  expect(messages.map(m => m.from)).toEqual(['me', 'them']);
  for (const msg of messages) {
    expect(msg).toMatchObject({ kind: 'role', who: 'player:' + veteran, prospect: { id: veteran, name: 'Veteran' } });
    expect(msg.text).not.toMatch(/asked me|he asked|he said|he told|promised/i);
  }
  expect(messages[0]!.text).toContain('Rookie');
  expect(messages[0]!.text).toContain('10 games');
  expect(next.talk!.memory).toBe(before.talk!.memory);
  expect({ ...next, talk: before.talk }).toEqual(before);
  const after = reload(next);
  expect(role(after).partner).toEqual(role(next).partner);
  expect(Boolean(filmReport(after, id))).toBe(yes);
  expect(filmOffer(after, id)).toBeUndefined();
  expect(askFilm(after, id, offer.key)).toBe(after);
});

it('requires the same day, both current skaters and unchanged evidence', () => {
  const st = run();
  const { key } = filmOffer(st, id)!;
  const tomorrow = { ...st, day: st.day + 1 };
  expect(askFilm(tomorrow, id, key)).toBe(tomorrow);
  expect(filmOffer({ ...st, phase: 'playoffs' }, id)).toBeUndefined();
  for (const player of [id, veteran]) {
    const clubs = st.clubs.map(c => ({ ...c, players: c.players.filter(p => p.id !== player) }));
    expect(filmOffer({ ...st, clubs }, id)).toBeUndefined();
    const injured: LeagueState = { ...st, health: { cases: [{ id: player, name: player, team: st.userClub, season: st.season,
      game: role(st).games[9]!, day: st.day, period: 3, elapsed: 800, other: 'opponent', kind: 'hit', region: 'Upper body',
      diagnosis: 'Bruise', cleared: st.day + 1, missed: [] }], latest: { [player]: 0 }, reserves: {} } };
    expect(askFilm(injured, id, key)).toBe(injured);
    const traded: LeagueState = { ...st, trade: { picks: [], offers: [], block: [], done: [], refused: { day: -1, keys: [] },
      got: { [player]: { from: 'SEA', day: st.day, season: st.season } }, next: 1 } };
    expect(askFilm(traded, id, key)).toBe(traded);
  }
  role(st).partner!.seconds++;
  expect(askFilm(st, id, key)).toBe(st);
});

it('keeps earlier saves quiet and rejects damaged partner records', () => {
  const st = run();
  const r = role(st), partner = r.partner!;
  delete r.partner;
  expect(filmOffer(reload(st), id)).toBeUndefined();
  r.partner = { ...partner, id };
  expect(() => reload(st)).toThrow(/role partner/);
  r.partner = { ...partner, asked: { date: '2027-02-30', yes: true } };
  expect(() => reload(st)).toThrow(/role partner/);
});

it('compares only observed five-on-five attempts after consent, counting a changed wing once per game', () => {
  const st = run();
  const asked = askFilm(st, id, filmOffer(st, id)!.key);
  const initial = { veteran, name: 'Veteran', requested: todayOf(asked), run: { games: 10, seconds: 3000, for: 10, against: 10 } };
  expect(filmReport(asked, id)).toEqual(initial);
  expect(filmReport(asked, veteran)).toBeUndefined();
  const sim = fakeSim();
  const later = simUntil(asked, setup => {
    const box = sim(setup);
    if (setup.trackUnits) {
      const [wing, other] = setup[setup.trackUnits].lines.forwards.flat().filter(p => p !== id && p !== veteran);
      box.units = [
        { ids: [id, veteran, wing!], seconds: 95, attemptsFor: 3, attemptsAgainst: 0, goalsFor: 0, goalsAgainst: 0 },
        { ids: [id, veteran, other!], seconds: 105, attemptsFor: 1, attemptsAgainst: 2, goalsFor: 0, goalsAgainst: 0 },
        { ids: [id, wing!, other!], seconds: 300, attemptsFor: 12, attemptsAgainst: 1, goalsFor: 1, goalsAgainst: 0 },
      ];
    }
    return box;
  }, 'nextUserGame', undefined, { archiveSpecialTeams: true });
  const report = { ...initial, since: { games: 1, seconds: 200, for: 4, against: 2 } };
  expect(filmReport(reload(later), id)).toEqual(report);
  const last = later.schedule.find(g => !asked.results[g.id] && later.results[g.id] && [g.home, g.away].includes(later.userClub))!;
  const replace = (change: Partial<typeof last>) => ({ ...later, schedule: later.schedule.map(g => g === last ? { ...g, ...change } : g) });
  expect(filmReport(replace({ date: initial.requested }), id)).toEqual(initial);
  expect(filmReport(replace({ round: 1 }), id)).toEqual(initial);
  expect(filmReport(replace({ home: 'SEA', away: 'EDM' }), id)).toEqual(initial);
  const game = later.results[last.id]!;
  if (game.trimmed) throw new Error('Expected full box');
  const units = game.result.units!;
  units.push({ ...units[0]!, seconds: Infinity }, { ...units[1]!, attemptsFor: -1 }, { ...units[1]!, attemptsAgainst: -1 });
  expect(filmReport(later, id)).toEqual(report);
  const skater = game.result.skaters.find(s => s.id === veteran)!;
  skater.side = skater.side === 'home' ? 'away' : 'home';
  expect(filmReport(later, id)).toEqual(initial);
  delete later.results[role(later).games[0]!];
  expect(filmReport(later, id)).toBeUndefined();
});

it('matches the original run when several trios have fractional seconds each night', () => {
  const st = run();
  const r = role(st);
  for (const game of r.games) {
    const box = st.results[game]!;
    if (box.trimmed) throw new Error('Expected full box');
    const unit = box.result.units![0]!;
    const wing = box.result.skaters.find(s => s.side === box.result.skaters.find(p => p.id === id)!.side && !unit.ids.includes(s.id))!;
    box.result.units = [{ ...unit, seconds: 95.9 }, { ...unit, ids: [id, veteran, wing.id], seconds: 101.2 }];
  }
  r.partner = rolePartner(st, r)!;
  expect(r.partner.seconds).toBe(1971);
  const asked = askFilm(st, id, filmOffer(st, id)!.key);
  expect(filmReport(asked, id)?.run).toEqual({ games: 10, seconds: 1971, for: 20, against: 20 });
});

it('stops comparing after a departure, a change of team or the end of the regular season', () => {
  const st = run();
  const asked = askFilm(st, id, filmOffer(st, id)!.key);
  expect(filmReport({ ...asked, phase: 'playoffs' }, id)).toBeUndefined();
  expect(filmReport({ ...asked, userClub: 'EDM' }, id)).toBeUndefined();
  expect(filmReport({ ...asked, season: '2027-28' }, id)).toBeUndefined();
  for (const player of [id, veteran]) {
    const clubs = asked.clubs.map(c => ({ ...c, players: c.players.filter(p => p.id !== player) }));
    expect(filmReport({ ...asked, clubs }, id)).toBeUndefined();
    const returned: LeagueState = { ...asked, trade: { picks: [], offers: [], block: [], done: [], refused: { day: -1, keys: [] },
      got: { [player]: { from: 'SEA', day: asked.day, season: asked.season } }, next: 1 } };
    expect(filmReport(returned, id)).toBeUndefined();
  }
});
