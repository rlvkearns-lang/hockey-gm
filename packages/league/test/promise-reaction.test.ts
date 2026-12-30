import { beforeAll, expect, it } from 'vitest';
import { loadFromJson, moodOf, newLeague, saveToJson, simUntil, standingWith, type LeagueState } from '../src/index';
import { carryRoles, promiseReaction, roleMood, type RolePromise } from '../src/role-promise';
import { arrive } from '../src/rookies';
import { fakeSim, leagueFile } from './helpers';

let settled: LeagueState;
const ids = [6, 7, 12, 39, 48].map(i => 'p2027-' + i);
const changes = (st: LeagueState) => ids.map(id => roleMood(st, id));

beforeAll(() => {
  const old = newLeague(leagueFile(), 'NYI', 7, { growth: true, talk: true });
  const st = newLeague({ ...leagueFile(), season: '2027-28', schedule: null }, 'NYI', 7);
  const team = st.clubs.find(c => c.id === st.userClub)!;
  const kids = ids.map(id => arrive({ ...old.prospects!.find(p => p.id === id)!, club: team.id, picked: [1, 5] }, team, st.season, st.seed));
  const forwards = team.players.filter(p => p.position !== 'G' && !p.position.endsWith('D')).slice(0, 12);
  const players = [...kids, ...forwards, ...team.players.filter(p => p.position === 'G' || p.position.endsWith('D'))];
  const games = st.schedule.filter(g => g.home === team.id || g.away === team.id).slice(0, 10).map(g => g.id);
  const roles = kids.map(({ id, name }): RolePromise => ({
    id, name, games, team: team.id, season: st.season, date: st.start, played: 0, dressed: 0,
  }));
  let current: LeagueState = { ...st, talk: { ...old.talk!, roles } };
  for (let i = 0; i < 10; i++) {
    const scratches = i < 3 ? forwards.slice(-5).map(p => p.id) : ids;
    const clubs = current.clubs.map(c => c.id === team.id ? { ...c, players, scratches } : c);
    current = simUntil({ ...current, clubs }, fakeSim(), 'nextUserGame');
  }
  settled = loadFromJson(saveToJson(current));
}, 60_000);

it('settles the same shortfall with different private weight, re-signing consequences and recovery dates', () => {
  const roles = settled.talk!.roles!;
  expect(roles.every(r => r.outcome === 'broken' && r.dressed === 3)).toBe(true);
  expect(new Set(ids.map(id => standingWith(settled, 'player:' + id))).size).toBe(5);
  expect(changes(settled)).toEqual([-1, 0, -2, -1, -1]);
  expect(changes({ ...settled, season: '2028-29' })).toEqual([-1, 0, -1, -1, -1]);
  expect(changes({ ...settled, season: '2029-30' })).toEqual([-1, 0, -1, -1, 0]);
  expect(changes({ ...settled, season: '2030-31' })).toEqual([0, 0, -1, -1, 0]);
  expect(changes({ ...settled, season: '2031-32' })).toEqual([0, 0, 0, 0, 0]);
  const without = { ...settled, talk: { ...settled.talk!, roles: undefined } };
  expect(ids.map(id => moodOf(without, id))).toEqual([0, 0, -1, 1, 0]);
  expect(ids.map(id => moodOf(settled, id))).toEqual([-1, 0, -2, 0, -1]);
  expect(changes({ ...settled, userClub: 'VAN' })).toEqual([0, 0, 0, 0, 0]);
});

it('freezes evidence from the last appearance before the seven games out, apart from any prose', () => {
  const replies = settled.talk!.messages.filter(m => m.voice?.event === 'promise-broken');
  expect(replies).toHaveLength(5);
  expect(new Set(replies.map(m => m.voice!.intent)).size).toBe(5);
  for (const m of replies) {
    expect(m.voice!.facts).toMatchObject({
      playedLast: false, dressed: 3, games: 10, promised: 6,
      healthyGamesOutSince: 7, lastAppearanceTOI: '16:40', lastAppearanceShots: 3,
    });
    expect(JSON.stringify(m.voice)).not.toContain(m.text);
  }
  const rewritten = { ...settled, talk: { ...settled.talk!, messages: replies.map(m => ({ ...m, ai: 'Other words' })) } };
  expect(changes(rewritten)).toEqual(changes(settled));
});

it('weighs earlier conduct by this GM and the size of the miss, without applying excuses or future outcomes', () => {
  const r = settled.talk!.roles![0]!;
  const previous = { ...r, season: '2026-27' };
  const react = (prior: RolePromise) => promiseReaction({ ...settled, talk: { ...settled.talk!, roles: [prior, r] } }, r);
  const base = promiseReaction(settled, r);
  expect(react(previous).weight).toBeLessThan(base.weight);
  expect(react(previous).seasons).toBeGreaterThan(base.seasons);
  expect(react({ ...previous, outcome: 'kept', dressed: 6 }).weight).toBeGreaterThan(base.weight);
  expect(react({ ...previous, outcome: 'excused' })).toEqual(base);
  expect(react({ ...previous, team: 'VAN' })).toEqual(base);
  expect(react({ ...previous, season: '2028-29' })).toEqual(base);
  expect(promiseReaction(settled, { ...r, dressed: 5 }).weight).toBeGreaterThan(base.weight);
  expect(promiseReaction(settled, { ...r, dressed: 0 }).seasons).toBeGreaterThan(base.seasons);
});

it('does not reset a repeat disappointment when the first record ages out of an older save', () => {
  const first = settled.talk!.roles![0]!;
  const second = { ...first, season: '2028-29', date: '2028-10-01', settled: '2028-11-01' };
  const summer = { ...settled, season: '2030-31', talk: { ...settled.talk!, roles: [first, second] } };
  const before = promiseReaction(summer, second);
  expect(before.seasons).toBe(4);
  const roles = carryRoles(summer, 2031);
  expect(roles).toEqual([{ ...second, previousPromise: 'broken' }]);
  const next = loadFromJson(saveToJson({ ...summer, talk: { ...summer.talk, roles } }));
  const retained = next.talk!.roles![0]!;
  expect(promiseReaction(next, retained)).toEqual(before);
  expect(roleMood({ ...next, season: '2031-32' }, first.id)).toBe(-1);
  expect(carryRoles(next, 2032)).toEqual([]);
  // Without the first record there is no basis to reconstruct it.
  const single = { ...summer, talk: { ...summer.talk, roles: [second] } };
  expect(carryRoles(single, 2031)).toEqual([second]);
  expect(roleMood({ ...single, season: '2031-32' }, first.id)).toBe(0);
});
