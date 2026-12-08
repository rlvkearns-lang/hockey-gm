/** Scouts and viewings: the staff, a month of watching, sending, auto scouting, pruning, saves. */
import { beforeAll, describe, expect, it } from 'vitest';
import prospectsJson from '@hockey/data/prospects.json';
import { closeSeason, loadFromJson, newLeague, openSummer, saveToJson, simUntil, startNextSeason, TUNING, type LeagueState, type Prospect, type ProspectsFile } from '../src/index';
import { draftSim } from '../src/draft';
import { lastGames, monthGames } from '../src/games';
import { LEAGUES, displayLeague } from '../src/places';
import { publicRank } from '../src/prospects';
import { stepDays } from '../src/season';
import { makeStaff, publicScout, regionOfLeague, scoutMonth, scoutsWhoSaw, sendScout, setAutoScout, viewsOf, withScouts } from '../src/scouting';
import { fakeSim, leagueFile } from './helpers';

const file = prospectsJson as unknown as ProspectsFile;
const S = TUNING.scouting;
let st0: LeagueState;
beforeAll(() => { st0 = newLeague(leagueFile(), 'TOR', 5, { growth: true, prospects: file }); }, 60000);

/** The state as the monthly step `m` (0 = November) meets it. */
const atMonth = (st: LeagueState, m: number): LeagueState => ({ ...st, trend: { day: stepDays(st.start, -1, 400)[m]!, overall: {}, attrs: {} } });
const classOf = (st: LeagueState): Prospect[] => st.prospects!.filter((p) => p.club === null && p.year === 2027);
const sum = (v: number[] | undefined): number => (v ?? []).reduce((a, b) => a + b, 0);
const monthTotals = (st: LeagueState, r: ReturnType<typeof scoutMonth>): { perScout: number[]; perPlayer: Record<string, number> } => {
  const perScout = st.scouts!.map(() => 0), perPlayer: Record<string, number> = {};
  for (const [id, v] of Object.entries(r.viewings ?? {})) {
    const before = st.viewings?.[id] ?? [];
    v.forEach((n, i) => { perScout[i] = (perScout[i] ?? 0) + n - (before[i] ?? 0); });
    perPlayer[id] = sum(v) - sum(before);
  }
  return { perScout, perPlayer };
};

const KEYS = ['ability', 'leaning', 'sure'];
const hasHidden = (x: unknown): boolean => x !== null && typeof x === 'object' && (Object.keys(x).some((k) => KEYS.includes(k)) || Object.values(x).some(hasHidden));

