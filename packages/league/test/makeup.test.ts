/** A prospect's make-up, the class's leagues by rank, the lottery's winners. */
import { createHash } from 'node:crypto';
import { GOALIE_ATTRS, SKATER_ATTRS, STYLES } from '@hockey/engine';
import prospectsJson from '@hockey/data/prospects.json';
import { beforeAll, describe, expect, it } from 'vitest';
import { makeClass, makeRookie, newLeague, openSummer, simUntil, type LeagueState, type ProspectsFile } from '../src/index';
import { draftYear, drawLottery, lotteryOrder, openDraft } from '../src/draft';
import { streamOf } from '../src/growth';
import { drawMakeup, makeupOf, styleName } from '../src/makeup';
import { arrive } from '../src/rookies';
import { gradeOfLeague } from '../src/places';
import { fakeSim, leagueFile } from './helpers';

const file = prospectsJson as unknown as ProspectsFile;
const POSITIONS = ['C', 'LW', 'RW', 'LD', 'RD', 'G'] as const;

describe('makeupOf', () => {
  it('is the same for the same id and seed, differs between ids, and a goalie has no style', () => {
    const a = makeupOf({ id: 'p2027-5', position: 'C' }, 9), b = makeupOf({ id: 'p2027-5', position: 'C' }, 9);
    expect(a).toEqual(b);
    expect(makeupOf({ id: 'p2027-6', position: 'C' }, 9)).not.toEqual(a);
    expect(makeupOf({ id: 'p2027-5', position: 'C' }, 10)).not.toEqual(a);
    const g = makeupOf({ id: 'p2027-7', position: 'G' }, 9);
    expect(g.primary).toBeNull();
    expect(g.secondary).toBeNull();
    expect(g.gNoise).toHaveLength(GOALIE_ATTRS.length);
    expect(a.noise).toHaveLength(SKATER_ATTRS.length);
    expect(a.primary).not.toBeNull();
  });

  it('names every style, and the names are all different', () => {
    const names = (Object.keys(STYLES) as (keyof typeof STYLES)[]).map((k) => styleName(k));
    expect(new Set(names).size).toBe(names.length);
    expect(names.slice().sort()).toEqual(['Sniper', 'Playmaker', 'Power forward', 'Two-way forward', 'Grinder', 'Offensive defenceman', 'Two-way defenceman', 'Defensive defenceman', 'Shutdown forward', 'Speedster', 'Enforcer'].sort());
  });
});

describe('an arriving prospect', () => {
  let st: LeagueState;
  beforeAll(() => { st = newLeague(leagueFile(), 'TOR', 3, { growth: true, prospects: file }); }, 60000);

  it('has the same style and the same five best attributes whichever season he arrives in', () => {
    const club = st.clubs[0]!;
    const sample = st.prospects!.filter((p) => p.position !== 'G').slice(0, 40);
    for (const p of sample) {
      const x = arrive(p, club, '2027-28', st.seed), y = arrive(p, club, '2029-30', st.seed);
      expect(y.style).toEqual(x.style);
      const best = (q: typeof x) => SKATER_ATTRS.slice().sort((a, b) => q.attrs[b] - q.attrs[a] || (a < b ? -1 : 1)).slice(0, 5);
      expect(best(y)).toEqual(best(x));
    }
  });
});

describe('makeRookie without a make-up', () => {
  it('returns what it returned before the make-up existed (50 rookies; the hash was taken from the code before the change)', () => {
    const out: string[] = [];
    for (let i = 0; i < 50; i++) out.push(JSON.stringify(makeRookie(streamOf(11, `mk${i}`, 'test'), 'TOR', POSITIONS[i % 6]!, 64 + (i % 20), `r2027-${i}`, '2027-28')));
    expect(createHash('sha256').update(out.join('\n')).digest('hex')).toBe('b405039fc5d84f75fd048bed4cbc799c70998c154725020520bafd7d10848819');
  });

  it('with a make-up uses its style and does not draw its own', () => {
    const m = makeupOf({ id: 'x1', position: 'C' }, 4);
    const p = makeRookie(streamOf(1, 'a', 'b'), 'TOR', 'C', 70, 'x1', '2027-28', undefined, m);
    expect(p.style).toEqual({ primary: m.primary, secondary: m.secondary });
    const q = makeRookie(streamOf(2, 'c', 'd'), 'TOR', 'C', 70, 'x1', '2027-28', undefined, m);
    expect(q.style).toEqual(p.style);
    const best = (x: typeof p) => SKATER_ATTRS.slice().sort((a, b) => x.attrs[b] - x.attrs[a] || (a < b ? -1 : 1)).slice(0, 5);
    expect(best(q)).toEqual(best(p));
    const other = makeupOf({ id: 'x2', position: 'C' }, 4);
    const r = makeRookie(streamOf(1, 'a', 'b'), 'TOR', 'C', 70, 'x1', '2027-28', undefined, { ...m, noise: other.noise });
    expect(r.style).toEqual(p.style);
    expect(r.attrs).not.toEqual(p.attrs);
  });
});

