/**
 * Prospects: the table the Draft board and a team's Prospects page share (`prospectBoard`), and the Prospects page itself (#/prospects[/TEAM]).
 * Filters (position, league, Saved) and the sort are module state: kept while the game is open, never saved. Confidence is five small stars
 * coloured from red (1) to blue (5) and labelled "Confidence 3 of 5". A goalie shows save percentage where a skater shows points; no line yet is a dash.
 */
import { pct3 } from '../format';
import type { ProspectRow } from '../protocol';
import { autosave } from '../store';
import type { App } from './app';
import { h, stars } from './dom';
import { sortableTable, type Column } from './table';

export const prospectHref = (id: string): string => `#/prospect/${encodeURIComponent(id)}`;
const DASH = '\u2014';

/** What a page remembers between visits. */
export type BoardState = { pos: 'All' | 'F' | 'D' | 'G'; league: string; saved: boolean; sort: { key: string; desc: boolean } | undefined };
export const newBoardState = (sort?: { key: string; desc: boolean }): BoardState => ({ pos: 'All', league: 'All', saved: false, sort });

const GROUP = (position: string): 'F' | 'D' | 'G' => (position === 'G' ? 'G' : position === 'LD' || position === 'RD' ? 'D' : 'F');
const POSITIONS: [BoardState['pos'], string][] = [['All', 'All'], ['F', 'Forwards'], ['D', 'Defence'], ['G', 'Goalies']];

/** Five small stars, `n` of them lit and tinted by the scale; the words carry it for those who do not see colour. */
export function confidence(n: number): HTMLElement {
  return h('span', { class: `conf conf-${n}`, role: 'img', 'aria-label': `Confidence ${n} of 5`, title: `Confidence ${n} of 5` },
    ...[1, 2, 3, 4, 5].map((i) => h('i', { class: i <= n ? 'on' : null, 'aria-hidden': 'true' }, '\u2605')));
}

export const rangeText = (r: [number, number]): string => `${r[0]}\u2013${r[1]}`;
export const pickText = (p: NonNullable<ProspectRow['picked']>): string => `${p.year} \u00b7 R${p.round} \u00b7 ${p.overall}`;
const gradeMark = (g: string) => h('span', { class: 'grade', title: `Grade ${g}` }, g);

/** The star button: saved or not; the page keeps its own row in step. */
function starButton(app: App, row: ProspectRow, onChange: () => void): HTMLButtonElement {
  const b = h('button', {
    type: 'button', class: 'star-btn', 'aria-pressed': String(row.starred), 'aria-label': `Save ${row.name}`, title: 'Save',
    onclick: async () => {
      b.disabled = true;
      try {
        const r = await app.client.star(row.id);
        row.starred = r.starred;
        b.setAttribute('aria-pressed', String(r.starred));
        if (app.summary !== null) void autosave(app.summary);
        onChange();
      } catch (err) { app.status(`Not changed: ${(err as Error).message}`); }
      b.disabled = false;
    },
  }, '\u2605');
  return b;
}

/** Everything the board needs of the page around it: a first column of its own (a later page adds buttons here) and the pick or rank column. */
export type BoardOptions = { mode: 'rank' | 'pick'; leagues: string[]; extra?: Column<ProspectRow>[]; tableClass?: string };

