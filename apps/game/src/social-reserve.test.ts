import { expect, it } from 'vitest';
import { loadFromJson, newLeague, recallsFor, saveToJson, simUntil } from '@hockey/league';
import { prepareReserves } from '@hockey/league/src/medical-roster';
import { simulateQuick } from '@hockey/sim';
import { leagueFile } from './league-file';
import { socialPosts } from './social';

function shortHanded(goalies: boolean, seed = 43) {
  const st = newLeague(leagueFile, 'TOR', seed, { injuries: true });
  const team = st.clubs.find(c => c.id === 'TOR')!;
  const out = goalies ? team.players.filter(p => p.position === 'G')
    : team.players.filter(p => ['C', 'LW', 'RW'].includes(p.position)).slice(9);
  const h = st.health!;
  for (const p of out) {
    h.latest[p.id] = h.cases.length;
    h.cases.push({ id: p.id, name: p.name, team: team.id, season: st.season, game: 'earlier',
      day: 0, period: 1, elapsed: 1, kind: goalies ? 'save' : 'hit', other: 'opponent',
      region: 'Lower body', diagnosis: 'Private diagnosis', cleared: 1, missed: [] });
  }
  prepareReserves(st, team);
  return { st, team, players: recallsFor(st, team) };
}

it.each([
  [7, 'fight'], [97, 'ps'], [128, 'eject'],
] as const)('uses the actual skater from the full game after his return (seed %i, %s)', (seed, kind) => {
  const { st, team, players } = shortHanded(false, seed);
  const night = simUntil(st, simulateQuick, 'nextUserGame');
  const item = night.news.find(n => n.kind === 'result')!;
  const back = loadFromJson(saveToJson({ ...night, day: 1 }));
  const box = back.results[item.game!]!;
  if (box.trimmed) throw new Error('expected the full opener');
  const r = box.result;
  const id = kind === 'ps' ? r.goals.find(g => g.penaltyShot)?.scorer
    : r.penalties.find(p => p.side === 'home' && (kind === 'fight' ? p.kind === 'fight' : p.ejected))?.player;
  const skater = players.find(p => p.id === id)!;
  expect(skater).toBeDefined();
  expect(recallsFor(back, team).map(p => p.id)).not.toContain(id);
  const event = () => socialPosts(back, 20).find(p => p.id === kind + ':' + item.game);
  expect(event()?.text).toContain(skater.name);
  expect(JSON.stringify(event())).not.toMatch(/Private diagnosis|Lower body|emergency-/);
  expect(socialPosts(back, 20)).toEqual(socialPosts(night, 20));

  // Neither a reserve ID on the wrong team nor a name without a game
  // appearance gives the ticker permission to attribute the play.
  const line = r.skaters.find(p => p.id === id)!;
  line.side = 'away';
  expect(event()).toBeUndefined();
  r.skaters = r.skaters.filter(p => p.id !== id);
  expect(event()).toBeUndefined();
});

it('keeps the first star and shutout after a goalie returns to the minors and the game reloads', () => {
  const { st, team, players } = shortHanded(true);
  const night = simUntil(st, simulateQuick, 'nextUserGame');
  const item = night.news.find(n => n.kind === 'shutout' && n.club === 'TOR')!;
  const goalie = players.find(p => p.id === item.player)!;
  const posts = socialPosts(night, 20);
  const star = posts.find(p => p.id === 'star:' + item.game)!;
  expect(star.text).toContain(goalie.name);
  expect(star.text).toContain('Maple Leafs');
  expect(posts.find(p => p.id.startsWith('shutout:'))!.text).toContain(goalie.name);
  expect(JSON.stringify(posts)).not.toMatch(/Private diagnosis|Lower body/);
  expect(posts.map(p => p.text).join(' ')).not.toContain('emergency-');
  const back = loadFromJson(saveToJson({ ...night, day: 1 }));
  expect(recallsFor(back, team).some(p => p.id === goalie.id)).toBe(false);
  expect(socialPosts(back, 20)).toEqual(posts);
  const spare = players.find(p => p.position === 'G' && p.id !== goalie.id)!;
  const uncredited = { ...item, player: spare.id };
  expect(socialPosts({ ...back, news: [uncredited] }, 10)).toEqual([]);
  expect(socialPosts({ ...back, news: [{ ...item, text: 'shootout loss' }] }, 10)).toEqual([]);
  expect(socialPosts({ ...back, news: [{ ...item, kind: 'milestone', text: 'wins his 20th game' }] }, 10)).toEqual([]);
  expect(socialPosts({ ...back, userClub: 'MTL', news: [item] }, 10)).toEqual([]);
  const box = back.results[item.game!]!;
  const { score, winner, decidedIn, periods, goals, stars, seed } = box.result;
  back.results[box.id] = { id: box.id, trimmed: true, result: { score, winner, decidedIn, periods, goals, stars, seed } };
  expect(socialPosts(back, 20)).toEqual(posts);
  for (const relief of [[null!], [[goalie.id, spare.id] as [string, string]]]) {
    const trimmed = back.results[box.id]!;
    if (trimmed.trimmed) trimmed.relief = relief;
    expect(socialPosts({ ...back, news: [item] }, 10)).toEqual([]);
  }
});

it('matches a hat trick to the scorer and his team even after the box is trimmed', () => {
  const { st, players } = shortHanded(false);
  const p = players.find(p => p.position !== 'G')!;
  const slot = st.schedule.find(g => g.home === 'TOR')!;
  const game = slot.id;
  const goals = [1, 2, 3].map(period => ({
    period, side: 'home' as const, clock: 123, scorer: p.id, assists: [],
    kind: 'wrist' as const, emptyNet: false, strength: 'even' as const,
  }));
  st.results[game] = { id: game, trimmed: true, result: { seed: 1, periods: 3, goals,
    score: { home: 3, away: 0 }, winner: 'home', decidedIn: 'regulation', stars: [p.id] } };
  const news = { kind: 'hatTrick' as const, game, player: p.id, day: slot.day, date: slot.date,
    club: 'TOR', text: p.name + ' scores a hat trick for the Toronto Maple Leafs' };
  const saved = loadFromJson(saveToJson({ ...st, day: 10, news: [news] }));
  expect(socialPosts(saved, 10)[0]!.text).toContain(p.name);
  expect(socialPosts({ ...saved, news: [{ ...news, text: p.name + ' scores 4 goals' }] }, 10)).toEqual(socialPosts(saved, 10));
  expect(socialPosts({ ...saved, userClub: 'MTL', news: [{ ...news, club: 'MTL' }] }, 10)).toEqual([]);
  expect(socialPosts({ ...saved, news: [] }, 10)).toEqual([]);
});
