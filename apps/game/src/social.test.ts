/** The social ticker's posts: made from the save's news and games by a pure function; a fixed seed builds the league. */
import { beforeAll, describe, expect, it } from 'vitest';
import leagueJson from '@hockey/data/league.json';
import type { LeagueFile, LeagueState, NewsItem } from '@hockey/league';
import { createHandler } from './worker';
import { splitClub } from './format';
import { socialPosts, VOICES } from './social';
import { tickersView } from './views';

const FILE = leagueJson as unknown as LeagueFile;
const HANDLES = ['@BlueLineBanter', '@SinBinSally', '@FourthLineGrind', '@PuckOverGlass', '@RinkRatRadio', '@CreaseCrasher', '@NeutralZoneNed', '@LateChangeLou'];

let month: LeagueState;
let summer: LeagueState;
let season: LeagueState;
let playoffs: LeagueState;
let run: LeagueState;
let run1: LeagueState; // COL seed 1: wins round 1, loses round 2 (seed 5 after penalties-real Task 2, seed 1 before it; back to 1 after Task 3's games)
let run3: LeagueState; // COL seed 24: wins the title (seed 21 after penalties-real Task 2, seed 3 before it; 24 after Task 3's games)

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
  for (const [seed, set] of [[1, (x: LeagueState) => { run1 = x; }], [24, (x: LeagueState) => { run3 = x; }]] as const) {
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
