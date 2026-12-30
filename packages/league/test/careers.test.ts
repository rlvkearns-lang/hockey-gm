/** Careers in the save: season lines, the base, retired men on file, old saves, and the career milestones in the news. */
import { beforeAll, describe, expect, it } from 'vitest';
import careersJson from '@hockey/data/careers.json';
import { closeSeason, goalieTotals, loadFromJson, newLeague, saveToJson, simDay, simUntil, skaterTotals, startNextSeason, type CareersFile, type LeagueState } from '../src/index';
import { careerBaseFrom, ordinal, seasonLines, withCareers } from '../src/careers';
import { fakeSim, leagueFile } from './helpers';

const real = careersJson as unknown as CareersFile;
const sim = fakeSim();
const players = (st: LeagueState) => st.clubs.flatMap((c) => c.players);

let done1: LeagueState, closed1: LeagueState, closed2: LeagueState, season2: LeagueState;
beforeAll(() => {
  const start = newLeague(leagueFile(), 'TOR', 11, { growth: true, careers: real });
  done1 = simUntil(start, sim, 'end');
  closed1 = closeSeason(done1);
  season2 = startNextSeason(closed1);
  closed2 = closeSeason(simUntil(season2, sim, 'end'));
}, 240000);

describe('words', () => {
  it('ordinals carry a comma', () => {
    expect([ordinal(500), ordinal(1000), ordinal(1500), ordinal(300), ordinal(50), ordinal(100)]).toEqual(['500th', '1,000th', '1,500th', '300th', '50th', '100th']);
  });
});

describe('the base of a new league', () => {
  it('is the sums of the real regular lines (McDavid)', () => {
    const st = newLeague(leagueFile(), 'TOR', 1, { growth: true, careers: real });
    const mc = real.players['8478402']!;
    const [gp, g, a] = mc.r.reduce((t, l) => [t[0]! + l[2]!, t[1]! + l[3]!, t[2]! + l[4]!], [0, 0, 0]);
    expect(st.careerBase!['8478402']).toEqual([gp, g, a]);
    expect(gp).toBeGreaterThan(700);
  });
  it('is the sums of a goalie\'s games, wins and shutouts', () => {
    const st = newLeague(leagueFile(), 'TOR', 1, { growth: true, careers: real });
    const gk = players(st).find((p) => p.position === 'G' && real.players[p.id] !== undefined && real.players[p.id]!.r.length > 3)!;
    const r = real.players[gk.id]!.r;
    expect(st.careerBase![gk.id]).toEqual([r.reduce((t, l) => t + l[2]!, 0), r.reduce((t, l) => t + l[3]!, 0), r.reduce((t, l) => t + l[8]!, 0)]);
  });
  it('a man the file does not know has zeros', () => {
    const base = careerBaseFrom([{ players: players(newLeague(leagueFile(), 'TOR', 1)).slice(0, 3) }], { through: '2025-26', players: {} }, undefined);
    expect(Object.values(base)).toEqual([[0, 0, 0], [0, 0, 0], [0, 0, 0]]);
  });
});

