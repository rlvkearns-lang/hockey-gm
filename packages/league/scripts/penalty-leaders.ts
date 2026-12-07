/**
 * The players' penalty bars over seasons of the real league (the design's "A season of the real league" rows): plays
 * `seasons` regular seasons (default 10) of packages/data/league.json with the stats sim through the season layer, growth
 * off, one seed each (1 to N), and for each season reads every skater's fights and penalty minutes: the most fights by one
 * player, the players with a fight, the players with five or more, the most penalty minutes, the tenth most. Prints a row
 * per bar with the mean over the seasons against the design's range (npm's `sim:penalties` prints the same ranges as
 * "read elsewhere"), the seasons one by one, and the first season's ten leaders in fights and in minutes.
 *
 *   npm run season:penalties -- [seasons=10] [firstSeed=1]
 *   LEAGUE=<path> reads another league file.
 *   TUNE='{"fights":{"slope":0.04}}' merges values into the sim's TUNING first (to fit by hand).
 *
 * The league's season has 84 games a club and the NHL's season 82: the counts are as the season gives them (a 2% longer season).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { simulateQuick, TUNING } from '@hockey/sim';
import { SEASON_ROWS } from '@hockey/sim/scripts/penalty-scorecard';
import { newLeague, simUntil, skaterTotals, type LeagueFile } from '../src/index';

const ROOT = resolve(import.meta.dirname, '../../..');
const LEAGUE_PATH = process.env.LEAGUE ?? resolve(ROOT, 'packages/data/league.json');

export type Leaders = { mostFights: number; withFight: number; withFive: number; mostPim: number; tenthPim: number };
export type Season = { seed: number; leaders: Leaders; fightsAGame: number; byFights: { name: string; club: string; fights: number; pim: number }[]; byPim: { name: string; club: string; fights: number; pim: number }[] };

/** One regular season of the real league at `seed`: the bars' readings and the ten leaders in fights and in minutes. */
export function season(file: LeagueFile, seed: number): Season {
  const st = simUntil(newLeague(file, file.clubs[0]!.id, seed), simulateQuick, 'seasonEnd');
  const all = skaterTotals(st);
  const fights = all.map((t) => t.fights).sort((a, b) => b - a);
  const pim = all.map((t) => t.pim).sort((a, b) => b - a);
  const games = st.schedule.length;
  const row = (t: (typeof all)[number]) => ({ name: t.name, club: t.club, fights: t.fights, pim: t.pim });
  return {
    seed,
    fightsAGame: fights.reduce((a, n) => a + n, 0) / 2 / games,
    leaders: { mostFights: fights[0] ?? 0, withFight: fights.filter((n) => n >= 1).length, withFive: fights.filter((n) => n >= 5).length, mostPim: pim[0] ?? 0, tenthPim: pim[9] ?? 0 },
    byFights: [...all].sort((a, b) => b.fights - a.fights || b.pim - a.pim).slice(0, 10).map(row),
    byPim: [...all].sort((a, b) => b.pim - a.pim).slice(0, 10).map(row),
  };
}

/** The mean of each reading over the seasons. */
export function mean(seasons: Season[]): Leaders {
  const m = (k: keyof Leaders) => seasons.reduce((s, x) => s + x.leaders[k], 0) / seasons.length;
  return { mostFights: m('mostFights'), withFight: m('withFight'), withFive: m('withFive'), mostPim: m('mostPim'), tenthPim: m('tenthPim') };
}

/** Merges `patch` into the sim's TUNING (for fitting runs). */
function merge(into: Record<string, unknown>, patch: Record<string, unknown>): void {
  for (const [k, v] of Object.entries(patch)) {
    if (typeof v === 'object' && v !== null) merge(into[k] as Record<string, unknown>, v as Record<string, unknown>);
    else into[k] = v;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  if (process.env.TUNE) merge(TUNING as unknown as Record<string, unknown>, JSON.parse(process.env.TUNE) as Record<string, unknown>);
  const n = Number(process.argv[2] ?? 10), first = Number(process.argv[3] ?? 1);
  const file = JSON.parse(readFileSync(LEAGUE_PATH, 'utf8')) as LeagueFile;
  const t0 = performance.now();
  const seasons: Season[] = [];
  for (let k = 0; k < n; k++) seasons.push(season(file, first + k));
  const avg = mean(seasons);
  console.log(`Players' penalty bars: ${n} regular seasons of the real league (seeds ${first} to ${first + n - 1}), ${((performance.now() - t0) / 1000).toFixed(1)} s\n`);
  console.log('| bar | real | range | mean of the seasons | each season | status |');
  console.log('|---|---:|---:|---:|---|:-:|');
  let out = 0;
  for (const r of SEASON_ROWS) {
    const x = avg[r.key], ok = x >= r.low && x <= r.high;
    if (!ok) out++;
    console.log(`| ${r.name} | ${r.real} | ${r.low}–${r.high} | ${x.toFixed(1)} | ${seasons.map((s) => s.leaders[r.key]).join(' ')} | ${ok ? 'in' : '**OUT**'} |`);
  }
  console.log(`\n${SEASON_ROWS.length - out} of ${SEASON_ROWS.length} in range; fights a game ${(seasons.reduce((a, x) => a + x.fightsAGame, 0) / n).toFixed(3)} (NHL 0.233)`);
  const s = seasons[0]!;
  console.log(`\nSeason ${s.seed}: the ten with the most fights`);
  for (const [i, p] of s.byFights.entries()) console.log(`${i + 1}. ${p.name} (${p.club}) ${p.fights} fights, ${p.pim} minutes`);
  console.log(`\nSeason ${s.seed}: the ten with the most penalty minutes`);
  for (const [i, p] of s.byPim.entries()) console.log(`${i + 1}. ${p.name} (${p.club}) ${p.pim} minutes, ${p.fights} fights`);
  process.exit(out > 0 ? 1 : 0);
}
