/** The past players file (packages/data/comps.json): built from data/nhl/2026-12-05/past, the league, careers and records files. */
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { STYLES } from '@hockey/engine';
import { COMPS, buildComps, buildCompsDetail, monotoneMap, type CompsFile, type CompPlayer } from '../src/comps';

const dataDir = resolve(__dirname, '../../../data/nhl/2026-12-05');
const textOf = readFileSync(join(__dirname, '../comps.json'), 'utf8');
const comps: CompsFile = JSON.parse(textOf);
const league = JSON.parse(readFileSync(join(__dirname, '../league.json'), 'utf8')) as { clubs: { players: { nhlId: number; name: string }[] }[] };
const detail = buildCompsDetail(dataDir);
const byName = (n: string): CompPlayer | undefined => comps.players.find((p) => p[0] === n);
const known = (n: string): CompPlayer => {
  const p = byName(n);
  if (!p) throw new Error(`${n} is not in the pool`);
  return p;
};

describe('comps file', () => {
  it('equals a fresh build', () => {
    const fresh = buildComps(dataDir);
    expect(fresh).toEqual(comps);
    expect(textOf).toBe(JSON.stringify(fresh) + '\n');
    expect(comps.through).toBe(COMPS.through);
  });

  it('holds 400 to 2,000 players in at most 80 KB of text', () => {
    expect(comps.players.length).toBeGreaterThanOrEqual(400);
    expect(comps.players.length).toBeLessThanOrEqual(2000);
    expect(textOf.length).toBeLessThanOrEqual(80 * 1024);
  });

  it('holds nobody in the league file, and no name twice', () => {
    const ids = new Set(league.clubs.flatMap((c) => c.players.map((p) => p.nhlId)));
    for (const r of detail.rows) expect(ids.has(r.id)).toBe(false);
    const names = comps.players.map((p) => p[0]);
    expect(new Set(names).size).toBe(names.length);
  });

  it('gives every type as an engine style key (a goalie none), never Speedster, levels 66 to 97, a sane size and last year', () => {
    for (const [name, group, type, level, height, weight, last] of comps.players) {
      if (group === 'G') expect(type, name).toBeNull();
      else {
        expect(Object.keys(STYLES), name).toContain(type);
        expect(type).not.toBe('Speedster');
        expect(STYLES[type as keyof typeof STYLES].group === 'D', name).toBe(group === 'D');
      }
      expect(Number.isInteger(level), name).toBe(true);
      expect(level, name).toBeGreaterThanOrEqual(66);
      expect(level, name).toBeLessThanOrEqual(97);
      expect(height, name).toBeGreaterThanOrEqual(62);
      expect(height, name).toBeLessThanOrEqual(84);
      expect(weight, name).toBeGreaterThanOrEqual(140);
      expect(weight, name).toBeLessThanOrEqual(290);
      expect(last, name).toBeGreaterThanOrEqual(1979);
      expect(last, name).toBeLessThanOrEqual(2025);
    }
  });

  it('keeps no type over 40% of its group and none under 3% (an Enforcer may be)', () => {
    for (const group of ['C', 'W', 'D'] as const) {
      const list = comps.players.filter((p) => p[1] === group);
      const share = new Map<string, number>();
      for (const p of list) share.set(p[2]!, (share.get(p[2]!) ?? 0) + 1);
      for (const [type, n] of share) expect(n / list.length, `${group} ${type}`).toBeLessThanOrEqual(0.4);
    }
    for (const group of ['F', 'D'] as const) {
      const list = comps.players.filter((p) => (group === 'D' ? p[1] === 'D' : p[1] === 'C' || p[1] === 'W'));
      for (const type of Object.keys(STYLES).filter((k) => STYLES[k as keyof typeof STYLES].group === group && k !== 'Speedster' && k !== 'Enforcer')) {
        expect(list.filter((p) => p[2] === type).length / list.length, `${group} ${type}`).toBeGreaterThanOrEqual(0.03);
      }
    }
  });

  it('types and levels the men everyone knows', () => {
    expect(known('Pavel Bure')[2]).toBe('Sniper');
    expect(known('Adam Oates')[2]).toBe('Playmaker');
    expect(known('Henrik Sedin')[2]).toBe('Playmaker');
    expect(known('Tie Domi')[2]).toBe('Enforcer');
    expect(known('Paul Coffey')[2]).toBe('Offensive Defenceman');
    expect(known('Rod Langway')[2]).toBe('Defensive Defenceman');
    expect(known('Bob Gainey')[2]).toBe('Two-Way Forward');
    expect(known('Wayne Gretzky')[3]).toBeGreaterThanOrEqual(95);
    expect(known('Mario Lemieux')[3]).toBeGreaterThanOrEqual(95);
  });

  it('lifts the floor with each win and does not count the unvoted Vezinas', () => {
    const lvl = (n: string) => known(n)[3];
    expect(lvl('Ray Bourque')).toBeGreaterThanOrEqual(93);
    for (const n of ['Mike Green', 'Tomas Kaberle', 'Bryan McCabe']) expect(lvl('Ray Bourque'), n).toBeGreaterThan(lvl(n));
    const dTop = Math.max(...comps.players.filter((p) => p[1] === 'D').map((p) => p[3]));
    expect(lvl('Nicklas Lidstrom')).toBe(dTop);
    expect(lvl('Martin Brodeur')).toBeGreaterThanOrEqual(92);
    expect(lvl('Martin Brodeur')).toBeGreaterThanOrEqual(lvl('Roberto Luongo'));
    expect(lvl('Bob Sauve')).toBeLessThan(90);
    expect(lvl('Denis Herron')).toBeLessThan(90);
    for (const r of detail.rows) if (r.floor) expect(r.floor, r.name).toBeLessThanOrEqual(COMPS.trophyFloorMax);
  });

  it('puts Hasek first or second among goalies', () => {
    const h = known('Dominik Hasek')[3];
    const above = comps.players.filter((p) => p[1] === 'G' && p[3] > h).length;
    expect(above).toBeLessThanOrEqual(1);
  });

  it('reads men the way a hockey fan does', () => {
    expect(['Two-Way Defenceman', 'Defensive Defenceman']).toContain(known('Scott Stevens')[2]);
    expect(['Two-Way Defenceman', 'Defensive Defenceman']).toContain(known('Zdeno Chara')[2]);
    expect(known('Jonathan Cheechoo')[2]).toBe('Sniper');
    for (const n of ['Nicklas Lidstrom', 'Paul Coffey']) {
      expect(known(n)[2], n).toBe('Offensive Defenceman');
      expect(known(n)[3], n).toBeGreaterThan(known('Mike Green')[3]);
    }
  });

  it('puts Gretzky and Lemieux at the top of the forwards (by the unrounded level) and Hasek at the top of the goalies', () => {
    const fw = detail.rows.filter((r) => r.group === 'C' || r.group === 'W').sort((a, b) => b.rawLevel - a.rawLevel);
    expect(fw.slice(0, 2).map((r) => r.name).sort()).toEqual(['Mario Lemieux', 'Wayne Gretzky']);
    for (const r of fw.slice(2)) expect(r.level, r.name).toBeLessThanOrEqual(Math.min(known('Wayne Gretzky')[3], known('Mario Lemieux')[3]));
    const gs = detail.rows.filter((r) => r.group === 'G').sort((a, b) => b.rawLevel - a.rawLevel);
    expect(['Dominik Hasek']).toContain(gs[0]!.name);
  });

  it('has no flat top: few men share a high level', () => {
    const count = (groups: string[], level: number) => comps.players.filter((p) => groups.includes(p[1]) && p[3] === level).length;
    for (let level = 90; level <= 97; level++) expect(count(['C', 'W'], level), `forwards at ${level}`).toBeLessThanOrEqual(COMPS.forwardLevelShare);
    const top = (groups: string[]) => Math.max(...comps.players.filter((p) => groups.includes(p[1])).map((p) => p[3]));
    expect(count(['D'], top(['D']))).toBeLessThanOrEqual(6);
    expect(top(['G'])).toBeGreaterThanOrEqual(95);
    expect(count(['G'], top(['G']))).toBeLessThanOrEqual(3);
  });

  it('gives a floored man the floor exactly', () => {
    for (const r of detail.rows) if (r.floor && r.rawLevel < r.floor) expect(r.level, r.name).toBe(r.floor);
  });

  it('gives nobody under 0.3 adjusted points a game over 88 unless an award floor holds him (a goalie has none)', () => {
    for (const r of detail.rows) if (r.group !== 'G' && r.ppg < 0.3 && !r.floor) expect(r.level, r.name).toBeLessThanOrEqual(88);
  });

  it('floors the trophy winners: Hart, Art Ross, Richard, Lindsay, Norris, Vezina at 90, Selke at 85', () => {
    expect(detail.rows.some((r) => r.floor)).toBe(true);
    for (const r of detail.rows) if (r.floor) expect(r.level, r.name).toBeGreaterThanOrEqual(r.floor);
  });

  it('has a monotone level curve in every group: a higher best-seasons number never gives a lower level', () => {
    for (const groups of [['C', 'W'], ['D'], ['G']]) {
      const list = detail.rows.filter((r) => groups.includes(r.group)).sort((a, b) => a.best3 - b.best3);
      for (let i = 1; i < list.length; i++) expect(list[i]!.rawLevel, list[i]!.name).toBeGreaterThanOrEqual(list[i - 1]!.rawLevel);
    }
  });

  it('carries the map on above the last block with the upper slope, easing into the cap', () => {
    const pairs: [number, number][] = [];
    for (let i = 0; i < 40; i++) pairs.push([i / 10, 70 + i * 0.5]);
    const flat = monotoneMap(pairs);
    const map = monotoneMap(pairs, { share: 0.3, minMen: 5, minBlock: 1, cap: 97 });
    expect(flat(9)).toBeCloseTo(flat(3.9), 9);
    expect(map(4.5)).toBeGreaterThan(map(3.9));
    expect(map(5)).toBeGreaterThan(map(4.5));
    expect(map(50)).toBeLessThanOrEqual(97);
    expect(map(50)).toBeGreaterThan(96.9);
    expect(map(2)).toBeCloseTo(flat(2), 9);
  });

  it('throws when an award list is missing from the records file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'comps-'));
    for (const f of ['league.json', 'careers.json']) copyFileSync(join(__dirname, '..', f), join(dir, f));
    const rec = JSON.parse(readFileSync(join(__dirname, '../records.json'), 'utf8'));
    delete rec.awards.richard;
    writeFileSync(join(dir, 'records.json'), JSON.stringify(rec));
    expect(() => buildCompsDetail(dataDir, dir)).toThrow(/richard/);
  });
});