describe('a closed season', () => {
  it('writes one regular line a man with a game, equal to the totals', () => {
    for (const t of skaterTotals(done1)) {
      const b = closed1.careers![t.id]!;
      expect(b.r).toEqual([[2026, t.club, t.gp, t.g, t.a, t.plusMinus, t.pim, t.shots, t.toi]]);
    }
    for (const t of goalieTotals(done1)) {
      const b = closed1.careers![t.id]!;
      expect(b.r).toEqual([[2026, t.club, t.gp, t.w, t.l, t.otl, t.sa, t.ga, t.shutouts, t.toi]]);
    }
    const some = Object.keys(closed1.careers!).length;
    expect(some).toBe(skaterTotals(done1).length + goalieTotals(done1).length);
  });
  it('writes a playoff line only for a man who played in the playoffs', () => {
    const pl = new Set([...skaterTotals(done1, { playoffs: true }), ...goalieTotals(done1, { playoffs: true })].map((t) => t.id));
    expect(pl.size).toBeGreaterThan(0);
    for (const [id, b] of Object.entries(closed1.careers!)) expect(b.p.length).toBe(pl.has(id) ? 1 : 0);
  });
  it('two seasons give two lines, oldest first', () => {
    const id = skaterTotals(done1)[0]!.id;
    const b = closed2.careers![id]!;
    expect(b.r.map((l) => l[0])).toEqual([2026, 2027]);
  });
  it('seasonLines reads the books as they stand', () => {
    expect(seasonLines(done1)).toEqual(Object.fromEntries(Object.entries(closed1.careers!).map(([id, b]) => [id, { r: b.r, p: b.p }])));
  });
  it('careerBase keeps only men on a roster, and a rookie starts at zeros', () => {
    const ids = new Set(players(closed1).map((p) => p.id));
    expect(new Set(Object.keys(closed1.careerBase!))).toEqual(ids);
    for (const r of closed1.offseason!.rookies) expect(closed1.careerBase![r.id]).toEqual([0, 0, 0]);
  });
  it('careerBase grows by the season\'s games, goals and assists', () => {
    const t = skaterTotals(done1).find((x) => x.position !== 'G' && closed1.careerBase![x.id] !== undefined)!;
    const before = done1.careerBase![t.id]!;
    expect(closed1.careerBase![t.id]).toEqual([before[0]! + t.gp, before[1]! + t.g, before[2]! + t.a]);
  });
});

describe('retired men', () => {
  it('are on file with their lines kept, and their career is real plus sim', () => {
    const o = closed1.offseason!;
    expect(o.retired.length).toBeGreaterThan(0);
    for (const r of o.retired) {
      const a = closed1.alumni![r.id]!;
      expect(a).toEqual({ name: r.name, position: r.position, nhlId: expect.any(Number), club: r.club, last: '2026-27' });
      expect(closed1.careerBase![r.id]).toBeUndefined();
      const b = (done1.careerBase![r.id] ?? [0, 0, 0]);
      const line = closed1.careers![r.id];
      if (r.position === 'G') {
        const w = line?.r[0]?.[3] ?? 0;
        expect(r.career).toEqual({ gp: b[0]! + (line?.r[0]?.[2] ?? 0), g: 0, a: 0, p: 0, w: b[1]! + w });
      } else {
        const g = line?.r[0]?.[3] ?? 0, a = line?.r[0]?.[4] ?? 0;
        expect(r.career).toEqual({ gp: b[0]! + (line?.r[0]?.[2] ?? 0), g: b[1]! + g, a: b[2]! + a, p: b[1]! + g + b[2]! + a });
      }
    }
  });
  it('stay on file after the next summer', () => {
    for (const r of closed1.offseason!.retired) {
      expect(closed2.alumni![r.id]).toBeDefined();
      expect(closed2.careers![r.id]).toEqual(closed1.careers![r.id]);
    }
    expect(Object.keys(closed2.alumni!).length).toBeGreaterThanOrEqual(closed1.offseason!.retired.length + closed2.offseason!.retired.length);
  });
});

