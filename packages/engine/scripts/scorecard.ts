/**
 * The NHL scorecard: plays the calibration set (N games of two overall-70 teams, and N of a 76 against a 66), puts each
 * total and "looks like hockey" measure beside the NHL's value and our target band (scripts/nhl-reference.ts), prints
 * the table and writes it to docs/superpowers/reviews/engine-scorecard-<label>.md.
 * Usage: npm run scorecard -- --label <label> [--games 300] [--tactics 300]
 * --tactics N adds the tactics table (information, no band): N games a variant, the home team on one tactic changed
 * from the default against an equal team on the default (final review C(a): the imbalance made visible).
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { summarise, winShare, type CalibrationOpts, type GameRecord, type Summary } from '../test/helpers';
import { runGames } from './pool';
import { NHL_REFERENCE, type Reference } from './nhl-reference';
import type { PlayMeasures } from '../test/measures';
import type { Tactics } from '../src/types';

/**
 * The tactics table (information, no band; final review C(a)): each variant is the home team's tactics changed from
 * the default (forecheck balanced, every other choice at its default) against an equal team (both overall 70, fresh
 * rosters every game) on the default.
 */
export const TACTIC_VARIANTS: { label: string; t: Partial<Tactics> }[] = [
  { label: 'default', t: {} },
  { label: 'zoneEntry dump', t: { zoneEntry: 'dump' } },
  { label: 'zoneEntry carry', t: { zoneEntry: 'carry' } },
  { label: 'offence rush', t: { offence: 'rush' } },
  { label: 'offence pointShots', t: { offence: 'pointShots' } },
  { label: 'forecheck aggressive', t: { forecheck: 'aggressive' } },
  { label: 'forecheck passive', t: { forecheck: 'passive' } },
  { label: 'defence pressure', t: { defence: 'pressure' } },
  { label: 'pinch often', t: { pinch: 'often' } },
  { label: 'pinch rarely', t: { pinch: 'rarely' } },
];

/** `points`: the home team's points share, wins plus half the ties (final re-review Minor 5: ties move between variants, so win shares alone mislead). */
export type TacticRow = { label: string; games: number; attempts: [number, number]; shots: [number, number]; goals: [number, number]; win: number; tie: number; points: number };

/** One row of the tactics table from its games' records. */
export function tacticRow(label: string, rs: GameRecord[]): TacticRow {
  const mean = (f: (r: GameRecord) => number): number => rs.reduce((a, r) => a + f(r), 0) / rs.length;
  const w = winShare(rs);
  return {
    label, games: rs.length, win: w.home, tie: w.tie, points: w.home + w.tie / 2,
    attempts: [mean((r) => r.team.home.attempts), mean((r) => r.team.away.attempts)],
    shots: [mean((r) => r.team.home.shots), mean((r) => r.team.away.shots)],
    goals: [mean((r) => r.score.home), mean((r) => r.score.away)],
  };
}

const TOTALS = ['goals', 'shots', 'attempts', 'savePct', 'hits', 'blocks', 'takeaways', 'giveaways', 'faceoffsTotal'] as const;
type TotalKey = (typeof TOTALS)[number];

/** Our value of a reference row's measure. */
function oursOf(summary: Summary, favouriteWinShare: number, key: string): number {
  if (key === 'favouriteWinShare') return favouriteWinShare;
  if ((TOTALS as readonly string[]).includes(key)) return summary[key as TotalKey];
  if (key in summary.play) { const v = summary.play[key as keyof PlayMeasures]; if (typeof v === 'number') return v; }
  const v = (summary as unknown as Record<string, unknown>)[key];
  if (typeof v === 'number') return v;
  throw new Error(`scorecard: no measure for reference key ${key}`);
}

/** One row per reference: our value, the reference, and whether ours is inside its band (ends included). */
export function scorecardRows(summary: Summary, favouriteWinShare: number): { key: string; ours: number; ref: Reference; inBand: boolean }[] {
  return NHL_REFERENCE.map((ref) => {
    const ours = oursOf(summary, favouriteWinShare, ref.key);
    return { key: ref.key, ours, ref, inBand: ours >= ref.band[0] && ours <= ref.band[1] };
  });
}

