/**
 * In-depth season sums, added game by game from the sim's in-depth lines (packages/sim/src/depth.ts) and read as the rates
 * a hockey analytics page shows. Kept as one short list of numbers a man (the layouts below), so a season of them stays
 * small in a save. A save from before they were kept starts counting at its next game: `gp` in the list says over how many.
 */
import type { SimDepthGoalie, SimDepthSkater, SimResult } from '@hockey/sim';
import { TUNING } from './tuning';
import type { GoalieSums, LeagueState, SkaterSums, StatBook } from './types';

const KINDS6 = [0, 1, 2, 3, 4, 5] as const;
/** `ks0`-`ks5` shots on goal and `kg0`-`kg5` goals by kind (`g5` is the five-on-five goals), in the sim's KINDS order. Expected goals in thousandths, time in seconds. */
export const SKATER_DEPTH = ['gp', 'a1', 'xg', 'miss', 'stop', 'taken', 'g5', 'a15', 'a25', 'toi5', 'cf', 'ca', 'ff', 'fa', 'sf', 'sa', 'gf', 'ga', 'xf', 'xa', 'ppGf', 'pkGa',
  /** His team's five-on-five attempts for and against in the games he dressed for. */ 'tcf', 'tca', ...KINDS6.map((k) => `ks${k}`), ...KINDS6.map((k) => `kg${k}`)] as const;
export const GOALIE_DEPTH = ['gp', 'gs', 'xga', 'evSa', 'evGa', 'pkSa', 'pkGa', 'shSa', 'shGa', 'qs', 'bad', 'toi', ...KINDS6.map((k) => `ks${k}`), ...KINDS6.map((k) => `kg${k}`)] as const;
export const TEAM_DEPTH = ['gp', 'gf', 'ga', 'sf', 'sa', 'ppg', 'ppo', 'ppga', 'ppoa', 'hits', 'blk', 'gv', 'tk', 'fow', 'fol', 'pim', 'xg', 'xga',
  'toi5', 'cf5', 'ca5', 'ff5', 'fa5', 'sf5', 'sa5', 'gf5', 'ga5', 'xf5', 'xa5'] as const;

/** The list read by name; a list that is absent reads as zeros. */
export function named(keys: readonly string[], list: readonly number[] | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  keys.forEach((k, i) => { out[k] = list?.[i] ?? 0; });
  return out;
}
const sum = (list: number[] | undefined, add: number[]): number[] => add.map((v, i) => v + (list?.[i] ?? 0));

const skaterRow = (l: SimDepthSkater, team: { cf: number; ca: number }): number[] => [1, l.a1, l.xg, l.missed, l.stopped, l.taken, l.g5, l.a15, l.a25, Math.round(l.toi5),
  l.cf, l.ca, l.ff, l.fa, l.sf, l.sa, l.gf, l.ga, l.xf, l.xa, l.ppGf, l.pkGa, team.cf, team.ca, ...l.kindS, ...l.kindG];

function goalieRow(l: SimDepthGoalie, line: SimResult['goalies'][number]): number[] {
  const Q = TUNING.stats.start;
  const started = line.relief !== true && line.shotsAgainst > 0;
  const pct = line.shotsAgainst === 0 ? 0 : line.saves / line.shotsAgainst;
  const good = started && (pct >= Q.good || (line.shotsAgainst <= Q.fewShots && pct >= Q.goodFew));
  return [1, line.relief === true ? 0 : 1, l.xga, l.evSa, l.evGa, l.pkSa, l.pkGa, l.shSa, l.shGa, good ? 1 : 0, started && pct < Q.bad ? 1 : 0, Math.round(line.toi), ...l.kindSa, ...l.kindGa];
}

/** Adds one game's in-depth lines to `book` (after its plain lines; mutates it). A game without them adds nothing. */
export function addDepth(book: StatBook, r: SimResult, club: { home: string; away: string }): void {
  if (r.deep === undefined || r.deepGoalies === undefined || r.five === undefined) return;
  const xg = { home: 0, away: 0 };
  for (const l of r.deep) {
    xg[l.side] += l.xg;
    const s = book.skaters[l.id];
    if (s) s.d = sum(s.d, skaterRow(l, r.five[l.side]));
  }
  for (const l of r.deepGoalies) {
    const g = book.goalies[l.id], line = r.goalies.find((x) => x.id === l.id);
    if (g && line) g.d = sum(g.d, goalieRow(l, line));
  }
  const teams = (book.teams ??= {});
  for (const side of ['home', 'away'] as const) {
    const other = side === 'home' ? 'away' : 'home', a = r.team[side], b = r.team[other], f = r.five[side];
    teams[club[side]] = sum(teams[club[side]], [1, a.goals, b.goals, a.shots, b.shots, a.ppGoals, a.ppOpportunities, b.ppGoals, b.ppOpportunities, a.hits, a.blocks, a.giveaways, a.takeaways,
      a.faceoffsWon, b.faceoffsWon, a.pim, xg[side], xg[other], Math.round(f.toi), f.cf, f.ca, f.ff, f.fa, f.sf, f.sa, f.gf, f.ga, f.xf, f.xa]);
  }
}

