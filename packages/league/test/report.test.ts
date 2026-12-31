/** What the staff knows: the staff's view of a prospect, the team's board, gems, the written report and the comp. */
import { beforeAll, describe, expect, it } from 'vitest';
import prospectsJson from '@hockey/data/prospects.json';
import compsJson from '@hockey/data/comps.json';
import type { CompsFile } from '@hockey/data';
import { draftSim, loadFromJson, newLeague, openSummer, saveToJson, setDraftAuto, simUntil, startNextSeason, TUNING, type LeagueState, type Prospect, type ProspectsFile, type Scout } from '../src/index';
import { makeupOf, styleName } from '../src/makeup';
import { estimatedCeil, isRealProspect, makeClass, publicRank, publicScore } from '../src/prospects';
import { CHARACTER_WORDS } from '../src/report-words';
import { candidates, colleagueOf, didOf, groupValues, report, roundOf, type CompPlayer } from '../src/report';
import { starsOf as starsOfCeil } from '../src/potential';
import type { GameLine } from '../src/games';
import { makeStaff, ourBoard, readOf, scoutMonth, staffView, setAutoScout, type StaffView } from '../src/scouting';
import { fakeSim, leagueFile } from './helpers';

const file = prospectsJson as unknown as ProspectsFile;
const past = (compsJson as unknown as CompsFile).players;
const S = TUNING.scouting;
const sum = (v: readonly number[]): number => v.reduce((a, b) => a + b, 0);
const mean = (v: readonly number[]): number => sum(v) / v.length;

/** A scout with the given gifts (the id fixes his draws, so two scouts with one id read the same prospect with the same luck). */
const scout = (over: Partial<Scout> = {}): Scout => ({ id: 'scout1', name: 'Test Scout', region: 'any', ability: 0.55, leaning: 'none', sure: 1, ...over });
/** `st` with its class members (or `members`) watched `views` times each: by the given scouts in turn. */
function watched(st: LeagueState, views: number, scouts: Scout[] = st.scouts!, members?: Prospect[]): LeagueState {
  const list = members ?? st.prospects!.filter((p) => p.club === null && p.year === 2027);
  const viewings: Record<string, number[]> = {};
  list.forEach((p, i) => { const v = scouts.map(() => 0); v[i % scouts.length] = views; viewings[p.id] = v; });
  return { ...st, scouts, viewings };
}
const classOf = (st: LeagueState): Prospect[] => st.prospects!.filter((p) => p.club === null && p.year === 2027);

let base: LeagueState;
const boards: LeagueState[] = [];       // three seeds: a class watched 6 to 10 times each (synthetic, evenly spread)
const seasons: LeagueState[] = [];      // three seeds: a season played with auto scouting
beforeAll(() => {
  base = newLeague(leagueFile(), 'TOR', 5, { growth: true, prospects: file });
  for (const seed of [3, 5, 8]) {
    const st = newLeague(leagueFile(), 'TOR', seed, { growth: true, prospects: file });
    const list = classOf(st);
    const viewings: Record<string, number[]> = {};
    list.forEach((p, i) => { const v = st.scouts!.map(() => 0); v[i % 7] = 6 + (i % 5); viewings[p.id] = v; });
    boards.push({ ...st, viewings });
    seasons.push(simUntil(st, fakeSim(), 'end'));
  }
}, 240000);

