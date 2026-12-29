/**
 * Stats (#/stats/<skaters|goalies>): the league's lines as an NHL stats page shows them, regular season or playoffs,
 * filtered by club and position, sorted by any column. The worker filters, sorts and pages (fifty rows a page), so a
 * click never sends the whole league. Rate stats (P/GP, S%, TOI/GP, FO%, SV%, GAA) rank only men with enough games.
 */
import { positionLabel } from '../positions';
import type { GoalieTotal, SkaterTotal } from '@hockey/league';
import { decimal, pct3, signed, toi } from '../format';
import { PAGE_SIZE, type ClubTag, type StatsQuery, type StatsView } from '../protocol';
import type { App } from './app';
import { clubLink, h, playerLink, teamHeading } from './dom';
import { sortableTable, type Column } from './table';

/** The last query of each tab, so coming back to Stats keeps the view; the club and season filters are shared. */
const last: { skaters: StatsQuery | null; goalies: StatsQuery | null; club?: string; playoffs: boolean } = { skaters: null, goalies: null, playoffs: false };

// A Home cutoff belongs to this board and game state. Only a manual minimum persists across filters and games.
type BoardMinimum = { minGp: number; summary: App['summary'] };
let boardMinimum: BoardMinimum | undefined;

/** Open the board's first page with the same team, phase and descending sort. */
export function presetStats(q: { who: 'skaters' | 'goalies'; club?: string; sort: string; rookies?: boolean }, playoffs = false, minimum?: BoardMinimum): void {
  boardMinimum = minimum;
  last[q.who] = { who: q.who, playoffs, club: q.club, pos: undefined, rookies: q.rookies === true ? true : undefined, sort: q.sort, desc: true, page: 0 };
  last.club = q.club;
  last.playoffs = playoffs;
}

const compactViews = new WeakMap<App, boolean>();
const essentials = new Set(['name', 'club', 'gp', 'g', 'a', 'p', 'w', 'savePct', 'gaa']);

function statsColumns<R>(columns: Column<R>[], sort: string): Column<R>[] {
  return columns.map(c => essentials.has(c.key) ? c :
    { ...c, class: [c.class, c.key === sort ? 'st-retained' : 'st-extra'].filter(Boolean).join(' ') });
}

const pct1 = (x: number) => decimal(100 * x, 1);

function skaterColumns(): Column<SkaterTotal>[] {
  return [
    { key: 'name', label: 'Player', value: (r) => r.name, align: 'left', render: (r) => playerLink(r.id, r.name), stick: 170, class: 'stick-name' },
    { key: 'club', label: 'Team', value: (r) => r.club, align: 'left', render: (r) => clubLink(r.club) },
    { key: 'position', label: 'Pos', value: (r) => r.position, render: positionLabel, align: 'left' },
    { key: 'gp', label: 'GP', title: 'Games played', value: (r) => r.gp },
    { key: 'g', label: 'G', title: 'Goals', value: (r) => r.g },
    { key: 'a', label: 'A', title: 'Assists', value: (r) => r.a },
    { key: 'p', label: 'P', title: 'Points', value: (r) => r.p, class: 'strong' },
    { key: 'plusMinus', label: '+/−', title: 'Plus-minus', value: (r) => r.plusMinus, render: (r) => signed(r.plusMinus) },
    { key: 'pPerGp', label: 'P/GP', title: 'Points a game', value: (r) => (r.gp === 0 ? 0 : r.p / r.gp), render: (r) => (r.gp === 0 ? '' : decimal(r.p / r.gp, 2)) },
    { key: 'shots', label: 'S', title: 'Shots on goal', value: (r) => r.shots },
    { key: 'shootingPct', label: 'S%', title: 'Shooting percentage', value: (r) => r.shootingPct, render: (r) => (r.shots === 0 ? '' : pct1(r.shootingPct)) },
    { key: 'hits', label: 'HIT', title: 'Hits', value: (r) => r.hits },
    { key: 'blocks', label: 'BLK', title: 'Blocked shots', value: (r) => r.blocks },
    { key: 'toiPerGame', label: 'TOI/GP', title: 'Ice time a game', value: (r) => r.toiPerGame, render: (r) => toi(r.toiPerGame) },
    { key: 'ppg', label: 'PPG', title: 'Power-play goals', value: (r) => r.ppg },
    { key: 'ppp', label: 'PPP', title: 'Power-play points', value: (r) => r.ppp },
    { key: 'shg', label: 'SHG', title: 'Short-handed goals', value: (r) => r.shg },
    { key: 'shp', label: 'SHP', title: 'Short-handed points', value: (r) => r.shp },
    { key: 'gwg', label: 'GWG', title: 'Game-winning goals', value: (r) => r.gwg },
    { key: 'faceoffPct', label: 'FO%', title: 'Faceoffs won', value: (r) => r.faceoffPct, render: (r) => (r.faceoffsWon + r.faceoffsLost === 0 ? '' : pct1(r.faceoffPct)) },
    { key: 'takeaways', label: 'TK', title: 'Takeaways', value: (r) => r.takeaways },
    { key: 'giveaways', label: 'GV', title: 'Giveaways', value: (r) => r.giveaways },
    { key: 'pim', label: 'PIM', title: 'Penalty minutes', value: (r) => r.pim },
    { key: 'fights', label: 'FGT', title: 'Fights', value: (r) => r.fights ?? 0 },
  ];
}

