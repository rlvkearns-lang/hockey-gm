import { expect, it } from 'vitest';
import { coachSetup } from '../src/coach';
import { askFilm, filmOffer, filmOptions, filmReport, reviewFilm } from '../src/role-film';
import { rolePartner } from '../src/role-partner';
import type { RolePromise } from '../src/role-promise';
import { arrivalDay } from '../src/role-transfers';
import { loadFromJson, saveToJson } from '../src/save';
import { newLeague, simUntil } from '../src/season';
import { emptyTalk, todayOf } from '../src/talk';
import type { LeagueState, TradeRecord } from '../src/types';
import { addDays } from '../src/util';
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

it('keeps the old consent private to the former stint when only dated trades survive reload', () => {
  const before = run();
  const asked = askFilm(before, id, filmOffer(before, id)!.key);
  const team = before.clubs.find(c => c.id === before.userClub)!;
  const other = team.players.find(p => p.id !== id && p.id !== veteran)!;
  function returned(st: LeagueState, player: string) {
    const asset = team.players.find(p => p.id === player)!;
    const route = [team.id, 'SEA', 'EDM', team.id];
    const done = route.slice(1).map((to, i): TradeRecord => {
      const day = st.day + i + 1;
      return { id: i + 1, from: route[i]!, to, day, stamp: day, step: 'season', season: st.season,
        date: addDays(st.start, day), gives: [{ kind: 'player', id: player, text: asset.name }],
        gets: [{ kind: 'pick', text: to + ' 2027 Round 2' }] };
    });
    const saved = reload({ ...st, day: st.day + 3, trade: { done, next: 4, got: {}, picks: [], offers: [],
      block: [], refused: { day: -1, keys: [] } } });
    expect(saved.trade!.done).toEqual(done);
    expect(saved.trade!.got[player]).toBeUndefined();
    expect(arrivalDay(saved, asset)).toBe(saved.day);
    return saved;
  }
  // Use keys from the same day with a different teammate moved, so their
  // date alone cannot explain why the commands stop working.
  const available = returned(before, other.id), accepted = returned(asked, other.id);
  const invite = filmOffer(available, id)!.key;
  const meeting = filmOptions(accepted, veteran)[0]!.key;
  expect(role(askFilm(available, id, invite)).partner!.asked).toBeDefined();
  expect(role(reviewFilm(accepted, veteran, meeting)).partner!.review).toBeDefined();
  for (const player of [id, veteran]) {
    const ready = returned(before, player), agreed = returned(asked, player);
    expect(role(ready).partner).toEqual(role(before).partner);
    expect(rolePartner(ready, role(ready))).toBeUndefined();
    expect(filmOffer(ready, id)).toBeUndefined();
    expect(askFilm(ready, id, invite)).toBe(ready);
    expect(role(agreed).partner!.asked?.yes).toBe(true);
    expect(filmReport(agreed, id)).toBeUndefined();
    expect(filmOptions(agreed, veteran)).toEqual([]);
    expect(reviewFilm(agreed, veteran, meeting)).toBe(agreed);
  }
});

