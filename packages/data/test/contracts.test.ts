/** Contracts: the current contract of a page entry, the join to the roster, and the league file's contracts and cap. */
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildLeague, withoutContract, type LeagueFile } from '../src/build';
import { cpSync, mkdirSync, mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CONTRACTS_DATE, currentContract, foldClause, loadContracts } from '../src/contracts';
import { loadSnapshot, type Snapshot } from '../src/load';

const DATA = resolve(__dirname, '../../../data/nhl/2026-12-05');
const det = (season: string, capHit: unknown, extra: Record<string, unknown> = {}) => ({ season, capHit, totalSalary: capHit, clause: '', ...extra });

describe('currentContract', () => {
  it('takes the contract that covers the season, from that season on', () => {
    const c = currentContract([
      { expiryStatus: 'UFA (Group 6)', details: [det('2025-26', 5e6), det('2026-27', 5e6, { clause: 'NMC' }), det('2027-28', 5e6, { clause: 'M-NTC' })] },
    ], '2026-27')!;
    expect(c).toMatchObject({ capHit: 5e6, expiry: 'UFA', through: '2027-28', clause: 'NMC' });
    expect(c.years.map((y) => y.season)).toEqual(['2026-27', '2027-28']);
    expect(c.years[1]!.clause).toBe('M-NTC');
  });
  it('skips a later contract with no seasons and one that starts after the season; reads RFA (Arb) as RFA', () => {
    const rows = [{ expiryStatus: 'RFA (Arb)', details: [] }, { expiryStatus: 'RFA (Arb)', details: [det('2026-27', 925000)] }];
    expect(currentContract(rows, '2026-27')).toMatchObject({ capHit: 925000, expiry: 'RFA', clause: null });
    expect(currentContract([{ expiryStatus: 'UFA', details: [det('2027-28', 1e6)] }], '2026-27')).toBeNull();
    expect(currentContract([], '2026-27')).toBeNull();
  });
  it('reads a salary written as text, falls back to base salary, and ignores a bought-out row (no cap hit)', () => {
    const c = currentContract([{ expiryStatus: 'UFA', details: [{ season: '2026-27', capHit: 950000, totalSalary: '950000' }, { season: '2027-28', capHit: 950000, baseSalary: 900000, signingBonuses: 50000 }] }], '2026-27')!;
    expect(c.years.map((y) => y.salary)).toEqual([950000, 950000]);
    expect(currentContract([{ expiryStatus: 'UFA', details: [{ season: '2026-27', capHit: '', totalSalary: '' }] }], '2026-27')).toBeNull();
  });
});

describe('foldClause', () => {
  // Every distinct raw clause string in data/contracts/2026-12-06.
  it.each([
    [undefined, null], ['', null], ['M-NTC', 'M-NTC'], ['NTC', 'NTC'], ['NMC', 'NMC'], ['M-NMC', 'M-NMC'],
    ['M-NTC, NMC', 'NMC'], ['NTC, NMC', 'NMC'], ['20-team NTC', 'M-NTC'], ['15-team NTC', 'M-NTC'],
  ])('%s -> %s', (raw, want) => { expect(foldClause(raw)).toBe(want); });
  it('takes the strongest of a combined string: NMC > M-NMC > NTC > M-NTC', () => {
    expect(foldClause('M-NMC, NTC')).toBe('M-NMC');
    expect(foldClause('M-NTC, NTC')).toBe('NTC');
    expect(foldClause('15-team NTC, M-NTC')).toBe('M-NTC');
  });
});

describe('the league file contracts', () => {
  let league: LeagueFile, snap: Snapshot;
  beforeAll(() => { snap = loadSnapshot(DATA); league = buildLeague(DATA); });
  const find = (name: string) => league.clubs.flatMap((c) => c.players.map((p) => ({ ...p, club: c.id }))).find((p) => p.name === name)!;

  it('gives at least 97% of the players a contract', () => {
    const all = league.clubs.flatMap((c) => c.players);
    const missing = withoutContract(league, snap);
    expect(all.length - missing.length).toBe(all.filter((p) => p.contract !== null).length);
    expect((all.length - missing.length) / all.length).toBeGreaterThanOrEqual(0.97);
  });
  it("has Pettersson's real contract", () => {
    const p = find('Elias Pettersson');
    expect(p.contract).toMatchObject({ capHit: 11600000, expiry: 'UFA', through: '2031-32', clause: 'NMC' });
    expect(p.contract!.years).toHaveLength(6);
    expect(p.contract!.years[0]).toEqual({ season: '2026-27', capHit: 11600000, salary: 11000000, clause: 'NMC' });
  });
  it('holds only NMC, M-NMC, NTC, M-NTC or null as a clause, in the contract and in every year', () => {
    const ok = new Set([null, 'NMC', 'M-NMC', 'NTC', 'M-NTC']);
    for (const c of league.clubs) for (const p of c.players) if (p.contract) {
      expect(ok.has(p.contract.clause), p.name).toBe(true);
      for (const y of p.contract.years) expect(ok.has(y.clause), p.name).toBe(true);
    }
  });
  it('has every club cap summary and the 2026-27 limits', () => {
    expect(league.capLimits).toEqual({ upper: 104000000, lower: 76900000 });
    for (const c of league.clubs) { expect(c.cap.hit, c.id).toBeGreaterThan(8e7); expect(Number.isInteger(c.cap.hit) && Number.isInteger(c.cap.space)).toBe(true); }
    expect(league.clubs.find((c) => c.id === 'VAN')!.cap).toEqual({ hit: 90509885, dead: 6266667, space: 13490115 });
  });
  it('holds whole dollars, years in order from the season on, through = the last year', () => {
    for (const c of league.clubs) for (const p of c.players) {
      const k = p.contract; if (k === null) continue;
      expect(k.years[0]!.season).toBe('2026-27');
      expect(k.through).toBe(k.years[k.years.length - 1]!.season);
      expect(k.capHit).toBe(k.years[0]!.capHit);
      for (const y of k.years) expect(Number.isInteger(y.capHit) && Number.isInteger(y.salary), p.name).toBe(true);
    }
  });
});

describe('the contracts folder', () => {
  const real = resolve(__dirname, '../../../data/contracts', CONTRACTS_DATE);
  const clubs = readdirSync(real).map((f) => f.replace('.json', ''));
  it('names the date explicitly and holds a file for every club', () => {
    expect(clubs).toHaveLength(32);
    expect(loadContracts(real, clubs).caps.size).toBe(32);
  });
  it('fails clearly when the folder is missing', () => {
    expect(() => loadContracts(join(tmpdir(), 'no-such-contracts'), clubs)).toThrow(/is missing: run node scripts\/fetch-contracts\.mjs/);
  });
  it('fails clearly when a club file is not there', () => {
    const dir = mkdtempSync(join(tmpdir(), 'contracts-'));
    try {
      for (const c of clubs.slice(0, 31)) cpSync(join(real, `${c}.json`), join(dir, `${c}.json`));
      mkdirSync(join(dir, 'x'), { recursive: true });
      expect(() => loadContracts(dir, clubs)).toThrow(new RegExp(`holds 31 of 32 club files \\(missing ${clubs[31]}\\)`));
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
