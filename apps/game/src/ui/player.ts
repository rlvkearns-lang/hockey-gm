/**
 * Player (#/player/<id>): position, age, overall, style and badges; ratings by group as numbers with a small bar; last
 * season's real line beside this season's simulated one (and the playoffs'); the game log from the kept box scores.
 */
import type { GoalieTotal, SkaterTotal } from '@hockey/league';
import { dateShort, decimal, pct3, signed, toi } from '../format';
import type { GameLogRow, PlayerView } from '../protocol';
import type { App } from './app';
import { chip, clubLink, clubName, h, section } from './dom';
import { boxHref } from './games';
import { sortableTable, type Column } from './table';

const POS: Record<string, string> = { C: 'Centre', LW: 'Left wing', RW: 'Right wing', LD: 'Defence (left)', RD: 'Defence (right)', G: 'Goalie' };
const height = (cm: number) => { const inches = Math.round(cm / 2.54); return `${Math.floor(inches / 12)}′${inches % 12}″ (${cm} cm)`; };

function bar(value: number): HTMLElement {
  const tier = value >= 85 ? 'hi' : value >= 70 ? 'mid' : value >= 55 ? 'lo' : 'low';
  const fill = h('span', { class: `rb-fill ${tier}` });
  fill.style.width = `${Math.max(0, Math.min(100, value))}%`;
  return h('span', { class: 'rb', 'aria-hidden': 'true' }, fill);
}

type Line = { label: string; cells: string[] };