describe('what the staff knows of a prospect', () => {
  it('an unseen prospect has no numbers and no report; a real prospect watched 30 times has numbers and no report', () => {
    const p = classOf(base)[0]!;
    const v = staffView(base, p);
    expect(v).toEqual({ seen: 0, scouted: false });
    expect(report(base, p, past)).toBeNull();
    const real = base.prospects!.find(isRealProspect)!;
    const st = { ...base, viewings: { [real.id]: [30, 0, 0, 0, 0, 0, 0] } };
    const rv = staffView(st, real);
    expect(rv.scouted).toBe(true);
    if (rv.scouted) { expect(rv.seen).toBe(30); expect(rv.stars).toBeGreaterThan(0); expect(rv.range[1]).toBeGreaterThanOrEqual(rv.range[0]); expect(['low', 'medium', 'high']).toContain(rv.sure); }
    expect(report(st, real, past)).toBeNull();
  });

  it('hands out nothing hidden: no level, ceiling, make-up, scout ability, leaning or sureness (as numbers) in a view or a report, at any depth', () => {
    const hidden = new Set(['level', 'ceil', 'ability', 'leaning', 'primary', 'secondary', 'noise', 'gNoise']);
    const bad = (x: unknown): boolean => x !== null && typeof x === 'object' && (Object.keys(x).some((k) => hidden.has(k) || (k === 'sure' && typeof (x as Record<string, unknown>)[k] === 'number')) || Object.values(x).some(bad));
    const st = boards[0]!;
    for (const p of classOf(st).slice(0, 60)) { expect(bad(staffView(st, p))).toBe(false); expect(bad(report(st, p, past))).toBe(false); }
  });

  it('sharpens with viewings: the mean distance to the true ceiling falls at 0, 5 and 15 viewings by an average scout, and at 15 is at most half of that at 0 (2,000+ members)', () => {
    const seeds = [1, 2, 3, 4, 5, 6, 7];
    const err = (views: number): number => {
      const e: number[] = [];
      for (const seed of seeds) {
        const members = makeClass(seed, 2027, file.shares, new Set());
        for (const p of members) {
          const st = { ...base, seed, scouts: [scout()], viewings: views === 0 ? {} : { [p.id]: [views] }, prospects: [p] } as LeagueState;
          const r = readOf(st, p);
          e.push(Math.abs((r === null ? estimatedCeil(p, 'public', seed, st.season).value : r.ceil) - p.ceil));
        }
      }
      expect(e.length).toBeGreaterThanOrEqual(2000);
      return mean(e);
    };
    const [a, b, c] = [err(0), err(5), err(15)];
    expect(b).toBeLessThan(a);
    expect(c).toBeLessThan(b);
    expect(c).toBeLessThanOrEqual(a / 2);
  });

  it('is wrong sometimes: at 10 or more viewings at least 5% of true ceilings lie outside the shown range (the default staff)', () => {
    let out = 0, n = 0;
    for (const seed of [1, 2, 3, 4, 5, 6, 7]) {
      const list = makeClass(seed, 2027, file.shares, new Set());
      const st = { ...watched({ ...base, seed, scouts: makeStaff(seed, new Set()) }, 10, undefined, list), prospects: list };
      for (const p of list) {
        const v = staffView(st, p);
        if (!v.scouted) continue;
        n++;
        if (p.ceil < v.range[0] - 0.5 || p.ceil > v.range[1] + 0.5) out++;
      }
    }
    expect(n).toBeGreaterThan(2000);
    expect(out / n).toBeGreaterThanOrEqual(0.05);
    expect(out / n).toBeLessThan(0.4);
  });

  it('a too-sure scout (0.6) shows a narrower range than a careful one (1.3) for the same viewings; a size scout reads a 6\'4" player higher than a none scout', () => {
    const list = classOf(base).slice(0, 120);
    const width = (sure: number): number => mean(list.map((p) => {
      const v = staffView({ ...base, scouts: [scout({ sure })], viewings: { [p.id]: [4] }, prospects: [p] } as LeagueState, p);
      return v.scouted ? v.range[1] - v.range[0] : 0;
    }));
    expect(width(0.6)).toBeLessThan(width(1.3));
    const tall = [2027, 2028, 2029].flatMap((y) => makeClass(4, y, file.shares, new Set())).filter((p) => p.height >= 76).slice(0, 60);
    expect(tall.length).toBeGreaterThan(20);
    const read = (leaning: Scout['leaning']): number => mean(tall.map((p) => readOf({ ...base, season: '2026-27', scouts: [scout({ leaning })], viewings: { [p.id]: [5] }, prospects: [p] } as LeagueState, p)!.ceil));
    expect(read('size')).toBeGreaterThan(read('none') + 0.5);
  });

  it('a small-man scout reads a short player lower; a home scout reads a player from his region higher', () => {
    const members = makeClass(4, 2027, file.shares, new Set());
    const short = members.filter((p) => p.height <= 69).slice(0, 40);
    const r = (ps: Prospect[], s: Scout): number => mean(ps.map((p) => readOf({ ...base, scouts: [s], viewings: { [p.id]: [5] }, prospects: [p] } as LeagueState, p)!.ceil));
    expect(r(short, scout({ leaning: 'small' }))).toBeLessThan(r(short, scout({ leaning: 'none' })) - 0.5);
    const swedes = members.filter((p) => p.country === 'SWE').slice(0, 30);
    expect(swedes.length).toBeGreaterThan(5);
    expect(r(swedes, scout({ leaning: 'home', region: 'nordic' }))).toBeGreaterThan(r(swedes, scout({ leaning: 'none', region: 'nordic' })) + 0.5);
  });

  it('is the same for the same state, and a view with a scout has only how often he was seen when nobody saw him', () => {
    const st = boards[1]!;
    const p = classOf(st)[7]!;
    expect(staffView(st, p)).toEqual(staffView({ ...st }, p));
    expect(staffView({ ...st, viewings: undefined }, p)).toEqual({ seen: 0, scouted: false });
  });
});