it('does not carry a disputed rookie identity into an invitation or a private review', () => {
  const before = run();
  const invite = filmOffer(before, id)!.key;
  const accepted = reload(askFilm(before, id, invite));
  const meeting = filmOptions(accepted, veteran)[0]!.key;
  for (const reason of ['duplicate', 'wrong name']) {
    function disputed(st: LeagueState) {
      const r = role(st);
      const roles = reason === 'duplicate' ? [r, r] : [{ ...r, name: 'Another rookie' }];
      return reload({ ...st, talk: { ...st.talk!, roles } });
    }
    const waiting = disputed(before);
    expect(filmOffer(waiting, id)).toBeUndefined();
    expect(askFilm(waiting, id, invite)).toBe(waiting);
    const booked = disputed(accepted);
    expect(filmReport(booked, id)).toBeUndefined();
    expect(filmOptions(booked, veteran)).toEqual([]);
    expect(reviewFilm(booked, veteran, meeting)).toBe(booked);
  }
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

// Two very different nights from the same trial. The third skater on the
// unit can change. His other shifts don't belong to the pair's review.
function invited(seed = 1) {
  const st = run(seed);
  const [defence, offence] = role(st).games;
  for (const game of [defence!, offence!]) {
    const box = st.results[game]!;
    if (box.trimmed) throw Error('Expected full box');
    const line = box.result.units![0]!;
    if (game === defence) line.attemptsAgainst = 7;
    else line.attemptsFor = 6;
  }
  return askFilm(st, id, filmOffer(st, id)!.key);
}

function another(st: LeagueState, seconds: number) {
  const sim = fakeSim();
  return simUntil(st, setup => {
    const box = sim(setup);
    if (setup.trackUnits) {
      const wing = setup[setup.trackUnits].lines.forwards.flat().find(p => p !== id && p !== veteran)!;
      box.units = [{ ids: [id, veteran, wing], seconds, attemptsFor: 1, attemptsAgainst: 2, goalsFor: 0, goalsAgainst: 0 }];
    }
    return box;
  }, 'nextUserGame', undefined, { archiveSpecialTeams: true });
}

// The calendar stops before puck drop. Advancing only our game can leave
// the very same date on screen, with the rest of the league still to play.
function gameMorning(st: LeagueState) {
  const slot = st.schedule.find(g => !st.results[g.id] && [g.home, g.away].includes(st.userClub)
    && st.schedule.some(other => other.day === g.day && other.id !== g.id))!;
  return { slot, morning: simUntil(st, fakeSim(), { date: slot.date }, undefined, { archiveSpecialTeams: true }) };
}

it('counts the game still ahead of a meeting, never one already played on that date', () => {
  const { slot, morning } = gameMorning(run());
  const asked = askFilm(morning, id, filmOffer(morning, id)!.key);
  const meet = (st: LeagueState) => reload(reviewFilm(st, veteran, filmOptions(st, veteran)[0]!.key));
  const consentOnly = reload(another(asked, 233));
  expect(filmReport(consentOnly, id)!.since).toEqual({ games: 1, seconds: 233, for: 1, against: 2 });
  expect(filmReport(consentOnly, id)!.review).toBeUndefined();
  const pregame = meet(asked);
  expect(role(pregame).partner!.review).toMatchObject({ date: slot.date, opener: slot.id });
  expect(filmReport(pregame, id)!.review!.after).toBeUndefined();
  const played = reload(another(pregame, 233));
  expect(filmReport(played, id)!.review!.after).toEqual({ games: 1, seconds: 233, for: 1, against: 2 });
  const postgame = meet(another(asked, 233));
  expect(todayOf(postgame)).toBe(slot.date);
  expect(role(postgame).partner!.review).not.toHaveProperty('opener');
  expect(filmReport(postgame, id)!.review!.after).toBeUndefined();
  expect(filmReport(another(postgame, 211), id)!.review!.after).toMatchObject({ games: 1, seconds: 211 });
});

it('freezes the evidence the rookie actually saw at the check, even on a game day', () => {
  const st = invited();
  const reviewed = reviewFilm(st, veteran, filmOptions(st, veteran)[0]!.key);
  const three = another(another(another(reviewed, 200), 200), 200);
  const { slot, morning } = gameMorning(three);
  const check = (s: LeagueState) => reload(reviewFilm(s, id, filmOptions(s, id)[0]!.key));
  const early = check(morning);
  expect(role(early).partner!.review).toMatchObject({ checked: slot.date, pending: slot.id });
  const late = check(another(morning, 319));
  expect(todayOf(late)).toBe(slot.date);
  expect(role(late).partner!.review).not.toHaveProperty('pending');
  const first = reload(another(another(early, 319), 410));
  const second = reload(another(late, 410));
  expect(filmReport(first, id)!.review!.after).toEqual({ games: 3, seconds: 600, for: 3, against: 6 });
  expect(filmReport(second, id)!.review!.after).toEqual({ games: 4, seconds: 919, for: 4, against: 8 });
});

it('rejects a trial that counts ice from after the request', () => {
  const st = invited();
  const after = another(st, 200);
  const future = { ...after, schedule: after.schedule.map(g => g.id === role(st).games[0] ? { ...g, date: todayOf(after) } : g) };
  expect(filmReport(future, id)).toBeUndefined();
  expect(filmOptions(future, veteran)).toEqual([]);
});

it('refuses malformed in-memory review evidence without relying on the save loader', () => {
  const st = invited();
  const reviewed = reviewFilm(st, veteran, filmOptions(st, veteran)[0]!.key);
  const p = role(reviewed).partner!;
  const valid = p.review!;
  for (const change of [
    { focus: 'seconds' }, // A truthy field of each night, but not an attempt direction.
    { date: st.start },
    { checked: todayOf({ ...st, day: st.day + 1 }) },
  ]) {
    p.review = Object.assign({ ...valid }, change);
    expect(filmReport(reviewed, id)).toBeUndefined();
    expect(filmOptions(reviewed, id)).toEqual([]);
  }
});

it('chooses a real shared game in either direction and keeps the private review after reload', () => {
  const st = reload(invited());
  const choices = filmOptions(st, veteran);
  expect(choices).toHaveLength(2);
  expect(choices.every(c => c.destination === id)).toBe(true);
  expect(filmOptions(st, id)).toEqual([]);
  const selected = choices.map(({ key }) => {
    const reviewed = reviewFilm(st, veteran, key);
    expect(role(st).partner!.review).toBeUndefined();
    const review = role(reviewed).partner!.review!;
    expect(review.date).toBe(todayOf(st));
    const replies = reviewed.talk!.messages.slice(st.talk!.messages.length).filter(m => m.from === 'them');
    expect(replies.map(m => m.who).sort()).toEqual(['player:' + veteran, 'player:' + id]);
    expect(replies.every(m => m.kind === 'role' && !m.ai)).toBe(true);
    expect({ ...reviewed, talk: st.talk }).toEqual(st);
    const saved = reload(reviewed);
    expect(role(saved).partner!.review).toEqual(review);
    expect(filmOptions(saved, veteran)).toEqual([]);
    expect(filmOptions(saved, id)).toEqual([]);
    for (const other of choices) expect(reviewFilm(saved, veteran, other.key)).toBe(saved);
    return [review.focus, review.game];
  });
  expect(Object.fromEntries(selected)).toEqual({ against: role(st).games[0], for: role(st).games[1] });
});

it('declines stale, refused, injured, missing and mismatched shift selections', () => {
  const st = invited();
  const key = filmOptions(st, veteran)[0]!.key;
  expect(reviewFilm(st, id, key)).toBe(st);
  const refused = invited(3);
  expect(filmOptions(refused, veteran)).toEqual([]);
  expect(reviewFilm(refused, veteran, key)).toBe(refused);
  const tomorrow = { ...st, day: st.day + 1 };
  expect(reviewFilm(tomorrow, veteran, key)).toBe(tomorrow);
  for (const player of [id, veteran]) {
    const injured: LeagueState = { ...st, health: { cases: [{ id: player, name: player, team: st.userClub, season: st.season,
      game: role(st).games[9]!, day: st.day, period: 3, elapsed: 800, other: 'opponent', kind: 'hit', region: 'Upper body',
      diagnosis: 'Bruise', cleared: st.day + 1, missed: [] }], latest: { [player]: 0 }, reserves: {} } };
    expect(filmOptions(injured, veteran)).toEqual([]);
    expect(reviewFilm(injured, veteran, key)).toBe(injured);
    const gone = { ...st, clubs: st.clubs.map(c => ({ ...c, players: c.players.filter(p => p.id !== player) })) };
    expect(reviewFilm(gone, veteran, key)).toBe(gone);
  }
  const edited = reload(st);
  role(edited).partner!.seconds++;
  expect(filmOptions(edited, veteran)).toEqual([]);
  const changed = reload(st);
  const first = changed.results[role(changed).games[0]!]!;
  if (first.trimmed) throw Error('Expected full box');
  first.result.units![0]!.attemptsAgainst++;
  expect(reviewFilm(changed, veteran, key)).toBe(changed);
  delete st.results[role(st).games[0]!];
  expect(filmOptions(st, veteran)).toEqual([]);
  expect(reviewFilm(st, veteran, key)).toBe(st);
});

it('counts shared play after the meeting, separates skipping, and lets the rookie answer once', () => {
  const before = another(invited(), 420);
  const key = filmOptions(before, veteran)[0]!.key;
  const reviewed = reviewFilm(before, veteran, key);
  const two = another(another(reviewed, 310), 310);
  expect(filmOptions(two, id)).toEqual([]);
  const short = another(another(another(reviewed, 200), 200), 199);
  expect(filmOptions(short, id)).toEqual([]);
  const three = reload(another(another(another(reviewed, 200), 200), 200));
  const skipped = reload(another(another(another(before, 200), 200), 200));
  expect(three.stats).toEqual(skipped.stats);
  expect(three.records).toEqual(skipped.records);
  expect(filmReport(skipped, id)?.review).toBeUndefined();
  expect(filmOptions(skipped, id)).toEqual([]);
  const report = filmReport(three, id)!;
  expect(report.review!.after).toEqual({ games: 3, seconds: 600, for: 3, against: 6 });
  expect(report.since).toEqual({ games: 4, seconds: 1020, for: 4, against: 8 });
  const choices = filmOptions(three, id);
  expect(choices).toHaveLength(1);
  expect(choices[0]!.destination).toBe(veteran);
  const tomorrow = { ...three, day: three.day + 1 };
  expect(reviewFilm(tomorrow, id, choices[0]!.key)).toBe(tomorrow);
  const checked = reload(reviewFilm(three, id, choices[0]!.key));
  expect(role(three).partner!.review!.checked).toBeUndefined();
  expect(role(checked).partner!.review!.checked).toBe(todayOf(three));
  expect(filmOptions(checked, id)).toEqual([]);
  expect(reviewFilm(checked, id, choices[0]!.key)).toBe(checked);
});

it('only offers a direction in which this pair actually had attempts', () => {
  const st = invited();
  for (const game of role(st).games) {
    const box = st.results[game]!;
    if (box.trimmed) throw Error('Expected full box');
    box.result.units![0]!.attemptsFor = 0;
  }
  const choices = filmOptions(st, veteran);
  expect(choices).toHaveLength(1);
  expect(role(reviewFilm(st, veteran, choices[0]!.key)).partner!.review?.focus).toBe('against');
});

it('rejects saved reviews without consent, a trial game or the right chronology', () => {
  const st = invited();
  const p = role(st).partner!;
  const date = todayOf(st);
  p.review = { game: 'wrong', date, focus: 'for' };
  expect(() => reload(st)).toThrow(/shift review/);
  p.review.game = role(st).games[1]!;
  p.review.checked = date;
  expect(() => reload(st)).toThrow(/shift review/);
  delete p.review.checked;
  p.asked!.yes = false;
  expect(() => reload(st)).toThrow(/shift review/);
});
