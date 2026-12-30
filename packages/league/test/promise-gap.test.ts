import { beforeAll, expect, it } from 'vitest';
import { interviewTurn, interviewView, loadFromJson, newLeague, saveToJson, seasonLines, simUntil, type LeagueState } from '../src/index';
import { promiseRole, roleOffer, type RolePromise } from '../src/role-promise';
import { arrive } from '../src/rookies';
import type { CareerBook, SkaterLine } from '../src/types';
import { fakeSim, leagueFile } from './helpers';

let ready: LeagueState, first: RolePromise, id: string;
const line = (year = 2028, team = 'VAN', gp = 12): SkaterLine => [year, team, gp, 1, 2, -3, 4, 15, 6000.5];
const archive = (...r: CareerBook['r']) => ({ [id]: { r, p: [line(2028, 'VAN', 5)] } });
const facts = (st: LeagueState) => st.talk!.messages.at(-1)!.voice!.facts;
function offer(changes: Partial<LeagueState> = {}, roles = [first]) {
  const st = { ...ready, ...changes, talk: { ...ready.talk!, roles } };
  return promiseRole(st, id, roleOffer(st, id)!.key);
}
function play(st: LeagueState, games: number) {
  for (let i = 0; i < games; i++) st = simUntil(st, fakeSim(), 'nextUserGame');
  return st;
}
function noGap(st: LeagueState) {
  expect(facts(st)).not.toHaveProperty('interveningSeason');
  expect(facts(st)).not.toHaveProperty('interveningGP');
}

beforeAll(() => {
  const draft = newLeague(leagueFile(), 'VAN', 7, { growth: true, talk: true });
  const p = draft.prospects!.find(q => q.club === null && q.position === 'C')!;
  id = p.id;
  const { talk } = interviewTurn(draft, id, interviewView(draft, p).choices[0]!.key);
  const season = (season: string, sit: boolean) => {
    const st = newLeague({ ...leagueFile(), season, schedule: null }, 'VAN', 7);
    const team = st.clubs.find(c => c.id === st.userClub)!;
    const kid = arrive({ ...p, picked: [1, 5], club: team.id }, team, season, st.seed);
    const players = [kid, ...team.players.filter(q => q.position === 'G' || q.position.endsWith('D')),
      ...team.players.filter(q => q.position !== 'G' && !q.position.endsWith('D')).slice(0, 11)];
    const clubs = st.clubs.map(c => c === team ? { ...team, players, scratches: sit ? [id] : [] } : c);
    return { ...st, clubs, talk };
  };
  const debut = season('2027-28', true);
  const agreed = promiseRole(debut, id, roleOffer(debut, id)!.key);
  first = play(agreed, 10).talk!.roles![0]!;
  const middle = play(season('2028-29', false), 12);
  const regular = seasonLines(middle)[id]!.r;
  expect(regular[0]!.slice(0, 3)).toEqual([2028, 'VAN', 12]);
  ready = { ...season('2029-30', true), careers: archive(...regular), gamesBefore: { [id]: 17 } };
}, 30_000);

it('keeps full-season GP separate from either ten, playoff appearances and career totals after reload', () => {
  const expected = { previousSeason: '2027-28', previousDressed: 0, interveningSeason: '2028-29', interveningGP: 12 };
  const made = offer();
  expect(facts(made)).toMatchObject(expected);
  const settled = play(loadFromJson(saveToJson(made)), 10);
  expect(facts(settled)).toMatchObject({ ...expected, games: 10, dressed: 0 });
  const missing = play(offer({ careers: undefined }), 10);
  noGap(missing);
  expect(missing.talk!.memory).toEqual(settled.talk!.memory);
  expect(missing.talk!.roles).toEqual(settled.talk!.roles);
  expect(missing.news).toEqual(settled.news);
});

it('requires a verified earlier tally and uses only last season even with two seasons in between', () => {
  noGap(offer({}, []));
  noGap(offer({}, [first, first]));
  noGap(offer({}, [{ ...first, played: 9 }]));
  noGap(offer({}, [{ ...first, season: '2028-29', date: '2028-10-07', settled: '2028-11-01' }]));
  const later = { season: '2030-31', start: '2030-10-07' };
  noGap(offer(later));
  const made = offer({ ...later, careers: archive(line(), line(2029, 'VAN', 84)) }, [{ ...first, outcome: 'kept', dressed: 7 }]);
  expect(facts(made)).toMatchObject({ previousDressed: 7, interveningSeason: '2029-30', interveningGP: 84 });
});

it('withholds ambiguous or missing regular lines while retaining the old commitment', () => {
  for (const careers of [
    undefined, {}, { other: archive(line())[id]! }, archive(), archive(line(2027)), archive(line(2029)),
    archive(line(), line()), archive(line(2028, 'SEA')), archive(line(2028, 'SEA,VAN')),
    archive([2028, 'VAN', 4, 2, 1, 1, 120, 6, 0, 12000]),
    ...[0, -1, NaN, 1.5, 85].map(gp => archive(line(2028, 'VAN', gp))),
    ...[null, [2028, 'VAN', 12], [2028, 'VAN', '12', 1, 2, 0, 0, 3, 500]].map(row => archive(row as SkaterLine)),
  ]) {
    const made = offer({ careers });
    noGap(made);
    expect(facts(made)).toMatchObject({ previousDressed: 0, previousSeason: '2027-28' });
  }
});

it('checks splits and transfers even when the combined line names just one team', () => {
  noGap(offer({ careerSplits: { [id]: [line()] } }));
  const trade = newLeague(leagueFile(), 'VAN', 7, { growth: true, market: true, trades: true }).trade!;
  const deal = { id: 1, from: 'SEA', to: 'VAN', season: '2028-29', date: '2028-11-02', day: 26,
    gives: [{ kind: 'player' as const, id, text: first.name }], gets: [] };
  noGap(offer({ trade: { ...trade, done: [deal] } }));
  noGap(offer({ trade: { ...trade, got: { [id]: deal } } }));
  noGap(offer({}, [first, { ...first, season: deal.season, outcome: 'traded' }]));
  noGap(offer({ history: [{ season: deal.season, champion: 'EDM', finalist: 'NYI', clubs: [], scorers: [], retired: [],
    moves: { trades: [deal], signings: [] } }] }));
  const unrelated = { ...deal, gives: [{ ...deal.gives[0]!, id: 'other' }] };
  expect(facts(offer({ careerSplits: { [id]: [line(2027)] }, trade: { ...trade, done: [unrelated] } }))).toHaveProperty('interveningGP', 12);
});