describe('the board, gems and flags', () => {
  it('ourBoard has every class member once, in the public order when nobody has been seen, and ranks agree with it', () => {
    expect(ourBoard(base, 2027)).toEqual(publicRank(base, 2027));
    const st = boards[2]!;
    const order = ourBoard(st, 2027);
    expect(order).toHaveLength(300);
    expect(new Set(order).size).toBe(300);
    expect(order).not.toEqual(publicRank(st, 2027));
    for (const p of classOf(st).slice(0, 40)) {
      const v = staffView(st, p);
      expect(v.scouted).toBe(true);
      if (v.scouted) { expect(v.ourRank).toBe(order.indexOf(p.id) + 1); expect(v.consensus).toBe(publicRank(st, 2027).indexOf(p.id) + 1); }
    }
  });

  it('gems: 5 to 25 on the board at the end of a season with auto scouting (three seeds), and 55 to 90% of them have a true ceiling above the public estimate; flags and kinds are consistent', () => {
    let gems = 0, real = 0;
    for (const st of seasons) {
      const views = classOf(st).map((p) => [p, staffView(st, p)] as const);
      const g = views.filter(([, v]) => v.scouted && v.gem !== null);
      expect(g.length).toBeGreaterThanOrEqual(5);
      expect(g.length).toBeLessThanOrEqual(25);
      gems += g.length;
      real += g.filter(([p]) => p.ceil > estimatedCeil(p, 'public', st.seed, st.season).value).length;
      for (const [, v] of views) {
        if (!v.scouted) { continue; }
        const gap = Math.max(S.gem.min, v.consensus * S.gem.share);
        expect(v.gem !== null).toBe(v.ourRank <= v.consensus - gap);
        if (v.gem !== null) { expect(v.flag).toBeNull(); expect(v.gem === 'boom').toBe(v.sure === 'low'); if (v.sure !== 'low' && v.now >= S.readyNow + 1) expect(v.gem).toBe('ready'); if (v.now <= S.readyNow - 1) expect(v.gem).not.toBe('ready'); if (v.gem === 'sleeper') expect(v.sure).toBe('high'); }
        if (v.flag === 'overrated') expect(v.ourRank).toBeGreaterThanOrEqual(v.consensus + gap);
        if (v.flag === 'safe') expect(v.sure).toBe('high');
      }
    }
    expect(real / gems).toBeGreaterThanOrEqual(0.55);
    // Upper bar 0.85 until the goalie rule of 2026-12-08 (ledger S.29): 38 of 45 before it, 40 of 45 with it.
    expect(real / gems).toBeLessThanOrEqual(0.9);
  });

  it('the sure word follows the half-range: high at 3 or less, medium to 5.5, else low; more viewings never make a player less sure on average', () => {
    const list = classOf(base).slice(0, 100);
    const rank = { low: 0, medium: 1, high: 2 } as const;
    const sureAt = (views: number): number => mean(list.map((p) => { const v = staffView({ ...base, scouts: [scout()], viewings: { [p.id]: [views] }, prospects: [p] } as LeagueState, p); return v.scouted ? rank[v.sure] : 0; }));
    expect(sureAt(1)).toBeLessThan(sureAt(5));
    expect(sureAt(5)).toBeLessThan(sureAt(15) + 1e-9);
    for (const p of list.slice(0, 30)) {
      const r = readOf({ ...base, scouts: [scout()], viewings: { [p.id]: [3] }, prospects: [p] } as LeagueState, p)!;
      expect(r.sure).toBe(r.half <= S.read.sure.high ? 'high' : r.half <= S.read.sure.medium ? 'medium' : 'low');
    }
  });
});

