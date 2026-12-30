import { beforeAll, expect, it } from 'vitest';
import { injuryFor, interviewTurn, interviewView, loadFromJson, newLeague, saveToJson, simUntil } from '../src/index';
import { coachSetup, lockKey } from '../src/coach';
import { askCoach, coachOffer, coachRoster } from '../src/coach-request';
import { promiseRole, roleOffer, settleRoles } from '../src/role-promise';
import { arrive } from '../src/rookies';
import { privateVoiceKey, talkFromSaved } from '../src/talk';
import type { LeagueState } from '../src/types';
import { fakeSim, leagueFile } from './helpers';

const teamOf = (s: LeagueState) => s.clubs.find(c => c.id === s.userClub)!;
const role = (s: LeagueState) => s.talk!.roles![0]!;
const next = (s: LeagueState) => simUntil(s, fakeSim(), 'nextUserGame');
const reload = (s: LeagueState) => loadFromJson(saveToJson(s));
let start: LeagueState, agreed: LeagueState, id: string, out: string;
const ask = (s: LeagueState) => askCoach(s, id, coachOffer(s, id)!.key);

beforeAll(() => {
  const old = newLeague(leagueFile(), 'VAN', 7, { growth: true, talk: true });
  const p = old.prospects!.find(q => q.club === null && q.position === 'C')!;
  id = p.id;
  const met = interviewTurn(old, id, interviewView(old, p).choices[0]!.key);
  const s = newLeague({ ...leagueFile(), season: '2027-28', schedule: null }, 'VAN', 7);
  const team = teamOf(s);
  const kid = arrive({ ...p, picked: [1, 5], club: team.id }, team, s.season, s.seed);
  // A close call, but outside the coach's twelve. He spends three games
  // watching without a manual scratch before we offer him a run.
  const players = team.players.map(q => q.position === 'G' || q.position.endsWith('D') ? q : { ...q, overall: 78 });
  players.push({ ...kid, overall: 77 });
  start = { ...s, talk: met.talk, clubs: s.clubs.map(c => c === team ? { ...team, players } : c) };
  const bench = next(next(next(start)));
  const lines = coachSetup(teamOf(bench), { gameSeed: 0, backToBack: false }).lines;
  out = lines.forwards[3]![1];
  agreed = promiseRole(bench, id, roleOffer(bench, id)!.key);
});

it('previews one change, survives reload and counts only the appearance from that game', () => {
  const team = teamOf(agreed);
  expect(coachRoster(agreed, team)).toBe(team);
  const accepted = reload(ask(agreed));
  const [first, second] = role(accepted).games;
  expect(role(accepted).coach).toEqual({ game: first, out, accepted: true });
  const messages = accepted.talk!.messages.filter(m => m.who === 'coach:VAN');
  expect(messages.map(m => m.from)).toEqual(['me', 'them']);
  expect(JSON.stringify(messages)).not.toContain(accepted.talk!.interviews![0]!.turns[0]!.reply);
  const projected = coachRoster(accepted, team);
  expect(projected.lines!.forwards[3]![1]).toBe(id);
  expect(projected.lines!.forwards.flat()).not.toContain(out);
  expect(coachRoster(accepted, team, second)).toBe(team);
  const played = next(accepted);
  expect(role(played)).toMatchObject({ played: 1, dressed: 1 });
  expect(teamOf(played).lines).toBeNull();
  expect(teamOf(played).locks).toEqual(team.locks);
  expect(coachOffer(played, id)).toBeUndefined();
  const later = next(reload(played));
  expect(role(later)).toMatchObject({ played: 2, dressed: 1 });
  const after = later.results[second!]!;
  if (after.trimmed) throw Error('missing game sheet');
  expect(after.result.skaters.some(q => q.id === out)).toBe(true);
  expect(role(next(agreed))).toMatchObject({ played: 1, dressed: 0 });
});

it('can refuse, remembers the answer and leaves the roster alone', () => {
  const team = teamOf(agreed);
  const players = team.players.map(p => p.id === id ? { ...p, overall: 55 } : p);
  const weak = { ...agreed, clubs: agreed.clubs.map(c => c === team ? { ...team, players } : c) };
  const declined = reload(ask(weak));
  expect(role(declined).coach?.accepted).toBe(false);
  expect(coachOffer(declined, id)).toBeUndefined();
  expect(coachRoster(declined, teamOf(declined))).toBe(teamOf(declined));
  expect(role(next(declined))).toMatchObject({ played: 1, dressed: 0 });
});

