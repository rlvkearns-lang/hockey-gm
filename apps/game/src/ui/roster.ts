/**
 * Roster (#/roster: the user's team) and a team page (#/club/<id>: any club, read-only):
 * the record, then skaters (goals, assists, points, the contract, the other stats) and goalies, each with position, age, overall, where he plays and the season line.
 */
import { injuryHistory, medicalRow } from './medical-list';
import { positionLabel } from '../positions';
import { dateShort, decimal, money, ord, pct3, record, signed, toi } from '../format';
import type { LineGroupKey, LinesView, RosterRow, RosterStats, RosterView } from '../protocol';
import { typeAbbr } from '../type-abbr';
import { capMeter } from './cap-meter';
import type { App } from './app';
import { clubHref, clubName, h, kv, playerLink, potStars, teamTabs, trendMark } from './dom';
import { logoMark } from './logos';
import { boxHref, opponent, resultCell } from './games';
import { sortableTable, type Column } from './table';


/** Which season the stat columns show; remembered for the visit (localStorage `hockey-gm.rosterPhase`). */
type Phase = 'regular' | 'playoffs';
const PHASE_KEY = 'hockey-gm.rosterPhase';
function readPhase(): Phase {
  try { return localStorage.getItem(PHASE_KEY) === 'playoffs' ? 'playoffs' : 'regular'; } catch { return 'regular'; }
}
function writePhase(p: Phase): void {
  try { localStorage.setItem(PHASE_KEY, p); } catch { /* storage blocked: the choice lasts for this visit */ }
}

const count = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;

/** "Short bench: 16 skaters dressed" when fewer than 18 skaters or 2 goalies dress; null for a full bench. */
export function shortBench(d: { skaters: number; goalies: number }): string | null {
  const parts = [d.skaters < 18 ? `${count(d.skaters, 'skater')} dressed` : null, d.goalies < 2 ? `${d.goalies === 0 ? 'no goalie' : count(d.goalies, 'goalie')} dressed` : null].filter((x) => x !== null);
  return parts.length === 0 ? null : `Short bench: ${parts.join(', ')}`;
}

function statusCell(r: RosterRow): HTMLElement {
  if (r.medical) return h('span', { class: 'st st-out' }, 'Out · ', r.medical);
  if (r.recall) return h('span', { class: 'st' }, r.slot ?? 'Not dressed', ' · Recall');
  if (r.status === 'scratched') return h('span', { class: 'st st-out' }, 'Scratched');
  if (r.status === 'reserve') return h('span', { class: 'st st-res', title: 'Not in the line-up for the next game' }, 'Not dressed');
  return h('span', { class: 'st' }, r.slot ?? 'Dressed');
}