describe('the report', () => {
  it('the same state gives the same report twice; one more viewing never throws and keeps the tag labels and character words short, with no "club" in a word or a paragraph', () => {
    const st = boards[0]!;
    const lines = (r: NonNullable<ReturnType<typeof report>>): string[] => [...r.strengths.map((x) => x.label), ...r.concerns.map((x) => x.label), ...r.character!.words];
    let words = 0, withSaid = 0;
    for (const p of classOf(st)) {
      const a = report(st, p, past)!, b = report(st, p, past)!;
      expect(a).toEqual(b);
      expect(a.strengths.length).toBeGreaterThanOrEqual(2);
      for (const l of lines(a)) { expect(l.length, l).toBeLessThan(70); expect(l, l).not.toMatch(/club/i); words++; }
      if (a.said !== null) { withSaid++; expect(a.said.text).not.toMatch(/club/i); expect(a.said.text).not.toMatch(/[{}]/); }
      if (p.id.endsWith('7')) {
        const more = { ...st, viewings: { ...st.viewings, [p.id]: st.viewings![p.id]!.map((n, i) => (n > 0 ? n + 1 : i === 0 ? 1 : 0)) } };
        for (const l of lines(report(more, p, past)!)) expect(l.length).toBeLessThan(70);
      }
    }
    expect(words).toBeGreaterThan(1000);
    expect(withSaid).toBeGreaterThan(5);
  });

  it('the character words are short', () => {
    for (const w of [CHARACTER_WORDS.work.up, CHARACTER_WORDS.work.down, CHARACTER_WORDS.work.mid, CHARACTER_WORDS.timing.up, CHARACTER_WORDS.timing.down, CHARACTER_WORDS.timing.mid, CHARACTER_WORDS.bloom]) expect(w.length).toBeLessThan(20);
  });

  it('a report names the scout who saw him most, lists each scout\'s own view, and the take is the staff\'s rank', () => {
    const st = boards[0]!;
    const p = classOf(st)[3]!;
    const two = { ...st, viewings: { ...st.viewings, [p.id]: [2, 5, 0, 0, 0, 0, 0] } };
    const r = report(two, p, past)!;
    expect(r.by).toBe(st.scouts![1]!.name);
    expect(r.views.map((v) => v.seen)).toEqual([2, 5]);
    expect(r.views.map((v) => v.scout)).toEqual([st.scouts![0]!.name, st.scouts![1]!.name]);
    const v = staffView(two, p);
    expect(v.scouted && r.take === v.ourRank).toBe(true);
  });

  it('states the true primary or secondary style at least 70% of the time with 10 or more viewings, and less often with 1', () => {
    const right = (views: number): number => {
      let ok = 0, n = 0;
      for (const seed of [3, 5, 8]) {
        const st = watched(newLeague(leagueFile(), 'TOR', seed, { growth: true, prospects: file }), views);
        for (const p of classOf(st)) {
          const m = makeupOf(p, seed);
          if (m.primary === null) continue;
          const r = report(st, p, past)!;
          n++;
          if (r.type === styleName(m.primary) || (m.secondary !== null && r.type === styleName(m.secondary))) ok++;
        }
      }
      return ok / n;
    };
    const ten = right(10);
    expect(ten).toBeGreaterThanOrEqual(0.7);
    expect(right(1)).toBeLessThan(ten);
  }, 60000);

  it('a goalie has no type but "Goalie"; his findings are a goalie\'s', () => {
    const st = boards[0]!;
    const goalies = classOf(st).filter((p) => p.position === 'G');
    expect(goalies.length).toBeGreaterThan(10);
    for (const g of goalies.slice(0, 20)) {
      const r = report(st, g, past)!;
      expect(r.type).toBe('Goalie');
      for (const [name] of groupValues(g, st.seed)) expect(['reflex', 'position', 'glove', 'poise']).toContain(name);
    }
  });
});

