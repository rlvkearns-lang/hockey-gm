/** Season labels and flat contracts (shared by the off-season and the rookies). */
import type { Contract } from './types';

/** The label of the season after `season` ("2026-27" gives "2027-28"). */
export function nextSeasonLabel(season: string): string {
  const y = Number(/^\d{4}/.exec(season)?.[0]);
  if (!Number.isFinite(y)) throw new Error(`${JSON.stringify(season)} is not a season label like 2026-27`);
  return `${y + 1}-${String((y + 2) % 100).padStart(2, '0')}`;
}

/** The first year of a season label. */
export const firstYear = (season: string): number => Number(/^\d{4}/.exec(season)?.[0]);

/** A contract of `years` seasons from `first`, flat at `capHit` (salary the same), no clause. */
export function flatContract(first: string, years: number, capHit: number, expiry: Contract['expiry']): Contract {
  const seasons: string[] = [first];
  while (seasons.length < years) seasons.push(nextSeasonLabel(seasons[seasons.length - 1]!));
  return { capHit, expiry, through: seasons[years - 1]!, clause: null, years: seasons.map((season) => ({ season, capHit, salary: capHit, clause: null })) };
}
