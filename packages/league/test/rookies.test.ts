import { GOALIE_ATTRS, SKATER_ATTRS } from '@hockey/engine';
import { describe, expect, it } from 'vitest';
import { makeRookie } from '../src/index';
import { COUNTRIES } from '../src/names';
import { gauss, streamOf } from '../src/growth';
import { rookieLevel } from '../src/rookies';
import { TUNING } from '../src/tuning';

const POSITIONS = ['C', 'LW', 'RW', 'LD', 'RD', 'G'] as const;
const stream = (i: number) => streamOf(7, `rk${i}`, 'test');

describe('makeRookie', () => {
  it('attributes are within 40..99, his overall is within 3 of the level asked', () => {
    for (let i = 0; i < 600; i++) {
      const pos = POSITIONS[i % 6]!;
      const level = 64 + (i % 20);
      const p = makeRookie(stream(i), 'TOR', pos, level, `r2027-${i}`, '2027-28');
      for (const k of SKATER_ATTRS) { expect(p.attrs[k]).toBeGreaterThanOrEqual(40); expect(p.attrs[k]).toBeLessThanOrEqual(99); }
      if (pos === 'G') for (const k of GOALIE_ATTRS) { expect(p.goalie![k]).toBeGreaterThanOrEqual(40); expect(p.goalie![k]).toBeLessThanOrEqual(99); } else expect(p.goalie).toBeNull();
      expect(Math.abs(p.overall - level), `${pos} ${level}`).toBeLessThanOrEqual(3);
      expect(p.age).toBeGreaterThanOrEqual(19);
      expect(p.age).toBeLessThanOrEqual(23);
      expect(p.nhlId).toBe(0);
      expect(p.real).toBeNull();
      expect(p.contract!.years).toHaveLength(3);
      expect(p.contract!.capHit).toBe(975000);
      expect(p.contract!.expiry).toBe('RFA');
      expect(p.contract!.years[0]!.season).toBe('2027-28');
      expect(p.contract!.through).toBe('2029-30');
      if (pos !== 'G') expect(p.style).toBeDefined();
    }
  });

  it('2,000 rookies have mean level 69 to 71, inside the floor and the top (plus the rare bonus)', () => {
    const r = stream(1);
    const levels = Array.from({ length: 2000 }, () => rookieLevel(r));
    const mean = levels.reduce((a, b) => a + b, 0) / levels.length;
    expect(mean).toBeGreaterThan(69);
    expect(mean).toBeLessThan(71);
    expect(Math.min(...levels)).toBeGreaterThanOrEqual(TUNING.rookies.level.floor);
    expect(Math.max(...levels)).toBeLessThanOrEqual(TUNING.rookies.level.top + TUNING.rookies.level.bonus);
    expect(levels.filter((l) => l > TUNING.rookies.level.top).length).toBeGreaterThan(0);
  });

  it('names come from the lists; the same stream gives the same rookie; a taken name is not drawn again', () => {
    const a = makeRookie(stream(5), 'TOR', 'C', 70, 'r2027-1', '2027-28');
    const b = makeRookie(stream(5), 'TOR', 'C', 70, 'r2027-1', '2027-28');
    expect(b).toEqual(a);
    const [first, ...rest] = a.name.split(' ');
    const last = rest.join(' ');
    expect(COUNTRIES.some((c) => c.first.includes(first!) && c.last.includes(last))).toBe(true);
    const c = makeRookie(stream(5), 'TOR', 'C', 70, 'r2027-1', '2027-28', new Set([a.name]));
    expect(c.name).not.toBe(a.name);
    const shares = TUNING.rookies.countries;
    expect(shares).toHaveLength(COUNTRIES.length);
    expect(COUNTRIES.map((x) => x.name)).toEqual(['Canada', 'USA', 'Sweden', 'Finland', 'Czechia', 'Russia', 'Slovakia', 'Germany', 'Switzerland']);
    for (const x of COUNTRIES.slice(0, 6)) { expect(new Set(x.first).size).toBe(x.first.length); expect(new Set(x.last).size).toBe(x.last.length); expect(x.first.length).toBeGreaterThanOrEqual(55); expect(x.last.length).toBeGreaterThanOrEqual(100); }
    for (const x of COUNTRIES.slice(6)) { expect(x.first.length).toBe(25); expect(x.last.length).toBe(25); }
  });

  it('a skater has a style, habits of the blend and badges he earned; a goalie has none of these styles', () => {
    const s = makeRookie(stream(9), 'TOR', 'RD', 72, 'r2027-9', '2027-28');
    expect(s.style?.primary).toMatch(/Defenceman/);
    expect(Object.keys(s.tendencies).sort()).toContain('block');
    const g = makeRookie(stream(10), 'TOR', 'G', 72, 'r2027-10', '2027-28');
    expect(g.type).toBe('Goalie');
    expect(g.style).toBeUndefined();
    expect(['L', 'R']).toContain(g.catches);
    void gauss;
  });
});

describe('a rookie shoots and passes like the league\'s men of his potential', () => {
  it('his shoot and pass are those of one of the `habits.near` skaters of his group whose overall is nearest his potential; nothing else moves', async () => {
    const { takeHabits } = await import('../src/rookies');
    const { makeDev } = await import('../src/growth');
    const { potentialOverall } = await import('../src/potential');
    const { leagueFile } = await import('./helpers');
    const pool = leagueFile().clubs.flatMap((c) => c.players);
    const fwd = pool.filter((q) => ['C', 'LW', 'RW'].includes(q.position));
    let changed = 0;
    for (let i = 0; i < 60; i++) {
      const p = makeRookie(stream(i), 'TOR', i % 2 ? 'C' : 'LW', 70 + (i % 12), `r2027-${i}`, '2027-28');
      const d = makeDev(p, 7, TUNING.rookies.ceiling);
      const q = takeHabits(p, d, pool, streamOf(7, p.id, 'habits'));
      const pot = potentialOverall(p, d);
      const near = [...fwd].sort((a, b) => Math.abs(a.overall - pot) - Math.abs(b.overall - pot) || (a.id < b.id ? -1 : 1)).slice(0, TUNING.rookies.habits.near);
      expect(near.some((n) => n.tendencies.shoot === q.tendencies.shoot && n.tendencies.pass === q.tendencies.pass), p.id).toBe(true);
      // Never one of the outer quarters by shoot habit: no rookie copies the league's rarest sniper.
      const shoots = near.map((n) => n.tendencies.shoot).sort((a, b) => a - b);
      const cut = Math.floor(shoots.length * TUNING.rookies.habits.outer);
      expect(q.tendencies.shoot, p.id).toBeGreaterThanOrEqual(shoots[cut]!);
      expect(q.tendencies.shoot, p.id).toBeLessThanOrEqual(shoots[shoots.length - 1 - cut]!);
      expect({ ...q.tendencies, shoot: 0, pass: 0 }).toEqual({ ...p.tendencies, shoot: 0, pass: 0 });
      expect({ ...q, tendencies: null }).toEqual({ ...p, tendencies: null });
      if (q.tendencies.shoot !== p.tendencies.shoot) changed++;
    }
    expect(changed).toBeGreaterThan(30);
    const g = makeRookie(stream(3), 'TOR', 'G', 70, 'r2027-g', '2027-28');
    expect(takeHabits(g, makeDev(g, 7), pool, streamOf(7, g.id, 'habits'))).toEqual(g);
  });
});