describe('the comp', () => {
  const stated = (r: NonNullable<ReturnType<typeof report>>): string => r.type!;

  it('is none under minViews; a real prospect has none', () => {
    const st = boards[0]!;
    const p = classOf(st)[10]!;
    const few = { ...st, viewings: { ...st.viewings, [p.id]: [S.reveal.comp - 1, 0, 0, 0, 0, 0, 0] } };
    expect(report(few, p, past)!.comp).toBeNull();
    const enough = { ...st, viewings: { ...st.viewings, [p.id]: [S.reveal.comp, 0, 0, 0, 0, 0, 0] } };
    expect(report(enough, p, past)!.comp).not.toBeNull();
    const real = st.prospects!.find(isRealProspect)!;
    expect(report({ ...st, viewings: { [real.id]: [30, 0, 0, 0, 0, 0, 0] } }, real, past)).toBeNull();
  });

  it('on a scouted board (three seeds) at least 20% of comps are past players (id null) and at least 20% players of the league now; without the file every comp is a league player', () => {
    let pastN = 0, leagueN = 0, n = 0;
    for (const st of boards) {
      const league = new Set(st.clubs.flatMap((c) => c.players.map((q) => q.id)));
      for (const p of classOf(st)) {
        const c = report(st, p, past)!.comp;
        if (c === null) continue;
        n++;
        if (c.id === null) pastN++; else { leagueN++; expect(league.has(c.id)).toBe(true); }
        const without = report(st, p)!.comp;
        if (without !== null) expect(without.id).not.toBeNull();
      }
    }
    expect(n).toBeGreaterThan(800);
    expect(pastN / n).toBeGreaterThanOrEqual(0.2);
    expect(leagueN / n).toBeGreaterThanOrEqual(0.2);
  });

  it('is a man people know: the first round is compared to names, and few of all the comps are past players nobody remembers', () => {
    const fame = new Map(past.map((x) => [x[0], x[7] ?? 0]));
    let n = 0, nobody = 0;
    const first: number[] = [];
    for (const st of boards) {
      const rows = classOf(st).map((p) => ({ p, c: report(st, p, past)!.comp })).filter((x) => x.c !== null).sort((a, b) => b.p.ceil - a.p.ceil);
      rows.forEach(({ c }, i) => { n++; if (c!.id !== null) return; const f = fame.get(c!.name)!; if (f < 25) nobody++; if (i < 32) first.push(f); });
    }
    expect(nobody / n).toBeLessThan(0.1);
    expect(first.reduce((a, b) => a + b, 0) / first.length).toBeGreaterThan(50);
  });

  it('is of the same position group, aged 24 or more when from the league, within the band of the rounded estimate, and shares the stated type in at least 80% of skater comps', () => {
    let shares = 0, skaters = 0;
    const group = (pos: string): string => (pos === 'C' ? 'C' : pos === 'LW' || pos === 'RW' ? 'W' : pos === 'G' ? 'G' : 'D');
    for (const st of boards) {
      const players = new Map(st.clubs.flatMap((c) => c.players).map((q) => [q.id, q] as const));
      const pastBy = new Map(past.map((q) => [q[0], q] as const));
      for (const p of classOf(st)) {
        const r = report(st, p, past)!;
        if (r.comp === null) continue;
        const target = Math.round(readOf(st, p)!.ceil / 2) * 2;
        if (r.comp.id !== null) {
          const q = players.get(r.comp.id)!;
          expect(q.age).toBeGreaterThanOrEqual(S.comp.minAge);
          expect(group(q.position)).toBe(group(p.position));
          expect(Math.abs(q.overall - target)).toBeLessThanOrEqual(S.comp.band);
          if (p.position !== 'G') { skaters++; if ([q.style?.primary, q.style?.secondary].some((s) => s !== undefined && s !== null && styleName(s) === stated(r))) shares++; }
        } else {
          const q = pastBy.get(r.comp.name) as CompPlayer;
          expect(q[1]).toBe(group(p.position));
          expect(Math.abs(q[3] - target)).toBeLessThanOrEqual(S.comp.band);
          if (p.position !== 'G') { skaters++; if (q[2] !== null && styleName(q[2] as never) === stated(r)) shares++; }
        }
      }
    }
    expect(shares / skaters).toBeGreaterThanOrEqual(0.8);
  });

  it('is the same for the same state, and one more viewing that changes neither the stated type nor the rounded estimate keeps it', () => {
    const st = boards[1]!;
    let kept = 0, tried = 0;
    for (const p of classOf(st).slice(0, 120)) {
      const a = report(st, p, past)!;
      expect(report(st, p, past)!.comp).toEqual(a.comp);
      const i = st.viewings![p.id]!.findIndex((n) => n > 0);
      const more = { ...st, viewings: { ...st.viewings, [p.id]: st.viewings![p.id]!.map((n, k) => (k === i ? n + 1 : n)) } };
      const b = report(more, p, past)!;
      const same = b.type === a.type && Math.round(readOf(more, p)!.ceil / 2) === Math.round(readOf(st, p)!.ceil / 2);
      if (same) { tried++; if (JSON.stringify(b.comp) === JSON.stringify(a.comp)) kept++; }
    }
    expect(tried).toBeGreaterThan(40);
    expect(kept).toBe(tried);
  });

  it('on a scouted board no player is the comp of more than 4 class members (three seeds)', () => {
    for (const st of boards) {
      const use = new Map<string, number>();
      for (const p of classOf(st)) {
        const c = report(st, p, past)!.comp;
        if (c !== null) { const k = `${c.id}|${c.name}`; use.set(k, (use.get(k) ?? 0) + 1); }
      }
      expect(Math.max(...use.values())).toBeLessThanOrEqual(4);
    }
  });

  it('never matches by name: a past player is his own candidate even when a league player has his name', () => {
    const st = boards[0]!;
    const q = st.clubs[0]!.players.find((x) => x.position === 'C' && x.age >= 24)!;
    const twin: CompPlayer[] = [[q.name, 'C', 'Playmaker', 80, 73, 190, 2010]];
    const all = candidates(st, twin), none = candidates(st, undefined);
    expect(all.length).toBe(none.length + 1);
    expect(all.filter((c) => c.name === q.name).map((c) => c.id).sort()).toEqual([null, q.id].sort());
  });
});

