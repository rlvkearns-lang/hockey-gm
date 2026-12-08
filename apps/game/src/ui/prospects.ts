/**
 * Prospects: the table and panel the Draft board and a team's Prospects page share (`prospectBoard`), and the Prospects page itself (#/prospects[/TEAM]).
 * Two tables: Scouting (what the staff knows: type, ceiling in stars, potential, the range as a bar, how often seen) and Stats. A man nobody has watched shows
 * "?", "Unknown", a full faint bar and a dash. Choosing a row opens his panel beside the table (1280 and wider) or under the controls (narrower), kept while the
 * game is open. Filters (position, league, show), the switch and the sort are module state: never saved.
 */
import { pct3, signed } from '../format';
import type { ProspectPanelView, ProspectRow } from '../protocol';
import { autosave } from '../store';
import type { App } from './app';
import { h, stars } from './dom';
import { gradeTag, prospectPanel } from './prospect-panel';
import { sortableTable, type Column } from './table';

export const prospectHref = (id: string): string => `#/prospect/${encodeURIComponent(id)}`;
const DASH = '—';

export type Show = 'all' | 'saved' | 'gems' | 'scouted' | 'word';
/** What a page remembers between visits. */
export type BoardState = { pos: 'All' | 'F' | 'D' | 'G'; league: string; show: Show; view: 'scouting' | 'stats'; sel: string | null; sort: { key: string; desc: boolean } | undefined };
const boards: BoardState[] = [];
export const newBoardState = (sort?: { key: string; desc: boolean }): BoardState => { const s: BoardState = { pos: 'All', league: 'All', show: 'all', view: 'scouting', sel: null, sort }; boards.push(s); return s; };
/** A new game or a loaded save: no man is chosen any more (a real prospect's id is the same in every game). */
export const forgetSelections = (): void => { for (const b of boards) b.sel = null; };

const GROUP = (position: string): 'F' | 'D' | 'G' => (position === 'G' ? 'G' : position === 'LD' || position === 'RD' ? 'D' : 'F');
const POSITIONS: [BoardState['pos'], string][] = [['All', 'All positions'], ['F', 'Forwards'], ['D', 'Defence'], ['G', 'Goalies']];
const SHOWS: [Show, string][] = [['all', 'Everyone'], ['saved', 'Saved'], ['gems', 'Gems'], ['scouted', 'Scouted'], ['word', 'Scout’s word']];
const KEEP: Record<Show, (r: ProspectRow) => boolean> = { all: () => true, saved: (r) => r.starred, gems: (r) => r.gem, scouted: (r) => r.scouted, word: (r) => r.word };

export const pickText = (p: NonNullable<ProspectRow['picked']>): string => `${p.year} · R${p.round} · ${p.overall}`;
/** The type as the table writes it: "Two-way D", "Offensive D". The panel has the whole word. */
export const shortType = (t: string): string => t.replace('defenceman', 'D').replace('forward', 'F');
/** The potential as the table writes it: "Top-pair", "Top-line" (the panel has the whole word). */
export const shortRole = (t: string): string => t.replace(/ (forward|defenceman|goalie|player)$/, '');
const FILL = { low: 'low', medium: 'med', high: 'high' } as const;
const tierOf = (n: number): number => (n >= 5 ? 5 : n >= 4 ? 4 : n >= 3 ? 3 : 2);

/** The range as a bar on a track of 50 to 99: the range filled (tinted by how sure), a tick at the level now. A man nobody watched: a full faint bar. */
export function rangeBar(r: ProspectRow): HTMLElement {
  const at = (v: number): number => Math.max(0, Math.min(100, ((v - 50) / 49) * 100));
  if (r.range === null || r.sure === null) return h('span', { class: 'rbar unknown', 'aria-label': 'Unknown' }, h('i', { style: 'left:4%;width:92%' }));
  const label = `Range ${r.range[0]} to ${r.range[1]}, ${r.sure}${r.now === null ? '' : `, now ${r.now}`}`;
  return h('span', { class: 'rbar', role: 'img', 'aria-label': label, title: `${r.range[0]}–${r.range[1]}` },
    h('i', { class: `fill-${FILL[r.sure]}`, style: `left:${at(r.range[0]).toFixed(1)}%;width:${(at(r.range[1]) - at(r.range[0])).toFixed(1)}%` }),
    r.now === null ? null : h('u', { style: `left:${at(r.now).toFixed(1)}%` }));
}

