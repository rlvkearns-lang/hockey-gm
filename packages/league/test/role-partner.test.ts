import { expect, it } from 'vitest';
import careers from '@hockey/data/careers.json';
import type { SimUnit } from '@hockey/sim';
import { coachSetup } from '../src/coach';
import { newLeague } from '../src/season';
import { rolePartner } from '../src/role-partner';
import type { RolePromise } from '../src/role-promise';
import type { CareersFile, LeagueState } from '../src/types';
import { fakeSim, leagueFile } from './helpers';

const base = newLeague(leagueFile(), 'VAN', 7);
const team = base.clubs.find(c => c.id === base.userClub)!;
const setup = (club: typeof team) => coachSetup(club, { backToBack: false, gameSeed: 7 });
const home = setup(team), away = setup(base.clubs.find(c => c.id === 'EDM')!);
const result = fakeSim()({ home, away, seed: 7, kind: 'regular' });
const [kid, vet, wing, other] = home.lines.forwards.flat() as [string, string, string, string];
const [left, right] = home.lines.defence.flat() as [string, string];
const role: RolePromise = { id: kid, name: 'Rookie', team: team.id, season: base.season, date: base.start,
  games: Array.from({ length: 10 }, (_, i) => String(i)), played: 10, dressed: 6, outcome: 'kept' };
const unit = (seconds: number, ...ids: string[]): SimUnit =>
  ({ ids, seconds, attemptsFor: 0, attemptsAgainst: 0, goalsFor: 0, goalsAgainst: 0 });

function run(units = [unit(110, kid, vet, wing), unit(90, kid, vet, other)]): LeagueState {
  const schedule = [0, 3, 7].map((day, i) => ({ day, id: String(i), date: base.start, home: team.id, away: away.id }));
  const results = Object.fromEntries(schedule.map(({ id }) => [id, { id, result: { ...result, units } }]));
  return { ...base, day: 8, careerBase: { [vet]: [200, 0, 0], [wing]: [199, 0, 0], [right]: [250, 0, 0] }, schedule, results };
}

it('counts a game once even if the other wing changes and requires three games a week apart and ten minutes', () => {
  const st = run();
  expect(rolePartner(st, role)).toEqual({ id: vet, name: team.players.find(p => p.id === vet)!.name, games: 3, seconds: 600 });
  expect(rolePartner(run([unit(199, kid, vet, wing)]), role)).toBeUndefined();
  expect(rolePartner({ ...st, schedule: st.schedule.map(g => ({ ...g, day: Math.min(6, g.day) })) }, role)).toBeUndefined();
  expect(rolePartner({ ...st, careerBase: { [vet]: [199, 0, 0] } }, role)).toBeUndefined();
  const split = run([unit(200, kid, vet, wing), unit(200, kid, vet, other)]);
  expect(rolePartner(split, { ...role, games: role.games.filter(id => id !== '1') })).toBeUndefined();
  split.schedule[0]!.day = 1;
  expect(rolePartner(split, role)).toBeUndefined();
});

it('uses the most shared seconds then stable player ID, and separates defence pairs from forwards', () => {
  const st = run([unit(200, kid, vet, wing), unit(90, kid, other, wing)]);
  st.careerBase![wing] = [220, 0, 0];
  expect(rolePartner(st, role)?.id).toBe(wing);
  const tie = run([unit(200, kid, vet, wing)]);
  tie.careerBase![wing] = [220, 0, 0];
  expect(rolePartner(tie, role)?.id).toBe([vet, wing].sort()[0]);
  expect(rolePartner(run([unit(250, left, right)]), { ...role, id: left })).toMatchObject({ id: right, games: 3, seconds: 750 });
  expect(rolePartner(run([unit(250, kid, right, wing)]), role)).toBeUndefined();
});

it('uses completed NHL careers instead of adding or substituting the growth sample', () => {
  const { careerBase, gamesBefore } = newLeague(leagueFile(), team.id, 7, { growth: true, careers: careers as unknown as CareersFile });
  const st = { ...run(), careerBase, gamesBefore };
  const veteran = team.players.find(p => p.id === vet)!;
  const sample = veteran.real!.gp;
  expect(sample).toBeLessThan(200);
  expect(careerBase![vet]![0]).toBeGreaterThan(200);
  expect(rolePartner(st, role)?.id).toBe(vet);
  // A growth counter over 200 cannot make up for a shorter or missing career.
  const short = { ...st, careerBase: { [vet]: [199, 0, 0] }, gamesBefore: { [vet]: sample + 199 } };
  expect(rolePartner(short, role)).toBeUndefined();
  expect(rolePartner({ ...short, careerBase: undefined }, role)).toBeUndefined();
});

it('does not reconstruct shared minutes from a missing, trimmed or older box, the wrong side or another season', () => {
  const st = run([unit(400, kid, vet, wing)]);
  delete st.results['1'];
  expect(rolePartner(st, role)).toBeUndefined();
  st.results['1'] = { id: '1', result };
  expect(rolePartner(st, role)).toBeUndefined();
  st.results['1'] = { id: '1', trimmed: true, result: run().results['1']!.result };
  expect(rolePartner(st, role)).toBeUndefined();
  st.results['1'] = { id: '1', result: { ...result, units: [unit(400, kid, vet, wing)],
    skaters: result.skaters.map(s => s.id === vet ? { ...s, side: 'away' } : s) } };
  expect(rolePartner(st, role)).toBeUndefined();
  expect(rolePartner(run(), { ...role, season: '2021-22' })).toBeUndefined();
  expect(rolePartner(run(), { ...role, outcome: 'broken' })).toBeUndefined();
});

it('excludes departed and currently injured partners', () => {
  const st = run();
  expect(rolePartner({ ...st, clubs: [{ ...team, players: team.players.filter(p => p.id !== vet) }] }, role)).toBeUndefined();
  st.health = { cases: [{ id: vet, name: 'Veteran', team: team.id, season: st.season, game: '2', day: 7,
    period: 3, elapsed: 900, other: 'opponent', kind: 'block', region: 'Lower body', diagnosis: 'Bruise', cleared: 10, missed: [] }],
    latest: { [vet]: 0 }, reserves: {} };
  expect(rolePartner(st, role)).toBeUndefined();
  expect(rolePartner({ ...st, day: 10 }, role)?.id).toBe(vet);
});

it('only counts a returning teammate’s current stint', () => {
  const st = run();
  st.trade = { picks: [], offers: [], block: [], done: [], refused: { day: -1, keys: [] }, next: 1,
    got: { [vet]: { from: away.id, day: 2, season: st.season } } };
  expect(rolePartner(st, role)).toBeUndefined();
});