export async function playerPage(app: App, root: HTMLElement, args: string[]): Promise<void> {
  const id = decodeURIComponent(args[0] ?? '');
  const v: PlayerView = await app.client.get({ kind: 'player', id });
  const goalie = v.position === 'G';

  const status = v.status === 'scratched' ? 'Scratched' : v.status === 'reserve' ? 'Not dressed' : v.slot ?? 'Dressed';
  const facts = h('dl', { class: 'facts' },
    ...[
      ['Club', clubLink(v.club, true)],
      ['Position', POS[v.position] ?? v.position],
      ['Age', String(v.age)],
      [goalie ? 'Catches' : 'Shoots', goalie ? (v.catches === 'R' ? 'Right' : 'Left') : v.shoots === 'R' ? 'Right' : 'Left'],
      ['Height', height(v.heightCm)],
      ['Weight', `${Math.round(v.weightKg * 2.2046)} lb (${v.weightKg} kg)`],
      ['Next game', status],
    ].flatMap(([k, val]) => [h('dt', null, k as string), h('dd', null, val as string | HTMLElement)]));
  const head = h('div', { class: 'player-head panel' },
    h('div', { class: 'ph-ovr' }, h('span', { class: 'ovr-num num' }, v.overall), h('span', { class: 'muted small' }, 'overall')),
    h('div', { class: 'ph-main' },
      h('h1', null, v.name, ' ', h('span', { class: 'muted num' }, `#${v.number}`), ' ', h('span', { class: 'pos-tag' }, v.position)),
      v.style !== null ? h('p', { class: 'style' }, h('b', null, v.style.primary), v.style.secondary ? h('span', { class: 'muted' }, ` with a touch of ${v.style.secondary}`) : null) : null,
      v.badges.length > 0 ? h('p', { class: 'badges' }, ...v.badges.map((b) => h('span', { class: 'badge' }, b))) : null,
      facts));

  const ratings = section('Ratings', h('div', { class: 'ratings' }, ...v.ratings.map((g) => h('div', { class: 'rgroup' },
    h('h3', null, g.group, h('span', { class: 'muted num' }, ` ${Math.round(g.items.reduce((s, x) => s + x.value, 0) / Math.max(1, g.items.length))}`)),
    h('ul', { class: 'rlist' }, ...g.items.map((it) => h('li', null, h('span', { class: 'rname' }, it.label), h('span', { class: 'rval num' }, it.value), bar(it.value))))))),
  h('p', { class: 'muted small' }, 'Ratings run 1 to 100; the bar shows the number. Group figures are the plain average.'));

  // Real last season beside this season's simulated lines.
  const real = v.real;
  const lines: Line[] = [];
  const skLine = (label: string, s: SkaterTotal) => ({ label, cells: [String(s.gp), String(s.g), String(s.a), String(s.p), signed(s.plusMinus), String(s.shots), s.shots > 0 ? decimal(100 * s.shootingPct, 1) : '', s.gp > 0 ? toi(s.toiPerGame) : ''] });
  const gkLine = (label: string, s: GoalieTotal) => ({ label, cells: [String(s.gp), `${s.w}-${s.l}-${s.otl}`, String(s.sa), String(s.saves), s.sa > 0 ? pct3(s.savePct) : '', s.toi > 0 ? decimal(s.gaa, 2) : '', String(s.shutouts)] });
  if (goalie) {
    if (real !== null) {
      const sa = real.shotsAgainst ?? 0, sv = real.saves ?? 0;
      lines.push({ label: 'Last season (real)', cells: [String(real.gp), '', String(sa), String(sv), sa > 0 ? pct3(sv / sa) : '', real.toi > 0 ? decimal(((sa - sv) * 3600) / real.toi, 2) : '', ''] });
    }
    if (v.regular !== null) lines.push(gkLine('This season (sim)', v.regular as GoalieTotal));
    if (v.playoffs !== null) lines.push(gkLine('Playoffs (sim)', v.playoffs as GoalieTotal));
  } else {
    if (real !== null) lines.push({ label: 'Last season (real)', cells: [String(real.gp), String(real.goals), String(real.assists), String(real.goals + real.assists), '', String(real.shots), real.shots > 0 ? decimal((100 * real.goals) / real.shots, 1) : '', real.gp > 0 ? toi(real.toi / real.gp) : ''] });
    if (v.regular !== null) lines.push(skLine('This season (sim)', v.regular as SkaterTotal));
    if (v.playoffs !== null) lines.push(skLine('Playoffs (sim)', v.playoffs as SkaterTotal));
  }
  const heads = goalie ? [['GP', 'Games'], ['W-L-OT', 'Record'], ['SA', 'Shots against'], ['SV', 'Saves'], ['SV%', 'Save percentage'], ['GAA', 'Goals against a game'], ['SO', 'Shutouts']]
    : [['GP', 'Games'], ['G', 'Goals'], ['A', 'Assists'], ['P', 'Points'], ['+/−', 'Plus-minus'], ['S', 'Shots'], ['S%', 'Shooting percentage'], ['TOI/GP', 'Ice time a game']];
  const seasonTable = sortableTable<Line>([
    { key: 'label', label: '', value: (r) => r.label, align: 'left', sortable: false },
    ...heads.map(([l, t], i) => ({ key: l!, label: l!, title: t, value: (r: Line) => r.cells[i] ?? '', align: 'right' as const, sortable: false })),
  ], lines, { class: 'compact', empty: 'No games yet, and no real line from last season.' });
  const seasons = section('Season', seasonTable, real === null ? h('p', { class: 'muted small' }, 'He did not play in the NHL last season.') : null);

  const logCols: Column<GameLogRow>[] = [
    { key: 'date', label: 'Date', value: (r) => r.date, align: 'left', ascFirst: true, render: (r) => h('a', { href: boxHref(r.id) }, dateShort(r.date)) },
    { key: 'opp', label: 'Opp', value: (r) => r.opp, align: 'left', render: (r) => h('span', { class: 'opp' }, h('span', { class: 'vs' }, r.home ? 'vs' : '@'), clubLink(r.opp)) },
    { key: 'res', label: 'Result', value: (r) => r.result, align: 'left', render: (r) => h('a', { href: boxHref(r.id), class: `res res-${r.outcome.toLowerCase()}` }, h('b', null, r.outcome), ` ${r.result.slice(2)}`) },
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
      { key: 'hits', label: 'HIT', value: (r: GameLogRow) => r.hits },
      { key: 'blk', label: 'BLK', value: (r: GameLogRow) => r.blocks },
    ]),
    { key: 'toi', label: 'TOI', value: (r) => r.toi, render: (r) => toi(r.toi) },
  ];
  const log = section('Game log',
    h('p', { class: 'muted small' }, v.logCovers === 'all'
      ? 'Every game he played for your club this season, newest first.'
      : `Only the last seven days: full box scores are kept for your club's games and for a week for everyone else. Older games of the ${clubName(v.club)} keep only the score and the goals.`),
    sortableTable(logCols, v.log, { class: 'compact', empty: v.logCovers === 'all' ? 'No games played yet.' : 'No games in the last seven days.' }));

  root.append(
    h('p', { class: 'back' }, h('a', { href: v.mine ? '#/roster' : `#/club/${v.club}` }, '‹ ', chip(v.club), ` ${v.mine ? 'Your roster' : clubName(v.club)}`)),
    head, h('div', { class: 'box-grid' }, ratings, h('div', { class: 'col' }, seasons, log)));
}
