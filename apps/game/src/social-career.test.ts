import { beforeAll, expect, it } from 'vitest';
import {
  careerBaseFrom, loadFromJson, makeRookie, newLeague, nextSeasonLabel, saveToJson, seasonLines, simUntil,
  type GoalieLine, type LeagueState,
} from '@hockey/league';
import { streamOf } from '@hockey/league/src/growth';
import { simulateQuick } from '@hockey/sim';
import { leagueFile } from './league-file';
import { socialPosts } from './social';

const id = 'p2017-77';
let night: LeagueState;
const headlines = (s: LeagueState) => socialPosts(s, 100)
  .filter(p => p.id.startsWith('milestone:') && p.id.includes(':' + id + ':')).map(p => p.text);

beforeAll(() => {
  // Controlled books, generated goalie and an actual regular-season decision.
  // Five previous 34-win seasons, plus 29 wins on this season's ledger.
  const s = newLeague(leagueFile, 'TOR', 7, { growth: true });
  const team = s.clubs.find(c => c.id === 'TOR')!;
  const goalie = makeRookie(streamOf(s.seed, id, 'goalie'), team.id, 'G', 90, id, s.season);
  team.players = team.players.filter(p => p.position !== 'G').concat({ ...goalie, age: 27 }, team.players.find(p => p.position === 'G')!);
  team.goalie = id;
  const r = Array.from({ length: 5 }, (_, i): GoalieLine => [2021 + i, team.id, 60, 34, 21, 5, 1800, 150, 3, 216000]);
  s.careers = { [id]: { r, p: [] } };
  s.careerBase = careerBaseFrom(s.clubs, undefined, s.careers);
  s.stats.regular.goalies[id] = { club: team.id, gp: 48, gs: 48, w: 29, l: 14, otl: 5, ga: 125, sa: 1470, sv: 1345, so: 2, toi: 172800 };
  night = simUntil(s, simulateQuick, 'nextUserGame');
  expect(night.stats.regular.goalies[id]!.w).toBe(30);
  const marks = night.news.filter(n => n.kind === 'milestone' && n.player === id);
  expect(marks).toHaveLength(2);
  expect(marks[0]!.game).toBe(marks[1]!.game);
});

it('credits a single result as both career win 200 and season win 30, including after reload', () => {
  const texts = headlines(night);
  expect(texts).toHaveLength(2);
  expect(texts.join(' ')).toContain('200 career wins');
  expect(texts.join(' ')).toContain('30 wins this season');
  expect(texts.join(' ')).not.toContain('200 wins this season');
  expect(headlines(loadFromJson(saveToJson(night)))).toEqual(texts);
});

it('cannot hide a missing earlier appearance behind the newly archived season during the draft or re-signing', () => {
  const s = loadFromJson(saveToJson(night));
  // Controlled summer. The regular book is already archived at draft time,
  // but gamesBefore does not advance until the market closes.
  s.phase = 'done';
  s.playoffs = { format: 'nhl', round: 4, rounds: 4, order: [], series: [], champion: 'EDM' };
  s.offseason = { season: s.season, next: nextSeasonLabel(s.season), champion: 'EDM', finalist: 'FLA',
    retired: [], risers: [], fallers: [], rookies: [], resigned: [], holes: [] };
  s.stats.playoffs.goalies[id] = { club: 'TOR', gp: 4, gs: 4, w: 0, l: 4, otl: 0, ga: 12, sa: 120, sv: 108, so: 0, toi: 14400 };
  const current = seasonLines(s)[id]!;
  s.careers![id]!.r.push(...current.r);
  s.careers![id]!.p.push(...current.p);
  s.careerBase = careerBaseFrom(s.clubs, undefined, s.careers);
  expect(s.careerBase[id]!.slice(0, 2)).toEqual([349, 200]);
  for (const step of ['season', 'resign', 'done'] as const) {
    s.draft = { year: 2027, lottery: [], picks: [], at: 0, auto: false, done: step === 'done' };
    s.market = { step, day: step === 'resign' ? 1 : 0, auto: false, directions: {}, bids: [], offers: [], signed: [], talks: [], unqualified: [] };
    s.gamesBefore[id] = step === 'done' ? 349 + 4 : 300;
    expect(headlines(loadFromJson(saveToJson(s))).join(' '), step).toContain('200 career wins');
    // An older save remembers another appearance but has no line for it.
    s.gamesBefore[id]++;
    const incomplete = headlines(loadFromJson(saveToJson(s))).join(' ');
    expect(incomplete, step).not.toContain('200 career wins');
    expect(incomplete, step).toContain('30 wins this season');
  }
});

it('keeps ordinary season news but refuses a career claim without the supporting books, decision or original evidence', () => {
  const wrongWinner = loadFromJson(saveToJson(night));
  const game = night.news.find(n => n.kind === 'milestone' && n.player === id)!.game!;
  const box = wrongWinner.results[game]!;
  if (box.trimmed) throw Error('expected a full box');
  box.result.goalies.find(g => g.id === id)!.decision = null;
  const short = loadFromJson(saveToJson(night));
  short.stats.regular.goalies[id]!.w--;
  const oldNews = night.news.map(({ kind, day, date, text, game, club, player }) => ({ kind, day, date, text, game, club, player }));
  for (const state of [wrongWinner, short, { ...night, news: oldNews }, { ...night, careerBase: {} },
    { ...night, careerBase: { [id]: [300, 169, 15] } }]) {
    const texts = headlines(state);
    expect(texts.join(' ')).not.toContain('200');
    expect(texts.join(' ')).toContain('30 wins this season');
  }
});