describe('an old save', () => {
  it('loads with no new fields, closes a season and has them', () => {
    const old = JSON.parse(saveToJson(done1)) as Record<string, unknown>;
    delete old.careers; delete old.alumni; delete old.careerBase;
    const st = loadFromJson(JSON.stringify(old), undefined, real);
    expect(st.careerBase!['8478402']![0]).toBeGreaterThan(700);
    const c = closeSeason(st);
    expect(Object.keys(c.careers!).length).toBe(Object.keys(closed1.careers!).length);
    expect(Object.keys(c.alumni!).length).toBe(c.offseason!.retired.length + (c.offseason!.released?.length ?? 0));
    expect(c.careerBase).toEqual(closed1.careerBase);
  });
  it('withCareers leaves a present base alone and adds sim lines to a missing one', () => {
    expect(withCareers(closed1, real)).toBe(closed1);
    const { careerBase: _drop, ...rest } = closed1;
    const back = withCareers(rest as LeagueState, real);
    expect(back.careerBase).toEqual(closed1.careerBase);
  });
  it('an old save past its first season counts the sim games its men already played', () => {
    const { careerBase: _b, careers: _c, alumni: _a, awards: _w, ...old } = season2;
    const back = withCareers(old as LeagueState, real);
    let checked = 0;
    for (const p of players(season2)) {
      const played = (season2.gamesBefore[p.id] ?? 0) - (p.real?.gp ?? 0);
      if (played <= 0 || p.position === 'G') continue;
      const realGp = (real.players[p.id]?.r ?? []).reduce((t, l) => t + l[2]!, 0);
      expect(back.careerBase![p.id]![0]).toBe(realGp + played);
      checked++;
    }
    expect(checked).toBeGreaterThan(100);
  });
  it('a save without the real file still loads', () => {
    const old = JSON.parse(saveToJson(done1)) as Record<string, unknown>;
    delete old.careerBase;
    const st = loadFromJson(JSON.stringify(old));
    expect(st.careerBase!['8478402']).toEqual([0, 0, 0]);
  });
});

describe('same league with and without the careers file', () => {
  it('differs only in the new fields and the milestone news', () => {
    // The retired men's `career` reads the base, so it differs too; so do the awards (the rookie rule reads the base).
    const strip = (s: LeagueState) => {
      const { careers, alumni, careerBase, news, offseason, awards, ...rest } = s;
      const { awards: yearAwards, ...summary } = offseason!;
      return { rest, offseason: { ...summary, retired: offseason!.retired.map(({ career, ...r }) => r), ...(summary.released === undefined ? {} : { released: summary.released.map(({ career, ...r }) => r) }) } };
    };
    const a = closeSeason(simUntil(newLeague(leagueFile(), 'TOR', 5, { growth: true, careers: real }), sim, 'end'));
    const b = closeSeason(simUntil(newLeague(leagueFile(), 'TOR', 5, { growth: true }), sim, 'end'));
    expect(strip(a)).toEqual(strip(b));
    // The news list is capped, so milestone items push the oldest others out: what remains is the newest of the same list.
    const rest = (s: LeagueState) => s.news.filter((n) => n.kind !== 'milestone');
    expect(rest(b).slice(0, rest(a).length)).toEqual(rest(a));
    expect(a.careers).toEqual(b.careers);
    expect(a.alumni).toEqual(b.alumni);
    expect(a.careerBase).not.toEqual(b.careerBase);
  });
});

