/** The rules he can set for his league (Settings): each does what it says, a game left alone plays exactly as it did, and an injury that ends a career ends it. */
import { describe, expect, it } from 'vitest';
import { simulateQuick } from '@hockey/sim';
import leagueJson from '@hockey/data/league.json';
import picksJson from '@hockey/data/picks.json';
import prospectsJson from '@hockey/data/prospects.json';
import { careerOver, dialOf, medicalReport, newLeague, ruleOf, openSummer, setRules, simUntil, type LeagueFile, type LeagueRules, type LeagueState, type PicksFile, type ProspectsFile } from '../src/index';
import { nextUpper } from '../src/market';
import { mayExtend } from '../src/market';
import { classLift, makeClass } from '../src/prospects';

const FILE = leagueJson as unknown as LeagueFile;
const start = (rules?: LeagueRules, seed = 3): LeagueState => newLeague(FILE, 'VAN', seed, {
  injuries: rules?.injuries !== 'off', growth: true, prospects: prospectsJson as unknown as ProspectsFile, picks: picksJson as unknown as PicksFile, market: true, trades: true, ...(rules ? { rules } : {}),
});
const month = (st: LeagueState): LeagueState => { let s = st; for (let i = 0; i < 4; i++) s = simUntil(s, simulateQuick, 'week'); return s; };
const NORMAL: LeagueRules = { injuries: 'normal', ending: 'normal', draft: 'normal', growth: 'normal', aging: 'normal', trades: 'normal', cap: 'normal' };

describe('the rules of the league', () => {
  it('a game with every rule at normal is the game with none set', () => {
    const { rules, ...set } = month(start(NORMAL));
    expect(rules).toEqual(NORMAL);
    expect(JSON.stringify(set)).toBe(JSON.stringify(month(start())));
  });

  it('more injuries, fewer, or none', () => {
    const cases = (injuries: LeagueRules['injuries']) => month(start({ injuries })).health?.cases.length ?? 0;
    const [off, rare, normal, often] = [cases('off'), cases('rare'), cases('normal'), cases('often')];
    expect(off).toBe(0);
    expect(rare).toBeGreaterThan(0);
    expect(rare).toBeLessThan(normal * 0.75);
    expect(often).toBeGreaterThan(normal * 1.3);
  });

  it('can be changed in a game under way: off stops new ones, and on starts them in a game made without', () => {
    const hurt = month(start());
    const off = month(setRules(hurt, { injuries: 'off' }));
    expect(ruleOf(off, 'injuries')).toBe('off');
    expect(off.health!.cases.length).toBe(hurt.health!.cases.length);
    const without = start({ injuries: 'off' });
    expect(without.health).toBeUndefined();
    expect(ruleOf(without, 'injuries')).toBe('off');
    const on = month(setRules(without, { injuries: 'normal' }));
    expect(on.health!.cases.length).toBeGreaterThan(0);
    expect(() => setRules(on, { injuries: 'lots' as never })).toThrow('No such rule');
  });

  it('injuries on a slider: a percentage of normal, and an older save\u2019s word means what it did', () => {
    const at = (rules: LeagueRules) => dialOf(start(rules), 'injuries');
    expect([at({}), at({ injuries: 'rare' }), at({ injuries: 'often' }), at({ injuries: 140 }), at({ injuries: 'off' })]).toEqual([100, 50, 180, 140, 0]);
    const cases = (injuries: number) => month(start({ injuries })).health!.cases.length;
    expect(cases(100)).toBe(month(start()).health!.cases.length);
    expect(cases(200)).toBeGreaterThan(cases(50));
    expect(cases(0)).toBe(0);
    const st = start();
    for (const bad of [-10, 210, 55.5, NaN]) expect(() => setRules(st, { injuries: bad })).toThrow('No such rule');
    expect(() => setRules(st, { growth: 100 as never })).toThrow('No such rule');
  });

  it('draft classes: strong above normal above weak, and a different one each year', () => {
    const top = (lift: number) => makeClass(3, 2027, undefined, new Set(), lift).map((p) => p.ceil).sort((a, b) => b - a).slice(0, 32).reduce((a, b) => a + b, 0) / 32;
    const lift = (draft: LeagueRules['draft'], year = 2027) => classLift({ seed: 3, rules: { draft } }, year);
    expect(top(lift('strong'))).toBeGreaterThan(top(0) + 1.5);
    expect(top(lift('weak'))).toBeLessThan(top(0) - 1.5);
    expect(lift('normal')).toBe(0);
    expect(new Set([2027, 2028, 2029, 2030].map((y) => lift('mixed', y))).size).toBe(4);
  });

  it('the cap stays flat or rises twice as fast', () => {
    const st = start(), up = (cap: LeagueRules['cap']) => nextUpper(setRules(st, { cap })) - st.capLimits.upper;
    expect(up('flat')).toBe(0);
    expect(up('fast')).toBeGreaterThan(up('normal') * 1.7);
  });
});

describe('an injury that ends a career', () => {
  // The same season with the rule up: the first man it happens to is followed into the summer.
  const st = simUntil(start({ ending: 'often' }), simulateQuick, 'seasonEnd');
  const over = st.health!.cases.filter((c) => c.ending);

  it('happens to a few men a season, and never with the rule off', () => {
    expect(over.length).toBeGreaterThan(0);
    expect(over.length).toBeLessThan(20);
    expect(simUntil(start({ ending: 'off' }), simulateQuick, 'seasonEnd').health!.cases.some((c) => c.ending)).toBe(false);
  });

  it('is news around the league the day it happens', () => {
    let s = start({ ending: 'often' });
    while (!s.health!.cases.some((c) => c.ending)) s = simUntil(s, simulateQuick, 'week');
    const man = s.health!.cases.find((c) => c.ending)!;
    expect(s.news.some((n) => n.player === man.id && n.kind === 'milestone' && n.text === `${man.name}'s career is over · ${man.diagnosis}`)).toBe(true);
  });

  it('he does not come back, cannot be signed again, and retires in the summer', () => {
    const man = over[over.length - 1]!, team = st.clubs.find((c) => c.players.some((p) => p.id === man.id))!;
    expect(careerOver(st, man.id)).toBe(true);
    expect(medicalReport(st, man.id)).toBe(`${man.diagnosis} · Career over`);
    expect(mayExtend(st, team.players.find((p) => p.id === man.id)!)).toBe(false);
    const done = openSummer(simUntil(st, simulateQuick, 'end'));
    expect(done.clubs.some((c) => c.players.some((p) => p.id === man.id))).toBe(false);
    expect(done.offseason!.retired.map((r) => r.id)).toContain(man.id);
  });
});
