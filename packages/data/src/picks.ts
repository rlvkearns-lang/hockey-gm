/**
 * The real draft picks: who owns each team's pick of 2027 to 2029, round by round, on the snapshot date, from the cap pages kept under `<dataDir>/cap`.
 * Restated in packages/league/src/types.ts.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { LeagueFile } from './build';

/** `original` is the team whose finish places the pick; `owner` is who uses it. */
export type OwnedPick = { year: number; round: number; original: string; owner: string };
/** Only the picks whose owner differs from the original team are listed (sorted by year, round, original). */
export type PicksFile = { snapshot: string; picks: OwnedPick[] };

type Row = { year: string; round: number; team: string; isTradedAway: boolean | null; tradeDetails: string | null };

export const FIRST = 2027;
export const LAST = 2029;
export const ROUNDS = 7;

const plain = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/**
 * Each team's file lists the picks it holds (a row whose `isTradedAway` is not true: its own pick, or one it got, `team` being the original team's name) and the
 * picks it traded away (`isTradedAway` true). A pick that was traded on again is listed as traded away by every team that passed it, so the one team that lists
 * it as held is its owner. A pick nobody lists as held falls back to the destination named in `tradeDetails` ("Traded to <team> ..."). Throws on a team name it
 * cannot map, a pick with two holders and a pick it cannot place.
 */
export function buildPicks(dataDir: string, league: Pick<LeagueFile, 'clubs' | 'snapshot'>): PicksFile & { stats: { held: number; fallback: number; passedOn: number } } {
  const ids = new Map(league.clubs.map((c) => [plain(c.name), c.id]));
  const idOf = (name: string, where: string): string => {
    const id = ids.get(plain(name));
    if (id === undefined) throw new Error(`${where}: no team named "${name}" in the league file`);
    return id;
  };
  const key = (y: number, r: number, o: string): string => `${y}/${r}/${o}`;
  const held = new Map<string, string[]>();
  const away = new Map<string, string>();
  let passedOn = 0;
  for (const c of league.clubs) {
    const rows = (JSON.parse(readFileSync(join(dataDir, 'cap', `${c.id}.json`), 'utf8')) as { draftPicks: Row[] }).draftPicks;
    for (const p of rows) {
      const year = Number(p.year);
      if (year < FIRST || year > LAST || p.round < 1 || p.round > ROUNDS) continue;
      const k = key(year, p.round, idOf(p.team, `${c.id} ${p.year} round ${p.round}`));
      if (p.isTradedAway === true) {
        const to = /^Traded to (.+?)(?: [A-Z][a-z]{2}\.? \d{1,2}, \d{4})?$/.exec(p.tradeDetails ?? '')?.[1];
        if (to !== undefined && ids.has(plain(to))) away.set(k, ids.get(plain(to))!);
      } else {
        held.set(k, [...(held.get(k) ?? []), c.id]);
      }
    }
  }
  const picks: OwnedPick[] = [];
  let fallback = 0;
  const ordered = league.clubs.map((c) => c.id).sort();
  for (let year = FIRST; year <= LAST; year++) for (let round = 1; round <= ROUNDS; round++) for (const original of ordered) {
    const k = key(year, round, original);
    const h = held.get(k) ?? [];
    if (h.length > 1) throw new Error(`${k} is listed as held by ${h.join(' and ')}`);
    let owner = h[0];
    if (owner === undefined) {
      owner = away.get(k);
      if (owner === undefined) throw new Error(`${k}: no team lists it as held and no "Traded to" names its new owner`);
      fallback++;
    } else if (away.has(k) && away.get(k) !== owner) passedOn++;
    if (owner !== original) picks.push({ year, round, original, owner });
  }
  return { snapshot: league.snapshot, picks, stats: { held: held.size, fallback, passedOn } };
}