it('can protect a line carrying play, without attributing another line’s attempts to it', () => {
  const team = teamOf(agreed);
  const lines = coachSetup(team, { backToBack: false, gameSeed: 0 }).lines;
  const players = team.players.map(p => p.id === id ? { ...p, overall: 73 } : p);
  const clubs = agreed.clubs.map(c => c === team ? { ...team, players } : c);
  const game = agreed.schedule.find(g => agreed.results[g.id] && (g.home === team.id || g.away === team.id))!;
  const box = agreed.results[game.id]!;
  function withAttempts(unit: number, attemptsFor: number, attemptsAgainst: number) {
    if (box.trimmed) throw Error('missing shift log');
    const units = [{ ids: lines.forwards[unit]!, seconds: 740, attemptsFor, attemptsAgainst, goalsFor: 0, goalsAgainst: 0 }];
    const results = { ...agreed.results, [game.id]: { ...box, result: { ...box.result, units } } };
    return ask({ ...agreed, clubs, results });
  }
  const strong = withAttempts(3, 16, 4);
  const struggling = withAttempts(3, 4, 16);
  expect(role(strong).coach?.accepted).toBe(false);
  expect(role(struggling).coach?.accepted).toBe(true);
  expect(strong.talk!.messages.at(-1)!.text).toContain('16 attempts for and 4 against');
  expect(struggling.talk!.messages.at(-1)!.text).toContain('4 attempts for and 16 against');
  expect(withAttempts(0, 16, 4).talk!.messages.at(-1)!.text).not.toContain('16 attempts');
});

it('respects manual lines, locked slots, special units, scratches and departures even after an agreement', () => {
  const team = teamOf(agreed);
  const accepted = ask(agreed);
  const lines = coachSetup(team, { backToBack: false, gameSeed: 0 }).lines;
  const overrides = [
    { ...team, lines },
    { ...team, locks: { [lockKey('forwards', 3, 1)]: out } },
    { ...team, units: { powerPlay: [], penaltyKill: [], overtime: [lines.forwards[3]!] } },
    { ...team, scratches: [id] },
    { ...team, players: team.players.filter(p => p.id !== id) },
  ];
  for (const manual of overrides) {
    const changed = { ...agreed, clubs: agreed.clubs.map(c => c === team ? manual : c) };
    expect(coachOffer(changed, id)).toBeUndefined();
    expect(askCoach(changed, id, coachOffer(agreed, id)!.key)).toBe(changed);
    expect(coachRoster(accepted, manual)).toBe(manual);
  }
});

it('rejects stale and replayed requests, and damaged saved game references', () => {
  const { key } = coachOffer(agreed, id)!;
  const later = next(agreed);
  expect(askCoach(later, id, key)).toBe(later);
  const accepted = ask(agreed);
  expect(askCoach(accepted, id, key)).toBe(accepted);
  const r = role(accepted);
  for (const coach of [{ ...r.coach, game: 'unknown' }, { ...r.coach, out: id }, { ...r.coach, accepted: 'yes' }]) {
    expect(() => talkFromSaved({ ...accepted.talk, roles: [{ ...r, coach }] })).toThrow('invalid role promise');
  }
});

const trialMemos = (s: LeagueState) => s.talk!.memory['coach:VAN']!.filter(m => m.what === 'trial');
const replies = (s: LeagueState) => s.talk!.messages.filter(m => m.who === 'coach:VAN' && m.from === 'them');

function trial(s: LeagueState, performance: { assists?: number; giveaways?: number; toi?: number }) {
  const sim = fakeSim();
  return simUntil(s, setup => {
    const result = sim(setup);
    const line = result.skaters.find(p => p.id === id);
    if (line) Object.assign(line, performance);
    return result;
  }, 'nextUserGame');
}