function goalieColumns(): Column<GoalieTotal>[] {
  return [
    { key: 'name', label: 'Goalie', value: (r) => r.name, align: 'left', render: (r) => playerLink(r.id, r.name), stick: 170, class: 'stick-name' },
    { key: 'club', label: 'Team', value: (r) => r.club, align: 'left', render: (r) => clubLink(r.club) },
    { key: 'gp', label: 'GP', title: 'Games played', value: (r) => r.gp },
    { key: 'gs', label: 'GS', title: 'Games started', value: (r) => r.gs },
    { key: 'w', label: 'W', title: 'Wins', value: (r) => r.w, class: 'strong' },
    { key: 'l', label: 'L', title: 'Losses', value: (r) => r.l },
    { key: 'otl', label: 'OT', title: 'Overtime and shootout losses', value: (r) => r.otl },
    { key: 'sa', label: 'SA', title: 'Shots against', value: (r) => r.sa },
    { key: 'saves', label: 'SV', title: 'Saves', value: (r) => r.saves },
    { key: 'ga', label: 'GA', title: 'Goals against', value: (r) => r.ga },
    { key: 'savePct', label: 'SV%', title: 'Save percentage', value: (r) => r.savePct, render: (r) => r.sa > 0 ? pct3(r.savePct) : '' },
    { key: 'gaa', label: 'GAA', title: 'Goals against a game (60 minutes)', value: (r) => r.gaa, render: (r) => decimal(r.gaa, 2), ascFirst: true },
    { key: 'shutouts', label: 'SO', title: 'Shutouts', value: (r) => r.shutouts },
    { key: 'toi', label: 'TOI', title: 'Ice time', value: (r) => r.toi, render: (r) => toi(r.toi) },
  ];
}

