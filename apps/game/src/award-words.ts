/** The words of the awards: the trophy names a person reads, and a man's award rows for his page. */
import type { AwardKey, AwardPick, AwardYear, RecordsFile } from '@hockey/league';
import { seasonLabel } from './career-rows';
import type { PlayerView } from './protocol';

/** The awards in the order the page lists them. */
export const AWARD_KEYS: AwardKey[] = ['artRoss', 'richard', 'hart', 'lindsay', 'norris', 'vezina', 'calder', 'selke', 'byng', 'smythe', 'jennings', 'defD'];

const LABELS: Record<AwardKey, string> = {
  hart: 'Hart Trophy', artRoss: 'Art Ross Trophy', richard: 'Rocket Richard Trophy', lindsay: 'Ted Lindsay Award', norris: 'Norris Trophy',
  vezina: 'Vezina Trophy', calder: 'Calder Trophy', selke: 'Selke Trophy', byng: 'Lady Byng Trophy', smythe: 'Conn Smythe Trophy',
  jennings: 'Jennings Trophy', defD: 'Defensive Defenceman of the Year',
};
export const awardLabel = (key: AwardKey): string => LABELS[key];

type Row = PlayerView['awards'][number];

/** Every award row of man `id` in the given closed seasons, newest season first; within a season the award order, then All-Star, then All-Rookie. */
export function awardRows(years: AwardYear[] | undefined, id: string): Row[] {
  const out: Row[] = [];
  for (const y of (years ?? []).slice().reverse()) {
    const at = (l: AwardPick[] | undefined) => (l ?? []).findIndex((p) => p.id === id);
    for (const k of AWARD_KEYS) {
      const list = y.awards[k];
      const i = at(list);
      // The Jennings goes to every goalie of the winning team.
      if (i >= 0) out.push({ season: y.season, label: awardLabel(k), place: i === 0 || k === 'jennings' ? 'winner' : 'finalist' });
    }
    if (at(y.allStar?.first) >= 0) out.push({ season: y.season, label: 'All-Star Team', place: 'first team' });
    if (at(y.allStar?.second) >= 0) out.push({ season: y.season, label: 'All-Star Team', place: 'second team' });
    if (at(y.allRookie) >= 0) out.push({ season: y.season, label: 'All-Rookie Team', place: 'all-rookie' });
  }
  return out;
}

/** A real man's past awards from the records file (by NHL id), newest season first, within a season the award order. Winners only. */
export function realAwardRows(records: RecordsFile | undefined, nhlId: number | undefined): Row[] {
  if (records === undefined || nhlId === undefined || nhlId <= 0) return [];
  const out: (Row & { year: number; k: number })[] = [];
  AWARD_KEYS.forEach((key, k) => {
    for (const w of records.awards[key] ?? []) if (w.nhlId === nhlId) out.push({ season: seasonLabel(w.season), label: awardLabel(key), place: 'winner', year: w.season, k });
  });
  return out.sort((a, b) => b.year - a.year || a.k - b.k).map(({ season, label, place }) => ({ season, label, place }));
}