/** A value to 3 decimals below 1, else 2 (1 above 100). */
function num(x: number): string {
  if (!Number.isFinite(x)) return String(x);
  const a = Math.abs(x);
  return x.toFixed(a === 0 ? 0 : a < 1 ? 3 : a < 100 ? 2 : 1);
}

function band(b: [number, number]): string {
  if (b[1] === Infinity) return `${num(b[0])} or more`;
  if (b[0] === 0 && b[1] <= 0.001) return '0';
  if (b[0] === 0) return `${num(b[1])} or less`;
  return `${num(b[0])} to ${num(b[1])}`;
}

function sourceCell(r: Reference): string {
  const season = r.season === null ? '' : `, ${r.season}`;
  return `${r.source}${season}${r.verified || r.nhl === null ? '' : r.quoted === true ? ' (quoted, page not opened)' : ' (from memory, unverified)'}`;
}

/** The tactics section of the scorecard (information, no band): one row a variant, its win and points shares against the default's. */
export function tacticsMarkdown(rows: TacticRow[]): string[] {
  const lines: string[] = [];
  const base = rows.find((r) => r.label === 'default');
  const g = rows[0]!.games;
  const diff = (r: TacticRow, f: (x: TacticRow) => number): string => {
    if (base === undefined || r === base) return '';
    const d = f(r) - f(base);
    return `${d >= 0 ? '+' : ''}${d.toFixed(3)}`;
  };
  lines.push('', '## Tactics: win and points share against an equal team on the default (information, no band)', '');
  lines.push(`${g} games a variant (generated with \`--tactics ${g}\`): the home team's tactics are the default (forecheck balanced, every other choice at its default) with one choice changed; the away team, equal (both overall 70, fresh rosters every game), plays the default. A win share has a standard error of about ${num(Math.sqrt(0.25 / g))}, a difference about ${num(Math.sqrt(0.5 / g))}. The points share is wins plus half the ties: the tie share moves between variants, so compare on it. The tactics are not balanced: a choice that wins more here costs nothing in the jobs yet (final review C(a), a Part B task).`, '');
  lines.push('| home tactic | attempts (home v away) | shots on goal | goals | win share | ties | vs default | points share | vs default (points) |', '|---|---|---|---|---:|---:|---:|---:|---:|');
  for (const r of rows) {
    lines.push(`| ${r.label} | ${r.attempts[0].toFixed(1)} v ${r.attempts[1].toFixed(1)} | ${r.shots[0].toFixed(1)} v ${r.shots[1].toFixed(1)} | ${r.goals[0].toFixed(2)} v ${r.goals[1].toFixed(2)} | ${r.win.toFixed(3)} | ${r.tie.toFixed(3)} | ${diff(r, (x) => x.win)} | ${r.points.toFixed(3)} | ${diff(r, (x) => x.points)} |`);
  }
  return lines;
}

