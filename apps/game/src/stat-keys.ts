/**
 * The game's stat columns, once: every table, strip and card that shows a player's numbers takes its columns, their order,
 * their short names and their format from here (the owner's order for the Stats page, notes-screens). No page code here, so
 * the worker can use it to sort. The in-depth ones (`deep`) are worked out in the league's depth-stats.ts.
 */
import { decimal, pct3, signed, toi } from './format';

/** n: a count. pct: 0 to 1 shown as 51.3. sv: .913. d1, d2: decimals. s1, s2: signed decimals. toi: seconds as 18:42. pm: +12. of: "3/41" (goals on shots). */
export type StatFormat = 'n' | 'pct' | 'sv' | 'd1' | 'd2' | 's1' | 's2' | 'spct' | 'pm' | 'toi';
export type Stat = {
  key: string; label: string; title: string; as: StatFormat;
  /** A rate: only men with enough games are ranked by it. */
  rate?: true;
  /** Fewer is better (a rank counts from the lowest). */
  low?: true;
};
const s = (key: string, label: string, title: string, as: StatFormat = 'n', more: Pick<Stat, 'rate' | 'low'> = {}): Stat => ({ key, label, title, as, ...more });
const RATE = { rate: true } as const, LOW = { low: true } as const, RATE_LOW = { rate: true, low: true } as const;

export function shown(st: Pick<Stat, 'as'>, v: number | null | undefined): string {
  if (v === null || v === undefined || Number.isNaN(v)) return '—';
  switch (st.as) {
    case 'n': return String(Math.round(v));
    case 'pct': return decimal(100 * v, 1);
    case 'sv': return pct3(v);
    case 'd1': return decimal(v, 1);
    case 'd2': return decimal(v, 2);
    case 's1': return (v > 0 && decimal(v, 1) !== '0.0' ? '+' : '') + decimal(v, 1).replace('-', '−').replace(/^−0\.0$/, '0.0');
    case 's2': return (v > 0 && decimal(v, 2) !== '0.00' ? '+' : '') + decimal(v, 2).replace('-', '−').replace(/^−0\.00$/, '0.00');
    case 'spct': return shown({ as: 's1' }, 100 * v);
    case 'pm': return signed(v);
    case 'toi': return toi(v);
  }
}

/** A skater's line, in the one order every page shows it. */
export const SKATER: readonly Stat[] = [
  s('gp', 'GP', 'Games played'), s('g', 'G', 'Goals'), s('a', 'A', 'Assists'), s('p', 'P', 'Points'), s('plusMinus', '+/−', 'Plus-minus', 'pm'),
  s('pPerGp', 'P/GP', 'Points a game', 'd2', RATE), s('shots', 'S', 'Shots on goal'), s('shootingPct', 'S%', 'Shooting percentage', 'pct', RATE), s('hits', 'HIT', 'Hits'), s('blocks', 'BLK', 'Blocked shots'),
  s('toi', 'TOI', 'Ice time', 'toi'), s('toiPerGame', 'TOI/GP', 'Ice time a game', 'toi', RATE), s('ppToi', 'PP', 'Power-play ice time', 'toi'), s('toiPpPerGame', 'PP/GP', 'Power-play ice time a game', 'toi', RATE),
  s('shToi', 'SH', 'Short-handed ice time', 'toi'), s('toiShPerGame', 'SH/GP', 'Short-handed ice time a game', 'toi', RATE),
  s('ppg', 'PPG', 'Power-play goals'), s('ppp', 'PPP', 'Power-play points'), s('shg', 'SHG', 'Short-handed goals'), s('shp', 'SHP', 'Short-handed points'), s('gwg', 'GWG', 'Game-winning goals'),
  s('fo', 'FO', 'Faceoffs won-lost'), s('faceoffPct', 'FO%', 'Faceoff percentage', 'pct', RATE), s('takeaways', 'TK', 'Takeaways'), s('giveaways', 'GV', 'Giveaways', 'n', LOW), s('pim', 'PIM', 'Penalty minutes', 'n', LOW), s('fights', 'FGT', 'Fights'),
];
/** A goalie's. */
export const GOALIE: readonly Stat[] = [
  s('gp', 'GP', 'Games played'), s('gs', 'GS', 'Games started'), s('w', 'W', 'Wins'), s('l', 'L', 'Losses', 'n', LOW), s('otl', 'OT', 'Overtime and shootout losses', 'n', LOW),
  s('sa', 'SA', 'Shots against'), s('saves', 'SV', 'Saves'), s('ga', 'GA', 'Goals against', 'n', LOW), s('savePct', 'SV%', 'Save percentage', 'sv', RATE), s('gaa', 'GAA', 'Goals against average', 'd2', RATE_LOW),
  s('shutouts', 'SO', 'Shutouts'), s('toi', 'TOI', 'Ice time', 'toi'), s('pim', 'PIM', 'Penalty minutes'),
];
const pick = (list: readonly Stat[]) => { const m = new Map(list.map((x) => [x.key, x] as const)); return (key: string): Stat => { const x = m.get(key); if (x === undefined) throw new Error('no stat ' + key); return x; }; };
export const skaterStat = pick(SKATER), goalieStat = pick(GOALIE);
/** The stats of `keys`, always in the game's order whatever order they are asked for in. */
export const skaterStats = (...keys: string[]): Stat[] => { keys.forEach(skaterStat); return SKATER.filter((x) => keys.includes(x.key)); };
export const goalieStats = (...keys: string[]): Stat[] => { keys.forEach(goalieStat); return GOALIE.filter((x) => keys.includes(x.key)); };