/** Everything the board needs of the page around it: a first column of its own (draft day's button) and the pick or rank column. */
export type BoardOptions = {
  mode: 'rank' | 'pick'; leagues: string[]; extra?: Column<ProspectRow>[];
  /** The Draft button of the panel (draft day, the team on the clock). */
  onDraft?: (row: ProspectRow) => void;
};

const wide = (): boolean => { try { return window.matchMedia('(min-width: 1280px)').matches; } catch { return false; } };

/** The controls, the table and the panel, as one element. `state` is the page's module state. */
export function prospectBoard(app: App, rows: ProspectRow[], state: BoardState, opts: BoardOptions): HTMLElement {
  let asked = 0;
  const out = h('div', { class: 'board-out' });
  const side = h('aside', { class: 'pb-side', 'aria-label': 'Prospect' });
  const league = h('select', { id: 'pr-league', 'aria-label': 'League' }, h('option', { value: 'All' }, 'All leagues'), ...opts.leagues.map((l) => h('option', { value: l }, l)));
  if (state.league !== 'All' && !opts.leagues.includes(state.league)) state.league = 'All';
  league.value = state.league;
  const pos = h('select', { id: 'pr-pos', 'aria-label': 'Position' }, ...POSITIONS.map(([v, l]) => h('option', { value: v }, l)));
  pos.value = state.pos;
  const show = h('select', { id: 'pr-show', 'aria-label': 'Show' }, ...SHOWS.map(([v, l]) => h('option', { value: v }, l)));
  show.value = state.show;
  const views = h('div', { class: 'pb-views', role: 'group', 'aria-label': 'Table' });

  const mark = (r: ProspectRow): (HTMLElement | string)[] => [
    r.starred ? h('span', { class: 'm-star', title: 'Saved' }, '★ ') : '',
    h('a', { href: prospectHref(r.id), class: 'plink', title: r.name, onclick: (ev: Event) => { const e = ev as MouseEvent; if (!e.ctrlKey && !e.metaKey && !e.shiftKey && e.button === 0) { e.preventDefault(); void choose(r.id); } } }, r.name),
    r.gem ? h('span', { class: 'm-gem', title: 'Gem', 'aria-label': 'Gem' }, ' ◆') : '',
    r.word ? h('span', { class: 'm-word', title: 'A scout’s word', 'aria-label': 'A scout’s word' }, '“') : '',
  ];
  const lead = (): Column<ProspectRow>[] => [
    opts.mode === 'rank'
      ? { key: 'rank', label: 'Rk', title: 'Public rank', value: (r) => r.rank ?? 0, ascFirst: true, class: 'muted c-rk', stick: 29 }
      : { key: 'pick', label: 'Pick', title: 'Where he was picked', value: (r) => (r.picked === null ? 1e9 : r.picked.year * 1000 + r.picked.overall), ascFirst: true, class: 'muted c-pick', render: (r) => (r.picked === null ? DASH : [h('span', null, String(r.picked.year)), h('span', null, `R${r.picked.round} · ${r.picked.overall}`)]), align: 'left', stick: 64 },
    { key: 'name', label: 'Player', value: (r) => r.name, align: 'left', class: 'c-name stick-name', render: mark, stick: 128 },
    { key: 'pos', label: 'Pos', value: (r) => r.position, align: 'left', class: 'c-pos muted' },
    { key: 'type', label: 'Type', value: (r) => r.type ?? '', align: 'left', class: 'c-type', last: (r) => r.type === null, render: (r) => (r.type === null ? h('span', { class: 'faint', title: r.scouted && !r.real ? 'Not known yet' : null }, r.scouted && !r.real ? '?' : DASH) : h('span', { title: r.type }, shortType(r.type))) },
    { key: 'league', label: 'Lg', title: 'League', value: (r) => r.league, align: 'left', class: 'c-lg muted', render: (r) => h('span', { title: r.league }, r.league) },
  ];
  const noGames = (r: ProspectRow): boolean => r.gp === 0;
  const scouting = (): Column<ProspectRow>[] => [
    ...lead(),
    { key: 'gp', label: 'GP', title: 'Games played this season', value: (r) => r.gp, render: (r) => (noGames(r) ? DASH : r.gp), class: 'c-n' },
    { key: 'p', label: 'P', title: 'Points; a goalie shows save percentage', value: (r) => (r.position === 'G' ? r.savePct ?? 0 : r.p), render: (r) => (noGames(r) ? DASH : r.position === 'G' ? pct3(r.savePct ?? 0) : r.p), class: 'strong c-p' },
    { key: 'stars', label: 'Ceiling', title: 'Ceiling, as your staff reads it', value: (r) => r.stars ?? 0, last: (r) => r.stars === null, class: 'c-st', render: (r) => (r.stars === null ? h('span', { class: 'faint', title: 'Not scouted' }, '?') : stars(r.stars, { cls: `pot tier-${tierOf(r.stars)}` })) },
    { key: 'role', label: 'Potential', title: 'Potential, as your staff reads it', value: (r) => r.stars ?? 0, last: (r) => r.stars === null, align: 'left', class: 'c-role', render: (r) => (r.role === null ? h('span', { class: 'tg unknown' }, 'Unknown') : h('span', { class: `tg tier-${tierOf(r.stars ?? 0)}`, title: r.role }, shortRole(r.role))) },
    { key: 'range', label: 'Range', title: 'Ceiling range; the tick is his level now', value: (r) => (r.range === null ? 0 : r.range[0] + r.range[1]), last: (r) => r.range === null, align: 'left', class: 'c-range', render: rangeBar },
    { key: 'seen', label: 'Seen', title: 'Times our scouts watched him', value: (r) => r.seen, class: 'c-seen', render: (r) => (r.seen === 0 ? h('span', { class: 'faint' }, DASH) : `${r.seen}×`) },
    ...(opts.extra ?? []),
  ];
  const skater = (r: ProspectRow): boolean => r.position !== 'G';
  const cell = (r: ProspectRow, v: number | null, shown: (n: number) => string = String): string => (v === null || (skater(r) && noGames(r)) ? DASH : shown(v));
  const stats = (): Column<ProspectRow>[] => [
    ...lead(),
    { key: 'grade', label: 'Level', title: 'The league’s grade', value: (r) => 'DCBA'.indexOf(r.grade.charAt(0)), class: 'c-gr', render: (r) => gradeTag(r.grade) },
    { key: 'gp', label: 'GP', title: 'Games played', value: (r) => r.gp, render: (r) => (noGames(r) ? DASH : r.gp), class: 'c-n' },
    { key: 'g', label: 'G', title: 'Goals', value: (r) => (skater(r) ? r.g : -1), render: (r) => (skater(r) ? cell(r, r.g) : DASH), class: 'c-n' },
    { key: 'a', label: 'A', title: 'Assists', value: (r) => (skater(r) ? r.a : -1), render: (r) => (skater(r) ? cell(r, r.a) : DASH), class: 'c-n' },
    { key: 'p', label: 'P', title: 'Points; a goalie shows save percentage', value: (r) => (r.position === 'G' ? r.savePct ?? 0 : r.p), render: (r) => (noGames(r) ? DASH : r.position === 'G' ? pct3(r.savePct ?? 0) : r.p), class: 'strong c-p' },
    { key: 's', label: 'S', title: 'Shots', value: (r) => (skater(r) ? r.s ?? -1 : -1), render: (r) => (skater(r) ? cell(r, r.s) : DASH), class: 'c-s' },
    { key: 'pm', label: '+/−', title: 'Plus-minus', value: (r) => (skater(r) ? r.plusMinus ?? -99 : -99), render: (r) => (skater(r) ? cell(r, r.plusMinus, signed) : DASH), class: 'c-pm' },
    { key: 'pim', label: 'PIM', title: 'Penalty minutes', value: (r) => r.pim ?? -1, render: (r) => (r.pim === null || noGames(r) ? DASH : r.pim), class: 'c-pim' },
    { key: 'ppg', label: 'P/GP', title: 'Points a game', value: (r) => (skater(r) && !noGames(r) ? r.p / r.gp : -1), render: (r) => (skater(r) && !noGames(r) ? (r.p / r.gp).toFixed(2) : DASH), class: 'c-ppg' },
    ...(opts.extra ?? []),
  ];

  const draw = (): void => {
    const shown = rows.filter((r) => (state.pos === 'All' || GROUP(r.position) === state.pos) && (state.league === 'All' || r.league === state.league) && KEEP[state.show](r));
    const cols = state.view === 'stats' ? stats() : scouting();
    if (state.sort !== undefined && !cols.some((c) => c.key === state.sort!.key)) state.sort = undefined;
    out.replaceChildren(sortableTable(cols, shown, {
      class: `compact prospects pb-${state.view}`, scroll: true,
      rowClass: (r) => `${r.mine ? 'mine ' : ''}${r.id === state.sel ? 'sel' : ''}`.trim(),
      onRow: (r, tr) => { tr.dataset.id = r.id; tr.addEventListener('click', (e) => { if (!(e.target as HTMLElement).closest('a, button')) void choose(r.id); }); if (r.id === state.sel) tr.setAttribute('aria-current', 'true'); },
      ...(state.sort !== undefined ? { sort: state.sort } : {}),
      onSorted: (key, desc) => { state.sort = { key, desc }; },
    }));
    if (state.sel === null && wide() && shown.length > 0 && asked === 0) void choose(shown[0]!.id, false);
  };

  /** A star saved or taken off: the name cell is redrawn in place (the table keeps its scroll); a man leaving the Saved list leaves the table. */
  const markRow = (r: ProspectRow): void => {
    const tr = [...out.querySelectorAll<HTMLElement>('tr[data-id]')].find((t) => t.dataset.id === r.id);
    if (tr === undefined) return;
    if (state.show === 'saved' && !r.starred) { tr.remove(); return; }
    tr.querySelector('td.c-name')?.replaceChildren(...mark(r).map((c) => (typeof c === 'string' ? document.createTextNode(c) : c)));
  };
  const close = (): void => { state.sel = null; asked++; side.replaceChildren(); side.classList.remove('open'); for (const tr of out.querySelectorAll('tr.sel')) { tr.classList.remove('sel'); tr.removeAttribute('aria-current'); } };
  /** Fills the panel with a prospect: a row chosen (kept while the game is open), or the first row shown on a wide page. */
  async function choose(id: string, keep = true): Promise<void> {
    const mine = ++asked;
    if (keep || state.sel === null) state.sel = id;
    for (const tr of out.querySelectorAll<HTMLElement>('tr[data-id]')) {
      const on = tr.dataset.id === id;
      tr.classList.toggle('sel', on);
      if (on) tr.setAttribute('aria-current', 'true'); else tr.removeAttribute('aria-current');
    }
    let v: ProspectPanelView;
    try { v = await app.client.get({ kind: 'prospectPanel', id }); } catch (e) { app.status(`Not shown: ${(e as Error).message}`); return; }
    if (mine !== asked) return;
    const row = rows.find((r) => r.id === id);
    const paint = (view: ProspectPanelView): void => {
      side.replaceChildren(prospectPanel(view, {
        onStar: async () => {
          try {
            const r = await app.client.star(id);
            if (row !== undefined) row.starred = r.starred;
            view.row.starred = r.starred;
            if (app.summary !== null) void autosave(app.summary);
            if (row !== undefined) markRow(row);
            if (mine === asked) paint(view);
          } catch (e) { app.status(`Not changed: ${(e as Error).message}`); }
        },
        onSend: async () => {
          try {
            const r = await app.client.sendScout(id);
            if (row !== undefined) row.sent = r.sent;
            if (app.summary !== null) void autosave(app.summary);
            const fresh = await app.client.get({ kind: 'prospectPanel', id });
            if (mine === asked) paint(fresh);
          } catch (e) { app.status(`Not changed: ${(e as Error).message}`); }
        },
        ...(opts.onDraft !== undefined && row !== undefined ? { onDraft: () => opts.onDraft!(row) } : {}),
        ...(wide() ? {} : { onClose: close }),
      }));
      side.classList.add('open');
    };
    paint(v);
    if (keep && !wide()) { try { side.scrollIntoView({ block: 'nearest' }); } catch { /* no layout */ } }
  }

  const switchTo = (view: BoardState['view']): void => { state.view = view; for (const b of views.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.getAttribute('data-view') === view)); draw(); };
  const vbtn = (view: BoardState['view'], label: string) => h('button', { type: 'button', class: 'tb', 'data-view': view, 'aria-pressed': String(state.view === view), onclick: () => switchTo(view) }, label);
  views.append(vbtn('scouting', 'Scouting'), vbtn('stats', 'Stats'));
  pos.addEventListener('change', () => { state.pos = pos.value as BoardState['pos']; draw(); });
  league.addEventListener('change', () => { state.league = league.value; draw(); });
  show.addEventListener('change', () => { state.show = show.value as Show; draw(); });
  if (state.sel !== null && !rows.some((r) => r.id === state.sel)) state.sel = null;
  draw();
  if (state.sel !== null && asked === 0) void choose(state.sel);
  return h('div', { class: 'board pboard' },
    h('div', { class: 'pb-controls' }, views, h('div', { class: 'filters' }, pos, league, show)),
    side,
    h('div', { class: 'pb-table' }, out));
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