/** A rate: null when there is nothing to divide by. */
const over = (a: number, b: number): number | null => (b > 0 ? a / b : null);
const per60 = (n: number, secs: number): number | null => (secs > 0 ? (n * 3600) / secs : null);
const share = (a: number, b: number): number | null => over(a, a + b);

/** What a page reads: counts, shares (0 to 1), rates for each 60 minutes. Null: nothing to work it out from. */
export type DepthRow = Record<string, number | null>;

/** A skater's in-depth numbers. The plain sums cover every game he played; the rest covers the games counted in depth (`dgp`). */
export function skaterDepth(s: SkaterSums): DepthRow {
  const d = named(SKATER_DEPTH, s.d);
  const goals = KINDS6.reduce<number>((t, k) => t + d[`kg${k}`]!, 0), shots = KINDS6.reduce<number>((t, k) => t + d[`ks${k}`]!, 0);
  const p5 = d.g5! + d.a15! + d.a25!, att = shots + d.miss! + d.stop!;
  const rest = share(d.tcf! - d.cf!, d.tca! - d.ca!), on = share(d.cf!, d.ca!);
  const osh = over(d.gf!, d.sf!), osv = d.sa! > 0 ? 1 - d.ga! / d.sa! : null;
  const whole = s.d !== undefined && d.gp === s.gp;
  const none = s.d === undefined;
  const c = (x: number): number | null => (none ? null : x);
  const kinds: DepthRow = {};
  for (const k of KINDS6) { kinds[`ks${k}`] = c(d[`ks${k}`]!); kinds[`kg${k}`] = c(d[`kg${k}`]!); }
  return {
    dgp: d.gp!, a1: c(d.a1!), a2: whole ? s.a - d.a1! : null, g60: per60(s.g, s.toi), a60: per60(s.a, s.toi), p60: per60(s.g + s.a, s.toi),
    g5: c(d.g5!), a15: c(d.a15!), p5: c(p5), p560: per60(p5, d.toi5!), toi5: over(d.toi5!, d.gp!),
    xg: c(d.xg! / 1000), gx: c(goals - d.xg! / 1000), ipp: over(p5, d.gf!),
    cf: c(d.cf!), ca: c(d.ca!), cfp: on, cfr: on === null || rest === null ? null : on - rest, ffp: share(d.ff!, d.fa!), sfp: share(d.sf!, d.sa!),
    gf: c(d.gf!), ga: c(d.ga!), gfp: share(d.gf!, d.ga!), xf: c(d.xf! / 1000), xa: c(d.xa! / 1000), xfp: share(d.xf!, d.xa!),
    cf60: per60(d.cf!, d.toi5!), ca60: per60(d.ca!, d.toi5!), xf60: per60(d.xf! / 1000, d.toi5!), xa60: per60(d.xa! / 1000, d.toi5!),
    osh, osv, pdo: osh === null || osv === null ? null : osh + osv,
    att: c(att), miss: c(d.miss!), stop: c(d.stop!), thru: over(shots, att), s60: per60(s.s, s.toi), ...kinds,
    ppt: over(s.toiPp, s.gp), ppa: s.ppa, ppp60: per60(s.ppg + s.ppa, s.toiPp), ppGf: c(d.ppGf!), sht: over(s.toiSh, s.gp), pkGa: c(d.pkGa!), pkGa60: whole ? per60(d.pkGa!, s.toiSh) : null,
    hits60: per60(s.hits, s.toi), blk60: per60(s.blk, s.toi), tk60: per60(s.tk, s.toi), gv60: per60(s.gv, s.toi), fow: s.fow, fol: s.fol, taken: c(d.taken!),
  };
}