describe('the class by rank', () => {
  it("shares of leagues are as before; of the 32 best ceilings none is in a grade D league and at most 6 in grade C", () => {
    const counts: Record<string, number>[] = [];
    for (let s = 1; s <= 20; s++) {
      const c = makeClass(s, 2027, file.shares, new Set());
      const m: Record<string, number> = {};
      for (const p of c) m[p.league] = (m[p.league] ?? 0) + 1;
      counts.push(Object.fromEntries(Object.entries(m).sort()));
      const top = c.slice().sort((a, b) => b.ceil - a.ceil).slice(0, 32);
      expect(top.filter((p) => gradeOfLeague(p.league) === 'D')).toHaveLength(0);
      expect(top.filter((p) => gradeOfLeague(p.league) === 'C').length).toBeLessThanOrEqual(6);
    }
    expect(createHash('sha256').update(JSON.stringify(counts)).digest('hex')).toBe('31e0ddf99345d82292e9aebe79afc16ab41c076fe8cb84e9a1e6c1bb0decde47');
  });
});

describe('the lottery winners', () => {
  let done: LeagueState;
  beforeAll(() => { done = openSummer(simUntil(newLeague(leagueFile(), 'TOR', 3, { growth: true, prospects: file }), fakeSim(), 'end')); }, 120000);

  it('lists the draw winners, the worst team included, and openDraft records every one', () => {
    const order = lotteryOrder(done).sort((a, b) => a.before - b.before).map((x) => x.club);
    const worst = order[0]!;
    let seed = 1;
    for (; seed < 5000; seed++) if (drawLottery(order, seed, 2027, {}).winners[0] === worst) break;
    const r = drawLottery(order, seed, 2027, {});
    expect(r.winners[0]).toBe(worst);
    expect(r.order).toHaveLength(16);
    expect(r.winners.length).toBe(2);
    expect(r.order.find((x) => x.club === worst)!.after).toBe(1);
    const base = { ...done, lotteryWins: {} as Record<string, number[]> };
    let s2 = 1;
    for (; s2 < 5000; s2++) if (drawLottery(missedOf(base, s2), s2, draftYear(base), {}).winners[0] === worstOf(base)) break;
    const opened = openDraft({ ...base, seed: s2 });
    expect(opened.lotteryWins![worstOf(base)]).toContain(draftYear(base));
  });

  it('leaves out of the next draw a team with two wins in the window', () => {
    const order = lotteryOrder(done).sort((a, b) => a.before - b.before).map((x) => x.club);
    const worst = order[0]!;
    for (let seed = 1; seed < 400; seed++) {
      const r = drawLottery(order, seed, 2027, { [worst]: [2026, 2025] });
      expect(r.winners).not.toContain(worst);
    }
  });
});

function worstOf(st: LeagueState): string { return lotteryOrder(st).sort((a, b) => a.before - b.before)[0]!.club; }
function missedOf(st: LeagueState, seed: number): string[] { return lotteryOrder({ ...st, seed }).sort((a, b) => a.before - b.before).map((x) => x.club); }

describe('the pins from before style went with talent', () => {
  it('keeps the noise arrays of a prospect (same id and seed), whatever his ceiling', () => {
    const six = (a: number[]) => a.slice(0, 3).map((x) => +x.toFixed(6));
    for (const ceil of [60, 80, 95]) {
      const a = makeupOf({ id: 'p2027-5', position: 'C', ceil }, 9);
      expect(six(a.noise)).toEqual([-6.905464, 4.501131, -9.853326]);
      expect(a.gNoise.slice(0, 2).map((x) => +x.toFixed(6))).toEqual([-7.88196, -3.708279]);
      expect(six(makeupOf({ id: 'p2027-8', position: 'LD', ceil }, 3).noise)).toEqual([9.89504, -0.210381, 3.914468]);
      expect(six(makeupOf({ id: 'p2028-12', position: 'RW', ceil }, 9).noise)).toEqual([0.649679, -12.761149, -5.741927]);
      expect(makeupOf({ id: 'p2027-7', position: 'G', ceil }, 9).gNoise.slice(0, 2).map((x) => +x.toFixed(6))).toEqual([-5.753133, 4.148741]);
    }
  });

  it('keeps every noise array for 300 men at any ceiling (hash from the code before the change)', () => {
    const nz: unknown[] = [];
    for (let i = 0; i < 300; i++) { const m = makeupOf({ id: `n${i}`, position: POSITIONS[i % 6]!, ceil: 60 + (i % 35) }, 4); nz.push([m.noise, m.gNoise]); }
    expect(createHash('sha256').update(JSON.stringify(nz)).digest('hex')).toBe('4f766208d574028e1a9bb94cc0e57a43a57d18a27eb473c8582a8cb67c80be52');
  });

  it('drawMakeup without a ceiling is the even draw it always was (hash from the code before the change)', () => {
    const all: unknown[] = [];
    for (let i = 0; i < 300; i++) all.push(drawMakeup(streamOf(5, `d${i}`, 't'), POSITIONS[i % 6]!));
    expect(createHash('sha256').update(JSON.stringify(all)).digest('hex')).toBe('d6e3b37fcf1ea62bf2553f8c7c0eba72a79ba28faa719784f4a1fcdc9205fc34');
    const first = all.slice(0, 6).map((m) => [(m as { primary: string | null }).primary, (m as { secondary: string | null }).secondary]);
    expect(first).toEqual([['Sniper', 'Playmaker'], ['Power Forward', null], ['Enforcer', 'Shutdown Forward'], ['Offensive Defenceman', null], ['Defensive Defenceman', null], [null, null]]);
  });
});

