/**
 * Stats (#/stats/<skaters|goalies>): the league's lines as an NHL stats page shows them, regular season or playoffs,
 * filtered by club and position, sorted by any column. The worker filters, sorts and pages (fifty rows a page), so a
 * click never sends the whole league. Rate stats (P/GP, S%, TOI/GP, FO%, SV%, GAA) rank only men with enough games.
 */
import { positionLabel } from '../positions';
import type { GoalieTotal, SkaterTotal } from '@hockey/league';
import { GOALIE_SETS, SKATER_SETS, TEAM_SETS, goalieStats, setOf, skaterStats, type StatSet } from '../stat-keys';
import { PAGE_SIZE, type ClubTag, type StatsQuery, type StatsView, type TeamStatsView } from '../protocol';
import { deepText } from './depth';
import { statCol } from './stat-line';
import type { App } from './app';
import { clubLink, clubName, h, playerLink, teamHeading } from './dom';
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


function skaterColumns(): Column<SkaterTotal>[] {
  return [
    { key: 'name', label: 'Player', value: (r) => r.name, align: 'left', render: (r) => playerLink(r.id, r.name), stick: 170, class: 'stick-name' },
    { key: 'club', label: 'Team', value: (r) => r.club, align: 'left', render: (r) => clubLink(r.club) },
    { key: 'position', label: 'Pos', value: (r) => r.position, render: positionLabel, align: 'left' },
    ...skaterStats('gp', 'g', 'a', 'p', 'plusMinus', 'pPerGp', 'shots', 'shootingPct', 'hits', 'blocks', 'toiPerGame', 'ppg', 'ppp', 'shg', 'shp', 'gwg', 'faceoffPct', 'takeaways', 'giveaways', 'pim', 'fights')
      .map((s) => statCol<SkaterTotal>(s, (r) => (s.key === 'pPerGp' ? (r.gp === 0 ? null : r.p / r.gp) : s.key === 'shootingPct' && r.shots === 0 ? null
        : s.key === 'faceoffPct' && r.faceoffsWon + r.faceoffsLost === 0 ? null : (r as unknown as Record<string, number>)[s.key] ?? 0))),
  ];
}

function goalieColumns(): Column<GoalieTotal>[] {
  return [
    { key: 'name', label: 'Goalie', value: (r) => r.name, align: 'left', render: (r) => playerLink(r.id, r.name), stick: 170, class: 'stick-name' },
    { key: 'club', label: 'Team', value: (r) => r.club, align: 'left', render: (r) => clubLink(r.club) },
    ...goalieStats('gp', 'gs', 'w', 'l', 'otl', 'sa', 'saves', 'ga', 'savePct', 'gaa', 'shutouts', 'toi')
      .map((s) => statCol<GoalieTotal>(s, (r) => (s.key === 'savePct' && r.sa === 0 ? null : (r as unknown as Record<string, number>)[s.key] ?? 0))),
  ];
}

/** The columns of one in-depth set, for skaters or goalies; `deep` holds each row's numbers by player id. */
function setColumns(set: StatSet, goalies: boolean, deep: Map<string, Record<string, number | null>>): Column<SkaterTotal | GoalieTotal>[] {
  const of = (r: SkaterTotal | GoalieTotal, key: string): number | null => { const d = deep.get(r.id) ?? {}; return key in d ? d[key]! : (r as unknown as Record<string, number>)[key] ?? null; };
  return [
    { key: 'name', label: goalies ? 'Goalie' : 'Player', value: (r) => r.name, align: 'left', render: (r) => playerLink(r.id, r.name), stick: 170, class: 'stick-name' },
    { key: 'club', label: 'Team', value: (r) => r.club, align: 'left', render: (r) => clubLink(r.club) },
    ...(goalies ? [] : [{ key: 'position', label: 'Pos', value: (r: SkaterTotal | GoalieTotal) => ('position' in r ? r.position : 'G'), render: (r: SkaterTotal | GoalieTotal) => ('position' in r ? positionLabel(r) : 'G'), align: 'left' as const }]),
    ...set.stats.map((s) => statCol<SkaterTotal | GoalieTotal>(s, (r) => of(r, s.key), { render: (r) => { const v = of(r, s.key); return v === null ? '' : deepText(s, v, deep.get(r.id) ?? {}); } })),
  ];
}

const STAT_TABS = [['skaters', 'Skaters'], ['goalies', 'Goalies'], ['teams', 'Teams']] as const;
const statTabs = (who: string) => h('nav', { class: 'tabs', 'aria-label': 'Stats views' }, ...STAT_TABS.map(([k, l]) => h('a', { href: `#/stats/${k}`, 'aria-current': k === who ? 'page' : null }, l)));
/** The row of buttons that picks which numbers the table shows. */
function setButtons(sets: readonly { id: string; label: string }[], now: string, pick: (id: string) => void): HTMLElement {
  const btns = sets.map((s) => h('button', { type: 'button', 'data-set': s.id, 'aria-pressed': String(s.id === now), onclick: () => { for (const b of btns) b.setAttribute('aria-pressed', String(b.dataset.set === s.id)); pick(s.id); } }, s.label));
  return h('div', { class: 'seg st-sets', role: 'group', 'aria-label': 'Which stats' }, ...btns);
}