export function goalieDepth(g: GoalieSums): DepthRow {
  const d = named(GOALIE_DEPTH, g.d);
  const none = g.d === undefined;
  const c = (x: number): number | null => (none ? null : x);
  const ga = d.evGa! + d.pkGa! + d.shGa!, sv = (a: number, b: number) => (a > 0 ? 1 - b / a : null);
  const kinds: DepthRow = {};
  for (const k of KINDS6) kinds[`v${k}`] = sv(d[`ks${k}`]!, d[`kg${k}`]!);
  return {
    dgp: d.gp!, xga: c(d.xga! / 1000), gsax: c(d.xga! / 1000 - ga), gsax60: per60(d.xga! / 1000 - ga, d.toi!), sa60: per60(g.sa, g.toi),
    evsv: sv(d.evSa!, d.evGa!), pksv: sv(d.pkSa!, d.pkGa!), shsv: sv(d.shSa!, d.shGa!), close: sv(d.ks4! + d.ks5!, d.kg4! + d.kg5!),
    qs: c(d.qs!), qsp: over(d.qs!, d.gs!), bad: c(d.bad!), ...kinds,
  };
}

/** Each team's in-depth numbers of a phase, by team id: empty for a save that has not counted a game in depth. */
export function teamDepth(st: LeagueState, playoffs = false): Record<string, DepthRow> {
  const out: Record<string, DepthRow> = {};
  for (const [id, list] of Object.entries((playoffs ? st.stats.playoffs : st.stats.regular).teams ?? {})) {
    const t = named(TEAM_DEPTH, list);
    const osh = over(t.gf5!, t.sf5!), osv = t.sa5! > 0 ? 1 - t.ga5! / t.sa5! : null;
    out[id] = {
      gp: t.gp!, gfg: over(t.gf!, t.gp!), gag: over(t.ga!, t.gp!), sfg: over(t.sf!, t.gp!), sag: over(t.sa!, t.gp!), shp: over(t.gf!, t.sf!), svp: t.sa! > 0 ? 1 - t.ga! / t.sa! : null,
      ppp: over(t.ppg!, t.ppo!), pkp: t.ppoa! > 0 ? 1 - t.ppga! / t.ppoa! : null, fop: share(t.fow!, t.fol!), xg: t.xg! / 1000, xga: t.xga! / 1000,
      cf: t.cf5!, ca: t.ca5!, cfp: share(t.cf5!, t.ca5!), ffp: share(t.ff5!, t.fa5!), sfp: share(t.sf5!, t.sa5!), gf: t.gf5!, ga: t.ga5!, gfp: share(t.gf5!, t.ga5!),
      xf: t.xf5! / 1000, xa: t.xa5! / 1000, xfp: share(t.xf5!, t.xa5!), osh, osv, pdo: osh === null || osv === null ? null : osh + osv,
      hitg: over(t.hits!, t.gp!), blkg: over(t.blk!, t.gp!), tkg: over(t.tk!, t.gp!), gvg: over(t.gv!, t.gp!), pimg: over(t.pim!, t.gp!),
    };
  }
  return out;
}

/** A finished regular season in depth, kept for good: skater [year, gp, toi, g, a, a1, xg, toi5, cf, ca, tcf, tca, gf, ga, xf, xa], goalie [year, gp, toi, xga, ga, gs, qs]. */
export function depthLines(st: LeagueState, year: number): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const [id, s] of Object.entries(st.stats.regular.skaters)) {
    if (s.d === undefined) continue;
    const d = named(SKATER_DEPTH, s.d);
    out[id] = [year, d.gp!, Math.round(s.toi), s.g, s.a, d.a1!, d.xg!, d.toi5!, d.cf!, d.ca!, d.tcf!, d.tca!, d.gf!, d.ga!, d.xf!, d.xa!];
  }
  for (const [id, g] of Object.entries(st.stats.regular.goalies)) {
    if (g.d === undefined) continue;
    const d = named(GOALIE_DEPTH, g.d);
    out[id] = [year, d.gp!, d.toi!, d.xga!, d.evGa! + d.pkGa! + d.shGa!, d.gs!, d.qs!];
  }
  return out;
}

export type PastDepth = { year: number; gp: number; row: DepthRow };
/** Those lines read back, oldest first. */
export function pastDepth(lines: readonly number[][] | undefined, goalie: boolean): PastDepth[] {
  return (lines ?? []).map((l): PastDepth => {
    const n = (i: number) => l[i] ?? 0;
    if (goalie) return { year: n(0), gp: n(1), row: { xga: n(3) / 1000, gsax: n(3) / 1000 - n(4), gsax60: per60(n(3) / 1000 - n(4), n(2)), qs: n(6), qsp: over(n(6), n(5)) } };
    const on = share(n(8), n(9)), rest = share(n(10) - n(8), n(11) - n(9));
    return { year: n(0), gp: n(1), row: {
      a1: n(5), a2: n(4) - n(5), p60: per60(n(3) + n(4), n(2)), xg: n(6) / 1000, gx: n(3) - n(6) / 1000, cfp: on, cfr: on === null || rest === null ? null : on - rest,
      gfp: share(n(12), n(13)), xfp: share(n(14), n(15)),
    } };
  });
}
