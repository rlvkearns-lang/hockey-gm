/** Home panel headings link to Stats (and the division's name to Standings), set up for what was clicked. */
import { beforeAll, describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import type { LeagueFile } from '@hockey/league';
import type { FromWorker, HomeView, Request, StatsQuery } from '../protocol';
import { createHandler } from '../worker';
import { dateLong } from '../format';
import { homePage } from './home';
import { statsPage } from './stats';
import type { App } from './app';

const FILE = leagueJson as unknown as LeagueFile;
const handler = createHandler(undefined, FILE);
let id = 0;
const call = <T,>(msg: Request): T => {
  let reply: FromWorker | undefined;
  handler.handle({ ...msg, id: ++id } as never, (m) => { if (m.type === 'reply') reply = m; });
  if (reply === undefined || reply.type !== 'reply' || !reply.ok) throw new Error('no reply');
  return reply.data as T;
};
const get = <T,>(view: unknown) => call<T>({ type: 'get', view } as never);
const app = { client: { get: async (view: unknown) => get(view) }, summary: null, setSummary() {}, status() {}, refresh() {}, sim: async () => {} } as unknown as App;
let home: HomeView;
beforeAll(() => {
  call({ type: 'new', club: 'VAN', seed: 5 } as never);
  // Three weeks, more when an offer stops one: five games of his are needed.
  for (let i = 0; i < 3 || get<HomeView>({ kind: 'home' }).last5.games.length < 5; i++) call({ type: 'sim', stop: 'week' } as never);
  home = get<HomeView>({ kind: 'home' });
}, 120_000);

async function drawHome(): Promise<HTMLElement> {
  const root = document.createElement('div');
  document.body.replaceChildren(root);
  await homePage(app, root);
  return root;
}
/** The query the Stats page asks for when opened on `tab` after the click. */
async function statsAfter(tab: string): Promise<StatsQuery> {
  let q: StatsQuery | undefined;
  const spy = { ...app, client: { get: async (view: { kind: string; query?: StatsQuery }) => { if (view.kind === 'stats') q = view.query; return get(view); } } } as unknown as App;
  await statsPage(spy, document.createElement('div'), [tab]);
  return q!;
}
const link = (root: HTMLElement, text: string) => {
  const hs = [...root.querySelectorAll('h2')].filter((x) => x.textContent === text);
  expect(hs).toHaveLength(1);
  expect(hs[0]!.querySelectorAll('a')).toHaveLength(1);
  const a = hs[0]!.querySelector('a')!;
  expect(a.textContent).toBe(text);
  return a;
};

it('links each final to its own box and All scores to the date, skipping unfinished games', async () => {
  const date = '2026-10-10';
  const lastNight: HomeView['lastNight'] = { date, games: [
    { date, id: 'game/1', home: 'VAN', away: 'EDM', score: { home: 4, away: 3 }, decidedIn: 'overtime' },
    { date, id: 'game2', home: 'ANA', away: 'LAK', score: { home: 2, away: 3 }, decidedIn: 'shootout' },
    { date, id: 'later', home: 'BOS', away: 'OTT' },
  ] };
  const root = document.createElement('div');
  const client = { get: async () => ({ ...home, lastNight }) };
  await homePage({ ...app, client } as unknown as App, root);
  const games = [...root.querySelectorAll('.tk-games .tk-game')];
  expect(games.map(a => a.getAttribute('href'))).toEqual(['#/game/game%2F1', '#/game/game2']);
  expect(games.map(a => a.classList.contains('mine'))).toEqual([true, false]);
  expect(games.map(a => a.querySelector('small')?.textContent)).toEqual(['OT', 'SO']);
  expect(games.map(a => [...a.querySelectorAll('.tk-side')].map(t => t.textContent)))
    .toEqual([['VAN4', 'EDM3'], ['LAK3', 'ANA2']]);
  expect(root.querySelector('.ticker > .tk-label')?.getAttribute('datetime')).toBe(date);
  expect(root.querySelector('.ticker > .tk-all')?.getAttribute('href')).toBe('#/schedule/' + date);
});

it('opens the exact upcoming game day, even across months, naming both teams', async () => {
  const game = { id: 'next', date: '2026-11-02', away: 'SEA', home: 'VAN' };
  const matchup = { game, homeRecord: '6-3-1', awayRecord: '4-5-1' };
  const root = document.createElement('div');
  const client = { get: async () => ({ ...home, summary: { ...home.summary, date: '2026-10-31' }, matchup }) };
  await homePage({ ...app, client } as unknown as App, root);
  const link = root.querySelector('.next-game .ng-teams')!;
  expect(link.getAttribute('href')).toBe('#/schedule/' + game.date);
  const label = link.getAttribute('aria-label');
  for (const part of [dateLong(game.date), matchup.homeRecord, matchup.awayRecord, 'SEA', 'VAN']) expect(label).toContain(part);
});

it('distinguishes namesakes by position and club on scoring and leader links without widening rows', async () => {
  const players = ['C', 'D'].map(position => ({ id: 'named-' + position, position, club: 'VAN', name: 'Elias Pettersson',
    gp: 1, g: 1, a: 0, p: 1, plusMinus: 1, value: '1' }));
  const root = document.createElement('div');
  const client = { get: async () => ({ ...home, topScorers: players, last5: { ...home.last5, scorers: players },
    leaders: { ...home.leaders, points: players }, teamLeaders: { ...home.teamLeaders, points: players } }) };
  await homePage({ ...app, client } as unknown as App, root);
  for (const p of players) {
    const links = root.querySelectorAll<HTMLAnchorElement>(`a.plink[href="#/player/${p.id}"]`);
    expect(links).toHaveLength(4);
    for (const a of links) {
      expect(a.textContent).toBe('E. Pettersson');
      const label = a.getAttribute('aria-label');
      expect(label).toContain(a.textContent);
      expect(label).toContain(p.name);
      expect(label).toContain(p.position);
      expect(label).toContain(p.club);
    }
  }
});

describe('Home headings', () => {
  it('Goals opens Skaters, all teams, goals descending', async () => {
    const a = link(await drawHome(), 'Goals');
    expect(a.getAttribute('href')).toBe('#/stats/skaters');
    a.click();
    expect(await statsAfter('skaters')).toMatchObject({ who: 'skaters', club: undefined, pos: undefined, sort: 'g', desc: true, page: 0, playoffs: false });
  });
  it('Assists and League scoring', async () => {
    const root = await drawHome();
    link(root, 'Assists').click();
    expect(await statsAfter('skaters')).toMatchObject({ sort: 'a', desc: true, club: undefined });
    link(root, 'League scoring').click();
    expect(await statsAfter('skaters')).toMatchObject({ sort: 'p', desc: true, club: undefined });
  });
  it('the team heading picks the team, sorted by points', async () => {
    const root = await drawHome();
    link(root, 'Goals').click(); // leave something else behind
    const h2 = [...root.querySelectorAll('h2')].find((x) => /scoring$/.test(x.textContent!) && x.textContent !== 'League scoring')!;
    link(root, h2.textContent!).click();
    expect(await statsAfter('skaters')).toMatchObject({ who: 'skaters', club: 'VAN', sort: 'p', desc: true, pos: undefined, page: 0 });
  });
  it('Save % opens Goalies by save percentage, and clears a team left from before', async () => {
    const root = await drawHome();
    const a = link(root, 'Save %');
    expect(a.getAttribute('href')).toBe('#/stats/goalies');
    a.click();
    expect(await statsAfter('goalies')).toMatchObject({ who: 'goalies', club: undefined, sort: 'savePct', desc: true, page: 0 });
  });
  it.each([1, 4, 8])('lists the whole division in order with the team at rank %i marked', async (rank) => {
    const team = home.division.find(r => r.club === 'VAN')!;
    const division = home.division.filter(r => r !== team);
    division.splice(rank - 1, 0, team);
    const root = document.createElement('div');
    const client = { get: async () => ({ ...home, division }) };
    await homePage({ ...app, client } as unknown as App, root);
    const rows = [...root.querySelectorAll('.home-division tbody tr')];
    expect(rows.map(r => [...r.querySelectorAll('td')].filter((_, i) => i !== 1).map(c => Number(c.textContent)))).toEqual(
      division.map((r, i) => [i + 1, r.gp, r.w, r.l, r.otl, r.pts]));
    expect(rows.map(r => r.classList.contains('mine'))).toEqual(division.map(r => r === team));
    expect(new Set(rows.map(r => r.querySelector('a')!.href)).size).toBe(division.length);
  });
  it('the division name goes to Standings', async () => {
    const a = link(await drawHome(), home.divisionName);
    expect(a.getAttribute('href')).toBe('#/standings');
  });
});

describe('Home results and week strip', () => {
  it('reserves result slots without linking to unplayed games', async () => {
    for (const n of [0, 1, 4, 5]) {
      const games = home.last5.games.slice(0, n);
      const client = { get: async () => ({ ...home, last: games.at(-1) ?? null, last5: { ...home.last5, games } }) };
      const root = document.createElement('div');
      await homePage({ ...app, client } as unknown as App, root);
      expect(root.querySelectorAll('.ng-form a')).toHaveLength(n);
      expect(root.querySelectorAll('.l5-empty[aria-hidden="true"]')).toHaveLength(5 - n);
      expect([...root.querySelectorAll('.l5 a')].map(a => a.getAttribute('href')))
        .toEqual([...root.querySelectorAll('.ng-form a')].map(a => a.getAttribute('href')));
      expect(root.querySelector('.lineup-link')?.getAttribute('href')).toBe('#/lines');
    }
  });

  it('keeps the five scoring rows aligned without inventing player links or points', async () => {
    const client = { get: async () => ({ ...home, topScorers: [],
      last5: { ...home.last5, scorers: home.last5.scorers.slice(0, 2) } }) };
    const root = document.createElement('div');
    await homePage({ ...app, client } as unknown as App, root);
    const [season, recent] = root.querySelectorAll('.scoring-views .rows');
    expect(season!.querySelectorAll('.scoring-empty')).toHaveLength(5);
    expect(season!.textContent).toContain('No games yet');
    expect(season!.querySelector('a, .b')).toBeNull();
    expect(recent!.querySelectorAll('.scoring-empty[aria-hidden="true"]')).toHaveLength(3);
    expect(recent!.querySelectorAll('.r-pl a')).toHaveLength(2);
  });

  it.each([true, false])('a shootout loss in the week reads from the team\'s side, home game %s', async (atHome) => {
    const last = { ...home.last!, date: home.from, home: atHome ? 'VAN' : 'SEA', away: atHome ? 'SEA' : 'VAN',
      score: atHome ? { home: 2, away: 3 } : { home: 3, away: 2 }, decidedIn: 'shootout' as const };
    const root = document.createElement('div');
    const client = { get: async () => ({ ...home, strip: [last] }) };
    await homePage({ ...app, client } as unknown as App, root);
    const day = root.querySelector('.week a.wd')!;
    expect(day.getAttribute('href')).toBe('#/game/' + encodeURIComponent(last.id));
    expect(day.querySelector('time')?.getAttribute('datetime')).toBe(last.date);
    expect(day.querySelector('b')?.textContent).toBe(atHome ? 'vs SEA' : 'at SEA');
    expect(day.querySelector('.rl')?.textContent).toBe('OTL');
    expect(day.querySelector('.score')?.textContent).toBe(' 2-3');
    expect(day.querySelector('.decision')?.textContent).toContain('SO');
  });

  it('with no game to come the stories take its place and the last five stay', async () => {
    const root = document.createElement('div');
    const client = { get: async () => ({ ...home, matchup: null }) };
    await homePage({ ...app, client } as unknown as App, root);
    expect(root.querySelector('.next-game')).toBeNull();
    expect(root.querySelector('.front-main .story-row .story')).not.toBeNull();
    expect(root.querySelectorAll('.l5 a')).toHaveLength(home.last5.games.length);
  });

  it('keeps Sim to outside the scrolling days and clears it on Escape', async () => {
    const root = await drawHome();
    const strip = root.querySelector('.week')!;
    expect(strip.querySelectorAll('.wd')).toHaveLength(8);
    const day = strip.querySelectorAll<HTMLButtonElement>('button.wd')[4]!;
    day.click();
    expect(day.getAttribute('aria-pressed')).toBe('true');
    expect(strip.querySelector('.week-act')).toBeNull();
    expect(root.querySelector('.week-act button')).not.toBeNull();
    day.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(root.querySelector('.week-act button')).toBeNull();
  });
});