/** Every team's numbers, sorted on the page. */
let teamSet = 'all';
async function teamStatsPage(app: App, root: HTMLElement): Promise<void> {
  const inPlayoffs = app.summary !== null && app.summary.phase !== 'regular';
  const out = h('div', { class: 'stats-out st-teams' });
  let sort = { key: teamSet === 'five' ? 'cfp' : 'gfg', desc: true };
  const load = async (): Promise<void> => {
    const v: TeamStatsView = await app.client.get({ kind: 'teamStats', playoffs: inPlayoffs && last.playoffs });
    const set = TEAM_SETS.find((s) => s.id === teamSet) ?? TEAM_SETS[0]!;
    if (!set.stats.some((s) => s.key === sort.key)) sort = { key: teamSet === 'five' ? 'cfp' : 'gfg', desc: true };
    type R = TeamStatsView['rows'][number];
    out.replaceChildren(sortableTable<R>([
      { key: 'club', label: 'Team', value: (r) => clubName(r.club), align: 'left', render: (r) => clubLink(r.club, true), stick: 170, class: 'stick-name' },
      ...set.stats.map((s) => statCol<R>(s, (r) => r.deep[s.key])),
    ], v.rows, { sort, onSorted: (key, desc) => { sort = { key, desc }; }, rowClass: (r) => (r.club === app.summary?.userClub ? 'mine' : ''), class: 'compact stats', scroll: true, empty: 'No games yet.' }));
  };
  const phase = h('select', { id: 'st-phase', 'aria-label': 'Season or playoffs', onchange: () => { last.playoffs = phase.value === 'playoffs'; void load(); } }, h('option', { value: 'regular' }, 'Regular season'), h('option', { value: 'playoffs' }, 'Playoffs'));
  phase.value = last.playoffs ? 'playoffs' : 'regular';
  root.append(teamHeading('Stats', app.summary), h('div', { class: 'league-views' }, statTabs('teams')), setButtons(TEAM_SETS, teamSet, (id) => { teamSet = id; void load(); }),
    ...(inPlayoffs ? [h('div', { class: 'filters' }, h('label', null, h('span', null, 'Games'), phase))] : []), out);
  await load();
}

export async function statsPage(app: App, root: HTMLElement, args: string[]): Promise<void> {
  if (args[0] === 'teams') { await teamStatsPage(app, root); return; }
  const clubs: ClubTag[] = await app.client.get({ kind: 'clubs' });
  const who = args[0] === 'goalies' ? 'goalies' : 'skaters';
  const inPlayoffs = app.summary !== null && app.summary.phase !== 'regular';
  const mine = last[who];
  const same = mine !== null && mine.club === last.club && mine.playoffs === last.playoffs;
  let q: StatsQuery = mine !== null ? { ...mine, club: last.club, playoffs: last.playoffs, page: same ? mine.page : 0 } : {
    who, playoffs: last.playoffs, club: last.club, pos: undefined, sort: who === 'goalies' ? 'w' : 'p', desc: true, page: 0,
  };
  if (!inPlayoffs) q.playoffs = false;

  const tabs = statTabs(who);
  const sets = setButtons([{ id: '', label: 'Standard' }, ...(who === 'goalies' ? GOALIE_SETS : SKATER_SETS)], q.set ?? '', (id) => {
    const set = setOf(who, id);
    const keep = set === undefined ? essentials.has(q.sort) : set.stats.some((s) => s.key === q.sort);
    q = { ...q, set: set?.id, page: 0, ...(keep ? {} : { sort: set?.lead ?? (who === 'goalies' ? 'w' : 'p'), desc: true }) };
    toggle.hidden = q.set !== undefined;
    void load();
  });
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
  out.classList.toggle('st-short', compact && q.set === undefined);
  toggle.hidden = q.set !== undefined;
  const pager = h('div', { class: 'pager' });
  root.append(teamHeading('Stats', app.summary), h('div', { class: 'league-views' }, tabs, toggle), sets, filters, note, out, pager);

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
    note.textContent = [v.rates.includes(v.query.sort) ? `Rate sort: min. ${v.query.minGp} GP` : '', v.counted === undefined ? '' : `Counted since your last ${v.counted} games`].filter(Boolean).join(' · ');
    out.classList.toggle('st-short', compact && q.set === undefined);
    const onSort = (key: string, desc: boolean) => { q = { ...q, sort: key, desc, page: 0 }; void load(key); };
    const me = app.summary?.userClub;
    const set = setOf(who, v.query.set), deep = new Map(v.rows.map((r, i) => [r.id, v.deep?.[i] ?? {}] as const));
    const table = set !== undefined
      ? sortableTable(setColumns(set, who === 'goalies', deep), v.rows, { sort: { key: v.query.sort, desc: v.query.desc }, onSort, rowClass: (r) => (r.club === me ? 'mine' : ''), class: 'compact stats', scroll: true, empty: 'No games yet.' })
      : who === 'goalies'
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
