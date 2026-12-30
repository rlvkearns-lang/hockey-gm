import { beforeAll, describe, expect, it } from 'vitest';
import { interviewTurn, interviewView, loadFromJson, newLeague, saveToJson, simUntil, type LeagueState, type LeaguePlayer } from '../src/index';
import { arrive } from '../src/rookies';
import { promiseRole, roleMood, roleOffer, roleStatus, settleRoles } from '../src/role-promise';
import { fakeSim, leagueFile } from './helpers';

let st: LeagueState, kid: LeaguePlayer, id: string;
const reload = (s: LeagueState) => loadFromJson(saveToJson(s));
const play = (s: LeagueState, n: number) => {
  for (let i = 0; i < n; i++) s = simUntil(s, fakeSim(), 'nextUserGame');
  return s;
};
function sit(s: LeagueState, scratched: boolean): LeagueState {
  return { ...s, clubs: s.clubs.map(c => c.id === s.userClub ? { ...c, scratches: scratched ? [id] : [] } : c) };
}
const promise = (s: LeagueState) => promiseRole(s, id, roleOffer(s, id)!.key);
const role = (s: LeagueState) => s.talk?.roles?.[0];
const thread = (s: LeagueState) => s.talk!.messages.filter(m => m.who === 'player:' + id);

beforeAll(() => {
  // Interview a generated centre, then put him on the next year's roster using
  // the arrival code. He replaces a regular so the same slot can be tested both ways.
  const old = newLeague(leagueFile(), 'VAN', 7, { growth: true, talk: true });
  const p = old.prospects!.find(q => q.club === null && q.position === 'C')!;
  id = p.id;
  const prior = interviewTurn(old, id, interviewView(old, p).choices[0]!.key);
  const next = newLeague({ ...leagueFile(), season: '2027-28', schedule: null }, 'VAN', 7);
  const team = next.clubs.find(c => c.id === next.userClub)!;
  kid = arrive({ ...p, picked: [1, 5], club: team.id }, team, next.season, next.seed);
  const players = [kid, ...team.players.filter(q => q.position === 'G' || q.position.endsWith('D')),
    ...team.players.filter(q => q.position !== 'G' && !q.position.endsWith('D')).slice(0, 11)];
  st = sit({ ...next, talk: prior.talk, clubs: next.clubs.map(c => c === team ? { ...team, players } : c) }, true);
});

