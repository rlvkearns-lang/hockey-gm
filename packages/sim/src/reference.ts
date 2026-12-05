/**
 * The NHL reference numbers the stats sim is measured against (data/nhl-reference-2025-26.json, written by
 * scripts/fetch-nhl-reference.mjs from the NHL's stats service). Each row is a team a game unless its key says
 * otherwise; percentage rows (PERCENT_KEYS) hold percent (52.2, not 0.522). `low`..`high` is the band a reading must
 * fall in: the value +- 6% for a rate, +- 1.5 points for a percentage. `source` is 'api' for a number read from the
 * service and 'estimate' for one it could not give.
 */
import data from '../../../data/nhl-reference-2025-26.json';

export const REFERENCE_KEYS = [
  'goals', 'shots', 'shotAttempts', 'savePct', 'powerPlays', 'powerPlayPct', 'shortHandedGoals', 'emptyNetGoals',
  'penaltyMinutes', 'hits', 'blocks', 'giveaways', 'takeaways', 'faceoffsWon', 'faceoffShare', 'pastRegulation',
  'toShootout', 'shootoutSuccess', 'homeWins', 'shutoutsPerSeason', 'pointsSd', 'defenceGoalShare', 'defenceAssistShare',
] as const;
export type ReferenceKey = (typeof REFERENCE_KEYS)[number];

/** Rows whose value is a percentage. */
export const PERCENT_KEYS: readonly ReferenceKey[] = [
  'savePct', 'powerPlayPct', 'faceoffShare', 'pastRegulation', 'toShootout', 'shootoutSuccess', 'homeWins', 'defenceGoalShare', 'defenceAssistShare',
];

export type ReferenceRow = { key: ReferenceKey; value: number; low: number; high: number; source: 'api' | 'estimate'; note: string };
export type Reference = { season: number; fetched: string; rows: ReferenceRow[] };

function load(): Reference {
  const rows = data.rows as ReferenceRow[];
  for (const k of REFERENCE_KEYS) if (!rows.some((r) => r.key === k)) throw new Error(`NHL reference: no row ${k}`);
  for (const r of rows) if (!(REFERENCE_KEYS as readonly string[]).includes(r.key) || (r.source !== 'api' && r.source !== 'estimate')) throw new Error(`NHL reference: bad row ${r.key}`);
  return { season: data.season, fetched: data.fetched, rows };
}

export const REFERENCE: Reference = load();

export const referenceRow = (key: ReferenceKey): ReferenceRow => REFERENCE.rows.find((r) => r.key === key)!;
