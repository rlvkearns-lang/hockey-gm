/**
 * The Records page's view: Stanley Cup champions by year, award winners by year, and the best ten single seasons and careers in
 * six stats, with the save's own seasons placed among the NHL's real ones (the records file). Built when the page asks.
 */
import type { AwardKey, CareersFile, GoalieLine, LeagueState, RealMark, RecordsFile, RecordStat, SkaterLine } from '@hockey/league';
import { AWARD_KEYS, awardLabel } from './award-words';
import { seasonLabel } from './career-rows';
import type { RecordsView } from './protocol';

export const RECORD_STATS: { stat: RecordStat; label: string; goalie: boolean }[] = [
  { stat: 'goals', label: 'Goals', goalie: false }, { stat: 'assists', label: 'Assists', goalie: false }, { stat: 'points', label: 'Points', goalie: false },
  { stat: 'pim', label: 'Penalty minutes', goalie: false }, { stat: 'wins', label: 'Wins', goalie: true }, { stat: 'shutouts', label: 'Shutouts', goalie: true },
];
export const PRESIDENTS_LABEL = "Presidents' Trophy";

/** "Ottawa Senators (1917)" -> "Ottawa Senators". */
export const teamText = (t: string): string => t.replace(/\s*\(\d{4}\)\s*$/, '');

type Line = SkaterLine | GoalieLine;
/** What the records read of lines added up: a skater's goals, assists and pim, a goalie's wins and shutouts. */
type Tot = { goals: number; assists: number; pim: number; wins: number; shutouts: number };
const NONE = (): Tot => ({ goals: 0, assists: 0, pim: 0, wins: 0, shutouts: 0 });
function add(t: Tot, goalie: boolean, l: Line): void {
  if (goalie) { t.wins += l[3]; t.shutouts += l[8]; } else { t.goals += l[3]; t.assists += l[4]; t.pim += l[6]; }
}
const figure = (stat: RecordStat, t: Tot): number => (stat === 'points' ? t.goals + t.assists : t[stat]);

type Man = { id: string; name: string; nhlId: number; goalie: boolean; known: boolean };
type Entry = { name: string; id: string | null; nhlId: number; value: number; year: number; team: string; sim: boolean };

/** Best ten: higher value first; then a real mark before a sim one, the earlier season, the name. */
const order = (a: Entry, b: Entry): number => b.value - a.value || Number(a.sim) - Number(b.sim) || a.year - b.year || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