export const SHOT_KINDS = ['Wrist', 'Backhand', 'Slap', 'One-timer', 'Tip', 'Rebound'] as const;
const KIND_LABELS = ['WR', 'BH', 'SL', '1T', 'TIP', 'RB'] as const;

/** One page of in-depth columns. `plain` ones are on the plain line, the rest in the row's `deep`. */
export type StatSet = { id: string; label: string; /** The number it opens sorted by. */ lead?: string; stats: readonly Stat[] };
const gp = skaterStat('gp');
export const SKATER_SETS: readonly StatSet[] = [
  { id: 'scoring', label: 'Scoring', lead: 'p', stats: [gp, skaterStat('g'), s('a1', 'A1', 'First assists'), s('a2', 'A2', 'Second assists'), skaterStat('p'),
    s('g60', 'G/60', 'Goals per 60 minutes', 'd2', RATE), s('p60', 'P/60', 'Points per 60 minutes', 'd2', RATE), s('g5', '5v5 G', '5-on-5 goals'), s('p5', '5v5 P', '5-on-5 points'),
    s('p560', '5v5 P/60', '5-on-5 points per 60', 'd2', RATE), s('xg', 'xG', 'Expected goals: what his shots on goal were worth', 'd1'), s('gx', 'G−xG', 'Goals over expected', 's1'),
    s('ipp', 'IPP', 'Point on goals: the share of the 5-on-5 goals with him on the ice that he had a point on', 'pct', RATE)] },
  { id: 'possession', label: 'Five on five', lead: 'cfp', stats: [gp, s('toi5', 'TOI/GP', '5-on-5 ice time a game', 'toi', RATE), s('cf', 'CF', 'Corsi for: shot attempts by his team with him on'), s('ca', 'CA', 'Corsi against', 'n', LOW),
    s('cfp', 'CF%', 'Corsi share: his team’s share of the shot attempts', 'pct', RATE), s('cfr', 'CF% REL', 'Corsi against team: his Corsi share less his team’s without him', 'spct', RATE), s('ffp', 'FF%', 'Fenwick share: attempts that were not blocked', 'pct', RATE),
    s('sfp', 'SF%', 'Shot share', 'pct', RATE), s('xf', 'xGF', 'Expected goals for: with him on the ice', 'd1'), s('xa', 'xGA', 'Expected goals against: with him on the ice', 'd1', LOW), s('xfp', 'xGF%', 'Expected goals share', 'pct', RATE),
    s('gf', 'GF', 'Goals for: with him on the ice at 5 on 5'), s('ga', 'GA', 'Goals against: with him on the ice at 5 on 5', 'n', LOW), s('gfp', 'GF%', 'Goal share', 'pct', RATE),
    s('osh', 'oiSH%', 'On-ice shooting %: his team’s shooting percentage with him on', 'pct', RATE), s('osv', 'oiSV%', 'On-ice save %: his team’s save percentage with him on', 'pct', RATE), s('pdo', 'PDO', 'PDO: on-ice shooting and save percentage added up, about 100 over time', 'pct', RATE)] },
  { id: 'special', label: 'Special teams', lead: 'ppp', stats: [gp, s('ppt', 'PP/GP', 'Power-play ice time a game', 'toi', RATE), skaterStat('ppg'), s('ppa', 'PPA', 'Power-play assists'), skaterStat('ppp'), s('ppp60', 'PPP/60', 'Power-play points per 60', 'd2', RATE),
    s('ppGf', 'PPGF', 'Power-play goals on ice: with him out there'), s('sht', 'SH/GP', 'Short-handed ice time a game', 'toi', RATE), skaterStat('shg'), skaterStat('shp'), s('pkGa', 'PKGA', 'Goals against on the kill: with him out there', 'n', LOW),
    s('pkGa60', 'PKGA/60', 'Kill goals against per 60', 'd2', RATE_LOW)] },
  { id: 'shooting', label: 'Shooting', lead: 'xg', stats: [gp, s('att', 'ATT', 'Shot attempts'), skaterStat('shots'), s('miss', 'MISS', 'Missed the net', 'n', LOW), s('stop', 'BLKD', 'Attempts blocked', 'n', LOW), s('thru', 'THRU%', 'Shots that got through: the share of his attempts that reached the goalie', 'pct', RATE),
    skaterStat('shootingPct'), s('s60', 'S/60', 'Shots per 60 minutes', 'd1', RATE), s('xg', 'xG', 'Expected goals', 'd1'), ...KIND_LABELS.map((l, k) => s(`kg${k}`, l, `${SHOT_KINDS[k]}: goals on shots`))] },
  { id: 'puck', label: 'Physical', lead: 'hits', stats: [gp, skaterStat('hits'), s('hits60', 'HIT/60', 'Hits per 60', 'd1', RATE), skaterStat('blocks'), s('blk60', 'BLK/60', 'Blocked shots per 60', 'd1', RATE), skaterStat('takeaways'), s('tk60', 'TK/60', 'Takeaways per 60', 'd1', RATE),
    skaterStat('giveaways'), s('gv60', 'GV/60', 'Giveaways per 60', 'd1', RATE_LOW), s('fow', 'FOW', 'Faceoff wins'), s('fol', 'FOL', 'Faceoff losses', 'n', LOW), skaterStat('faceoffPct'), s('taken', 'PEN', 'Penalties taken: not counting fights', 'n', LOW), skaterStat('pim'), skaterStat('fights')] },
];
const ggp = goalieStat('gp');
export const GOALIE_SETS: readonly StatSet[] = [
  { id: 'saves', label: 'Saves', lead: 'gsax', stats: [ggp, goalieStat('gs'), goalieStat('ga'), s('xga', 'xGA', 'Expected goals against: what the shots he faced were worth', 'd1', LOW), s('gsax', 'GSAx', 'Goals saved above expected', 's1'), s('gsax60', 'GSAx/60', 'Saved above expected per 60', 's2', RATE),
    s('sa60', 'SA/60', 'Shots against per 60', 'd1', RATE), goalieStat('savePct'), s('evsv', 'EV SV%', 'Even-strength save %', 'sv', RATE), s('pksv', 'PK SV%', 'Short-handed save %', 'sv', RATE),
    s('qs', 'QS', 'Quality starts: .900 or better, or .885 on 20 shots or fewer'), s('qsp', 'QS%', 'Quality start rate', 'pct', RATE), s('bad', 'RBS', 'Really bad starts: under .850', 'n', LOW)] },
  { id: 'kinds', label: 'By shot', lead: 'savePct', stats: [ggp, goalieStat('savePct'), ...SHOT_KINDS.map((k, i) => s(`v${i}`, k, `${k}: save percentage on them`, 'sv', RATE))] },
];
export const TEAM_SETS: readonly StatSet[] = [
  { id: 'all', label: 'All situations', stats: [s('gp', 'GP', 'Games played'), s('gfg', 'GF/GP', 'Goals for a game', 'd2'), s('gag', 'GA/GP', 'Goals against a game', 'd2', LOW), s('sfg', 'S/GP', 'Shots a game', 'd1'), s('sag', 'SA/GP', 'Shots against a game', 'd1', LOW),
    s('shp', 'S%', 'Shooting percentage', 'pct'), s('svp', 'SV%', 'Save percentage', 'sv'), s('ppp', 'PP%', 'Power play', 'pct'), s('pkp', 'PK%', 'Penalty kill', 'pct'), s('fop', 'FO%', 'Faceoffs won', 'pct'),
    s('hitg', 'HIT/GP', 'Hits a game', 'd1'), s('blkg', 'BLK/GP', 'Blocked shots a game', 'd1'), s('tkg', 'TK/GP', 'Takeaways a game', 'd1'), s('gvg', 'GV/GP', 'Giveaways a game', 'd1', LOW), s('pimg', 'PIM/GP', 'Penalty minutes a game', 'd1', LOW)] },
  { id: 'five', label: 'Five on five', stats: [s('gp', 'GP', 'Games played'), s('cf', 'CF', 'Corsi for: shot attempts'), s('ca', 'CA', 'Corsi against', 'n', LOW), s('cfp', 'CF%', 'Corsi share', 'pct'), s('ffp', 'FF%', 'Fenwick share: attempts that were not blocked', 'pct'),
    s('sfp', 'SF%', 'Shot share', 'pct'), s('xf', 'xGF', 'Expected goals for', 'd1'), s('xa', 'xGA', 'Expected goals against', 'd1', LOW), s('xfp', 'xGF%', 'Expected goals share', 'pct'), s('gf', 'GF', 'Goals for'), s('ga', 'GA', 'Goals against', 'n', LOW),
    s('gfp', 'GF%', 'Goal share', 'pct'), s('osh', 'S%', 'Shooting percentage', 'pct'), s('osv', 'SV%', 'Save percentage', 'sv'), s('pdo', 'PDO', 'Shooting and save percentage added up: about 100 over time', 'pct')] },
];
export const setOf = (who: 'skaters' | 'goalies', id: string | undefined): StatSet | undefined => (who === 'goalies' ? GOALIE_SETS : SKATER_SETS).find((x) => x.id === id);

