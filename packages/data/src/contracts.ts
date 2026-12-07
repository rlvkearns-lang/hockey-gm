/**
 * Real contracts (data/contracts/<date>/<TRICODE>.json, written by scripts/fetch-contracts.mjs from the contracts site's
 * club pages): each club's cap summary and every player's current contract (the one whose seasons cover the league's
 * season). Display only: nothing in the sim reads a contract. The build reads these files, never the network.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export type Clause = 'NMC' | 'M-NMC' | 'NTC' | 'M-NTC';
export type ContractYear = { season: string; capHit: number; salary: number; clause: Clause | null };
export type Contract = {
  capHit: number;
  /** What he is after the last season: UFA or RFA. */
  expiry: 'UFA' | 'RFA';
  /** The last season of the contract, "2031-32". */
  through: string;
  /** The trade protection in the first season: NMC, M-NMC, NTC or M-NTC (see foldClause); null when none. */
  clause: Clause | null;
  /** Each season from the league's season on. */
  years: ContractYear[];
};
export type ClubCap = { hit: number; dead: number; space: number };

type Row = Record<string, unknown>;
/** A contracts-site entry from a club's roster, inactive or non-roster list (not the dead-cap lists). */
export type ContractEntry = { name: string; born: string; club: string; contracts: Row[] };
export type ContractData = { entries: ContractEntry[]; caps: Map<string, ClubCap>; limits: { upper: number; lower: number } | null };

/** A number from a number or a numeric string; null for "", "-", text or nothing. */
function amount(x: unknown): number | null {
  if (typeof x === 'number') return Number.isFinite(x) ? x : null;
  if (typeof x === 'string' && /^-?\d+(\.\d+)?$/.test(x.trim())) return Number(x);
  return null;
}

/**
 * The site's clause text as one short form: NMC, M-NMC, NTC, M-NTC or null. A combined string ("M-NTC, NMC") takes the
 * strongest (NMC > M-NMC > NTC > M-NTC); a list form ("15-team NTC") is a modified no-trade (M-NTC).
 */
export function foldClause(raw: unknown): 'NMC' | 'M-NMC' | 'NTC' | 'M-NTC' | null {
  if (typeof raw !== 'string') return null;
  const rank = (t: string): number => (t === 'NMC' ? 4 : t === 'M-NMC' ? 3 : t === 'NTC' ? 2 : /NTC/.test(t) ? 1 : 0);
  let best = 0;
  for (const t of raw.split(',').map((x) => x.trim())) best = Math.max(best, rank(t));
  return best === 0 ? null : (['M-NTC', 'NTC', 'M-NMC', 'NMC'] as const)[best - 1]!;
}

/** "UFA (Group 6)" -> "UFA", "RFA (Arb)" -> "RFA"; null for anything else. */
function expiryOf(s: unknown): 'UFA' | 'RFA' | null {
  const m = typeof s === 'string' ? /^\s*(UFA|RFA)/.exec(s) : null;
  return m ? (m[1] as 'UFA' | 'RFA') : null;
}

/** The player's contract for `season` ("2026-27") on, or null when none of his contracts covers it. */
export function currentContract(contracts: Row[], season: string): Contract | null {
  for (const c of contracts) {
    const details = Array.isArray(c.details) ? (c.details as Row[]) : [];
    const years: ContractYear[] = [];
    for (const d of details) {
      const s = String(d.season ?? '');
      const hit = amount(d.capHit);
      if (s < season || hit === null) continue;
      const base = amount(d.baseSalary), bonus = amount(d.signingBonuses);
      const salary = amount(d.totalSalary) ?? (base !== null ? base + (bonus ?? 0) : hit);
      const clause = foldClause(d.clause);
      years.push({ season: s, capHit: Math.round(hit), salary: Math.round(salary), clause });
    }
    const expiry = expiryOf(c.expiryStatus);
    if (years.length === 0 || years[0]!.season !== season || expiry === null) continue;
    years.sort((a, b) => (a.season < b.season ? -1 : 1));
    return { capHit: years[0]!.capHit, expiry, through: years[years.length - 1]!.season, clause: years[0]!.clause, years };
  }
  return null;
}

/** The date of the contracts fetch the build reads (data/contracts/<date>/, written by scripts/fetch-contracts.mjs), beside the snapshot's date. */
export const CONTRACTS_DATE = '2026-12-06';

/** data/contracts/<CONTRACTS_DATE> beside the snapshot folder's parent (data/nhl/<date> -> data/contracts). */
export const contractsDir = (snapshotDir: string): string => join(snapshotDir, '..', '..', 'contracts', CONTRACTS_DATE);

/** Reads one file per club in `clubs`; throws a plain message when the folder is missing or a club's file is not in it. */
export function loadContracts(dir: string, clubs: string[]): ContractData {
  const out: ContractData = { entries: [], caps: new Map(), limits: null };
  if (!existsSync(dir)) throw new Error(`contracts folder ${dir} is missing: run node scripts/fetch-contracts.mjs or change CONTRACTS_DATE (packages/data/src/contracts.ts)`);
  const have = new Set(readdirSync(dir).filter((x) => x.endsWith('.json')).map((x) => x.replace(/\.json$/, '')));
  const missing = clubs.filter((c) => !have.has(c));
  if (missing.length > 0) throw new Error(`contracts folder ${dir} holds ${clubs.length - missing.length} of ${clubs.length} team files (missing ${missing.join(', ')}): fetch again`);
  for (const f of [...clubs].sort().map((c) => `${c}.json`)) {
    const club = f.replace(/\.json$/, '');
    const page = JSON.parse(readFileSync(join(dir, f), 'utf8')) as { data: Row; teamSummary: { capHit: { total: number; deadCap: number }; capSpace: number; upperLimit: number; lowerLimit: number } };
    const walk = (o: unknown): void => {
      if (Array.isArray(o)) { o.forEach(walk); return; }
      if (o === null || typeof o !== 'object') return;
      const r = o as Row;
      if (typeof r.name === 'string' && typeof r.slug === 'string') {
        out.entries.push({ name: r.name, born: String(r.born ?? ''), club, contracts: Array.isArray(r.contracts) ? (r.contracts as Row[]) : [] });
        return;
      }
      Object.values(r).forEach(walk);
    };
    for (const k of ['roster', 'inactive', 'non-roster']) walk(page.data[k]);
    const s = page.teamSummary;
    out.caps.set(club, { hit: Math.round(s.capHit.total), dead: Math.round(s.capHit.deadCap), space: Math.round(s.capSpace) });
    if (out.limits === null) out.limits = { upper: s.upperLimit, lower: s.lowerLimit };
    else if (out.limits.upper !== s.upperLimit || out.limits.lower !== s.lowerLimit) throw new Error(`${club}: the cap limits differ between teams`);
  }
  return out;
}