describe('the staff and the draft', () => {
  it('a season with no viewings, then the draft with auto on: the staff pick the best available by the public view plus need, and nothing throws', () => {
    let st = setAutoScout(newLeague(leagueFile(), 'TOR', 6, { growth: true, prospects: file }), false);
    st = simUntil(st, fakeSim(), 'end');
    expect(Object.keys(st.viewings ?? {})).toHaveLength(0);
    const open = setDraftAuto(openSummer(st), true);
    const before = open.prospects!;
    const after = draftSim(open, 'end');
    expect(after.draft!.done).toBe(true);
    const D = TUNING.draft;
    const mine = open.draft!.picks.filter((pk) => pk.club === open.userClub);
    expect(mine.length).toBeGreaterThan(0);
    const taken = new Set<string>();
    for (const pk of after.draft!.picks) {
      if (pk.club === open.userClub && pk.prospect !== null) {
        const free = before.filter((p) => p.year === open.draft!.year && p.club === null && !taken.has(p.id));
        const best = Math.max(...free.map((p) => publicScore(open, p)));
        const got = before.find((p) => p.id === pk.prospect)!;
        expect(publicScore(open, got)).toBeGreaterThanOrEqual(best - D.need - D.goalieEase - 2);
      }
      if (pk.prospect !== null) taken.add(pk.prospect);
    }
  }, 120000);

  it('a season of scouting then the draft with auto on: the staff\'s picks come from the board, nothing throws, and the next season starts', () => {
    const open = setDraftAuto(openSummer(seasons[0]!), true);
    const after = draftSim(open, 'end');
    expect(after.draft!.done).toBe(true);
    const next = startNextSeason(after);
    expect(next.season).not.toBe(open.season);
  }, 120000);

  it('a man already picked has no note, no facts and no bust mark once the draft is run to its end; a man not picked still can (final fix A1)', () => {
    const open = setDraftAuto(openSummer(seasons[0]!), true);
    const after = draftSim(open, 'end');
    const year = open.draft!.year;
    const before = new Map(open.prospects!.filter((p) => p.year === year && !isRealProspect(p)).map((p) => [p.id, report(open, p, past)] as const));
    const picked = after.prospects!.filter((p) => p.year === year && p.club !== null && !isRealProspect(p));
    const free = after.prospects!.filter((p) => p.year === year && p.club === null && !isRealProspect(p));
    expect(picked.length).toBeGreaterThan(100);
    // Men who had a note or a bust mark the day before are among them.
    expect(picked.filter((p) => before.get(p.id)?.said != null).length).toBeGreaterThan(5);
    expect(picked.filter((p) => before.get(p.id)?.bust === true).length).toBeGreaterThan(0);
    for (const p of picked) {
      const r = report(after, p, past);
      if (r === null) continue;
      expect(r.said, p.id).toBeNull(); expect(r.facts, p.id).toBeNull(); expect(r.bust, p.id).toBe(false);
    }
    // A man nobody took is still talked about.
    expect(free.some((p) => report(after, p, past)?.said != null)).toBe(true);
  }, 120000);

  it('keeps no scouting that a save does not already hold: the save of a scouted state has no report, finding or comp in it', () => {
    const text = saveToJson(seasons[0]!);
    expect(text).not.toMatch(/"comp"|"findings"|"traits"|"likes"|"worries"/);
    expect(loadFromJson(text).viewings).toEqual(seasons[0]!.viewings);
  });
});