/** The scorecard as Markdown. */
export function scorecardMarkdown(o: { label: string; games: number; summary: Summary; favouriteWinShare: number; date: string; tactics?: TacticRow[] }): string {
  const rows = scorecardRows(o.summary, o.favouriteWinShare);
  const esc = (s: string): string => s.replace(/\|/g, '\\|');
  const lines: string[] = [];
  lines.push(`# Engine scorecard: ${o.label}`, '');
  lines.push(`${o.date}. ${o.games} games of two overall-70 teams (fresh rosters every game) and ${o.games} of a 76 against a 66, the calibration set (\`runGames\`). Totals are per team per game unless the unit says otherwise; our games are 60 minutes of 5-on-5. Generated by \`npm run scorecard -- --label ${o.label} --games ${o.games}\`.`, '');
  const unverified = rows.filter((r) => r.ref.nhl !== null && !r.ref.verified && r.ref.quoted !== true).length;
  const quoted = rows.filter((r) => r.ref.nhl !== null && r.ref.quoted === true).length;
  if (unverified > 0) lines.push(`**${unverified} NHL numbers are from memory, unverified**: the league's statistics pages could not be reached when this file was built. Check them before reading this as a comparison (see \`packages/engine/scripts/nhl-reference.ts\`).`, '');
  if (quoted > 0) lines.push(`**${quoted} NHL numbers are quoted**: read in a web search's quotation of the source (NHL EDGE team pages), the page itself not opened.`, '');
  lines.push(`In band: ${rows.filter((r) => r.inBand).length} of ${rows.length}.`, '');
  lines.push('| measure | ours | NHL | band | in/out | unit | source and season |', '|---|---:|---:|---|---|---|---|');
  for (const r of rows) {
    const nhl = r.ref.nhl === null ? 'n/a' : `${num(r.ref.nhl)}${r.ref.verified ? '' : r.ref.quoted === true ? ' (quoted)' : ' (unverified)'}`;
    lines.push(`| ${esc(r.ref.label)} (\`${r.key}\`) | ${num(r.ours)} | ${nhl} | ${band(r.ref.band)} | ${r.inBand ? 'in' : r.ref.knownOut !== undefined ? `OUT (${esc(r.ref.knownOut)})` : 'OUT'} | ${esc(r.ref.unit)} | ${esc(sourceCell(r.ref))} |`);
  }
  const referenced = new Set(rows.map((r) => r.key));
  const rest = (Object.keys(o.summary.play) as (keyof PlayMeasures)[]).filter((k) => !referenced.has(k));
  lines.push('', '## Other measures (no band)', '', '| measure | ours |', '|---|---:|');
  for (const k of rest) { const v = o.summary.play[k]; lines.push(`| \`${k}\` | ${Array.isArray(v) ? v.map(num).join(' / ') : num(v)} |`); }
  for (const k of ['faceoffs', 'offsides', 'icings', 'battles'] as const) lines.push(`| \`${k}\` per team per game | ${num(o.summary[k])} |`);
  lines.push(`| \`offsidesTotal\` per game | ${num(o.summary.offsidesTotal)} |`, `| \`icingsTotal\` per game | ${num(o.summary.icingsTotal)} |`);
  lines.push(`| \`tieShare\` | ${num(o.summary.tieShare)} |`, `| \`msPerGame\` (with the observer, on worker threads) | ${num(o.summary.msPerGame)} |`);
  if (o.tactics !== undefined && o.tactics.length > 0) lines.push(...tacticsMarkdown(o.tactics));
  return `${lines.join('\n')}\n`;
}

/** `n` calibration games (game seeds 1 .. n) with `o`, as jobs for the pool. */
const calibrationJobs = (n: number, o: CalibrationOpts = {}): { seed: number; args: CalibrationOpts }[] => Array.from({ length: n }, (_, i) => ({ seed: i + 1, args: o }));

async function main(): Promise<void> {
  const argv = process.argv;
  const at = (name: string): string | undefined => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : undefined; };
  const label = at('label');
  if (label === undefined || !/^[a-z0-9][a-z0-9-]*$/.test(label)) throw new Error('--label <label> is required (lower case, digits and dashes)');
  const games = Number(at('games') ?? 300);
  if (!Number.isInteger(games) || games <= 0) throw new Error('--games needs a positive whole number');
  // --tactics <games>: the tactics table (games per variant; 0 or absent: none).
  const tg = Number(at('tactics') ?? 0);
  if (!Number.isInteger(tg) || tg < 0) throw new Error('--tactics needs a whole number of games per variant');
  // Every set in one pool call (the cores stay busy across sets); each set is read back in game order.
  const sets = [calibrationJobs(games), calibrationJobs(games, { homeOverall: 76, awayOverall: 66 }), ...(tg > 0 ? TACTIC_VARIANTS.map((v) => calibrationJobs(tg, { homeTactics: v.t })) : [])];
  const all = await runGames<GameRecord>(sets.flat(), 'measure');
  const records: GameRecord[][] = [];
  let from = 0;
  for (const set of sets) { records.push(all.slice(from, from + set.length)); from += set.length; }
  const summary = summarise(records[0]!);
  const favouriteWinShare = winShare(records[1]!).home;
  const tactics = tg > 0 ? TACTIC_VARIANTS.map((v, k) => tacticRow(v.label, records[2 + k]!)) : undefined;
  const md = scorecardMarkdown({ label, games, summary, favouriteWinShare, date: new Date().toISOString().slice(0, 10), tactics });
  console.log(md);
  const out = resolve(fileURLToPath(new URL('../../../docs/superpowers/reviews/', import.meta.url)), `engine-scorecard-${label}.md`);
  writeFileSync(out, md);
  console.log(`written to ${out}`);
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