it('remembers one performance across reload and changes a later close call for another reserve', () => {
  const old = newLeague(leagueFile(), 'VAN', 7, { growth: true, talk: true });
  const p = old.prospects!.find(q => q.club === null && q.position === 'C' && q.id !== id)!;
  const met = interviewTurn(old, p.id, interviewView(old, p).choices[0]!.key);
  const team = teamOf(agreed);
  const rookie = arrive({ ...p, picked: [2, 40], club: team.id }, team, agreed.season, agreed.seed);
  const players = [...team.players, { ...rookie, overall: 71.5 }];
  const clubs = agreed.clubs.map(c => c === team ? { ...team, players } : c);
  const interviews = [...agreed.talk!.interviews!, ...met.talk!.interviews!];
  const accepted = ask({ ...agreed, clubs, talk: { ...agreed.talk!, interviews } });
  const good = trial(accepted, { assists: 1 });
  const bad = trial(accepted, { giveaways: 3 });
  expect(replies(good).at(-1)!.text).toContain('helped set one up');
  expect(replies(bad).at(-1)!.text).toContain('3 giveaways');
  expect(trialMemos(good)[0]!.weight).toBeGreaterThan(0);
  expect(trialMemos(bad)[0]!.weight).toBeLessThan(0);
  function anotherRequest(after: LeagueState) {
    const s = next(reload(after));
    expect(trialMemos(s)).toHaveLength(1);
    expect(replies(s)).toEqual(replies(after));
    expect(settleRoles(s)).toBe(s);
    const promised = promiseRole(s, p.id, roleOffer(s, p.id)!.key);
    const decided = askCoach(promised, p.id, coachOffer(promised, p.id)!.key);
    return decided.talk!.roles!.find(r => r.id === p.id)!.coach!.accepted;
  }
  expect(anotherRequest(good)).toBe(true);
  expect(anotherRequest(bad)).toBe(false);
});

it('withholds judgment on quiet shifts, no ice time and manual overrides, even if the same man sits', () => {
  const accepted = ask(agreed);
  const team = teamOf(accepted);
  const override = (sit: string) => {
    const lines = coachSetup(team, { gameSeed: 0, backToBack: false }).lines;
    for (const unit of lines.forwards) {
      const index = unit.indexOf(sit);
      if (index >= 0) unit[index] = id;
    }
    const clubs = accepted.clubs.map(c => c === team ? { ...team, lines } : c);
    const changed = trial({ ...accepted, clubs }, { assists: 1 });
    expect(role(changed).dressed).toBe(1);
    return changed;
  };
  const other = coachSetup(team, { gameSeed: 0, backToBack: false }).lines.forwards[0]![1];
  for (const silent of [next(accepted), trial(accepted, { toi: 0, giveaways: 3 }), override(other), override(out)]) {
    expect(trialMemos(silent)).toHaveLength(0);
    expect(replies(silent)).toEqual(replies(accepted));
  }
});

function refusal() {
  const team = teamOf(agreed);
  const players = team.players.map(p => p.id === id ? { ...p, overall: 55 } : p);
  const refused = ask({ ...agreed, clubs: agreed.clubs.map(c => c === team ? { ...c, players } : c) });
  expect(role(refused).coach).toMatchObject({ out, accepted: false });
  return refused;
}

const overruled = (s: LeagueState) => s.talk!.memory['coach:VAN']!.filter(m => m.what === 'overruled');
const manage = (s: LeagueState, change: Partial<LeagueState['clubs'][number]>): LeagueState =>
  ({ ...s, clubs: s.clubs.map(c => c.id === s.userClub ? { ...c, ...change } : c) });

