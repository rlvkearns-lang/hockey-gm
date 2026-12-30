import { expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import { draftPick, draftSim, loadFromJson, newLeague, publicRank, saveToJson, type LeagueFile, type LeagueState } from '@hockey/league';
import { rememberPublicPicks, socialPosts } from './social';

// Short order, real class and public ranking. Leave the last pick open to avoid running a summer.
const fresh = newLeague(leagueJson as unknown as LeagueFile, 'VAN', 7, { growth: true });
const order = publicRank(fresh, 2027);
const board = (teams: string[], year = 2027): LeagueState => ({
  ...fresh, start: `${year}-06-20`, day: 1,
  draft: { year, at: 0, auto: false, done: false, lottery: [],
    picks: teams.map((club, i) => ({ round: 1, overall: i + 1, club, prospect: null })) },
});
const posts = (s: LeagueState) => socialPosts(s, 20);

it('keeps the public post with the pick when a batch of picks, a reload and then a new season replace the board', () => {
  const before = board(['TOR', 'NYR', 'VAN', 'DAL']);
  expect(posts(rememberPublicPicks(before, before))).toEqual([]);
  const picked = draftSim(before, 'mine');
  const one = rememberPublicPicks(draftSim(before, 'next'), before);
  const batch = rememberPublicPicks(picked, before);
  expect(batch.publicPicks).toEqual(rememberPublicPicks(draftSim(one, 'next'), one).publicPicks);
  const first = batch.publicPicks![0]!;
  expect(first).toMatchObject({ overall: 1, year: 2027, rank: order.indexOf(first.id) + 1, team: 'TOR', date: '2027-06-21' });
  const original = posts(batch).find(p => p.id === 'pick:2027:1')!;
  expect(original).toMatchObject({ handle: first.handle, text: first.text, date: first.date, mine: false });
  expect(original.text).toContain(first.name);
  expect(rememberPublicPicks(batch, before)).toBe(batch);
  expect(before.publicPicks).toBeUndefined();
  const loaded = loadFromJson(saveToJson(batch));
  expect(posts(loaded)).toEqual(posts(batch));
  const next = { ...loaded, season: '2027-28', start: '2027-10-01', draft: null, prospects: [], news: [] };
  expect(posts(next)).toContainEqual(original);
  expect(posts({ ...next, publicPicks: undefined })).toEqual([]);
});

it('only a selection since the loaded clock can earn a take, independent of private talk', () => {
  const before = draftSim(board(['TOR', 'VAN', 'DAL']), 'mine');
  const picked = draftPick(before, order[20]!);
  const saved = rememberPublicPicks(picked, before);
  expect(saved.publicPicks).toHaveLength(1);
  const call = saved.publicPicks![0]!;
  expect(call).toMatchObject({ rank: 21, overall: 2, team: 'VAN', handle: '@PuckOverGlass' });
  const talk = { interviews: [{ reply: 'Private' }], messages: [{ text: 'Private' }] } as unknown as LeagueState['talk'];
  const privateCopy = rememberPublicPicks({ ...picked, talk }, { ...before, talk });
  expect(posts(privateCopy)).toEqual(posts(saved));
  expect(posts(saved)[0]!.text).toContain('Ranked 21');
  expect(posts(saved)[0]!.text).not.toMatch(/Private|undefined|[{}]/);
  expect(posts(saved)[0]!.text.length).toBeLessThanOrEqual(120);

  const later = { ...board([], 2030), publicPicks: saved.publicPicks, prospects: [] };
  expect(posts(later)).toEqual([]);
  const played = { ...later, careers: { [call.id]: { r: [
    [2027, 'VAN', 5, 0, 0, 0, 0, 0, 0], [2029, 'VAN,SEA', 57, 2, 3, 0, 0, 0, 0],
  ], p: [[2027, 'VAN', 6, 0, 0, 0, 0, 0, 0]] } } } as LeagueState;
  expect(posts(played)).toEqual([expect.objectContaining({ handle: call.handle, mine: true, date: '2030-06-21' })]);
  expect(posts(played)[0]!.text).toContain(call.name);
  expect(posts(played)[0]!.text).toContain("He's played 62. I owe VAN an apology.");
  expect(posts({ ...played, draft: board([], 2031).draft })).toEqual([]);
});

it('scores the first pick on his own position and waits for a real NHL season', () => {
  const before = board(['VAN', 'TOR']);
  const goalie = fresh.prospects!.find(p => p.position === 'G' && order.includes(p.id))!;
  const taken = rememberPublicPicks(draftPick(before, goalie.id), before);
  expect(posts(taken)[0]!.text).toContain('15 wins');
  const later: LeagueState = { ...board([], 2028), publicPicks: taken.publicPicks, careers: {
    [goalie.id]: { r: [], p: [[2027, 'VAN', 17, 15, 2, 0, 512, 30, 2, 60000]] },
  } };
  expect(posts(later)).toEqual([]);
  later.careers![goalie.id]!.r.push([2027, 'VAN', 30, 11, 17, 2, 857, 71, 2, 100000]);
  expect(posts(later)[0]!.text).toContain('11 in 30 games. Got ahead of myself.');
  expect(posts(later)[0]!.handle).toBe(posts(taken)[0]!.handle);
});

it('keeps a late home pick but judges his games in one season, not his three-year sum', () => {
  const before = draftSim(board(['TOR', 'VAN', 'DAL']), 'mine');
  const second = before.draft!.picks[1]!;
  second.round = 2;
  second.overall = 34;
  const id = order.slice(31, 38).find(pid => before.prospects!.some(p => p.id === pid && p.position !== 'G' && !p.club))!;
  const picked = rememberPublicPicks(draftPick(before, id), before);
  expect(posts(picked)[0]!.text).toContain('50 NHL games in a season');
  const later: LeagueState = { ...board([], 2030), publicPicks: picked.publicPicks, careers: {
    [id]: { r: [[2028, 'VAN', 28, 2, 0, 0, 0, 0, 0], [2029, 'VAN', 41, 3, 0, 0, 0, 0, 0]], p: [] },
  } };
  expect(posts(later)[0]!.text).toContain('his best is 41.');
  const old = { ...later, publicPicks: picked.publicPicks!.map(t => ({ ...t, text: 'A different prediction' })) };
  expect(posts(old)).toEqual([]);
});

it('rejects an incomplete public post before a saved career reaches the ticker', () => {
  const before = board(['TOR', 'VAN']);
  const saved = rememberPublicPicks(draftSim(before, 'next'), before);
  const broken = JSON.parse(saveToJson(saved));
  delete broken.publicPicks[0].handle;
  expect(() => loadFromJson(JSON.stringify(broken))).toThrow('damaged save: publicPicks');
});