describe('the staff', () => {
  it('nothing scoutsWhoSaw or publicScout returns carries ability, leaning or sure, at any depth', () => {
    const st = scoutMonth(atMonth(st0, 0));
    const seen: LeagueState = { ...atMonth(st0, 0), viewings: st.viewings, seenIn: st.seenIn };
    let checked = 0;
    for (const id of Object.keys(st.viewings!)) {
      const who = scoutsWhoSaw(seen, id);
      expect(who.length).toBeGreaterThan(0);
      expect(hasHidden(who)).toBe(false);
      for (const w of who) expect(Object.keys(w.scout).sort()).toEqual(['id', 'name', 'region']);
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
    for (const s of seen.scouts!) expect(hasHidden(publicScout(s))).toBe(false);
    expect(hasHidden(seen.scouts)).toBe(true);
  });

  it('is the same for a seed: seven scouts, six regions and the head scout, unique invented names not in taken', () => {
    const a = makeStaff(7, new Set()), b = makeStaff(7, new Set());
    expect(a).toEqual(b);
    expect(a).toHaveLength(7);
    expect(a.map((s) => s.region)).toEqual(['west', 'ontario', 'quebec', 'usa', 'nordic', 'east', 'any']);
    expect(new Set(a.map((s) => s.name)).size).toBe(7);
    expect(new Set(a.map((s) => s.id)).size).toBe(7);
    expect(makeStaff(8, new Set())).not.toEqual(a);
    const c = makeStaff(7, new Set(a.map((s) => s.name)));
    expect(c.some((s) => a.some((x) => x.name === s.name))).toBe(false);
    for (const s of a) {
      expect(s.ability).toBeGreaterThanOrEqual(S.ability.min); expect(s.ability).toBeLessThanOrEqual(S.ability.max);
      expect(s.sure).toBeGreaterThanOrEqual(S.sure.min); expect(s.sure).toBeLessThanOrEqual(S.sure.max);
    }
    expect(publicScout(a[0]!)).toEqual({ id: a[0]!.id, name: a[0]!.name, region: 'west' });
  });

  it('every league key and name in places.ts has a region; only the AHL is the head scout\'s', () => {
    for (const [key, l] of Object.entries(LEAGUES)) {
      const r = regionOfLeague(key);
      expect(r, key).toBeDefined();
      expect(regionOfLeague(displayLeague(key)), key).toBe(r);
      if (l.name !== 'AHL') expect(r, key).not.toBe('any');
    }
    expect(regionOfLeague('WHL')).toBe('west');
    expect(regionOfLeague('OHL')).toBe('ontario');
    expect(regionOfLeague('QMJHL')).toBe('quebec');
    expect(regionOfLeague('NTDP')).toBe('usa');
    expect(regionOfLeague('Liiga')).toBe('nordic');
    expect(regionOfLeague('KHL')).toBe('east');
    expect(regionOfLeague('AHL')).toBe('any');
    expect(regionOfLeague('Nowhere League')).toBe('any');
  });

  it('a new league has a staff; a state without scouts gets one on load and a state without prospects none', () => {
    expect(st0.scouts).toHaveLength(7);
    const bare = { ...st0 }; delete bare.scouts;
    expect(withScouts(bare).scouts).toEqual(st0.scouts);
    expect(withScouts(st0)).toBe(st0);
    const noProspects = { ...st0 }; delete noProspects.scouts; delete noProspects.prospects;
    expect(withScouts(noProspects).scouts).toBeUndefined();
  });
});

describe('one month', () => {
  it('with auto on: each scout makes at most perMonth viewings, none outside his region, no player over the cap, and most of the budget is used', () => {
    const base = atMonth(st0, 0);
    let total = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const st = { ...base, seed };
      const r = scoutMonth(st);
      const { perScout, perPlayer } = monthTotals(st, r);
      perScout.forEach((n) => expect(n).toBeLessThanOrEqual(S.perMonth));
      total += sum(perScout);
      for (const n of Object.values(perPlayer)) expect(n).toBeLessThanOrEqual(S.maxPerPlayerMonth);
      const byId = new Map(st.prospects!.map((p) => [p.id, p] as const));
      for (const [id, v] of Object.entries(r.viewings!)) v.forEach((n, i) => {
        if (n === 0 || st.scouts![i]!.region === 'any') return;
        expect(regionOfLeague(byId.get(id)!.league)).toBe(st.scouts![i]!.region);
      });
      expect(Object.values(r.seenIn!).every((v) => v[0]! > 0 && v.length === 1)).toBe(true);
      expect(Object.keys(r.seenIn!).sort()).toEqual(Object.keys(r.viewings!).sort());
    }
    expect(total / 20).toBeGreaterThan(0.85 * 7 * S.perMonth);
  });

  it('watches the team\'s own prospects in the scout\'s region `own` times, and only the class otherwise', () => {
    const st = atMonth(st0, 0);
    const mine = st.prospects!.filter((p) => p.club === 'TOR');
    expect(mine.length).toBeGreaterThan(0);
    const r = scoutMonth(st);
    const own = mine.filter((p) => sum(r.viewings![p.id]) > 0);
    expect(own.length).toBeGreaterThan(0);
    const inClass = new Set(classOf(st).map((p) => p.id));
    const mineIds = new Set(mine.map((p) => p.id));
    for (const id of Object.keys(r.viewings!)) expect(inClass.has(id) || mineIds.has(id)).toBe(true);
  });

  it('a starred player gets more viewings on average than an unstarred one of the same rank band (200 months)', () => {
    const base = atMonth(st0, 0);
    const band = publicRank(base, 2027).slice(40, 100).filter((id) => base.prospects!.find((p) => p.id === id)!.league !== 'AHL');
    const starred = band.slice(0, 20), plain = band.slice(20, 40);
    let a = 0, b = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const st = { ...base, seed, starred };
      const r = scoutMonth(st);
      a += starred.reduce((x, id) => x + sum(r.viewings![id]), 0) / starred.length;
      b += plain.reduce((x, id) => x + sum(r.viewings![id]), 0) / plain.length;
    }
    expect(a).toBeGreaterThan(b * 1.3);
  });

  it('a sent player gets at least sentViews from his region\'s scout and leaves `sent`', () => {
    const base = atMonth(st0, 0);
    const p = classOf(base).filter((q) => regionOfLeague(q.league) === 'ontario').at(-1)!;
    const st = sendScout(setAutoScout(base, false), p.id);
    expect(st.sent).toEqual([p.id]);
    const r = scoutMonth(st);
    const idx = st.scouts!.findIndex((s) => s.region === 'ontario');
    expect(r.viewings![p.id]![idx]).toBeGreaterThanOrEqual(S.sentViews);
    expect(r.sent ?? []).toEqual([]);
    expect(Object.keys(r.viewings!)).toEqual([p.id]);
  });

  it('a sent player who is gone, or was taken by a rival, before the month is dropped without a viewing', () => {
    const base = setAutoScout(atMonth(st0, 0), false);
    const [a, b] = classOf(base).slice(0, 2) as [Prospect, Prospect];
    const sent = sendScout(sendScout(base, a.id), b.id);
    const gone: LeagueState = { ...sent, prospects: sent.prospects!.filter((p) => p.id !== a.id).map((p) => (p.id === b.id ? { ...p, club: 'MTL' } : p)) };
    const r = scoutMonth(gone);
    expect(r.sent ?? []).toEqual([]);
    expect(Object.keys(r.viewings!)).toEqual([]);
  });

  it('sending refuses a stranger and a second send', () => {
    const p = classOf(st0)[0]!;
    expect(() => sendScout(st0, 'nobody')).toThrow(/no such prospect/);
    expect(() => sendScout(sendScout(st0, p.id), p.id)).toThrow(/already sent/);
  });

  it('auto off with nothing sent or starred: no viewing in a whole month; with one starred player only he is watched', () => {
    const off = setAutoScout(atMonth(st0, 0), false);
    expect(off.autoScout).toBe(false);
    const r = scoutMonth(off);
    expect(Object.keys(r.viewings ?? {})).toEqual([]);
    expect(Object.keys(r.seenIn ?? {})).toEqual([]);
    const star = classOf(off).filter((q) => regionOfLeague(q.league) === 'west')[0]!;
    const r2 = scoutMonth({ ...off, starred: [star.id] });
    expect(Object.keys(r2.viewings!)).toEqual([star.id]);
    expect(sum(r2.viewings![star.id])).toBeLessThanOrEqual(S.maxPerPlayerMonth);
    expect(sum(r2.viewings![star.id])).toBeGreaterThan(0);
    expect(setAutoScout(off, true).autoScout).toBeUndefined();
  });

  it('a region with no class member: nothing throws, nobody is watched twice over the cap', () => {
    const base = atMonth(st0, 0);
    const none: LeagueState = { ...base, prospects: base.prospects!.filter((p) => !(p.club === null && regionOfLeague(p.league) === 'quebec')) };
    const r = scoutMonth(none);
    const q = none.scouts!.findIndex((s) => s.region === 'quebec');
    const ownQuebec = new Set(none.prospects!.filter((p) => p.club === 'TOR' && regionOfLeague(p.league) === 'quebec').map((p) => p.id));
    let madeByQ = 0;
    for (const [id, v] of Object.entries(r.viewings!)) {
      if ((v[q] ?? 0) > 0) { expect(ownQuebec.has(id), id).toBe(true); madeByQ += v[q]!; }
    }
    expect(madeByQ).toBe(ownQuebec.size === 0 ? 0 : Math.min(S.own, madeByQ));
    if (ownQuebec.size > 0) expect(madeByQ).toBeGreaterThan(0);
    const nothing: LeagueState = { ...base, prospects: base.prospects!.filter((p) => p.club !== null && p.club !== 'TOR') };
    const r2 = scoutMonth(nothing);
    expect(Object.keys(r2.viewings!)).toEqual([]);
    const tiny: LeagueState = { ...base, prospects: classOf(base).slice(0, 3) };
    const r3 = monthTotals(tiny, scoutMonth(tiny));
    for (const n of Object.values(r3.perPlayer)) expect(n).toBeLessThanOrEqual(S.maxPerPlayerMonth);
  });

  it('is pure and the same for the same state; changes nothing it was given', () => {
    const st = atMonth(st0, 2);
    const before = JSON.stringify(st);
    const a = scoutMonth(st), b = scoutMonth(st);
    expect(a).toEqual(b);
    expect(JSON.stringify(st)).toBe(before);
  });

  it('writes the month step it is run in: seenIn[id][m]', () => {
    const st = atMonth(st0, 3);
    const r = scoutMonth(st);
    const [id, v] = Object.entries(r.seenIn!)[0]!;
    expect(v).toHaveLength(4);
    expect(v[3]).toBe(sum(r.viewings![id]));
    expect(v.slice(0, 3)).toEqual([0, 0, 0]);
  });
});