describe('career milestones in the news', () => {
  const fresh = () => newLeague(leagueFile(), 'TOR', 21, { growth: true });
  /** A man and the goals he scores on day 0, found by playing it once. */
  const dayZero = simDay(fresh(), sim);
  const scorer = Object.entries(dayZero.stats.regular.skaters).find(([, s]) => s.g > 0)!;
  const milestones = (st: LeagueState) => st.news.filter((n) => n.kind === 'milestone');

  it('a skater at 499 goals who scores gets the news once, and not again next game', () => {
    const [id, s] = scorer;
    const st = fresh();
    st.careerBase = { ...st.careerBase, [id]: [400, 500 - s.g, 100] };
    const name = players(st).find((p) => p.id === id)!.name;
    const text = `${name} scores his 500th goal`;
    let cur = st, count = 0;
    for (let d = 0; d < 12; d++) {
      const seen = new Set(cur.news);
      cur = simDay(cur, sim);
      count += cur.news.filter((n) => !seen.has(n) && n.text === text && n.player === id).length;
      if (d === 0) expect(count).toBe(1);
    }
    expect(count).toBe(1);
  });
  it('points and games marks use the words of the page', () => {
    const [id, s] = scorer;
    const st = fresh();
    st.careerBase = { ...st.careerBase, [id]: [1000 - s.gp, 0, 1000 - s.g - s.a] };
    const name = players(st).find((p) => p.id === id)!.name;
    const texts = milestones(simDay(st, sim)).map((n) => n.text);
    expect(texts).toContain(`${name} reaches 1,000 points`);
    expect(texts).toContain(`${name} plays his 1,000th game`);
  });
  it('a goalie\'s 300th win and 50th shutout', () => {
    const w = Object.entries(dayZero.stats.regular.goalies).find(([, g]) => g.w > 0)!;
    const st = fresh();
    st.careerBase = { ...st.careerBase, [w[0]]: [400, 300 - w[1].w, 50 - w[1].so] };
    const name = players(st).find((p) => p.id === w[0])!.name;
    const texts = milestones(simDay(st, sim)).map((n) => n.text);
    expect(texts).toContain(`${name} wins his 300th game`);
    if (w[1].so > 0) expect(texts).toContain(`${name} earns his 50th shutout`);
  });
  it('a man with no base counts from zero (no 100th goal in a game)', () => {
    const st = fresh();
    delete st.careerBase;
    expect(milestones(simDay(st, sim)).every((n) => !/his \d[\d,]*(st|nd|rd|th) goal/.test(n.text))).toBe(true);
  });
  it('the playoffs raise no career milestone', () => {
    // One base, one short of a game mark and of a goal mark: a regular-season game raises both, a playoff game neither.
    const base = (): number[] => [999, 499, 0];
    const careerWords = /(his \d[\d,]*(st|nd|rd|th) (goal|game|shutout)|reaches [\d,]{5,} points)/;
    const [rid] = scorer;
    const reg = fresh();
    reg.careerBase = { ...reg.careerBase, [rid]: base() };
    const rname = players(reg).find((p) => p.id === rid)!.name;
    const regTexts = milestones(simDay(reg, sim)).map((n) => n.text);
    expect(regTexts).toContain(`${rname} plays his 1,000th game`);
    expect(regTexts).toContain(`${rname} scores his 500th goal`);

    const st = simUntil(fresh(), sim, 'seasonEnd');
    const first = simUntil(st, sim, 'end');
    const pid = Object.entries(first.stats.playoffs.skaters).find(([, t]) => t.g > 0)![0];
    const po = { ...st, careerBase: { ...st.careerBase, [pid]: base() } };
    const pname = players(po).find((p) => p.id === pid)!.name;
    const after = simUntil(po, sim, 'end');
    expect(after.stats.playoffs.skaters[pid]!.g).toBeGreaterThan(0);
    const fromPlayoffs = after.news.filter((n) => n.kind === 'milestone' && n.day >= st.day && careerWords.test(n.text) && n.text.startsWith(`${pname} `));
    expect(fromPlayoffs).toEqual([]);
  });
  it('a growth-off league raises no career milestone', () => {
    const st = simUntil(newLeague(leagueFile(), 'TOR', 21), sim, 'end');
    expect(st.growth).toBe(false);
    expect(st.news.filter((n) => n.kind === 'milestone' && /(his \d[\d,]*(st|nd|rd|th) (goal|game|shutout)|reaches [\d,]{5,} points)/.test(n.text))).toEqual([]);
  });
});

it('keeps a playoff-only debut through summer, old summer saves and reload without adding regular games', () => {
  const regular = structuredClone(done1.stats.regular);
  const ids = [skaterTotals(done1, { playoffs: true })[0]!.id, goalieTotals(done1, { playoffs: true })[0]!.id];
  delete regular.skaters[ids[0]!];
  delete regular.goalies[ids[1]!];
  const done = { ...done1, stats: { ...done1.stats, regular } };
  const closed = closeSeason(done);
  const older = { ...closed, careers: { ...closed.careers } };
  for (const id of ids) {
    expect(closed.careers![id]!.r).toEqual([]);
    expect(closed.careers![id]!.p).toHaveLength(1);
    if (closed.careerBase![id]) expect(closed.careerBase![id]).toEqual(done.careerBase![id]);
    delete older.careers[id];
  }
  for (const summer of [closed, older]) {
    const next = loadFromJson(saveToJson(startNextSeason(loadFromJson(saveToJson(summer)))));
    for (const id of ids) expect(next.careers![id]).toEqual(closed.careers![id]);
  }
});