export async function rosterPage(app: App, root: HTMLElement, args: string[], route = 'roster'): Promise<void> {
  const clubId = route === 'club' ? decodeURIComponent(args[0] ?? '') : undefined;
  const v: RosterView = await app.client.get(clubId === undefined ? { kind: 'roster' } : { kind: 'roster', club: clubId });
  const editable = v.mine && route === 'roster';
  const lines: LinesView | null = route === 'club' ? await app.client.get({ kind: 'lines', club: v.club }) : null;
  const rec = v.record;

  // The left part stays put while the rest scrolls sideways inside the table's box (widths in px; at phone width only the name stays).
  const name: Column<RosterRow> = { key: 'name', label: 'Player', value: (r) => r.name, align: 'left', render: (r) => playerLink(r.id, r.name), stick: 168, class: 'stick-name' };
  const num: Column<RosterRow> = { key: 'num', label: '#', value: (r) => r.number, stick: 44 };
  const pos: Column<RosterRow> = { key: 'pos', label: 'Pos', value: positionLabel, align: 'left', stick: 76 };
  const ovr: Column<RosterRow> = { key: 'ovr', label: 'OVR', title: 'Overall rating', value: (r) => r.overall, render: (r) => [trendMark(r.trend), r.overall], class: 'strong', stick: 64 };
  // Potential in stars after OVR, grey once it has stopped moving; only when the save grows its men. At 900px and below only the name sticks.
  const growth = v.rows.some((r) => r.potential !== null);
  const pot: Column<RosterRow>[] = growth ? [{ key: 'pot', label: 'POT', title: 'Potential', value: (r) => r.potential?.stars ?? 0, render: (r) => (r.potential === null ? '' : potStars(r.potential.stars, r.potential)), stick: 84 }] : [];
  const age: Column<RosterRow> = { key: 'age', label: 'Age', value: (r) => r.age };
  const next: Column<RosterRow> = { key: 'status', label: 'Next game', value: (r) => (r.medical ? 'zzz' : r.status === 'scratched' ? 'zz' : r.status === 'reserve' ? 'z' : r.slot ?? ''), align: 'left', render: (r) => statusCell(r) };
  // Cap hit and the years left on the contract ("1 YR"); a man with none on file sorts last either way.
  const cap: Column<RosterRow> = { key: 'cap', label: 'CAP', title: 'Cap hit', value: (r) => r.cap ?? 0, last: (r) => r.cap === null, render: (r) => (r.cap === null ? '—' : money(r.cap)) };
  const until: Column<RosterRow> = { key: 'until', label: 'UNTIL', title: 'Years left on the contract', value: (r) => r.yearsLeft ?? 0, last: (r) => r.yearsLeft === null, render: (r) => (r.yearsLeft === null ? '—' : `${r.yearsLeft} YR`), ascFirst: true };
  const isD = (r: RosterRow) => r.position === 'LD' || r.position === 'RD';
  const skaters = [...v.rows.filter((r) => r.position !== 'G' && !isD(r)), ...v.rows.filter(isD)], goalies = v.rows.filter((r) => r.position === 'G');
  const rowClass = (r: RosterRow) => (r.medical || r.status === 'scratched' ? 'out' : r.status === 'reserve' ? 'reserve' : '');
  const hasPlayoffs = v.hasPlayoffs;
  let phase: Phase = hasPlayoffs ? readPhase() : 'regular';
  let sort: { key: string; desc: boolean } | undefined;
  /** The season line a stat column reads: the regular season's (on the row), or the playoffs' (null for a man with none). */
  const line = (r: RosterRow): RosterStats | null => (phase === 'playoffs' ? r.playoffs : r);
  const stat = (key: string, label: string, title: string, value: (s: RosterStats) => number, render?: (s: RosterStats) => string, more: Partial<Column<RosterRow>> = {}): Column<RosterRow> => ({
    key, label, title, value: (r) => { const s = line(r); return s === null ? 0 : value(s); },
    render: (r) => { const s = line(r); return s === null ? '' : render ? render(s) : String(value(s)); },
    ...(phase === 'playoffs' ? { last: (r: RosterRow) => r.playoffs === null } : {}), ...more,
  });
  const skaterCols = (): Column<RosterRow>[] => [
    num, name, pos, ovr, ...pot, age,
    { ...next, class: 'sep' },
    stat('g', 'G', 'Goals', (s) => s.g),
    stat('a', 'A', 'Assists', (s) => s.a),
    stat('p', 'P', 'Points', (s) => s.p, undefined, { class: 'strong' }),
    cap, until,
    stat('gp', 'GP', 'Games played', (s) => s.gp, undefined, { class: 'sep' }),
    stat('pm', '+/−', 'Plus-minus', (s) => s.plusMinus, (s) => signed(s.plusMinus)),
    stat('s', 'S', 'Shots on goal', (s) => s.shots),
    stat('sp', 'S%', 'Shooting percentage', (s) => s.shootingPct, (s) => (s.shots === 0 ? '' : decimal(100 * s.shootingPct, 1))),
    stat('hit', 'HIT', 'Hits', (s) => s.hits),
    stat('blk', 'BLK', 'Blocked shots', (s) => s.blocks),
    stat('toi', 'TOI/GP', 'Ice time a game', (s) => s.toiPerGame, (s) => (s.gp > 0 ? toi(s.toiPerGame) : '')),
    stat('toipp', 'PP/GP', 'Power-play ice time a game', (s) => s.toiPpPerGame, (s) => (s.gp > 0 ? toi(s.toiPpPerGame) : '')),
    stat('toish', 'SH/GP', 'Short-handed ice time a game', (s) => s.toiShPerGame, (s) => (s.gp > 0 ? toi(s.toiShPerGame) : '')),
    stat('ppg', 'PPG', 'Power-play goals', (s) => s.ppg),
    stat('ppp', 'PPP', 'Power-play points', (s) => s.ppp),
    stat('shg', 'SHG', 'Short-handed goals', (s) => s.shg),
    stat('gwg', 'GWG', 'Game-winning goals', (s) => s.gwg),
    stat('fo', 'FO%', 'Faceoffs won', (s) => s.faceoffPct, (s) => (s.faceoffs === 0 ? '' : decimal(100 * s.faceoffPct, 1))),
    stat('tk', 'TK', 'Takeaways', (s) => s.takeaways),
    stat('gv', 'GV', 'Giveaways', (s) => s.giveaways),
    stat('pim', 'PIM', 'Penalty minutes', (s) => s.pim),
    stat('fgt', 'FGT', 'Fights', (s) => s.fights),
    { key: 'style', label: 'Style', value: (r) => r.style ?? '', align: 'left', class: 'wrap', render: (r) => (r.style === null ? '' : h('span', { title: r.secondary ? `${r.style} · Secondary: ${r.secondary}` : r.style }, typeAbbr(r.style) ?? r.style)) },
    { key: 'badges', label: 'Badges', value: (r) => r.badges.length, align: 'left', class: 'wrap', render: (r) => h('span', { class: 'badges' }, ...r.badges.map((b) => h('span', { class: 'badge' }, b))) },
  ];
  const goalieCols = (): Column<RosterRow>[] => [
    num, name, { ...pos, key: 'gpos', label: 'Pos', value: () => 'G' }, ovr, ...pot, age,
    { ...next, class: 'sep' },
    stat('gp', 'GP', 'Games played', (s) => s.gp, undefined, { class: 'sep' }),
    stat('gs', 'GS', 'Games started', (s) => s.gs),
    stat('w', 'W', 'Wins', (s) => s.w),
    stat('l', 'L', 'Losses', (s) => s.l),
    stat('otl', 'OT', 'Overtime and shootout losses', (s) => s.otl),
    cap, until,
    stat('sa', 'SA', 'Shots against', (s) => s.shotsAgainst),
    stat('sv', 'SV', 'Saves', (s) => s.saves),
    stat('svp', 'SV%', 'Save percentage', (s) => s.savePct, (s) => (s.shotsAgainst > 0 ? pct3(s.savePct) : '')),
    stat('gaa', 'GAA', 'Goals against a game', (s) => s.gaa, (s) => (s.gp > 0 ? decimal(s.gaa, 2) : ''), { ascFirst: true }),
    stat('so', 'SO', 'Shutouts', (s) => s.shutouts),
  ];
  const lineBoard = lines ? h('section', { class: 'club-lines', 'aria-label': 'Lines' }) : null;
  const tableBox = h('div', { class: 'roster-tables' });
  // Tab can stop on a sliver of a column or behind the pinned names.
  // Reveal the whole target without repositioning the table on pointer taps.
  tableBox.addEventListener('focusin', ({ target }) => {
    if (target instanceof HTMLElement && target.matches('button.sort:focus-visible, .plink:focus-visible')) {
      target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    }
  });
  const keep = { onSorted: (key: string, desc: boolean) => { sort = { key, desc }; } };
  const drawTables = () => {
    const opts = { class: 'compact roster', rowClass, scroll: true, ...keep };
    const sk = sortableTable<RosterRow>(skaterCols(), skaters, { ...opts, ...(sort ? { sort } : {}), group: (r) => (isD(r) ? 'DEFENCE' : 'FORWARDS'), groupLabel: (k, n) => `${k} · ${n}` });
    const gk = sortableTable<RosterRow>(goalieCols(), goalies, { ...opts, ...(sort ? { sort } : {}), group: () => 'GOALIES', groupLabel: (k, n) => `${k} · ${n}` });
    tableBox.replaceChildren(sk, gk);
    if (lines && lineBoard) lineBoard.replaceChildren(...clubLines(lines, phase, args[1]));
  };
  drawTables();
  const phaseBtns = (['regular', 'playoffs'] as const).map((p) => h('button', {
    type: 'button', 'aria-pressed': String(p === phase),
    onclick: () => { if (phase === p) return; phase = p; writePhase(p); for (const b of phaseBtns) b.setAttribute('aria-pressed', String(b === phaseBtns[p === 'regular' ? 0 : 1])); drawTables(); },
  }, p === 'regular' ? 'Regular season' : 'Playoffs'));
  const phaseSwitch = hasPlayoffs ? h('div', { class: 'seg phase-switch', role: 'group', 'aria-label': 'Season or playoffs' }, ...phaseBtns) : null;

  const head = h('div', { class: 'page-head' },
    h('h1', null, ...(editable ? ['Roster'] : [logoMark(v.club, 'm'), clubName(v.club)])),
    editable ? teamTabs('roster') : v.mine ? h('a', { href: '#/roster', class: 'btn' }, 'Your team') : null,
    editable ? app.statusEl : null,
    h('a', { href: `#/prospects/${encodeURIComponent(v.club)}`, class: 'btn small' }, 'Prospects'));
  const short = shortBench(v.dressed);
  const lineup = v.mine ? kv('Line-up', editable ? h('a', { href: '#/lines' }, v.lineup === 'coach' ? 'Coach picks' : 'Your lines') : v.lineup === 'coach' ? 'Coach picks' : 'Your lines') : null;
  const notes = v.notes.length === 0 ? null : h('section', { class: 'panel' }, h('h2', null, 'Coach changed'), h('ul', { class: 'plain' }, ...v.notes.map((n) => h('li', null, n))));
  const summary = h('section', { class: 'team-summary', 'aria-label': 'Team record and salary cap' },
    editable ? logoMark(v.club, 'l') : null,
    kv('Record', record(rec.w, rec.l, rec.otl)),
    kv('PTS', rec.pts),
    rec.gp > 0 ? kv(rec.division, ord(rec.divisionRank)) : null,
    rec.gp > 0 ? kv(rec.conference, ord(rec.conferenceRank)) : null,
    kv('GF / GA', `${rec.gf} / ${rec.ga}`),
    rec.streak ? kv('Streak', rec.streak) : null,
    h('div', { class: 'team-payroll' },
      v.cap.hit === v.capLimit - v.cap.space ? h('span', { class: 'mono-line' }, 'Salary cap') : kv('Cap hit', money(v.cap.hit)),
      capMeter(v.capLimit, v.cap.space)));
  const side = h('aside', { class: lineBoard && args[1] === 'roster' ? 'side after-roster' : 'side' },
    v.mine ? h('section', { class: 'panel' }, h('h2', null, 'Next game'),
      lineup,
      kv('Dressed', `${count(v.dressed.skaters, 'skater')}, ${count(v.dressed.goalies, 'goalie')}`, 'dressed'),
      short === null ? null : h('p', { class: 'alert small' }, h('b', null, short))) : null,
    notes,
    route === 'club' ? h('p', { class: 'more' }, h('a', { href: '#/standings' }, 'Standings'), ' · ', h('a', { href: '#/stats' }, 'League stats'), ' · ', h('a', { href: '#/home' }, 'Home')) : null,
    route === 'club' ? h('section', { class: 'panel' }, h('h2', null, 'Recent'), v.recent.length === 0 ? h('p', { class: 'empty' }, 'No games yet')
      : h('ul', { class: 'list' }, ...v.recent.map((g) => h('li', null, h('span', { class: 'when' }, dateShort(g.date)), opponent(g, v.club, true), h('a', { href: boxHref(g.id), class: 'res-link' }, resultCell(g, v.club)))))) : null,
    route === 'club' ? h('section', { class: 'panel' }, h('h2', null, 'Next'), v.next.length === 0 ? h('p', { class: 'empty' }, 'No games left')
      : h('ul', { class: 'list' }, ...v.next.map((g) => h('li', { class: g.label ? 'has-label' : null }, h('span', { class: 'when' }, dateShort(g.date)), opponent(g, v.club), g.label ? h('span', { class: 'muted small game-label' }, g.label) : null)))) : null);
  root.append(head, summary);
  const absent = v.rows.filter(r => r.medical);
  if (absent.length) root.append(h('details', { class: 'medical-list', open: editable },
    h('summary', null, h('span', null, absent.length + ' injured')),
    ...absent.map(r => medicalRow(r.id, r.name, r.medical!, v.mine)),
    editable ? injuryHistory() : null));
  if (lineBoard) {
    if (phaseSwitch) root.append(phaseSwitch);
    root.append(lineBoard);
  }
  root.append(h('div', { class: 'team-grid roster-board' }, h('div', { class: 'team-main' }, lineBoard ? null : phaseSwitch, tableBox), side));
}