it('remembers a GM overruling a refusal once, only under shared control and after the reserve plays', () => {
  const refused = refusal();
  const lines = coachSetup(teamOf(refused), { gameSeed: 0, backToBack: false }).lines;
  lines.forwards[3]![1] = id;
  for (const choice of [{ lines }, { locks: { [lockKey('forwards', 3, 1)]: id } }]) {
    const shared = manage(refused, { ...choice, lineControl: 'shared' });
    expect(overruled(shared)).toHaveLength(0);
    const played = next(shared);
    expect(role(played).dressed).toBe(1);
    expect(overruled(played)).toMatchObject([{ about: id }]);
    expect(overruled(played)[0]!.weight).toBeLessThan(0);
    expect(overruled(next(reload(played)))).toEqual(overruled(played));
    expect(trialMemos(played)).toHaveLength(0);
    const helper = reload(trial(shared, { assists: 1, toi: 601 }));
    expect(replies(helper).at(-1)?.voice).toMatchObject({
      event: 'coachOverride', facts: { assists: 1, iceTime: '10:01' },
    });
    expect(overruled(helper)).toEqual(overruled(played));
    expect(trialMemos(helper)).toHaveLength(0);
    const manual = next(reload(manage(shared, { lineControl: 'manual' })));
    expect(role(manual).dressed).toBe(1);
    expect(overruled(manual)).toHaveLength(0);
    expect(overruled(trial(shared, { toi: 0 }))).toHaveLength(0);
  }
});

it('does not blame the GM for a reverted choice, a departed incumbent or a coach filling an opening', () => {
  const refused = refusal();
  const team = teamOf(refused);
  const locked = manage(refused, { lineControl: 'shared', locks: { [lockKey('forwards', 3, 1)]: id } });
  const reverted = next(manage(locked, { locks: {} }));
  expect(role(reverted).dressed).toBe(0);
  expect(overruled(reverted)).toHaveLength(0);
  const moved = next(manage(locked, { players: team.players.filter(p => p.id !== out) }));
  expect(role(moved).dressed).toBe(1);
  expect(overruled(moved)).toHaveLength(0);
  const forwards = team.players.filter(p => ['C', 'LW', 'RW'].includes(p.position) && p.id !== id && p.id !== out);
  const scratches = forwards.slice(10).map(p => p.id);
  const automatic = next(manage(refused, { lineControl: 'shared', scratches }));
  expect(role(automatic).dressed).toBe(1);
  expect(overruled(automatic)).toHaveLength(0);
});

function blockedShot(period: number, elapsed: number, margin: number,
  evidence: 'full' | 'missing' | 'swapped' | 'uncredited' | 'teammate' | 'undressed' = 'full') {
  const accepted = ask(agreed);
  const sim = fakeSim();
  let shooterName = '';
  const played = simUntil(accepted, setup => {
    let result = sim(setup);
    if (!result.skaters.some(p => p.id === id)) return result;
    // Use an overtime sheet for an overtime play.
    if (period === 4) {
      for (let seed = 1; seed < 100 && result.decidedIn !== 'overtime'; seed++) result = sim({ ...setup, seed });
      expect(result.decidedIn).toBe('overtime');
    }
    const kid = result.skaters.find(p => p.id === id)!;
    const rival = result.skaters.find(p => p.side !== kid.side)!;
    const teammate = result.skaters.find(p => p.id !== id && p.side === kid.side)!;
    const opponents = setup[rival.side].players;
    shooterName = opponents.find(p => p.id === rival.id)!.name;
    kid.blocks = evidence === 'uncredited' ? 0 : 1;
    if (evidence !== 'missing') {
      const shooter = evidence === 'swapped' ? kid.id : evidence === 'teammate' ? teammate.id :
        evidence === 'undressed' ? opponents.find(p => p.position !== 'G' && setup[rival.side].scratches?.includes(p.id))?.id ?? 'unknown' : rival.id;
      setup.onBlock?.({ side: kid.side, blocker: evidence === 'swapped' ? rival.id : kid.id,
        shooter, kind: 'slap', period, elapsed, margin });
    }
    return result;
  }, 'nextUserGame');
  expect(shooterName).not.toBe('');
  return { accepted, played, shooterName };
}

it('remembers the shooter on an actual trial block in a close finish or overtime', () => {
  for (const [period, elapsed, margin] of [[3, 970, 0], [3, 1170, 1], [4, 50, 0]] as const) {
    const { played, shooterName } = blockedShot(period, elapsed, margin);
    const reply = replies(played).at(-1)!.text;
    expect(reply).toContain(shooterName.split(' ').at(-1)!);
    expect(reply).toMatch(/block/i);
    expect(trialMemos(played)).toMatchObject([{ about: id }]);
    expect(trialMemos(played)[0]!.weight).toBeGreaterThan(0);
    expect(replies(next(reload(played)))).toEqual(replies(played));
  }
});