/** The filters and the table, as one element. `state` is the page's module state. */
export function prospectBoard(app: App, rows: ProspectRow[], state: BoardState, opts: BoardOptions): HTMLElement {
  const out = h('div', { class: 'board-out' });
  const league = h('select', { id: 'pr-league', 'aria-label': 'League' }, h('option', { value: 'All' }, 'All'), ...opts.leagues.map((l) => h('option', { value: l }, l)));
  if (state.league !== 'All' && !opts.leagues.includes(state.league)) state.league = 'All';
  league.value = state.league;
  const pos = h('select', { id: 'pr-pos', 'aria-label': 'Position' }, ...POSITIONS.map(([v, l]) => h('option', { value: v }, l)));
  pos.value = state.pos;
  const saved = h('select', { id: 'pr-saved', 'aria-label': 'Saved' }, h('option', { value: 'all' }, 'All'), h('option', { value: 'saved' }, 'Saved'));
  saved.value = state.saved ? 'saved' : 'all';

  const cols = (): Column<ProspectRow>[] => [
    { key: 'star', label: '', title: 'Saved', value: (r) => (r.starred ? 1 : 0), sortable: false, class: 'star-col', render: (r) => starButton(app, r, () => { if (state.saved) draw(); }) },
    opts.mode === 'rank'
      ? { key: 'rank', label: '#', title: 'Public rank', value: (r) => r.rank ?? 0, ascFirst: true, class: 'muted rank' }
      : { key: 'pick', label: 'Pick', title: 'Where he was picked', value: (r) => (r.picked === null ? 1e9 : r.picked.year * 1000 + r.picked.overall), ascFirst: true, class: 'muted pickcol', render: (r) => (r.picked === null ? DASH : pickText(r.picked)), align: 'left' },
    { key: 'name', label: 'Name', value: (r) => r.name, align: 'left', class: 'pname-col', render: (r) => h('a', { href: prospectHref(r.id), class: 'plink' }, r.name) },
    { key: 'pos', label: 'Pos', value: (r) => r.position, align: 'left' },
    { key: 'age', label: 'Age', value: (r) => r.age },
    { key: 'league', label: 'League', value: (r) => r.league, align: 'left', render: (r) => [r.league, ' ', gradeMark(r.grade)] },
    { key: 'gp', label: 'GP', title: 'Games played this season', value: (r) => r.gp, render: (r) => (r.gp === 0 ? DASH : r.gp), class: 'sep' },
    { key: 'p', label: 'P', title: 'Points; a goalie shows save percentage', value: (r) => (r.position === 'G' ? r.savePct ?? 0 : r.p), render: (r) => (r.gp === 0 ? DASH : r.position === 'G' ? pct3(r.savePct ?? 0) : r.p), class: 'strong' },
    { key: 'role', label: 'Role', value: (r) => r.role, align: 'left', class: 'sep' },
    { key: 'stars', label: 'Potential', title: 'Potential, as your staff reads it', value: (r) => r.stars, render: (r) => stars(r.stars, { cls: 'pot' }) },
    { key: 'range', label: 'Range', title: 'Ceiling, as your staff reads it', value: (r) => r.range[0] + r.range[1], render: (r) => rangeText(r.range), class: 'num' },
    { key: 'sure', label: 'Confidence', title: 'How sure your staff is', value: (r) => r.sure, render: (r) => confidence(r.sure) },
    ...(opts.extra ?? []),
  ];

  const draw = (): void => {
    const shown = rows.filter((r) => (state.pos === 'All' || GROUP(r.position) === state.pos) && (state.league === 'All' || r.league === state.league) && (!state.saved || r.starred));
    out.replaceChildren(sortableTable(cols(), shown, {
      class: `compact prospects ${opts.tableClass ?? ''}`.trim(), scroll: true, rowClass: (r) => (r.mine ? 'mine' : ''),
      ...(state.sort !== undefined ? { sort: state.sort } : {}),
      onSorted: (key, desc) => { state.sort = { key, desc }; },
    }));
  };
  pos.addEventListener('change', () => { state.pos = pos.value as BoardState['pos']; draw(); });
  league.addEventListener('change', () => { state.league = league.value; draw(); });
  saved.addEventListener('change', () => { state.saved = saved.value === 'saved'; draw(); });
  draw();
  return h('div', { class: 'board' },
    h('div', { class: 'filters' },
      h('label', null, h('span', null, 'Position'), pos),
      h('label', null, h('span', null, 'League'), league),
      h('label', null, h('span', null, 'Saved'), saved)),
    out);
}

/** The Prospects page's remembered filters and sort. */
const state = newBoardState();

export async function prospectsPage(app: App, root: HTMLElement, args: string[]): Promise<void> {
  const wanted = decodeURIComponent(args[0] ?? '');
  const [tags, v] = await Promise.all([
    app.client.get({ kind: 'clubs' }),
    app.client.get(wanted === '' ? { kind: 'prospects' } : { kind: 'prospects', club: wanted }),
  ]);
  const picker = h('select', { id: 'pr-team', 'aria-label': 'Team' },
    ...[...tags].sort((a, b) => a.name.localeCompare(b.name)).map((c) => h('option', { value: c.id }, c.name)));
  picker.value = v.club;
  picker.addEventListener('change', () => app.go(`#/prospects/${encodeURIComponent(picker.value)}`));
  const leagues = [...new Set(v.rows.map((r) => r.league))].sort((a, b) => a.localeCompare(b));
  root.append(
    h('div', { class: 'page-head' }, h('h1', null, 'Prospects'), h('div', { class: 'filters head-picker' }, h('label', null, h('span', null, 'Team'), picker))),
    prospectBoard(app, v.rows, state, { mode: 'pick', leagues }));
}