export function recordsView(st: LeagueState, records: RecordsFile, careers: CareersFile | undefined): RecordsView {
  const names = new Map(st.clubs.map((c) => [c.id, c.name] as const));
  const clubName = (id: string) => names.get(id) ?? id;

  // Include returned recalls while their season is closed but before rollover.
  const men = new Map<string, Man>();
  const byNhl = new Map<number, string>();
  for (const c of st.clubs) for (const p of c.players) { men.set(p.id, { id: p.id, name: p.name, nhlId: p.nhlId, goalie: p.position === 'G', known: true }); if (p.nhlId > 0) byNhl.set(p.nhlId, p.id); }
  for (const pool of Object.values(st.health?.reserves ?? {})) {
    for (const p of pool) {
      if (!men.has(p.id) && st.careers?.[p.id]) {
        men.set(p.id, { id: p.id, name: p.name, nhlId: p.nhlId, goalie: p.position === 'G', known: true });
      }
    }
  }
  for (const [id, a] of Object.entries(st.alumni ?? {})) {
    if (men.has(id)) continue;
    men.set(id, { id, name: a.name, nhlId: a.nhlId, goalie: a.position === 'G', known: true });
    if (a.nhlId > 0) byNhl.set(a.nhlId, id);
  }
  const linkOf = (nhlId: number | null): string | null => (nhlId === null ? null : byNhl.get(nhlId) ?? null);

  // Champions.
  const champions: RecordsView['champions'] = [
    ...st.history.slice().reverse().map((e) => ({ season: e.season, team: clubName(e.champion), finalist: clubName(e.finalist) as string | null, sim: true })),
    ...records.cups.slice().reverse().map((c) => ({ season: seasonLabel(c.season), team: teamText(c.team), finalist: null, sim: false })),
  ];

  // Awards.
  const awards: RecordsView['awards'] = [];
  for (const key of AWARD_KEYS) {
    const years: RecordsView['awards'][number]['years'] = [];
    for (const y of (st.awards ?? []).slice().reverse()) {
      const picks = y.awards[key] ?? [];
      const winners = key === 'jennings' ? picks : picks.slice(0, 1);
      const finalists = key === 'jennings' ? [] : picks.slice(1).map((p) => p.name);
      for (const p of winners) years.push({ season: y.season, winner: p.name, id: men.has(p.id) ? p.id : null, team: p.club, finalists, sim: true });
    }
    for (const w of (records.awards[key] ?? []).slice().reverse()) years.push({ season: seasonLabel(w.season), winner: w.name, id: linkOf(w.nhlId), team: teamText(w.team), finalists: [], sim: false });
    awards.push({ key, label: awardLabel(key as AwardKey), years });
  }
  const presidents: RecordsView['awards'][number]['years'] = [
    ...(st.awards ?? []).slice().reverse().map((y) => ({ season: y.season, winner: clubName(y.presidents), id: null, team: y.presidents, finalists: [] as string[], sim: true })),
    ...records.presidents.slice().reverse().map((p) => ({ season: seasonLabel(p.season), winner: teamText(p.team), id: null, team: teamText(p.team), finalists: [] as string[], sim: false })),
  ];
  awards.push({ key: 'presidents', label: PRESIDENTS_LABEL, years: presidents });

  // The save's regular-season lines, a man's lines of one year added up.
  const simYears = new Map<string, Map<number, { tot: Tot; teams: string[] }>>();
  for (const [id, book] of Object.entries(st.careers ?? {})) {
    const m = men.get(id);
    if (m === undefined) continue;
    const per = new Map<number, { tot: Tot; teams: string[] }>();
    for (const l of book.r) {
      const e = per.get(l[0]) ?? { tot: NONE(), teams: [] };
      add(e.tot, m.goalie, l);
      if (!e.teams.includes(l[1] as string)) e.teams.push(l[1] as string);
      per.set(l[0], e);
    }
    simYears.set(id, per);
  }

  const season: RecordsView['season'] = [];
  const career: RecordsView['career'] = [];
  for (const { stat, label, goalie } of RECORD_STATS) {
    // Single season.
    const es: Entry[] = (records.season[stat] ?? []).map((m: RealMark) => ({ name: m.name, id: linkOf(m.nhlId), nhlId: m.nhlId, value: m.value, year: m.season ?? 0, team: m.team ?? '', sim: false }));
    for (const [id, per] of simYears) {
      const m = men.get(id)!;
      if (m.goalie !== goalie) continue;
      for (const [year, e] of per) {
        const value = figure(stat, e.tot);
        if (value > 0) es.push({ name: m.name, id, nhlId: m.nhlId, value, year, team: e.teams.join(','), sim: true });
      }
    }
    es.sort(order);
    season.push({ stat, label, rows: es.slice(0, 10).map((e, i) => ({ rank: i + 1, name: e.name, id: e.id, value: e.value, season: seasonLabel(e.year), team: e.team, sim: e.sim })) });

    // Career: a man of the save with sim lines counts once, real lines plus sim lines.
    const marks: Entry[] = (records.career[stat] ?? []).map((m) => ({ name: m.name, id: linkOf(m.nhlId), nhlId: m.nhlId, value: m.value, year: 0, team: '', sim: false }));
    const own = new Map<number, Entry>();
    const others: Entry[] = [];
    for (const [id, per] of simYears) {
      const m = men.get(id)!;
      if (m.goalie !== goalie) continue;
      const sim = [...per.values()].reduce((a, e) => a + figure(stat, e.tot), 0);
      const realBook = m.nhlId > 0 ? careers?.players[String(m.nhlId)] : undefined;
      const mark = marks.find((x) => m.nhlId > 0 && x.nhlId === m.nhlId);
      const rt = NONE();
      for (const l of realBook?.r ?? []) add(rt, goalie, l);
      const real = realBook !== undefined ? figure(stat, rt) : mark?.value ?? 0;
      const total = real + sim;
      if (total <= 0 || per.size === 0) continue;
      const e: Entry = { name: m.name, id, nhlId: m.nhlId, value: total, year: 0, team: '', sim: true };
      if (mark !== undefined) own.set(m.nhlId, e); else others.push(e);
    }
    const all = [...marks.filter((x) => !own.has(x.nhlId)), ...own.values(), ...others].sort(order);
    career.push({ stat, label, rows: all.slice(0, 10).map((e, i) => ({ rank: i + 1, name: e.name, id: e.id, value: e.value, sim: e.sim })) });
  }
  return { champions, awards, season, career };
}
