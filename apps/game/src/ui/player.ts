/**
 * Player (#/player/<id>): position, age, overall, style and badges; ratings by group as numbers with a small bar; last
 * season's real line beside this season's simulated one (and the playoffs'); the game log from the kept box scores.
 */
import type { GoalieTotal, SkaterTotal } from '@hockey/league';
import { dateShort, decimal, money, pct3, signed, toi } from '../format';
import type { Contract, ContractYear } from '@hockey/league';
import type { GameLogRow, PlayerView } from '../protocol';
import type { App } from './app';
import { clubLink, clubName, h, kv, potStars, section, stars, trendMark } from './dom';
import { boxHref, resultLetter } from './games';
import { sortableTable, type Column } from './table';

const POS: Record<string, string> = { C: 'Centre', LW: 'Left wing', RW: 'Right wing', LD: 'Defence (left)', RD: 'Defence (right)', G: 'Goalie' };
const height = (cm: number) => { const inches = Math.round(cm / 2.54); return `${Math.floor(inches / 12)}′${inches % 12}″`; };

/** A thin bar on the scale 40 to 99: an outlined track filled in the text colour. */
export const barWidth = (value: number) => `${Math.round(Math.max(0, Math.min(1, (value - 40) / 59)) * 100)}%`;
/** With a potential the bar has two parts: filled to the value, outlined to the potential. */
function bar(value: number, potential: number | null = null): HTMLElement {
  const fill = h('span', { class: 'rb-fill' });
  fill.style.width = barWidth(value);
  if (potential === null) return h('span', { class: 'rb', 'aria-hidden': 'true' }, fill);
  const outline = h('span', { class: 'rb-pot' });
  outline.style.width = barWidth(potential);
  return h('span', { class: 'rb has-pot', 'aria-hidden': 'true' }, outline, fill);
}

/** One attribute's number: alone, or the old one in grey then the new one in green (up) or red (down) with the words for those who do not see colour. */
function rating(it: { value: number; was: number | null }): HTMLElement {
  if (it.was === null) return h('b', { class: 'rval num' }, it.value);
  const up = it.value > it.was;
  const label = `${it.value}, ${up ? 'up' : 'down'} from ${it.was}`;
  return h('span', { class: 'rpair' }, h('span', { class: 'was num', 'aria-hidden': 'true' }, it.was), h('b', { class: `rval num ${up ? 'up' : 'down'}`, title: label, 'aria-label': label }, it.value));
}

/** The POTENTIAL block under the overall: stars, the tier, how sure and the range; grey with the tier alone when locked. */
function potentialBlock(p: PlayerView['potential']): HTMLElement | null {
  if (p === null) return null;
  return h('div', { class: `pot${p.locked ? ' locked' : ''}` },
    h('h2', null, 'Potential'),
    h('div', { class: 'pot-row' },
      potStars(p.stars, p, 'pot-stars'),
      h('span', { class: 'pot-tier' }, p.tier),
      !p.locked && p.sure !== null ? h('span', { class: `pot-sure sure-${p.sure}` }, p.sure.toUpperCase()) : null,
      !p.locked && p.range !== null ? h('span', { class: 'pot-range num' }, `${p.range[0]}\u2013${p.range[1]}`) : null));
}

type Line = { label: string; cells: string[] };

/** His contract under Club / Next game: the headline numbers, then each season. Labels and numbers only. */
function contractBlock(c: Contract | null): HTMLElement {
  if (c === null) return h('div', { class: 'contract' }, h('h2', null, 'Contract'), h('p', { class: 'empty small' }, 'Contract — not on file'));
  const cols: Column<ContractYear>[] = [
    { key: 'season', label: 'Season', value: (y) => y.season, align: 'left', sortable: false },
    { key: 'cap', label: 'Cap hit', value: (y) => y.capHit, render: (y) => money(y.capHit), sortable: false },
    { key: 'salary', label: 'Salary', value: (y) => y.salary, render: (y) => money(y.salary), sortable: false },
    { key: 'clause', label: 'Clause', value: (y) => y.clause ?? '', align: 'left', render: (y) => y.clause ?? '', sortable: false },
  ];
  return h('div', { class: 'contract' },
    h('h2', null, 'Contract'),
    h('div', { class: 'kvs' },
      kv('Cap hit', money(c.capHit)),
      kv('Through', c.through),
      c.clause === null ? null : kv('Clause', c.clause),
      kv('After', c.expiry)),
    sortableTable<ContractYear>(cols, c.years, { class: 'compact contract-years' }));
}