/** The coach's actual assignments, including special teams. Keep the selected unit in the profile return link. */
function clubLines(v: LinesView, phase: Phase, view?: string): HTMLElement[] {
  const tabs = [['even', 'Even strength'], ['powerPlay', 'Power play'], ['penaltyKill', 'Penalty kill'],
    ['overtime', 'Overtime'], ['all', 'All'], ['roster', 'Roster']] as const;
  const selected = tabs.find(([key]) => key === view)?.[0] ?? 'even';
  const navigation = h('nav', { class: 'cl-nav', 'aria-label': 'Team lineup' }, ...tabs.map(([key, label]) =>
    h('a', { href: clubHref(v.club) + (key === 'even' ? '' : '/' + key), 'aria-current': key === selected ? 'page' : null }, label)));
  const by = new Map([...v.skaters, ...v.goalies].map((o) => [o.id, o]));
  const stat = (label: string, value: number | string) => h('span', null, h('small', null, label), h('strong', null, value));
  const man = (id: string | null, role?: string) => {
    const o = id === null ? undefined : by.get(id);
    if (!o) return h('div', { class: 'cl-man cl-empty muted' }, role ? h('span', null, role) : null, '—');
    const s = phase === 'playoffs' ? o.playoffs : o;
    const link = playerLink(o.id, o.name.replace(/^(\S)\S*\s+(?=\S)/, '$1. '));
    link.setAttribute('aria-label', o.name);
    return h('div', { class: 'cl-man', title: `${o.name} · ${o.position} ${o.overall}` },
      role ? logoMark(v.club, 'm') : null, link, h('span', { class: 'cl-ovr' }, o.overall),
      role ? h('span', { class: 'cl-role' }, role) : null,
      h('div', { class: 'cl-stats' }, ...(role
        ? [stat('GP', s?.gp ?? '—'), stat('SV%', s?.svPct || '—'), stat('GAA', s?.gaa || '—')]
        : [stat('G', s?.g ?? '—'), stat('A', s?.a ?? '—'), stat('PTS', s ? s.g + s.a : '—')])));
  };
  const visible = (key: string) => selected === 'all' || selected === key;
  const units = (key: LineGroupKey) => {
    const g = v.groups.find((group) => group.key === key);
    if (!g) return null;
    const even = key === 'forwards' || key === 'defence';
    return h('section', { class: 'cl-group cl-' + key, hidden: !visible(even ? 'even' : key) },
      h('h3', { class: even ? 'sr-only' : null }, g.label),
      key === 'forwards' ? h('div', { class: 'cl-heads' }, ...['Left wing', 'Centre', 'Right wing'].map((label) => h('span', null, label))) : null,
      ...g.units.map((u) => h('div', { class: 'cl-unit', style: `--n:${u.slots.length}` },
        h('span', { class: 'cl-label' }, key === 'defence' ? 'Defence / ' + u.label : u.label),
        ...u.slots.map((slot) => h('div', { class: 'cl-slot' },
          even ? h('span', { class: 'cl-pos' }, slot.label) : null, man(slot.playing))))));
  };
  return [h('h2', { class: 'sr-only' }, 'Lines'), navigation, h('div', { class: 'cl-grid' },
    units('forwards'),
    h('section', { class: 'cl-group cl-goalies', hidden: !visible('even') }, h('h3', null, 'Goaltenders'),
      man(v.goalie.starter, 'Starter'), man(v.goalie.backup, 'Backup')),
    units('defence'), units('powerPlay'), units('penaltyKill'), units('overtime'))];
}

export function clubPage(app: App, root: HTMLElement, args: string[]): Promise<void> {
  return rosterPage(app, root, args, 'club');
}