describe('a season', () => {
  it('auto off, nothing sent or starred: a whole regular season makes no viewing and no seenIn', () => {
    const off = setAutoScout(newLeague(leagueFile(), 'TOR', 1, { growth: true, prospects: file }), false);
    const done = simUntil(off, fakeSim(), 'seasonEnd');
    expect(done.phase).not.toBe('regular');
    expect(done.trend).not.toBeNull();
    expect(Object.keys(done.viewings ?? {})).toEqual([]);
    expect(Object.keys(done.seenIn ?? {})).toEqual([]);
  }, 120000);

  const seasons: LeagueState[] = [];
  beforeAll(() => {
    for (const seed of [1, 2, 3]) seasons.push(simUntil(newLeague(leagueFile(), 'TOR', seed, { growth: true, prospects: file }), fakeSim(), 'end'));
  }, 300000);

  it('with auto on makes 500 to 800 viewings in all, and seenIn adds up to viewings', () => {
    for (const st of seasons) {
      const total = Object.values(st.viewings!).reduce((a, v) => a + sum(v), 0);
      expect(total).toBeGreaterThanOrEqual(500); expect(total).toBeLessThanOrEqual(800);
      for (const [id, v] of Object.entries(st.viewings!)) { expect(sum(st.seenIn![id])).toBe(sum(v)); expect(v[v.length - 1]).toBeGreaterThan(0); }
    }
  });

  it('scouting state is under 40 KB at the end of a season', () => {
    for (const st of seasons) {
      const bytes = JSON.stringify({ scouts: st.scouts, viewings: st.viewings, seenIn: st.seenIn, sent: st.sent, autoScout: st.autoScout }).length;
      expect(bytes).toBeLessThan(40_000);
    }
  });

  it('marks the games lastGames shows: the sum over months of min(viewings that month, games that month)', () => {
    const st = seasons[0]!;
    let checked = 0;
    for (const p of st.prospects!) {
      const seen = st.seenIn![p.id];
      if (seen === undefined) continue;
      const last = p.lines[p.lines.length - 1]!;
      const gp = last[2], size = monthGames(p);
      let want = 0;
      for (let m = 0; m < 6; m++) { const from = m * size, to = m === 5 ? gp : Math.min(gp, from + size); want += Math.min(seen[m] ?? 0, Math.max(0, to - from)); }
      expect(lastGames(st, p, 500).filter((g) => g.seen)).toHaveLength(want);
      if (++checked >= 40) break;
    }
    expect(checked).toBeGreaterThan(20);
  });

  it('changes no game: the same season with the staff taken away has the same results, records and stats', () => {
    const bare = newLeague(leagueFile(), 'TOR', 1, { growth: true, prospects: file });
    delete bare.scouts;
    const a = simUntil(bare, fakeSim(), 'end'), b = seasons[0]!;
    expect(a.viewings).toBeUndefined();
    expect(JSON.stringify(a.results)).toBe(JSON.stringify(b.results));
    expect(JSON.stringify(a.records)).toBe(JSON.stringify(b.records));
    expect(JSON.stringify(a.stats)).toBe(JSON.stringify(b.stats));
    expect(JSON.stringify(a.prospects)).toBe(JSON.stringify(b.prospects));
  });

  it('after the summer the viewings of every prospect who left the game are gone; a drafted prospect\'s stay; seenIn is emptied at the next season', () => {
    const st = seasons[0]!;
    const watchedClass = Object.keys(st.viewings!).filter((id) => st.prospects!.find((p) => p.id === id)!.year === 2027);
    expect(watchedClass.length).toBeGreaterThan(50);
    const closed = closeSeason(st);
    expect(closed.draft!.done).toBe(true);
    const held = new Set(closed.prospects!.map((p) => p.id));
    for (const id of Object.keys(closed.viewings!)) expect(held.has(id), `${id} in summer`).toBe(true);
    expect(Object.keys(closed.viewings!).length).toBeLessThan(Object.keys(st.viewings!).length);
    const next = startNextSeason(closed);
    const heldNext = new Set(next.prospects!.map((p) => p.id));
    for (const id of Object.keys(next.viewings ?? {})) expect(heldNext.has(id), `${id} next`).toBe(true);
    // Somebody watched was drafted and still waits: his viewings stayed.
    expect(Object.keys(next.viewings ?? {}).some((id) => next.prospects!.find((p) => p.id === id)!.year === 2027)).toBe(true);
    // Somebody watched is gone.
    expect(watchedClass.some((id) => !heldNext.has(id))).toBe(true);
    expect(Object.keys(next.seenIn ?? {})).toEqual([]);
    expect(next.sent ?? []).toEqual([]);
    expect(next.scouts).toEqual(st.scouts);
  });

  it('a save round trip mid-season keeps scouts, viewings, seenIn, sent and autoScout', () => {
    let mid = simUntil(newLeague(leagueFile(), 'TOR', 4, { growth: true, prospects: file }), fakeSim(), { date: '2027-01-20' });
    const p = classOf(mid).find((q) => !(q.id in (mid.viewings ?? {})))!;
    mid = sendScout({ ...mid, autoScout: false }, p.id);
    expect(Object.keys(mid.viewings ?? {}).length).toBeGreaterThan(0);
    const back = loadFromJson(saveToJson(mid), leagueFile(), undefined, file);
    expect(back.scouts).toEqual(mid.scouts);
    expect(back.viewings).toEqual(mid.viewings);
    expect(back.seenIn).toEqual(mid.seenIn);
    expect(back.sent).toEqual([p.id]);
    expect(back.autoScout).toBe(false);
    const old = JSON.parse(saveToJson(mid)) as Record<string, unknown>;
    for (const k of ['scouts', 'viewings', 'seenIn', 'sent', 'autoScout']) delete old[k];
    const loaded = loadFromJson(JSON.stringify(old), leagueFile(), undefined, file);
    expect(loaded.scouts).toHaveLength(7);
    expect(loaded.viewings).toBeUndefined();
  });

  it('helpers: viewsOf totals and scoutsWhoSaw names the scouts who watched him', () => {
    const st = seasons[0]!;
    const [id, v] = Object.entries(st.viewings!)[0]!;
    expect(viewsOf(st, id)).toBe(sum(v));
    const who = scoutsWhoSaw(st, id);
    expect(who.reduce((a, x) => a + x.views, 0)).toBe(sum(v));
    expect(who.every((x) => x.views > 0 && st.scouts!.some((s) => s.id === x.scout.id && publicScout(s).name === x.scout.name))).toBe(true);
    expect(viewsOf(st, 'nobody')).toBe(0);
    expect(scoutsWhoSaw(st, 'nobody')).toEqual([]);
  });
});

describe('an old save in the middle of a draft', () => {
  it('has no viewings, plays on and the next season gets scouts that work', () => {
    const done = simUntil(newLeague(leagueFile(), 'TOR', 6, { growth: true, prospects: file }), fakeSim(), 'end');
    const open = openSummer(done);
    const old = JSON.parse(saveToJson(open)) as Record<string, unknown>;
    for (const k of ['scouts', 'viewings', 'seenIn', 'sent', 'autoScout']) delete old[k];
    const loaded = loadFromJson(JSON.stringify(old), leagueFile(), undefined, file);
    expect(loaded.viewings).toBeUndefined();
    const next = startNextSeason(draftSim(loaded, 'end'));
    const played = simUntil(next, fakeSim(), { date: '2027-12-15' });
    expect(Object.keys(played.viewings ?? {}).length).toBeGreaterThan(0);
  }, 200000);
});