describe('giving a young skater a run', () => {
  it('does not base a promise on a meeting that has not happened yet', () => {
    const mixed = reload(st);
    const first = mixed.talk!.interviews!.find(r => r.id === id)!.turns[0]!;
    first.date = '2099-01-01';
    const later = reload(mixed);
    expect(roleOffer(later, id)).toBeUndefined();
    expect(promiseRole(later, id, roleOffer(st, id)!.key)).toBe(later);
    expect(later.talk!.interviews![0]!.turns[0]).toEqual(first);
  });

  it('requires the interview and a real opening, ten games left and a current offer', () => {
    expect(kid).toMatchObject({ nhlId: 0, real: null });
    const offer = roleOffer(st, id)!;
    expect(offer.label).toContain('six');
    expect(roleOffer(sit(st, false), id)).toBeUndefined();
    expect(roleOffer({ ...st, talk: { ...st.talk!, interviews: undefined } }, id)).toBeUndefined();
    expect(roleOffer({ ...st, phase: 'playoffs' }, id)).toBeUndefined();
    expect(roleOffer({ ...st, gamesBefore: { [id]: 100 } }, id)).toBeUndefined();
    const remaining = st.schedule.filter(g => g.away === st.userClub || g.home === st.userClub);
    expect(roleOffer({ ...st, schedule: remaining.slice(-9) }, id)).toBeUndefined();
    expect(roleOffer({ ...st, schedule: remaining.slice(-10) }, id)).toBeDefined();
    const later = { ...st, day: st.day + 1 };
    expect(promiseRole(later, id, offer.key)).toBe(later);
    expect(promiseRole(st, id, 'made up')).toBe(st);
    const agreed = promise(st);
    expect(roleOffer(agreed, id)).toBeUndefined();
    expect(promiseRole(agreed, id, offer.key)).toBe(agreed);
    expect(thread(agreed).map(m => m.from)).toEqual(['me', 'them']);
    expect(thread(agreed)[0]?.text).toBe(offer.label);
    expect(st.talk?.roles).toBeUndefined();
    expect(thread(st)).toEqual([]);
    expect(settleRoles(st)).toBe(st);
    expect(roleMood(st, id)).toBe(0);
  });

  it('counts only future boxes, including across save, reload and a game on an open day', () => {
    const before = sit(play(st, 3), false);
    const agreed = promise(before);
    expect(role(agreed)!.games.every(g => !agreed.results[g])).toBe(true);
    const half = play(agreed, 5);
    expect(role(half)).toMatchObject({ dressed: 5, played: 5 });
    expect(roleStatus(half, id)).toContain('5 of 5');
    expect(roleMood(half, id)).toBe(0);
    expect(settleRoles(half)).toBe(half);
    const kept = play(sit(play(reload(half), 1), true), 4);
    expect(role(kept)).toMatchObject({ dressed: 6, played: 10, outcome: 'kept' });
    expect(kept.talk!.memory['player:' + id]).toMatchObject([{ what: 'keptRole' }]);
    expect(roleMood(reload(kept), id)).toBe(1);
    expect(roleMood({ ...kept, season: '2029-30' }, id)).toBe(1);
    expect(roleMood({ ...kept, season: '2030-31' }, id)).toBe(0);
    expect(roleStatus({ ...kept, season: '2028-29' }, id)).toBeUndefined();
    expect(role(agreed)).toMatchObject({ dressed: 0, played: 0 });
  });

  it('remembers a broken promise without changing game results, sending news or stopping the sim', () => {
    const skipped = play(st, 10);
    const broken = play(promise(st), 10);
    expect(broken.results).toEqual(skipped.results);
    expect(broken.news).toEqual(skipped.news);
    expect(role(skipped)).toBeUndefined();
    expect(role(broken)).toMatchObject({ dressed: 0, played: 10, outcome: 'broken' });
    expect(broken.talk!.memory['player:' + id]).toMatchObject([{ what: 'brokeRole' }]);
    expect(thread(broken)).toHaveLength(3);
    expect(roleMood({ ...broken, season: '2030-31' }, id)).toBe(-1);
    expect(roleMood({ ...broken, season: '2031-32' }, id)).toBe(0);
    expect(settleRoles(broken)).toBe(broken);
    expect(roleOffer(broken, id)).toBeUndefined();
    expect(roleMood({ ...broken, userClub: 'SEA' }, id)).toBe(0);
  });

  it('ends the commitment on departure without inventing words for the GM or blaming the player', () => {
    const agreed = play(promise(st), 2);
    const traded = settleRoles({ ...agreed, clubs: agreed.clubs.map(c => c.id === 'SEA' ? { ...c, players: [...c.players, kid] }
      : c.id === st.userClub ? { ...c, players: c.players.filter(p => p.id !== id) } : c) });
    expect(role(traded)).toMatchObject({ dressed: 0, played: 2, outcome: 'traded' });
    expect(thread(traded)).toEqual(thread(agreed));
    expect(traded.talk!.memory['player:' + id]).toBeUndefined();
    expect(roleMood(traded, id)).toBe(0);
    expect(settleRoles(traded)).toBe(traded);
  });
});

it('uses the prior verdict at both ends of a new promise without needing the earlier conversation', () => {
  const first = { ...role(play(promise(st), 10))!, season: '2026-27', date: '2026-10-10', settled: '2026-11-05' };
  const second = promise({ ...st, talk: { ...st.talk!, roles: [first] } });
  expect(second.talk!.roles!.at(-1)?.previousPromise).toBe('broken');
  const again = play(reload(second), 10);
  expect(thread(again).filter(m => m.voice).map(m => m.voice!.facts.previousPromise)).toEqual(['broken', 'broken']);
  const other = promise({ ...st, talk: { ...st.talk!, roles: [{ ...first, team: 'NYI' }] } });
  expect(thread(other).at(-1)?.voice?.facts).not.toHaveProperty('previousPromise');
}, 60_000);
