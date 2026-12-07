/**
 * The real prospects file: every pick of the 2022 to 2026 NHL drafts who is not in the league file, from the draft records kept
 * under `<dataDir>/prospects` (scripts/fetch-nhl-prospects.mjs), and the shares measured from the 2021 to 2025 drafts. Restated
 * in packages/league/src/types.ts.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { LeagueFile } from './build';

/** A real drafted player who is not in the league file. */
export type RealProspect = {
  nhlId: number; name: string; position: string;        // position as the league file writes positions (C, LW, RW, LD, RD, G)
  born: string;                                          // 'YYYY-MM-DD'
  country: string; birthplace: string;                   // 'CAN', 'Hamilton, ON'
  height: number; weight: number;                        // inches, pounds
  shoots: 'L' | 'R';
  club: string;                                          // the drafting team's id in the league file ('ARI' becomes 'UTA')
  team: string; league: string;                          // junior team and league at the draft
  year: number; round: number; pick: number;             // pick = overall number
};
export type ProspectsFile = {
  through: number;                                       // 2026
  players: RealProspect[];                               // by year, then pick
  /** Every league-file player who was drafted (1995 to 2026), by NHL id: [year, round, overall pick, drafting team's id]. Undrafted players have no entry. */
  drafted: Record<string, [year: number, round: number, pick: number, club: string]>;
  shares: { leagues: [string, number][]; countries: [string, number][]; positions: [string, number][]; ages: [number, number][] };   // from the real 2021 to 2025 drafts, shares summing to 1, largest first
};

type Row = {
  draftYear: number; roundNumber: number; overallPickNumber: number; triCode: string;
  playerId: number | null; playerName: string; position: string | null; birthDate: string | null; birthPlace: string | null;
  countryCode: string | null; height: number | null; weight: number | null; shootsCatches: string | null;
  amateurClubName: string | null; amateurLeague: string | null;
};

const FROM = 1995, FIRST = 2022, LAST = 2026, SHARE_FROM = 2021, SHARE_TO = 2025;
/** Leagues and countries under this share of the measured picks fold into "Other". */
const FOLD = 0.01;
/** A team that moved, written as today's id (the old Winnipeg Jets are today's Utah; Hartford is Carolina; Atlanta is Winnipeg). */
const RENAME: Record<string, string> = { ARI: 'UTA', PHX: 'UTA', WIN: 'UTA', ATL: 'WPG', HFD: 'CAR' };

/** The league file's position names: a defenceman by his shot, a bare winger or forward by his shot too. */
function positionOf(r: Row): string | null {
  const shot = r.shootsCatches;
  switch (r.position) {
    case 'C': case 'LW': case 'RW': case 'G': return r.position;
    case 'D': return shot === 'L' ? 'LD' : shot === 'R' ? 'RD' : null;
    case 'W': case 'F': return shot === 'L' ? 'LW' : shot === 'R' ? 'RW' : null;
    default: return null;
  }
}

/** Whole years on September 15 of the draft year. */
function ageOn915(born: string, year: number): number {
  const [y, m, d] = born.split('-').map(Number) as [number, number, number];
  return year - y - (m > 9 || (m === 9 && d > 15) ? 1 : 0);
}

const round4 = (x: number) => Math.round(x * 10000) / 10000;

/** Counts to shares, largest first (ties by key), keys under `fold` of the total merged into a final "Other" when asked. */
function shares<K extends string | number>(counts: Map<K, number>, fold: boolean): [K | string, number][] {
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  const sorted = [...counts].sort((a, b) => b[1] - a[1] || (String(a[0]) < String(b[0]) ? -1 : 1));
  const body = sorted.filter(([, n]) => !fold || n / total >= FOLD);
  const rest = sorted.filter(([, n]) => fold && n / total < FOLD).reduce((a, [, n]) => a + n, 0);
  const out: [K | string, number][] = body.map(([k, n]) => [k, round4(n / total)]);
  if (rest > 0) out.push(['Other', round4(rest / total)]);
  return out;
}

export function buildProspects(dataDir: string, league: LeagueFile): ProspectsFile {
  const read = (year: number): Row[] => JSON.parse(readFileSync(join(dataDir, 'prospects', `draft-${year}.json`), 'utf8'));
  const inLeague = new Set(league.clubs.flatMap((c) => c.players.map((p) => p.nhlId)));
  const players: RealProspect[] = [];
  const leagues = new Map<string, number>(), countries = new Map<string, number>(), positions = new Map<string, number>(), ages = new Map<number, number>();
  const bump = <K>(m: Map<K, number>, k: K) => m.set(k, (m.get(k) ?? 0) + 1);

  const drafted: ProspectsFile['drafted'] = {};
  for (let year = FROM; year <= LAST; year++) {
    const rows = read(year).sort((a, b) => a.overallPickNumber - b.overallPickNumber);
    for (const r of rows) {
      if (r.playerId && inLeague.has(r.playerId)) drafted[String(r.playerId)] = [year, r.roundNumber, r.overallPickNumber, RENAME[r.triCode] ?? r.triCode];
      const position = positionOf(r);
      // A forfeited pick has no player; a pick without a birth date or a position cannot be used.
      if (!r.playerId || !r.birthDate || !position) continue;
      if (year >= SHARE_FROM && year <= SHARE_TO) {
        if (r.amateurLeague) bump(leagues, r.amateurLeague);
        if (r.countryCode) bump(countries, r.countryCode);
        bump(positions, position);
        bump(ages, ageOn915(r.birthDate, year));
      }
      if (year < FIRST || inLeague.has(r.playerId)) continue;
      const club = RENAME[r.triCode] ?? r.triCode;
      if (!r.countryCode || !r.amateurLeague || !r.height || !r.weight || !(r.shootsCatches === 'L' || r.shootsCatches === 'R')) continue;
      players.push({
        nhlId: r.playerId, name: r.playerName, position, born: r.birthDate, country: r.countryCode, birthplace: r.birthPlace ?? '',
        height: r.height, weight: r.weight, shoots: r.shootsCatches, club, team: r.amateurClubName ?? '', league: r.amateurLeague,
        year, round: r.roundNumber, pick: r.overallPickNumber,
      });
    }
  }
  // A player drafted twice (passed over, then picked again) stays once, at his latest draft.
  const latest = new Map<number, number>();
  for (const p of players) latest.set(p.nhlId, p.year);
  const once = players.filter((p) => latest.get(p.nhlId) === p.year);
  const ageList = shares(ages, false).map(([k, s]) => [k as number, s] as [number, number]).sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  return {
    through: LAST,
    players: once,
    drafted,
    shares: { leagues: shares(leagues, true) as [string, number][], countries: shares(countries, true) as [string, number][], positions: shares(positions, false) as [string, number][], ages: ageList },
  };
}