it('cannot infer a late block from totals alone, wrong participants or a routine play', () => {
  const cases = [
    blockedShot(2, 1190, 0), blockedShot(3, 899, 0), blockedShot(3, 970, -1), blockedShot(3, 970, 2),
    blockedShot(3, 970, 0, 'missing'), blockedShot(3, 970, 0, 'swapped'), blockedShot(3, 970, 0, 'uncredited'),
    blockedShot(3, 970, 0, 'teammate'), blockedShot(3, 970, 0, 'undressed'),
  ];
  for (const { accepted, played } of cases) {
    expect(trialMemos(played)).toHaveLength(0);
    expect(replies(played)).toEqual(replies(accepted));
  }
});

function trialWithIncumbentOut() {
  const team = teamOf(agreed);
  const incumbent = team.players.find(p => p.id === out)!;
  const last = agreed.schedule.filter(g => agreed.results[g.id] && (g.home === team.id || g.away === team.id)).at(-1)!;
  const box = agreed.results[last.id]!;
  if (box.trimmed) throw Error('missing previous game sheet');
  const other = box.result.skaters.find(p => last[p.side] !== team.id && p.hits > 0)!;
  const state: LeagueState = { ...agreed, health: { latest: { [out]: 0 }, reserves: {}, cases: [{
    id: out, name: incumbent.name, team: team.id, game: last.id, season: agreed.season,
    day: last.day, kind: 'hit', other: other.id, period: 2, elapsed: 640, exit: { period: 2, elapsed: 655 },
    region: 'Upper body', diagnosis: 'Bruised ribs', cleared: last.day + 20, missed: [],
  }] } };
  const accepted = reload(ask(state));
  expect(role(accepted).coach?.accepted).toBe(true);
  expect(role(accepted).coach?.out).not.toBe(out);
  return accepted;
}

it('remembers the agreed substitution with the usual fourth-line centre already injured', () => {
  const accepted = trialWithIncumbentOut();
  const request = role(accepted).coach!;
  const played = reload(trial(accepted, { assists: 1 }));
  const box = played.results[request.game]!;
  if (box.trimmed) throw Error('missing trial game sheet');
  expect(box.result.skaters.some(p => p.id === request.out || p.id === out)).toBe(false);
  expect(box.result.skaters.find(p => p.id === id)?.assists).toBe(1);
  expect(played.health!.cases[0]!.missed).toContain(request.game);
  expect(trialMemos(played)).toMatchObject([{ about: id }]);
  expect(replies(played).at(-1)!.text).toContain('helped set one up');
});

it('does not claim credit when the GM sets the same substitution on a changed lineup', () => {
  const accepted = trialWithIncumbentOut();
  const lines = coachRoster(accepted, teamOf(accepted)).lines!;
  [lines.forwards[0], lines.forwards[1]] = [lines.forwards[1]!, lines.forwards[0]!];
  const played = trial(manage(accepted, { lines }), { assists: 1 });
  const box = played.results[role(accepted).coach!.game]!;
  if (box.trimmed) throw Error('missing trial game sheet');
  expect(box.result.skaters.some(p => p.id === role(accepted).coach!.out)).toBe(false);
  expect(box.result.skaters.find(p => p.id === id)?.assists).toBe(1);
  expect(trialMemos(played)).toHaveLength(0);
  expect(replies(played)).toEqual(replies(accepted));
});

function trialContact(accepted: LeagueState) {
  const sim = fakeSim();
  return reload(simUntil(accepted, setup => {
    const result = sim(setup);
    const kid = result.skaters.find(p => p.id === id);
    if (!kid) return result;
    result.goals.find(g => g.side === kid.side && g.period === 1 && g.scorer !== id)!.assists.push(id);
    kid.assists = 1;
    const hitter = result.skaters.find(p => p.side !== kid.side && p.hits > 0)!;
    setup.onContact!({ kind: 'hit', side: kid.side, id, other: hitter.id, period: 3, elapsed: 600 });
    expect(setup.withdrawals!.pending.has(id)).toBe(true);
    setup.withdrawals!.onExit(id, 3, 610);
    return result;
  }, 'nextUserGame'));
}