describe('style goes with talent', () => {
  const FWD = ['Playmaker', 'Sniper', 'Two-Way Forward', 'Speedster', 'Power Forward', 'Shutdown Forward', 'Grinder', 'Enforcer'];
  const DEF = ['Offensive Defenceman', 'Two-Way Defenceman', 'Defensive Defenceman'];
  // three seeds, six classes each (the ceilings of a class above 83 are few: more classes keep the shares of that group from resting on a dozen men)
  const classes = [1, 2, 3].flatMap((s) => [2027, 2028, 2029, 2030, 2031, 2032].flatMap((y) => makeClass(s, y, file.shares, new Set()).map((p) => ({ ...p, seed: s }))));
  const styleOf = (p: { id: string; position: string; ceil: number; seed?: number }, seed = p.seed ?? 1) => makeupOf(p, seed).primary as string;
  const fwd = classes.filter((p) => ['C', 'LW', 'RW'].includes(p.position)), def = classes.filter((p) => ['LD', 'RD'].includes(p.position));
  const share = (xs: string[], names: string[]) => xs.filter((s) => names.includes(s)).length / xs.length;

  it('gives the best forwards no Enforcer and no Grinder, mostly Playmaker or Sniper; the worst mostly Two-Way, Power, Grinder or Shutdown; an Enforcer is rare', () => {
    const top = fwd.filter((p) => p.ceil >= 84).map((p) => styleOf(p)), low = fwd.filter((p) => p.ceil <= 74).map((p) => styleOf(p));
    expect(top.length).toBeGreaterThan(30);
    expect(top.filter((s) => s === 'Enforcer' || s === 'Grinder')).toHaveLength(0);
    expect(share(top, ['Playmaker', 'Sniper'])).toBeGreaterThanOrEqual(0.55);
    expect(share(low, ['Two-Way Forward', 'Power Forward', 'Grinder', 'Shutdown Forward'])).toBeGreaterThanOrEqual(0.75);
    expect(share(low, ['Grinder'])).toBeGreaterThanOrEqual(0.1);
    // as rare as the league file's: none among its best forwards, 2 in a hundred of its middle, 4 of its bottom
    const enf = share(fwd.map((p) => styleOf(p)), ['Enforcer']);
    expect(enf).toBeGreaterThanOrEqual(0.01);
    expect(enf).toBeLessThanOrEqual(0.05);
    expect(share(low, ['Enforcer'])).toBeLessThanOrEqual(0.06);
    expect(share(low, ['Playmaker', 'Sniper'])).toBeLessThanOrEqual(0.2);
  });

  it('gives the best defencemen at most 25% Defensive', () => {
    const top = def.filter((p) => p.ceil >= 84).map((p) => styleOf(p));
    expect(top.length).toBeGreaterThan(5);
    expect(share(top, ['Defensive Defenceman'])).toBeLessThanOrEqual(0.25);
  });

  it('leaves no style of the defencemen under 4% of a group, and every forward style in use (the forwards follow the league file, where some styles are a few in a hundred)', () => {
    for (const n of FWD) expect(share(fwd.map((p) => styleOf(p)), [n]), `fwd ${n}`).toBeGreaterThanOrEqual(0.01);
    const groups: [string, string[], string[]][] = [
      ['def 84+', def.filter((p) => p.ceil >= 84).map((p) => styleOf(p)), DEF],
      ['def 74-', def.filter((p) => p.ceil <= 74).map((p) => styleOf(p)), DEF],
    ];
    for (const [name, xs, names] of groups) for (const n of names) expect(share(xs, [n]), `${name} ${n}`).toBeGreaterThanOrEqual(0.04);
  });

  it('never gives a grittier style to a higher ceiling (2,000 men, +6)', () => {
    for (let i = 0; i < 2000; i++) {
      const pos = POSITIONS[i % 5]!, order = pos === 'LD' || pos === 'RD' ? DEF : FWD, c = 58 + (i % 40);
      const id = `m${i}`;
      const lo = order.indexOf(styleOf({ id, position: pos, ceil: c }, 7)), hi = order.indexOf(styleOf({ id, position: pos, ceil: c + 6 }, 7));
      expect(lo).toBeGreaterThanOrEqual(0);
      expect(hi).toBeLessThanOrEqual(lo);
    }
  });

  it('is the same on every call at the same ceiling, and the secondary is never the primary', () => {
    for (let i = 0; i < 200; i++) {
      const p = { id: `s${i}`, position: POSITIONS[i % 5]!, ceil: 60 + (i % 35) };
      const a = makeupOf(p, 3);
      expect(makeupOf(p, 3)).toEqual(a);
      expect(a.secondary).not.toBe(a.primary);
    }
  });
});