/** One game's in-depth lines (the box score). */
export const BOX_SKATER: readonly Stat[] = [s('a1', 'A1', 'First assists'), s('att', 'ATT', 'Shot attempts'), s('xg', 'xG', 'Expected goals', 'd2'), s('toi5', '5v5 TOI', 'Ice time at five on five', 'toi'),
  s('cf', 'CF', 'Corsi for: shot attempts by his team with him on'), s('ca', 'CA', 'Corsi against'), s('cfp', 'CF%', 'Corsi share', 'pct'), s('ff', 'FF', 'Attempts that were not blocked, for'), s('fa', 'FA', 'Attempts that were not blocked, against'),
  s('xf', 'xGF', 'Expected goals for: with him on the ice', 'd2'), s('xa', 'xGA', 'Expected goals against: with him on the ice', 'd2'), s('xfp', 'xGF%', 'Expected goals share', 'pct'), s('gf', 'GF', 'Five-on-five goals for with him on'), s('ga', 'GA', 'Five-on-five goals against with him on'), s('taken', 'PEN', 'Penalties taken')];
export const BOX_GOALIE: readonly Stat[] = [s('xga', 'xGA', 'Expected goals against', 'd2'), s('gsax', 'GSAx', 'Goals saved above expected', 's2'), s('evSa', 'EV SA', 'Shots against at even strength'), s('evsv', 'EV SV%', 'Save percentage at even strength', 'sv'), s('pkSa', 'PK SA', 'Shots against killing a penalty'), s('pksv', 'PK SV%', 'Save percentage killing a penalty', 'sv')];