it('keeps the assist and appearance when the rookie leaves injured during the trial', () => {
  // Seed 242 has a first-period goal for Vancouver and an injury on the first hit.
  const accepted = ask({ ...agreed, seed: 242, health: { latest: {}, cases: [], reserves: {} } });
  const played = trialContact(accepted);
  expect(played.health!.cases).toMatchObject([{ id, game: role(accepted).coach!.game, exit: { period: 3, elapsed: 610 }, missed: [] }]);
  expect(role(played)).toMatchObject({ played: 1, dressed: 1 });
  expect(trialMemos(played)).toMatchObject([{ about: id }]);
  expect(replies(played).at(-1)!.text).toContain('helped set one up');
});

it('counts ten available games after a trial injury and keeps the same opener when the GM skips the request', () => {
  // Vancouver has already played on the 11th. Other games keep that date open.
  const bench = next(next(next({ ...start, seed: 242, health: { latest: {}, cases: [], reserves: {} } })));
  const offer = promiseRole(bench, id, roleOffer(bench, id)!.key);
  expect(role(offer).date).toBe('2027-10-11');
  const first = trialContact(ask(offer));
  expect(first.stats.regular.skaters[id]).toMatchObject({ gp: 1, a: 1 });
  expect(trialMemos(first)).toMatchObject([{ about: id, date: '2027-10-14' }]);
  expect(replies(first).at(-1)!.voice).toMatchObject({ event: 'coachReview', facts: { play: 'assist', assists: 1 } });

  const through = (s: LeagueState, date: string) => reload(simUntil(s, fakeSim(), { date }));
  const resting = through(first, '2027-10-30');
  const injury = injuryFor(resting, id)!;
  expect(injury.missed).toEqual(role(offer).games.slice(1, 9));
  expect(role(resting)).toMatchObject({ played: 1, dressed: 1 });
  expect(role(resting).games.filter(g => injury.missed.includes(g))).toEqual([]);
  expect(resting.stats.regular.skaters[id]!.gp).toBe(1);
  const cleared = through(resting, '2027-10-31');
  expect(injuryFor(cleared, id)).toBeUndefined();
  const back = next(cleared);
  expect(role(back)).toMatchObject({ played: 2, dressed: 1 });
  expect(role(back).games[1]).toBe(role(offer).games[9]);
  expect(role(back).outcome).toBeUndefined();

  const done = through(back, '2027-11-17');
  expect(role(done)).toMatchObject({ played: 10, dressed: 1, outcome: 'broken', settled: '2027-11-16' });
  expect(done.stats.regular.skaters[id]!.gp).toBe(1);
  expect(trialMemos(done)).toEqual(trialMemos(first));
  expect(replies(done)).toEqual(replies(first));
  const skip = through(trialContact(offer), '2027-11-17');
  expect(role(skip)).toMatchObject({ played: 10, dressed: 0, outcome: 'broken', settled: '2027-11-01' });
  expect(skip.stats.regular.skaters[id]?.gp ?? 0).toBe(0);
  expect(skip.health!.cases).toEqual([]);
  expect(replies(skip)).toEqual([]);
  expect(skip.talk!.memory['coach:VAN']).toBeUndefined();

  for (const state of [done, skip]) {
    const result = state.talk!.messages.at(-1)!;
    expect(result.voice).toMatchObject({ event: 'promise-broken', facts: {
      openingDate: '2027-10-14', openingOpponent: 'Avalanche', playedOpener: state === done, games: 10,
    } });
    for (const message of state.talk!.messages.filter(m => m.voice)) {
      expect(message.k).toBe(privateVoiceKey(state, message));
      const payload = JSON.stringify(message.voice);
      expect(payload).not.toContain(injury.diagnosis);
      expect(payload).not.toContain(injury.region);
      expect(payload).not.toMatch(/diagnosis|cleared|medical|injur|missedGames/i);
    }
  }
  expect(skip.talk!.messages.at(-1)!.voice!.facts.healthyGamesOutSince).toBe(10);
  const facts = done.talk!.messages.at(-1)!.voice!.facts;
  for (const field of ['healthyGamesOutSince', 'openingRunDressed', 'longestRunDressed', 'lastAppearanceDate']) {
    expect(facts).not.toHaveProperty(field);
  }
}, 60_000);