export async function playerPage(app: App, root: HTMLElement, args: string[]): Promise<void> {
  const id = decodeURIComponent(args[0] ?? '');
  const v: PlayerView = await app.client.get({ kind: 'player', id });
  const goalie = v.position === 'G';
  if (v.retired === true) {
    root.append(
      h('p', { class: 'back' }, h('a', { href: '#/home' }, '\u2039 Home')),
      h('div', { class: 'pl-id retired' },
        h('div', { class: 'mono-line' }, `${POS[v.position] ?? v.position}`),
        h('h1', null, v.name),
        h('div', { class: 'mono-line' }, `${v.age}`),
        h('div', { class: 'big-ovr num', title: 'Overall' }, v.overall),
        h('div', { class: 'kvs' }, kv('Status', 'Retired'), kv('Team', clubLink(v.club, true)))));
    return;
  }

  const status = v.status === 'scratched' ? 'Scratched' : v.status === 'reserve' ? 'Not dressed' : v.slot ?? 'Dressed';
  const hand = goalie ? (v.catches === 'R' ? 'Catches R' : 'Catches L') : v.shoots === 'R' ? 'Shoots R' : 'Shoots L';
  const head = h('div', { class: 'pl-id' },
    h('div', { class: 'mono-line' }, `#${v.number} · ${POS[v.position] ?? v.position} · ${hand}`),
    h('h1', null, v.name),
    h('div', { class: 'mono-line' }, `${v.age} · ${height(v.heightCm)} · ${Math.round(v.weightKg * 2.2046)} lb`),
    h('div', { class: 'big-ovr num', title: 'Overall' }, v.overall, trendMark(v.trend)),
    potentialBlock(v.potential),
    v.style !== null ? h('p', { class: 'style' }, h('b', null, v.style.primary), v.style.secondary ? h('span', { class: 'muted' }, ` · ${v.style.secondary}`) : null) : null,
    v.badges.length > 0 ? h('p', { class: 'badges' }, ...v.badges.map((b) => h('span', { class: 'badge' }, b))) : null,
    h('div', { class: 'kvs' }, kv('Team', clubLink(v.club, true)), kv('Next game', status)),
    contractBlock(v.contract));

  const ratings = h('section', { class: 'panel' }, h('div', { class: 'ratings' }, ...v.ratings.map((g) => h('div', { class: 'rgroup' },
    h('h2', null, h('span', { class: 'rname' }, g.group), h('span', { class: 'rhead' }, stars(g.stars), h('span', { class: 'num' }, g.average))),
    h('div', { class: 'rlist' }, ...g.items.map((it) => h('div', { class: 'attr' }, h('span', { class: 'rname' }, it.label), rating(it), bar(it.value, it.potential))))))));

  // Real last season beside this season's simulated lines.
  const lines: Line[] = [];
  const skLine = (label: string, s: SkaterTotal) => ({ label, cells: [String(s.gp), String(s.g), String(s.a), String(s.p), signed(s.plusMinus), String(s.pim), String(s.fights ?? 0), String(s.shots), s.shots > 0 ? decimal(100 * s.shootingPct, 1) : '', s.gp > 0 ? toi(s.toiPerGame) : ''] });
  const gkLine = (label: string, s: GoalieTotal) => ({ label, cells: [String(s.gp), `${s.w}-${s.l}-${s.otl}`, String(s.sa), String(s.saves), s.sa > 0 ? pct3(s.savePct) : '', s.toi > 0 ? decimal(s.gaa, 2) : '', String(s.shutouts)] });
  if (goalie) {
    for (const { label, line: real } of v.realRows) {
      const sa = real.shotsAgainst ?? 0, sv = real.saves ?? 0;
      lines.push({ label, cells: [String(real.gp), '', String(sa), String(sv), sa > 0 ? pct3(sv / sa) : '', real.toi > 0 ? decimal(((sa - sv) * 3600) / real.toi, 2) : '', ''] });
    }
    if (v.regular !== null) lines.push(gkLine('This season (sim)', v.regular as GoalieTotal));
    if (v.playoffs !== null) lines.push(gkLine('Playoffs (sim)', v.playoffs as GoalieTotal));
  } else {
    for (const { label, line: real } of v.realRows) lines.push({ label, cells: [String(real.gp), String(real.goals), String(real.assists), String(real.goals + real.assists), '', '', '', String(real.shots), real.shots > 0 ? decimal((100 * real.goals) / real.shots, 1) : '', real.gp > 0 ? toi(real.toi / real.gp) : ''] });
    if (v.regular !== null) lines.push(skLine('This season (sim)', v.regular as SkaterTotal));
    if (v.playoffs !== null) lines.push(skLine('Playoffs (sim)', v.playoffs as SkaterTotal));
  }
  const heads = goalie ? [['GP', 'Games'], ['W-L-OT', 'Record'], ['SA', 'Shots against'], ['SV', 'Saves'], ['SV%', 'Save percentage'], ['GAA', 'Goals against a game'], ['SO', 'Shutouts']]
    : [['GP', 'Games'], ['G', 'Goals'], ['A', 'Assists'], ['P', 'Points'], ['+/−', 'Plus-minus'], ['PIM', 'Penalty minutes'], ['FGT', 'Fights'], ['S', 'Shots'], ['S%', 'Shooting percentage'], ['TOI/GP', 'Ice time a game']];
  const seasonTable = sortableTable<Line>([
    { key: 'label', label: '', value: (r) => r.label, align: 'left', sortable: false },
    ...heads.map(([l, t], i) => ({ key: l!, label: l!, title: t, value: (r: Line) => r.cells[i] ?? '', align: 'right' as const, sortable: false })),
  ], lines, { class: 'compact', empty: 'No games yet' });
  const seasons = section('Season', seasonTable, v.realRows.length === 0 ? h('p', { class: 'empty' }, 'No NHL games last season') : null);

  const logCols: Column<GameLogRow>[] = [
    { key: 'date', label: 'Date', value: (r) => r.date, align: 'left', ascFirst: true, render: (r) => h('a', { href: boxHref(r.id) }, dateShort(r.date)) },
    { key: 'opp', label: 'Opp', value: (r) => r.opp, align: 'left', render: (r) => h('span', { class: 'opp' }, h('span', { class: 'vs' }, r.home ? 'vs' : '@'), clubLink(r.opp)) },
    { key: 'res', label: 'Result', value: (r) => r.result, align: 'left', render: (r) => h('a', { href: boxHref(r.id), class: 'res' }, resultLetter({ letter: r.outcome, cls: r.outcome === 'W' ? 'rl-w' : r.outcome === 'L' ? 'rl-l' : 'rl-otl' }), ` ${r.result.slice(2)}`) },
    ...(goalie ? [
      { key: 'dec', label: 'Dec', value: (r: GameLogRow) => r.decision ?? '', align: 'left' as const },
      { key: 'sa', label: 'SA', value: (r: GameLogRow) => r.sa },
      { key: 'ga', label: 'GA', value: (r: GameLogRow) => r.ga },
      { key: 'sv', label: 'SV', value: (r: GameLogRow) => r.sv },
      { key: 'svp', label: 'SV%', value: (r: GameLogRow) => (r.sa > 0 ? r.sv / r.sa : 0), render: (r: GameLogRow) => (r.sa > 0 ? pct3(r.sv / r.sa) : '') },
    ] : [
      { key: 'g', label: 'G', value: (r: GameLogRow) => r.g },
      { key: 'a', label: 'A', value: (r: GameLogRow) => r.a },
      { key: 'p', label: 'P', value: (r: GameLogRow) => r.g + r.a },
      { key: 'pm', label: '+/−', value: (r: GameLogRow) => r.plusMinus, render: (r: GameLogRow) => signed(r.plusMinus) },
      { key: 's', label: 'S', value: (r: GameLogRow) => r.shots },
      { key: 'pim', label: 'PIM', value: (r: GameLogRow) => r.pim },
      { key: 'fgt', label: 'FGT', title: 'Fights', value: (r: GameLogRow) => r.fights },
      { key: 'hits', label: 'HIT', value: (r: GameLogRow) => r.hits },
      { key: 'blk', label: 'BLK', value: (r: GameLogRow) => r.blocks },
    ]),
    { key: 'toi', label: 'TOI', value: (r) => r.toi, render: (r) => toi(r.toi) },
  ];
  const log = section('Game log',
    v.logCovers === 'all' ? null : h('p', { class: 'empty' }, 'Last seven days'),
    sortableTable(logCols, v.log, { class: 'compact', empty: v.logCovers === 'all' ? 'No games played yet.' : 'No games in the last seven days.' }));

  root.append(
    h('p', { class: 'back' }, h('a', { href: v.mine ? '#/roster' : `#/club/${v.club}` }, '‹ ', v.mine ? 'Your team' : clubName(v.club))),
    h('div', { class: 'pl-grid' }, head, h('div', { class: 'pl-main' }, ratings, seasons, log)));
}
