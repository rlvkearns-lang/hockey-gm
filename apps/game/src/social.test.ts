/** The social ticker's posts: made from the save's news and games by a pure function; a fixed seed builds the league. */
import { beforeAll, describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import type { LeagueFile, LeagueState, NewsItem } from '@hockey/league';
import { createHandler } from './worker';
import { splitClub } from './format';
import { socialPosts, VOICES } from './social';
import { fightCount } from './penalty-words';
import { tickersView } from './views';

const FILE = leagueJson as unknown as LeagueFile;
const HANDLES = ['@BlueLineBanter', '@SinBinSally', '@FourthLineGrind', '@PuckOverGlass', '@RinkRatRadio', '@CreaseCrasher', '@NeutralZoneNed', '@LateChangeLou'];

let month: LeagueState;
let summer: LeagueState;
let season: LeagueState;
let playoffs: LeagueState;
let run: LeagueState;
let run1: LeagueState; // COL seed 1: wins round 1, loses round 2 (seed 5 after penalties-real Task 2, seed 1 before it; back to 1 after Task 3's games)
let run3: LeagueState; // COL seed 4: wins the title (seed 21 until contracts' trade lists changed the trades; seed 15 until men could re-sign during the season; seed 11 until the other GMs began to call; seed 9 until the league's trade-price work changed the games; seed 11 until trades came with a new game; seed 5 until the deking plan Task 2 changed the games: seeds 1 to 10 do not win the title now; seed 8 until the deking plan Task 1 rebuilt the league file; seed 21 after penalties-real Task 2, seed 3 before it; 8 after Task 3's games)

function play(stops: ('week' | 'seasonEnd' | 'end')[], seed: number): LeagueState {
  const hd = createHandler(undefined, FILE);
  const post = () => {};
  hd.handle({ id: 1, type: 'new', club: 'VAN', seed }, post);
  stops.forEach((stop, i) => hd.handle({ id: 2 + i, type: 'sim', stop }, post));
  return hd.state()!;
}

beforeAll(() => {
  const hd = createHandler(undefined, FILE);
  const post = () => {};
  hd.handle({ id: 1, type: 'new', club: 'VAN', seed: 20260101 }, post);
  for (let i = 0; i < 5; i++) hd.handle({ id: 2 + i, type: 'sim', stop: 'week' }, post);
  month = hd.state()!;
  summer = play(['seasonEnd', 'end'], 20260101);
  const full = createHandler(undefined, FILE);
  full.handle({ id: 1, type: 'new', club: 'COL', seed: 7 }, post);
  full.handle({ id: 2, type: 'sim', stop: 'seasonEnd' }, post);
  season = full.state()!;
  for (let i = 0; i < 3; i++) full.handle({ id: 3 + i, type: 'sim', stop: 'nextUserGame' }, post);
  playoffs = full.state()!;
  full.handle({ id: 9, type: 'sim', stop: 'end' }, post);
  run = full.state()!;
  for (const [seed, set] of [[1, (x: LeagueState) => { run1 = x; }], [4, (x: LeagueState) => { run3 = x; }]] as const) {
    const h2 = createHandler(undefined, FILE);
    h2.handle({ id: 1, type: 'new', club: 'COL', seed }, post);
    h2.handle({ id: 2, type: 'sim', stop: 'seasonEnd' }, post);
    h2.handle({ id: 3, type: 'sim', stop: 'end' }, post);
    set(h2.state()!);
  }
}, 120_000);

const mineGames = (st: LeagueState) => st.schedule.filter((s) => (s.home === st.userClub || s.away === st.userClub) && st.results[s.id] !== undefined);

describe('socialPosts', () => {
  it('gives the same posts for the same state, and none before a game is played', () => {
    expect(socialPosts(month, 20)).toEqual(socialPosts(month, 20));
    const fresh = createHandler(undefined, FILE);
    fresh.handle({ id: 1, type: 'new', club: 'VAN', seed: 20260101 }, () => {});
    expect(socialPosts(fresh.state()!, 20)).toEqual([]);
  });

  it('a different save seed words things differently', () => {
    const other = { ...month, seed: month.seed + 1 } as LeagueState;
    expect(socialPosts(other, 40).map((p) => p.text)).not.toEqual(socialPosts(month, 40).map((p) => p.text));
  });

  it('after a played month there is a post about each of the user\'s games, newest first, at most the limit', () => {
    const all = socialPosts(month, 500);
    const games = mineGames(month);
    expect(games.length).toBeGreaterThan(10);
    for (const g of games) expect(all.some((p) => p.id.startsWith(`result:${g.id}`) && p.mine), g.id).toBe(true);
    expect(socialPosts(month, 20)).toHaveLength(20);
    const dates = all.map((p) => p.date);
    expect([...dates].sort().reverse()).toEqual(dates);
  });

  it('every handle is one of the eight, every post is short and plain', () => {
    expect(VOICES.map((v) => v.handle)).toEqual(HANDLES);
    for (const p of [...socialPosts(month, 500), ...socialPosts(summer, 500)]) {
      expect(HANDLES, p.text).toContain(p.handle);
      expect(p.text.length, p.text).toBeLessThanOrEqual(120);
      expect(p.text, p.text).not.toMatch(/["“”‘’`]|\bclubs?\b|#|\p{Extended_Pictographic}|\{|\}/iu);
      expect(p.text).not.toMatch(/undefined|NaN|\[object/);
    }
  });

  it('no more than one post in three is about another team, at any point of the list', () => {
    const all = socialPosts(month, 500);
    let other = 0;
    all.forEach((p, i) => { if (!p.mine) other++; expect(other * 3, `after ${i + 1}`).toBeLessThanOrEqual(i + 1); });
  });

  it('a hat trick and a shutout in the news each produce a post that names the player', () => {
    const slot = mineGames(month)[0]!;
    const who = month.clubs.find((c) => c.id === 'VAN')!.players;
    const skater = who.find((p) => p.position !== 'G')!;
    const goalie = who.find((p) => p.position === 'G')!;
    const news: NewsItem[] = [
      { day: 40, date: '2099-01-02', kind: 'hatTrick', text: 'x', club: 'VAN', player: skater.id, game: slot.id },
      { day: 40, date: '2099-01-02', kind: 'shutout', text: 'x', club: 'VAN', player: goalie.id, game: slot.id },
    ];
    const posts = socialPosts({ ...month, news } as LeagueState, 20);
    expect(posts.find((p) => p.id.startsWith('hatTrick'))!.text).toContain(skater.name);
    expect(posts.find((p) => p.id.startsWith('shutout'))!.text).toContain(goalie.name);
  });

  it('a winning and a losing streak, a milestone, a clinch, a series and the champion each make a post', () => {
    const slot = mineGames(month)[0]!;
    const p = month.clubs.find((c) => c.id === 'VAN')!.players[0]!;
    const n = (kind: NewsItem['kind'], text: string, club = 'VAN', extra: Partial<NewsItem> = {}): NewsItem => ({ day: 41, date: '2099-01-03', kind, text, club, game: slot.id, ...extra });
    const news = [
      n('streak', 'Vancouver Canucks have won 4 straight'), n('streak', 'Vancouver Canucks are winless in 5', 'VAN', { game: mineGames(month)[1]!.id }),
      n('milestone', `${p.name} reaches 40 goals`, 'VAN', { player: p.id }), n('clinch', 'Vancouver Canucks clinch a playoff place'),
      n('eliminated', 'Vancouver Canucks are eliminated from playoff contention'),
      n('series', 'Vancouver Canucks beat X in 6 (4-2), round 1'), n('champion', 'Vancouver Canucks win the championship'),
    ];
    const posts = socialPosts({ ...month, news } as LeagueState, 50);
    for (const k of ['streak', 'milestone', 'clinch', 'eliminated', 'series', 'champion']) expect(posts.some((x) => x.id.startsWith(k)), k).toBe(true);
    expect(posts.filter((x) => x.id.startsWith('streak'))).toHaveLength(2);
  });

  it('the off-season gives a post for each of the user\'s retired men', () => {
    const o = summer.offseason!;
    const mine = o.retired.filter((r) => r.club === summer.userClub);
    const posts = socialPosts(summer, 500);
    for (const r of mine) expect(posts.some((x) => x.id.startsWith('retire') && x.text.includes(r.name) && x.mine), r.name).toBe(true);
    for (const r of o.rookies.filter((x) => x.club === summer.userClub)) expect(posts.some((x) => x.id.startsWith('rookie') && x.text.includes(r.name)), r.name).toBe(true);
  });

  it('has at least four wordings for every kind an account speaks about', () => {
    for (const v of VOICES) for (const [kind, words] of Object.entries(v.says)) expect(words!.length, `${v.handle} ${kind}`).toBeGreaterThanOrEqual(4);
  });
});

/** One result item for a game, through the posts, over many seeds so that every wording of its kind is met. */
function resultPosts(st: LeagueState, game: string, seeds = 60): string[] {
  const news: NewsItem[] = [{ day: 1, date: '2099-01-01', kind: 'result', text: 'x', club: st.userClub, game }];
  const out: string[] = [];
  for (let k = 0; k < seeds; k++) {
    const p = socialPosts({ ...st, seed: st.seed + k, news } as LeagueState, 5).find((x) => x.id === `result:${game}`);
    if (p) out.push(p.text);
  }
  return out;
}
const userSlots = (st: LeagueState) => st.schedule.filter((s) => (s.home === st.userClub || s.away === st.userClub) && st.results[s.id] !== undefined);

describe('wordings stay true to the game', () => {
  it('a playoff game never talks about points, the standings or a season to come', () => {
    const games = userSlots(playoffs).filter((s) => s.round !== undefined);
    expect(games.length).toBeGreaterThan(0);
    for (const g of games) for (const t of resultPosts(playoffs, g.id)) expect(t, g.id).not.toMatch(/point|standings|season left|extra/i);
  });

  it('every playoff wording (win, loss, overtime) is free of points talk', () => {
    for (const v of VOICES) for (const k of ['pWin', 'pLoss', 'pOtWin', 'pOtLoss'] as const) for (const w of v.says[k] ?? []) expect(w, `${v.handle} ${k}`).not.toMatch(/point|standings|season left|extra/i);
  });

  it('a shootout game never says overtime, and no win mentions an extra point', () => {
    const so = userSlots(season).filter((s) => season.results[s.id]!.result.decidedIn === 'shootout');
    const ot = userSlots(season).filter((s) => season.results[s.id]!.result.decidedIn === 'overtime' && s.round === undefined);
    expect(so.length).toBeGreaterThan(0);
    for (const g of so) for (const t of resultPosts(season, g.id)) { expect(t).not.toMatch(/overtime/i); expect(t, t).toMatch(/shootout/i); }
    for (const g of [...so, ...ot]) {
      const won = season.results[g.id]!.result.winner === (g.home === season.userClub ? 'home' : 'away');
      for (const t of resultPosts(season, g.id)) { if (won) expect(t).not.toMatch(/extra point|one point|a point|consolation/i); expect(t).not.toMatch(/\{|undefined/); }
    }
  });

  it('a saves count in an overtime win is the winning goalie\'s own', () => {
    const wins = userSlots(season).filter((s) => {
      const r = season.results[s.id]!;
      return r.trimmed !== true && r.result.decidedIn !== 'regulation' && r.result.winner === (s.home === season.userClub ? 'home' : 'away');
    });
    expect(wins.length).toBeGreaterThan(0);
    let seen = 0;
    for (const g of wins) {
      const r = season.results[g.id]!.result;
      const side = g.home === season.userClub ? 'home' : 'away';
      const sv = (r as unknown as { goalies: { side: string; decision: string | null; saves: number }[] }).goalies.find((x) => x.side === side && x.decision === 'W')!.saves;
      for (const t of resultPosts(season, g.id)) {
        const m = /(\d+) (saves|stops|shots)/.exec(t);
        if (m) { seen++; expect(Number(m[1]), t).toBe(sv); }
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('a hat trick says so only for three goals; four or more read with the number', () => {
    const p = month.clubs.find((c) => c.id === 'VAN')!.players.find((x) => x.position !== 'G')!;
    const slot = mineGames(month)[0]!;
    const word = (text: string) => {
      const out: string[] = [];
      for (let k = 0; k < 40; k++) {
        const news: NewsItem[] = [{ day: 1, date: '2099-01-01', kind: 'hatTrick', text, club: 'VAN', player: p.id, game: slot.id }];
        out.push(...socialPosts({ ...month, seed: k, news } as LeagueState, 3).map((x) => x.text));
      }
      return out;
    };
    for (const t of word('X scores a hat trick for the Canucks')) expect(t).toMatch(/hat|three|3/i);
    for (const t of word('X scores 4 goals for the Canucks')) { expect(t).not.toMatch(/hat trick|hats/i); expect(t).toContain('4 goals'); }
  });

  it('a goalie\'s win milestone reads as wins this season', () => {
    const g = month.clubs.find((c) => c.id === 'VAN')!.players.find((x) => x.position === 'G')!;
    const slot = mineGames(month)[0]!;
    const seen: string[] = [];
    for (let k = 0; k < 40; k++) seen.push(...socialPosts({ ...month, seed: k, news: [{ day: 1, date: '2099-01-01', kind: 'milestone', text: `${g.name} wins his 20th game`, club: 'VAN', player: g.id, game: slot.id }] } as LeagueState, 3).map((x) => x.text));
    for (const t of seen) { expect(t).toContain('20 wins this season'); expect(t).not.toMatch(/win number/); }
  });
});

describe('the calendar ticker in the playoffs', () => {
  it('through round one it shows a coming game or no days at all (the round label), never seven dashes', () => {
    const hd = createHandler(undefined, FILE);
    const post = () => {};
    hd.handle({ id: 1, type: 'new', club: 'COL', seed: 7 }, post);
    hd.handle({ id: 2, type: 'sim', stop: 'seasonEnd' }, post);
    let sawGame = false;
    for (let i = 0; i < 10; i++) {
      const st = hd.state()!;
      const v = tickersView(st);
      if (st.phase === 'playoffs') {
        expect(v.days.length === 0 || v.days.some((d) => d.game !== null), `step ${i}`).toBe(true);
        if (v.days.some((d) => d.game !== null)) sawGame = true;
      }
      hd.handle({ id: 10 + i, type: 'sim', stop: 'nextUserGame' }, post);
    }
    expect(sawGame).toBe(true);
  });
});

describe('a game that ends a series, and the saves wordings', () => {
  const endings = () => (run.news as NewsItem[]).filter((n) => n.kind === 'series' && n.game !== undefined && n.club !== undefined && run.schedule.some((g) => g.id === n.game && (g.home === run.userClub || g.away === run.userClub))).map((n) => ({ game: n.game!, won: n.club === run.userClub }));
  const postsFor = (game: string) => {
    const out: string[] = [];
    for (let k = 0; k < 60; k++) { const p = socialPosts({ ...run, seed: run.seed + k } as LeagueState, 2000).find((x) => x.id === `result:${game}`); if (p) out.push(p.text); }
    return out;
  };
  it('no post about a series-ending game says the series goes on', () => {
    const ends = endings().filter((e) => run.results[e.game] !== undefined);
    expect(ends.length).toBeGreaterThan(0);
    for (const e of ends) {
      const texts = postsFor(e.game);
      expect(texts.length).toBeGreaterThan(0);
      for (const t of texts) expect(t, e.game).not.toMatch(/goes on|far from over|next one|next game|answer|looks heavy|came up short again/i);
    }
  });
  /** Every filling of one kind's wordings for a game, as the posts would read. */
  const wordings = (st: LeagueState, game: string, kind: 'pAdvance' | 'pOut') => {
    const slot = st.schedule.find((g) => g.id === game)!;
    const r = st.results[game]!.result;
    const me = st.userClub, side = slot.home === me ? 'home' : 'away', other = side === 'home' ? 'away' : 'home';
    const nick = (id: string) => splitClub(st.clubs.find((c) => c.id === id)!.name).nick;
    const us = r.score[side], them = r.score[other];
    const ot = r.decidedIn === 'regulation' ? '' : ` in ${r.decidedIn === 'shootout' ? 'a shootout' : 'overtime'}`;
    const ctx: Record<string, string | number> = { t: nick(me), o: nick(slot[other]), w: Math.max(us, them), l: Math.min(us, them), ot, r: slot.round!, gm: game.split('-G')[1]! };
    const out = new Set<string>();
    for (const v of VOICES) for (const w of v.says[kind] ?? []) { const t = w.replace(/\{(\w+)\}/g, (_, k: string) => String(ctx[k])); out.add(t.charAt(0).toUpperCase() + t.slice(1)); }
    return out;
  };
  const postsIn = (st: LeagueState, game: string) => {
    const out: string[] = [];
    for (let k = 0; k < 60; k++) { const p = socialPosts({ ...st, seed: st.seed + k } as LeagueState, 2000).find((x) => x.id === `result:${game}`); if (p) out.push(p.text); }
    return out;
  };
  const userEnds = (st: LeagueState) => (st.news as NewsItem[]).filter((n) => n.kind === 'series' && n.game !== undefined && n.club !== undefined && st.schedule.some((g) => g.id === n.game && (g.home === st.userClub || g.away === st.userClub))).map((n) => ({ game: n.game!, won: n.club === st.userClub, round: st.schedule.find((g) => g.id === n.game)!.round! }));
  const finalRound = (st: LeagueState) => Math.max(...st.schedule.map((g) => g.round ?? 0));

  it('a series won (not the Final) reads from the pAdvance wordings and nothing else; a series lost from the pOut wordings', () => {
    const ends = userEnds(run1);
    expect(ends.some((e) => e.won)).toBe(true);
    expect(ends.some((e) => !e.won)).toBe(true);
    for (const e of ends) {
      const own = wordings(run1, e.game, e.won ? 'pAdvance' : 'pOut'), rival = wordings(run1, e.game, e.won ? 'pOut' : 'pAdvance');
      const texts = postsIn(run1, e.game);
      expect(texts.length).toBeGreaterThan(0);
      for (const t of texts) { expect(own.has(t), `${e.game}: ${t}`).toBe(true); expect(rival.has(t), t).toBe(false); }
    }
  });
  it('the game that wins the Final is not told as a round to move on from', () => {
    const ends = userEnds(run3);
    const last = ends.find((e) => e.round === finalRound(run3))!;
    expect(last.won).toBe(true);
    for (const t of postsIn(run3, last.game)) expect(t, t).not.toMatch(/next round|move on|advance|round \d+ is/i);
    // The earlier rounds' clinchers still read as won series.
    for (const e of ends.filter((x) => x.round < finalRound(run3))) for (const t of postsIn(run3, e.game)) expect(wordings(run3, e.game, 'pAdvance').has(t), t).toBe(true);
  });
  it('the series-ending wordings exist for three accounts each and at least four wordings', () => {
    for (const k of ['pAdvance', 'pOut'] as const) {
      const v = VOICES.filter((x) => x.says[k] !== undefined);
      expect(v.length, k).toBeGreaterThanOrEqual(3);
      for (const x of v) { expect(x.says[k]!.length).toBeGreaterThanOrEqual(4); for (const w of x.says[k]!) expect(w).not.toMatch(/point|standings|season left|extra|goes on|far from over|next one/i); }
    }
  });
  it('every saves wording says "{sv} saves" for the game, never only in overtime or at the back end', () => {
    let n = 0;
    for (const v of VOICES) for (const words of Object.values(v.says)) for (const w of words!) if (w.includes('{sv}')) {
      n++;
      expect(w, w).toMatch(/\{sv\} saves|made \{sv\} saves/);
      expect(w, w).not.toMatch(/back end|stops in|\{sv\} stops|stopped \{sv\}/);
    }
    expect(n).toBeGreaterThan(5);
  });
});

describe('posts about penalties', () => {
  type Pen = import('@hockey/sim').PenaltySummary;
  const game = () => userSlots(season).find((s) => s.round === undefined && season.results[s.id]!.trimmed !== true)!;
  /** The season with one of the user's games rewritten (hand-made penalties and goals) and only that game in the news. */
  function made(over: { penalties?: Pen[]; goals?: unknown[] }, seed = season.seed): { st: LeagueState; id: string } {
    const g = game();
    const rec = season.results[g.id]!;
    const result = { ...rec.result, penalties: over.penalties ?? [], goals: over.goals ?? rec.result.goals } as typeof rec.result;
    const news: NewsItem[] = [{ day: 1, date: '2099-01-01', kind: 'result', text: 'x', club: season.userClub, game: g.id }];
    return { st: { ...season, seed, news, results: { ...season.results, [g.id]: { ...rec, result } } } as LeagueState, id: g.id };
  }
  const mine = (st: LeagueState, id: string) => st.schedule.find((s) => s.id === id)!;
  const people = (st: LeagueState, id: string) => {
    const s = mine(st, id);
    return [...st.clubs.find((c) => c.id === s.home)!.players, ...st.clubs.find((c) => c.id === s.away)!.players].filter((p) => p.position !== 'G');
  };
  const pen = (p: string, over: Partial<Pen> = {}): Pen => ({ period: 1, clock: 100, side: 'home', player: p, call: 'Fighting (major)', minutes: 5, kind: 'fight', ...over });
  /** Every text a kind can read as, over seeds. */
  const texts = (over: Parameters<typeof made>[0], prefix: string, seeds = 40) => {
    const out: { text: string; handle: string }[] = [];
    for (let k = 0; k < seeds; k++) {
      const { st, id } = made(over, season.seed + k);
      const p = socialPosts(st, 10).find((x) => x.id === `${prefix}:${id}` || x.id.startsWith(`${prefix}:${id}:`));
      if (p) out.push({ text: p.text, handle: p.handle });
    }
    return out;
  };

  it('a fight in the user\'s game makes a fight post that names a fighter; two fights make a brawl post, not both', () => {
    const { st: s0, id } = made({});
    const [a, b] = people(s0, id);
    const pair = (x: string, y: string, over: Partial<Pen> = {}): Pen[] => [pen(x, over), pen(y, { ...over, side: 'away' })];
    const one = made({ penalties: pair(a!.id, b!.id) });
    const posts = socialPosts(one.st, 10);
    expect(posts.some((x) => x.id === `fight:${one.id}`)).toBe(true);
    expect(posts.some((x) => x.id.startsWith('brawl'))).toBe(false);
    for (const penalties of [[...pair(a!.id, b!.id), ...pair(b!.id, a!.id, { clock: 900 })], [...pair(a!.id, b!.id), ...pair(b!.id, a!.id)]]) {
      const two = made({ penalties });
      const p2 = socialPosts(two.st, 10);
      expect(p2.some((x) => x.id === `brawl:${two.id}`), JSON.stringify(penalties)).toBe(true);
      expect(p2.some((x) => x.id.startsWith('fight'))).toBe(false);
    }
    for (const t of texts({ penalties: pair(a!.id, b!.id) }, 'fight')) expect(t.text, t.text).toContain(a!.name);
    for (const t of texts({ penalties: [...pair(a!.id, b!.id), ...pair(b!.id, a!.id, { clock: 900 })] }, 'brawl')) { expect(t.text, t.text).toContain('2'); expect(t.text, t.text).not.toMatch(/fighting majors/); }
  });
  it('counts a game\'s fights as the larger side at each whistle, summed', () => {
    const f = (side: 'home' | 'away', clock = 100, period = 1): Pen => pen('x', { side, clock, period });
    expect(fightCount([f('home'), f('away')])).toBe(1);
    expect(fightCount([f('home'), f('away'), f('home', 900), f('away', 900)])).toBe(2);
    expect(fightCount([f('home'), f('away'), f('home'), f('away')])).toBe(2);
    expect(fightCount([f('home'), f('away'), f('home', 100, 2), f('away', 100, 2)])).toBe(2);
    expect(fightCount([f('home')])).toBe(1);
    expect(fightCount([{ period: 1, clock: 5, side: 'home', player: 'x', call: 'Fighting', minutes: 5 }, { period: 1, clock: 5, side: 'away', player: 'y', call: 'Fighting', minutes: 5 }] as Pen[])).toBe(0);
  });
  it('an old box score (no kind), minors and a misconduct alone make none of these posts', () => {
    const { st: s0, id } = made({});
    const a = people(s0, id)[0]!.id;
    for (const penalties of [[{ period: 1, clock: 5, side: 'home', player: a, call: 'Fighting', minutes: 5 }], [pen(a, { kind: 'minor', call: 'Hooking', minutes: 2 })], [pen(a, { kind: 'misconduct', call: 'Misconduct', minutes: 10 })]] as Pen[][]) {
      const m = made({ penalties });
      expect(socialPosts(m.st, 10).filter((x) => /^(fight|brawl|eject|ps|pim):/.test(x.id)), JSON.stringify(penalties)).toEqual([]);
    }
  });
  it('an ejection makes a post naming the man; a coach\'s (no man) makes none', () => {
    const { st: s0, id } = made({});
    const a = people(s0, id)[0]!;
    const m = made({ penalties: [pen(a.id, { kind: 'game', call: 'Game misconduct', minutes: 10, ejected: true })] });
    expect(socialPosts(m.st, 10).some((x) => x.id === `eject:${m.id}`)).toBe(true);
    for (const t of texts({ penalties: [pen(a.id, { kind: 'game', call: 'Game misconduct', minutes: 10, ejected: true })] }, 'eject')) expect(t.text).toContain(a.name);
    const coach = made({ penalties: [pen('', { kind: 'game', call: 'Game misconduct, head coach', minutes: 10, ejected: true })] });
    expect(socialPosts(coach.st, 10).some((x) => x.id.startsWith('eject'))).toBe(false);
  });
  it('a penalty-shot goal by the user\'s team makes a post naming the scorer, with the team and the opponent different and right; a saved shot makes none', () => {
    const { st: s0, id } = made({});
    const sl = mine(s0, id);
    const side = sl.home === s0.userClub ? 'home' : 'away';
    const opp = side === 'home' ? sl.away : sl.home;
    const a = s0.clubs.find((c) => c.id === s0.userClub)!.players.find((p) => p.position !== 'G')!;
    const goal = { period: 1, clock: 300, side, scorer: a.id, assists: [], strength: 'even', emptyNet: false, kind: 'wrist', penaltyShot: true };
    const m = made({ goals: [goal] });
    expect(socialPosts(m.st, 10).some((x) => x.id === `ps:${m.id}`)).toBe(true);
    const ts = texts({ goals: [goal] }, 'ps');
    expect(ts.length).toBeGreaterThan(0);
    const nick = (c: string) => splitClub(s0.clubs.find((x) => x.id === c)!.name).nick;
    for (const t of ts) {
      expect(t.text).toContain(a.name);
      expect(t.text).not.toContain('{');
      expect(t.text, t.text).not.toContain(`${nick(s0.userClub)} against the ${nick(s0.userClub)}`);
      if (/against the|The .* goalie/.test(t.text)) expect(t.text).toContain(nick(opp));
    }
    expect(socialPosts(made({ goals: [{ ...goal, penaltyShot: undefined }] }).st, 10).some((x) => x.id.startsWith('ps:'))).toBe(false);
  });
  it('a penalty-shot goal by the opponent makes no penalty-shot post', () => {
    const { st: s0, id } = made({});
    const sl = mine(s0, id);
    const other = sl.home === s0.userClub ? 'away' : 'home';
    const oppId = other === 'home' ? sl.home : sl.away;
    const a = s0.clubs.find((c) => c.id === oppId)!.players.find((p) => p.position !== 'G')!;
    const goal = { period: 1, clock: 300, side: other, scorer: a.id, assists: [], strength: 'even', emptyNet: false, kind: 'wrist', penaltyShot: true };
    for (let k = 0; k < 10; k++) expect(socialPosts(made({ goals: [goal] }, season.seed + k).st, 10).some((x) => x.id.startsWith('ps:'))).toBe(false);
  });
  it('a penalty-shot goal is read at home and away, the team and the opponent never the same', () => {
    const slots = userSlots(season).filter((s) => s.round === undefined && season.results[s.id]!.trimmed !== true);
    const nickOf = (c: string) => splitClub(season.clubs.find((x) => x.id === c)!.name).nick;
    let seen = 0;
    for (const wantHome of [true, false]) {
      const g = slots.find((s) => (s.home === season.userClub) === wantHome)!;
      const rec = season.results[g.id]!;
      const side = wantHome ? 'home' : 'away';
      const oppClub = wantHome ? g.away : g.home;
      const scorer = season.clubs.find((c) => c.id === season.userClub)!.players.find((p) => p.position !== 'G')!;
      const goal = { period: 1, clock: 300, side, scorer: scorer.id, assists: [], strength: 'even', emptyNet: false, kind: 'wrist', penaltyShot: true };
      const result = { ...rec.result, penalties: [], goals: [goal] } as typeof rec.result;
      const news: NewsItem[] = [{ day: 1, date: '2099-01-01', kind: 'result', text: 'x', club: season.userClub, game: g.id }];
      for (let k = 0; k < 40; k++) {
        const st = { ...season, seed: season.seed + k, news, results: { ...season.results, [g.id]: { ...rec, result } } } as LeagueState;
        const p = socialPosts(st, 10).find((x) => x.id === `ps:${g.id}`);
        if (p === undefined) continue;
        const mineN = nickOf(season.userClub), oppN = nickOf(oppClub);
        expect(p.text, p.text).not.toContain(`${oppN} against the ${oppN}`);
        expect(p.text, p.text).not.toContain(`${mineN} against the ${mineN}`);
        expect(p.text, p.text).not.toContain(`of the ${oppN}`);
        if (/against the/.test(p.text)) expect(p.text).toContain(`against the ${oppN}`);
        seen++;
      }
    }
    expect(seen).toBeGreaterThan(20);
  });
  it('a man passing 100 penalty minutes in the regular season makes one post, on the game that took him past it', () => {
    const slots = userSlots(season).filter((s) => s.round === undefined && season.results[s.id]!.trimmed !== true).slice(0, 12);
    const side = (s: (typeof slots)[number]) => (s.home === season.userClub ? 'home' : 'away');
    const full = (gid: string) => season.results[gid]!.result as import('@hockey/sim').SimResult;
    const common = full(slots[0]!.id).skaters.filter((l) => l.side === side(slots[0]!)).map((l) => l.id).find((pid) => slots.every((s) => full(s.id).skaters.some((l) => l.id === pid)))!;
    const results = { ...season.results };
    for (const s of slots) {
      const rec = results[s.id]!;
      results[s.id] = { ...rec, result: { ...rec.result, skaters: full(s.id).skaters.map((l) => ({ ...l, pim: l.id === common ? 10 : 0 })) } } as typeof rec;
    }
    const news: NewsItem[] = slots.map((s, i) => ({ day: i, date: '2099-01-01', kind: 'result', text: 'x', club: season.userClub, game: s.id }));
    const posts = socialPosts({ ...season, results, news } as LeagueState, 100).filter((x) => x.id.startsWith('pim:'));
    expect(posts.map((x) => x.id)).toEqual([`pim:${slots[9]!.id}:${common}`]);
    const name = season.clubs.flatMap((c) => c.players).find((p) => p.id === common)!.name;
    expect(posts[0]!.text).toContain(name);
    expect(posts[0]!.mine).toBe(true);
  });
  it('is quiet about real people as speakers: only the eight accounts speak, no quotes, nobody "says"', () => {
    const kinds = ['fight', 'brawl', 'ejection', 'penaltyShot', 'pimMark'] as const;
    for (const k of kinds) {
      const voices = VOICES.filter((v) => v.says[k] !== undefined);
      expect(voices.length, k).toBeGreaterThanOrEqual(2);
      for (const v of voices) {
        expect(HANDLES).toContain(v.handle);
        expect(v.says[k]!.length, `${v.handle} ${k}`).toBeGreaterThanOrEqual(4);
        for (const w of v.says[k]!) {
          expect(w, w).not.toMatch(/["“”‘’`]|\bclubs?\b|#|\{(?!p\}|t\}|o\}|c\}|n\})/i);
          expect(w, w).not.toMatch(/\b(says?|said|told|tells|according)\b|\bpoints?\b|standings|season left|extra|goes on/i);
        }
      }
    }
    // Posts as they read: the player is the subject, and the text begins with an account's own words.
    const { st: s0, id } = made({});
    const a = people(s0, id)[0]!;
    for (const t of texts({ penalties: [pen(a.id), pen(a.id, { side: 'away' }), pen(a.id, { clock: 900 }), pen(a.id, { side: 'away', clock: 900 })] }, 'brawl')) { expect(HANDLES).toContain(t.handle); expect(t.text).not.toMatch(/["“”]/); }
  });
  it('a playoff game gets the same posts, in wordings free of points and standings', () => {
    const g = userSlots(playoffs).find((s) => s.round !== undefined && playoffs.results[s.id]!.trimmed !== true)!;
    const rec = playoffs.results[g.id]!;
    const a = playoffs.clubs.find((c) => c.id === g.home)!.players.find((p) => p.position !== 'G')!;
    const news: NewsItem[] = [{ day: 1, date: '2099-01-01', kind: 'result', text: 'x', club: playoffs.userClub, game: g.id }];
    const result = { ...rec.result, penalties: [pen(a.id)] };
    const out: string[] = [];
    for (let k = 0; k < 40; k++) out.push(...socialPosts({ ...playoffs, seed: playoffs.seed + k, news, results: { ...playoffs.results, [g.id]: { ...rec, result } } } as LeagueState, 10).filter((x) => x.id === `fight:${g.id}`).map((x) => x.text));
    expect(out.length).toBeGreaterThan(0);
    for (const t of out) expect(t, t).not.toMatch(/point|standings|season left|extra/i);
  });
});