export async function statsPage(app: App, root: HTMLElement, args: string[]): Promise<void> {
  const clubs: ClubTag[] = await app.client.get({ kind: 'clubs' });
  const who = args[0] === 'goalies' ? 'goalies' : 'skaters';
  const inPlayoffs = app.summary !== null && app.summary.phase !== 'regular';
  const mine = last[who];
  const same = mine !== null && mine.club === last.club && mine.playoffs === last.playoffs;
  let q: StatsQuery = mine !== null ? { ...mine, club: last.club, playoffs: last.playoffs, page: same ? mine.page : 0 } : {
    who, playoffs: last.playoffs, club: last.club, pos: undefined, sort: who === 'goalies' ? 'w' : 'p', desc: true, page: 0,
  };
  if (!inPlayoffs) q.playoffs = false;

  const tabs = h('nav', { class: 'tabs', 'aria-label': 'Stats views' },
    h('a', { href: '#/stats/skaters', 'aria-current': who === 'skaters' ? 'page' : null }, 'Skaters'),
    h('a', { href: '#/stats/goalies', 'aria-current': who === 'goalies' ? 'page' : null }, 'Goalies'));
  const phase = h('select', { id: 'st-phase', 'aria-label': 'Season or playoffs', disabled: !inPlayoffs },
    h('option', { value: 'regular' }, 'Regular season'), h('option', { value: 'playoffs' }, 'Playoffs'));
  phase.value = q.playoffs ? 'playoffs' : 'regular';
  const club = h('select', { id: 'st-club', 'aria-label': 'Team' }, h('option', { value: '' }, 'All teams'),
    ...[...clubs].sort((a, b) => a.name.localeCompare(b.name)).map((c) => h('option', { value: c.id }, `${c.id} · ${c.name}`)));
  club.value = q.club ?? '';
  const pos = h('select', { id: 'st-pos', 'aria-label': 'Position', hidden: who === 'goalies' },
    ...[['', 'All skaters'], ['F', 'Forwards'], ['D', 'Defencemen'], ['C', 'Centres'], ['LW', 'Left wings'], ['RW', 'Right wings']].map(([v, l]) => h('option', { value: v! }, l!)));
  pos.value = q.pos ?? '';
  const minGp = h('input', { type: 'number', id: 'st-min', min: 0, step: 1, inputmode: 'numeric', 'aria-describedby': 'st-min-note' });
  const rookies = h('input', { type: 'checkbox', id: 'st-rookies' });
  rookies.checked = q.rookies === true;
  const filters = h('div', { class: 'filters' },
    h('label', null, h('span', null, 'Games'), phase),
    h('label', null, h('span', null, 'Team'), club),
    h('label', null, h('span', null, 'Min. GP'), minGp),
    h('label', { class: 'check' }, rookies, h('span', null, 'Rookies')),
    who === 'skaters' ? h('label', null, h('span', null, 'Position'), pos) : null);
  const note = h('p', { class: 'muted small', id: 'st-min-note', role: 'status' });
  const out = h('div', { class: `stats-out st-${who}`, tabindex: -1, role: 'region', 'aria-label': who === 'goalies' ? 'Goalie stats' : 'Skater stats' });
  out.addEventListener('focusin', ({ target }) => {
    if (target instanceof HTMLElement && target.matches('button.sort:focus-visible, .clink:focus-visible, .plink:focus-visible')) {
      target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    }
  });
  let compact = compactViews.get(app) ?? (window.matchMedia?.('(max-width: 700px)').matches ?? false);
  const toggle = h('button', { type: 'button', class: 'switch st-compact', 'aria-pressed': String(compact),
    onclick: () => {
      compact = !compact;
      compactViews.set(app, compact);
      toggle.setAttribute('aria-pressed', String(compact));
      out.classList.toggle('st-short', compact);
      const wrap = out.querySelector<HTMLElement>('.table-wrap');
      if (wrap) showSort(wrap);
    },
  }, 'Key stats');
  out.classList.toggle('st-short', compact);
  const pager = h('div', { class: 'pager' });
  root.append(teamHeading('Stats', app.summary), h('div', { class: 'league-views' }, tabs, toggle), filters, note, out, pager);

  // Returning from a profile or switching views should leave the ranked stat in sight.
  function showSort(wrap: HTMLElement): void {
    wrap.scrollLeft = 0;
    const sorted = wrap.querySelector('th[aria-sort]');
    if (sorted) wrap.scrollLeft = Math.max(0, sorted.getBoundingClientRect().right - wrap.getBoundingClientRect().right);
  }

  // Replies can land out of order (two quick clicks): only the newest request's reply is drawn.
  let asked = 0;
  async function load(focusKey?: string, pageChanged = false): Promise<void> {
    if (boardMinimum && (boardMinimum.summary !== app.summary || last.club !== q.club || last.playoffs !== q.playoffs)) boardMinimum = undefined;
    const minimum = q.minGp ?? (who === 'goalies' && q.sort === 'savePct' ? boardMinimum?.minGp : undefined);
    last[who] = q; last.club = q.club; last.playoffs = q.playoffs;
    const n = ++asked;
    const v: StatsView = await app.client.get({ kind: 'stats', query: { ...q, minGp: minimum, includeSecondary: who === 'skaters' } });
    if (n !== asked) return;
    q = { ...v.query, minGp: q.minGp };
    if (q.minGp === undefined) minGp.placeholder = String(v.query.minGp);
    minGp.value = q.minGp === undefined ? '' : String(q.minGp);
    note.textContent = v.rates.includes(v.query.sort) ? `Rate sort: min. ${v.query.minGp} GP` : '';
    const onSort = (key: string, desc: boolean) => { q = { ...q, sort: key, desc, page: 0 }; void load(key); };
    const me = app.summary?.userClub;
    const table = who === 'goalies'
      ? sortableTable(statsColumns(goalieColumns(), v.query.sort), v.rows as GoalieTotal[], { sort: { key: v.query.sort, desc: v.query.desc }, onSort, rowClass: (r) => (r.club === me ? 'mine' : ''), class: 'compact stats', scroll: true, empty: 'No games yet.' })
      : sortableTable(statsColumns(skaterColumns(), v.query.sort), v.rows as SkaterTotal[], { sort: { key: v.query.sort, desc: v.query.desc }, onSort, rowClass: (r) => (r.club === me ? 'mine' : ''), class: 'compact stats', scroll: true, empty: 'No games yet.' });
    // A rank column: the row's place in this sort (in the whole league when a club is picked).
    const first = v.query.page * PAGE_SIZE;
    table.querySelectorAll('tbody tr').forEach((tr, i) => tr.prepend(h('td', { class: 'num muted rank' }, v.ranks[i] ?? first + i + 1)));
    table.querySelector('thead tr')?.prepend(h('th', { class: 'num', scope: 'col' }, '#'));
    // A worker reply replaces the whole table. Keep the same columns under the pointer.
    const left = out.querySelector('table')?.parentElement?.scrollLeft;
    out.replaceChildren(table);
    // The router mounts the page only after its first worker reply.
    if (left === undefined) window.requestAnimationFrame?.(() => { if (table.isConnected) showSort(table); });
    else table.scrollLeft = left;
    const from = v.total === 0 ? 0 : first + 1, to = Math.min(v.total, first + PAGE_SIZE);
    const go = (page: number) => () => { q = { ...q, page }; void load(undefined, true); };
    pager.replaceChildren(
      h('button', { type: 'button', id: 'st-prev', disabled: v.query.page === 0, onclick: go(v.query.page - 1) }, '‹ Previous'),
      h('span', { class: 'muted num', role: 'status' }, `${from}–${to} of ${v.total}`),
      h('button', { type: 'button', id: 'st-next', disabled: v.query.page >= v.pages - 1, onclick: go(v.query.page + 1) }, 'Next ›'));
    if (focusKey !== undefined) table.querySelector<HTMLElement>(`th[data-key="${focusKey}"] button`)?.focus({ preventScroll: true });
    if (pageChanged) {
      out.focus({ preventScroll: true });
      out.scrollIntoView?.({ block: 'start' });
    }
  }

  phase.addEventListener('change', () => { q = { ...q, playoffs: phase.value === 'playoffs', page: 0 }; void load(); });
  club.addEventListener('change', () => { q = { ...q, club: club.value === '' ? undefined : club.value, page: 0 }; void load(); });
  pos.addEventListener('change', () => { q = { ...q, pos: pos.value === '' ? undefined : pos.value, page: 0 }; void load(); });
  rookies.addEventListener('change', () => { q = { ...q, rookies: rookies.checked ? true : undefined, page: 0 }; void load(); });
  minGp.addEventListener('change', () => {
    if (who === 'goalies') boardMinimum = undefined;
    const n = Math.floor(Number(minGp.value));
    q = { ...q, minGp: minGp.value === '' || !Number.isFinite(n) ? undefined : Math.max(0, n), page: 0 };
    void load();
  });
  await load();
}