// The scouts' reads are fixed per scout and prospect: a month of viewings cannot move a finished month's read away from the truth faster than the error allows.
describe('reads', () => {
  it('a scout\'s read moves toward the truth with more viewings (the same draw, a smaller error)', () => {
    const list = classOf(base).slice(0, 80);
    const dist = (views: number): number => mean(list.map((p) => Math.abs(readOf({ ...base, scouts: [scout()], viewings: { [p.id]: [views] }, prospects: [p] } as LeagueState, p)!.ceil - p.ceil)));
    expect(dist(2)).toBeLessThan(dist(1));
    expect(dist(8)).toBeLessThan(dist(2));
  });

  it('scoutMonth still only counts viewings (the staff\'s knowledge is computed, never stored)', () => {
    const st = { ...base, trend: { day: 0, overall: {}, attrs: {} } } as unknown as LeagueState;
    const r = scoutMonth(st);
    expect(Object.keys(r)).toEqual(['viewings', 'seenIn', 'sent', 'sentFor', 'learned']);
  });
});

export type { StaffView };

describe('the facts of a note (Task 2)', () => {
  const night = (o: Partial<GameLine>): GameLine => ({ date: '2027-01-09', opponent: 'Kelowna', away: true, g: 0, a: 0, s: 0, toi: '18:00', sa: 0, ga: 0, seen: true, ...o });
  it('did: goals and assists in words, then the shots; a goalie his saves on shots', () => {
    expect(didOf(night({ g: 2, a: 1, s: 5 }), false)).toBe('two goals and an assist on five shots');
    expect(didOf(night({ g: 1, s: 1 }), false)).toBe('a goal on one shot');
    expect(didOf(night({ a: 3, s: 12 }), false)).toBe('three assists on 12 shots');
    expect(didOf(night({}), false)).toBe('no points');
    expect(didOf(night({ s: 4 }), false)).toBe('no points on four shots');
    expect(didOf(night({ g: 1, a: 2 }), false)).toBe('a goal and two assists');
    expect(didOf(night({ sa: 33, ga: 2, toi: '60:00' }), true)).toBe('31 saves on 33 shots');
  });
  it('rounds: the round each rank falls in, at most the seventh', () => {
    expect([1, 32, 33, 64, 65, 250].map(roundOf)).toEqual([1, 1, 2, 2, 3, 7]);
  });
  it('colleague: the other scout with enough viewings whose stars differ most, or nobody when all agree', () => {
    const mk = (id: string, name: string): Scout => scout({ id, name });
    const lead = { scout: mk('a', 'A A'), views: 6, ceil: 84, now: 40, err: 0, tilt: 0 };
    const near = { scout: mk('b', 'B B'), views: 4, ceil: 78, now: 40, err: 0, tilt: 0 };
    const far = { scout: mk('c', 'C C'), views: 1, ceil: 66, now: 40, err: 0, tilt: 0 };
    expect(starsOfCeil(66)).toBeLessThan(starsOfCeil(78)); expect(starsOfCeil(78)).toBeLessThan(starsOfCeil(84));
    expect(colleagueOf([lead, near, far], lead)).toEqual({ name: 'B B', side: 'lower' });          // the far one has seen him once: not enough
    expect(colleagueOf([lead, { ...near, ceil: 84 }], lead)).toBeNull();
    expect(colleagueOf([lead, { ...near, ceil: 94 }], lead)).toEqual({ name: 'B B', side: 'higher' });
    expect(colleagueOf([lead, near, { ...far, views: 3 }], lead)).toEqual({ name: 'C C', side: 'lower' });
  });
  it('on a staff of two that both watched the class: a note\'s colleague is the other man when their stars differ, and facts are null exactly when there is no note', () => {
    const a = scout({ id: 'scout1', name: 'First Man' }), b = scout({ id: 'scout2', name: 'Second Man', ability: 0.3 });
    const viewings: Record<string, number[]> = {};
    for (const p of classOf(base)) viewings[p.id] = [6, 3];
    const st = { ...base, scouts: [a, b], viewings };
    let notes = 0, differ = 0;
    for (const p of classOf(st)) {
      const r = report(st, p, past)!;
      expect(r.facts === null).toBe(r.said === null);
      if (r.facts === null) continue;
      notes++;
      const [va, vb] = r.views;
      if (va!.stars !== vb!.stars) { differ++; expect(r.facts.colleague).toEqual({ name: 'Second Man', side: vb!.stars > va!.stars ? 'higher' : 'lower' }); }
      else expect(r.facts.colleague).toBeNull();
      expect(r.facts.seen).toBe(6);
    }
    expect(notes).toBeGreaterThan(10); expect(differ).toBeGreaterThan(0);
  });
  it('the timing words read as a person would say them', () => {
    expect(CHARACTER_WORDS.timing.up).toBe('Early developer');
    expect(CHARACTER_WORDS.timing.down).toBe('Slow to develop');
  });
});
