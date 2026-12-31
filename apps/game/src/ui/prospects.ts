/**
 * Prospects: the table and panel the Draft board and a team's Prospects page share (`prospectBoard`), and the Prospects page itself (#/prospects[/TEAM]).
 * Two tables: Scouting (what the staff knows: type, ceiling in stars coloured by how sure, the range as a bar with its numbers, how often seen, the comp) and Stats. A man
 * nobody has watched shows "?", a full faint bar and a dash. Choosing a row opens his panel beside the table (1280 and wider) or under the controls (narrower), kept while the
 * game is open. Filters (position, league, show), the switch and the sort are module state: never saved.
 */
import { pct3, signed } from '../format';
import { typeAbbr } from '../type-abbr';
import type { Focus } from '@hockey/league';
import type { ProspectPanelView, ProspectRow } from '../protocol';
import { autosave } from '../store';
import { clearInterviews, interviewActions } from './draft-interview';
import { askAbout } from './talk';
import type { App } from './app';
import { h, stars, teamArrows } from './dom';
import { logoMark } from './logos';
import { gemMark, gradeTag, prospectPanel, sentText } from './prospect-panel';
import { sortableTable, type Column } from './table';

export const prospectHref = (id: string): string => `#/prospect/${encodeURIComponent(id)}`;
const DASH = '—';

export type Show = 'all' | 'saved' | 'gems' | 'busts' | 'scouted' | 'word';
/** What a page remembers between visits. */
export type BoardState = { /** The part of the page beside the table that shows. */ tab?: string; pos: 'All' | 'F' | 'D' | 'G'; league: string; show: Show; view: 'scouting' | 'stats'; sel: string | null; sort: { key: string; desc: boolean } | undefined; first: { key: string; desc: boolean } | undefined };
const boards: BoardState[] = [];
export const newBoardState = (sort?: { key: string; desc: boolean }): BoardState => { const s: BoardState = { pos: 'All', league: 'All', show: 'all', view: 'scouting', sel: null, sort, first: sort }; boards.push(s); return s; };
/** A new game or a loaded save: no man is chosen any more (a real prospect's id is the same in every game) and the sort is the page's own again. */
export const forgetSelections = (): void => { clearInterviews(); for (const b of boards) { b.sel = null; delete b.tab; b.sort = b.first; } };

const GROUP = (position: string): 'F' | 'D' | 'G' => (position === 'G' ? 'G' : position === 'LD' || position === 'RD' ? 'D' : 'F');
const POSITIONS: [BoardState['pos'], string][] = [['All', 'All positions'], ['F', 'Forwards'], ['D', 'Defence'], ['G', 'Goalies']];
const SHOWS: [Show, string][] = [['all', 'Everyone'], ['saved', 'Saved'], ['gems', 'Gems'], ['busts', 'Busts'], ['scouted', 'Scouted'], ['word', 'Scout’s word']];
const KEEP: Record<Show, (r: ProspectRow) => boolean> = { all: () => true, saved: (r) => r.starred, gems: (r) => r.gem, busts: (r) => r.bust, scouted: (r) => r.scouted, word: (r) => r.word };

export const pickText = (p: NonNullable<ProspectRow['picked']>): string => `${p.year} · R${p.round} · ${p.overall}`;
/** A comp as the list writes it: the first initial and the rest of the name ("D. Risebrough"); a one-word name as it is. The panel and the cell's title keep the whole name. */
export const compShort = (name: string): string => {
  const i = name.indexOf(' ');
  return i < 0 ? name : `${name.charAt(0)}. ${name.slice(i + 1)}`;
};

/** The potential as the table writes it: "Top-pair", "Top-line" (the panel has the whole word). */
export const shortRole = (t: string): string => t.replace(/ (forward|defenceman|goalie|player)$/, '');

/** The ceiling in stars, coloured by how sure the staff is (low red, medium yellow, high green: the page's potential colours); "?" when nobody has watched him. */
export const ceilingStars = (r: ProspectRow, cls = 'pot'): HTMLElement =>
  (r.stars === null ? h('span', { class: 'faint ceil-q', title: 'Not scouted' }, '?') : stars(r.stars, { cls: `${cls} pot-${r.sure ?? 'medium'}` }));

/** The range as a bar on a track of 50 to 99: the range filled (coloured by how sure, as the stars are), a tick at the level now. A man nobody watched: a full faint bar. */
export function rangeBar(r: ProspectRow): HTMLElement {
  const at = (v: number): number => Math.max(0, Math.min(100, ((v - 50) / 49) * 100));
  if (r.range === null || r.sure === null) return h('span', { class: 'rbar unknown', 'aria-label': 'Unknown' }, h('i', { style: 'left:4%;width:92%' }));
  const label = `Range ${r.range[0]} to ${r.range[1]}, ${r.sure}${r.now === null ? '' : `, now ${r.now}`}`;
  return h('span', { class: 'rbar', role: 'img', 'aria-label': label, title: `${r.range[0]}–${r.range[1]}` },
    h('i', { class: `fill-${r.sure}`, style: `left:${at(r.range[0]).toFixed(1)}%;width:${(at(r.range[1]) - at(r.range[0])).toFixed(1)}%` }),
    r.now === null ? null : h('u', { style: `left:${at(r.now).toFixed(1)}%` }));
}
/** The range cell: the bar, and for a scouted man its two numbers beside it ("85–89"). */
const rangeCell = (r: ProspectRow): HTMLElement =>
  h('span', { class: 'rng' }, rangeBar(r), r.range === null ? null : h('span', { class: 'rtxt num' }, `${r.range[0]}–${r.range[1]}`));

/** Everything the board needs of the page around it: a first column of its own (draft day's button) and the pick or rank column. */
export type BoardOptions = {
  startInterview?: boolean;
  mode: 'rank' | 'pick'; leagues: string[]; extra?: Column<ProspectRow>[];
  /** The Draft button of the panel (draft day, the team on the clock). */
  onDraft?: (row: ProspectRow) => void;
  /** A column of the page's own beside the table (draft day's picks and order), shown in turn with the man's panel: one tab each. */
  beside?: { key: string; label: string; el: HTMLElement }[];
  /** Hands the page the way to open a man's panel from outside the table (the draft page's band). */
  expose?: (open: (id: string) => void) => void;
};

const wide = (): boolean => { try { return window.matchMedia('(min-width: 1280px)').matches; } catch { return false; } };

/** The controls, the table and the panel, as one element. `state` is the page's module state. */
export function prospectBoard(app: App, rows: ProspectRow[], state: BoardState, opts: BoardOptions): HTMLElement {
  let asked = 0;
  const out = h('div', { class: 'board-out' });
  let turn: (tab: string) => void = () => {};
  const side = h('aside', { class: 'pb-side', 'aria-label': 'Prospect' });
  const league = h('select', { id: 'pr-league', 'aria-label': 'League' }, h('option', { value: 'All' }, 'All leagues'), ...opts.leagues.map((l) => h('option', { value: l }, l)));
  if (state.league !== 'All' && !opts.leagues.includes(state.league)) state.league = 'All';
  league.value = state.league;
  const pos = h('select', { id: 'pr-pos', 'aria-label': 'Position' }, ...POSITIONS.map(([v, l]) => h('option', { value: v }, l)));
  pos.value = state.pos;
  const show = h('select', { id: 'pr-show', 'aria-label': 'Show' }, ...SHOWS.map(([v, l]) => h('option', { value: v }, l)));
  show.value = state.show;
  const views = h('div', { class: 'pb-views', role: 'group', 'aria-label': 'Table' });

  /** The type as a table writes it: three letters, the whole word as the title; "?" while the staff does not know it yet, a dash for a man nobody has watched. */
  const typeCell = (r: ProspectRow): HTMLElement | string => {
    if (r.type === null) return h('span', { class: 'faint', title: r.scouted && !r.real ? 'Not known yet' : null }, r.scouted && !r.real ? '?' : DASH);
    const abbr = typeAbbr(r.type);
    return h('span', { title: r.type }, abbr ?? r.type);
  };
  const mark = (r: ProspectRow): (HTMLElement | string)[] => [
    r.interviewed
      ? h('span', { class: 'met-prospect', title: 'Interviewed', 'aria-label': 'Interviewed' }, '✓ ') : '',
    r.starred ? h('span', { class: 'm-star', title: 'Saved' }, '★ ') : '',
    h('a', { href: prospectHref(r.id), class: 'plink', title: r.name, onclick: (ev: Event) => { const e = ev as MouseEvent; if (!e.ctrlKey && !e.metaKey && !e.shiftKey && e.button === 0) { e.preventDefault(); void choose(r.id); } } }, r.name),
    r.word ? h('span', { class: 'm-word', title: 'A scout’s word', 'aria-label': 'A scout’s word' }, '“') : '',
    r.sent ? h('span', { class: 'm-sent' }, sentText(r.sentFor)) : '',
  ];
  const lead = (): Column<ProspectRow>[] => [
    opts.mode === 'rank'
      ? { key: 'rank', label: 'Rk', title: 'Public rank', value: (r) => r.rank ?? 0, ascFirst: true, class: 'muted c-rk', stick: 29 }
      : { key: 'pick', label: 'Pick', title: 'Where he was picked', value: (r) => (r.picked === null ? 1e9 : r.picked.year * 1000 + r.picked.overall), ascFirst: true, class: 'muted c-pick', render: (r) => (r.picked === null ? DASH : [h('span', null, String(r.picked.year)), h('span', null, `R${r.picked.round} · ${r.picked.overall}`)]), align: 'left', stick: 64 },
  ];
  const our = (): Column<ProspectRow>[] => (opts.mode === 'rank'
    ? [{ key: 'our', label: 'Our', title: 'Our scouts’ rank', value: (r) => r.ourRank ?? 0, last: (r) => r.ourRank === null, ascFirst: true, class: 'muted c-our', render: (r) => r.ourRank ?? h('span', { class: 'faint' }, DASH), stick: 29 }]
    : []);
  const person = (): Column<ProspectRow>[] => [
    { key: 'name', label: 'Player', value: (r) => r.name, align: 'left', class: 'c-name stick-name', render: mark, stick: 90 },
    { key: 'pos', label: 'Pos', value: (r) => r.position, align: 'left', class: 'c-pos muted' },
    { key: 'type', label: 'Type', value: (r) => r.type ?? '', align: 'left', class: 'c-type', last: (r) => r.type === null, render: typeCell },
  ];
  /** The column head: the gem, a thin slash, the bust, small, with no titles of their own (the sort button carries "Gem / Bust"). */
  const callHead = (): Node => {
    const quiet = (m: SVGSVGElement): SVGSVGElement => { m.querySelector('title')?.remove(); m.removeAttribute('role'); m.removeAttribute('aria-label'); m.setAttribute('aria-hidden', 'true'); return m; };
    return h('span', { class: 'call-head', 'aria-hidden': 'true' }, quiet(gemMark('gem', 14, 'Gem')), h('i', null, '/'), quiet(gemMark('bust', 14, 'Bust')));
  };
  const callCell = (r: ProspectRow): Element => (r.gem ? gemMark('gem', 18, r.gemKind ?? 'Gem') : r.bust ? gemMark('bust', 18, 'Bust') : h('span', { class: 'faint' }, DASH));
  const noGames = (r: ProspectRow): boolean => r.gp === 0;
  const scouting = (): Column<ProspectRow>[] => [
    ...lead(), ...our(), ...person(),
    { key: 'stars', label: 'Ceiling', title: 'Ceiling, as your staff reads it; red, yellow and green for low, medium and high certainty', value: (r) => r.stars ?? 0, last: (r) => r.stars === null, class: 'c-st', render: (r) => ceilingStars(r) },
    { key: 'call', label: 'Gem / Bust', title: 'Gems and busts: the staff against the public lists', value: (r) => r.call ?? 0, last: (r) => r.call === null, class: 'c-call', align: 'left', ascFirst: false, head: callHead, render: callCell },
    { key: 'range', label: 'Range', title: 'Ceiling range; the tick is his level now', value: (r) => (r.range === null ? 0 : r.range[0] + r.range[1]), last: (r) => r.range === null, align: 'left', class: 'c-range', render: rangeCell },
    { key: 'seen', label: 'Seen', title: 'Times our scouts watched him', value: (r) => r.seen, class: 'c-seen', render: (r) => (r.seen === 0 ? h('span', { class: 'faint' }, DASH) : `${r.seen}×`) },
    { key: 'comp', label: 'Comp', title: 'The player he compares to, once our scouts know', value: (r) => r.comp ?? '', last: (r) => r.comp === null, align: 'left', class: 'c-comp', cellTitle: (r) => r.comp, render: (r) => (r.comp === null ? h('span', { class: 'faint' }, DASH) : compShort(r.comp)) },
    ...(opts.extra ?? []),
  ];
  const skater = (r: ProspectRow): boolean => r.position !== 'G';
  const cell = (r: ProspectRow, v: number | null, shown: (n: number) => string = String): string => (v === null || (skater(r) && noGames(r)) ? DASH : shown(v));
  const skaterCols: Column<ProspectRow>[] = [
    { key: 'g', label: 'G', title: 'Goals', value: (r) => (skater(r) ? r.g : -1), render: (r) => (skater(r) ? cell(r, r.g) : DASH), class: 'c-n' },
    { key: 'a', label: 'A', title: 'Assists', value: (r) => (skater(r) ? r.a : -1), render: (r) => (skater(r) ? cell(r, r.a) : DASH), class: 'c-n' },
    { key: 'p', label: 'P', title: 'Points', value: (r) => (skater(r) ? r.p : -1), render: (r) => (skater(r) ? cell(r, r.p) : DASH), class: 'strong c-p' },
    { key: 's', label: 'S', title: 'Shots', value: (r) => (skater(r) ? r.s ?? -1 : -1), render: (r) => (skater(r) ? cell(r, r.s) : DASH), class: 'c-s' },
    { key: 'pm', label: '+/−', title: 'Plus-minus', value: (r) => (skater(r) ? r.plusMinus ?? -99 : -99), render: (r) => (skater(r) ? cell(r, r.plusMinus, signed) : DASH), class: 'c-pm' },
    { key: 'pim', label: 'PIM', title: 'Penalty minutes', value: (r) => r.pim ?? -1, render: (r) => (r.pim === null || noGames(r) ? DASH : r.pim), class: 'c-pim' },
    { key: 'ppg', label: 'P/GP', title: 'Points a game', value: (r) => (skater(r) && !noGames(r) ? r.p / r.gp : -1), render: (r) => (skater(r) && !noGames(r) ? (r.p / r.gp).toFixed(2) : DASH), class: 'c-ppg' },
  ];
  const stats = (): Column<ProspectRow>[] => [
    ...lead(), ...person(),
    { key: 'league', label: 'Lg', title: 'League', value: (r) => r.league, align: 'left', class: 'c-lg muted', render: (r) => h('span', { title: r.league }, r.league) },
    { key: 'grade', label: 'Level', title: 'The league’s grade', value: (r) => 'DCBA'.indexOf(r.grade.charAt(0)), class: 'c-gr', render: (r) => gradeTag(r.grade) },
    { key: 'gp', label: 'GP', title: 'Games played', value: (r) => r.gp, render: (r) => (noGames(r) ? DASH : r.gp), class: 'c-n' },
    // A goalie's number is his save percentage; looking at goalies alone, a skater's columns are away.
    ...(state.pos === 'G' ? [] : skaterCols),
    ...(state.pos === 'F' || state.pos === 'D' || !rows.some((r) => !skater(r)) ? [] : [{ key: 'sv', label: 'SV%', title: 'Save percentage', value: (r: ProspectRow) => r.savePct ?? -1, last: (r: ProspectRow) => r.savePct === null, render: (r: ProspectRow) => (r.savePct === null || noGames(r) ? DASH : pct3(r.savePct)), class: 'strong c-sv' }]),
    ...(opts.extra ?? []),
  ];

  const search = h('input', { type: 'search', placeholder: 'Find prospect', 'aria-label': 'Filter prospects by name' });
  const count = h('span', { role: 'status', class: 'pb-count' });
  const fold = (name: string) => name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
  const updateCount = (n: number) => { count.textContent = n === 0 ? 'No matches' : n + ' of ' + rows.length; };
  const draw = (): void => {
    const query = fold(search.value);
    let shown = rows.filter((r) => (!query || fold(r.name).includes(query)) && (state.pos === 'All' || GROUP(r.position) === state.pos) && (state.league === 'All' || r.league === state.league) && KEEP[state.show](r));
    // A filtered-out prospect must not remain the person you are interviewing.
    if (opts.startInterview && state.sel && !shown.some(r => r.id === state.sel)) close();
    updateCount(shown.length);
    const cols = state.view === 'stats' ? stats() : scouting();
    let sort = state.sort;
    if (sort !== undefined && !cols.some((c) => c.key === sort!.key)) {
      // The Stats table has no OUR column of its own and follows the same sort: our scouts' order, the men they have not scouted after, in public order.
      if (sort.key === 'our' && state.view === 'stats') {
        const key = (r: ProspectRow): number => r.ourRank ?? Infinity;
        const dir = sort.desc ? -1 : 1;
        shown = shown.map((r, i) => [r, i] as const).sort(([a, ia], [b, ib]) => (a.ourRank === null) !== (b.ourRank === null) ? (a.ourRank === null ? 1 : -1) : (key(a) - key(b)) * dir || ia - ib).map(([r]) => r);
        sort = undefined;
      } else state.sort = sort = undefined;
    }
    out.replaceChildren(sortableTable(cols, shown, {
      class: `compact prospects pb-${state.view}`, scroll: true,
      rowClass: (r) => `${r.mine ? 'mine ' : ''}${r.id === state.sel ? 'sel' : ''}`.trim(),
      onRow: (r, tr) => { tr.dataset.id = r.id; tr.addEventListener('click', (e) => { if (!(e.target as HTMLElement).closest('a, button')) void choose(r.id); }); if (r.id === state.sel) tr.setAttribute('aria-current', 'true'); },
      ...(sort !== undefined ? { sort } : {}),
      onSorted: (key, desc) => { state.sort = { key, desc }; },
    }));
    if (state.sel === null && wide() && shown.length > 0 && asked === 0) void choose(shown[0]!.id, false);
  };

  /** A star saved or taken off: the name cell is redrawn in place (the table keeps its scroll); a man leaving the Saved list leaves the table. */
  const markRow = (r: ProspectRow): void => {
    const tr = [...out.querySelectorAll<HTMLElement>('tr[data-id]')].find((t) => t.dataset.id === r.id);
    if (tr === undefined) return;
    if (state.show === 'saved' && !r.starred) { tr.remove(); updateCount(out.querySelectorAll('tr[data-id]').length); return; }
    tr.querySelector('td.c-name')?.replaceChildren(...mark(r).map((c) => (typeof c === 'string' ? document.createTextNode(c) : c)));
  };
  const close = (): void => { turn('board'); state.sel = null; asked++; side.replaceChildren(); side.classList.remove('open'); for (const tr of out.querySelectorAll('tr.sel')) { tr.classList.remove('sel'); tr.removeAttribute('aria-current'); } };
  /** The three trip commands of the panel (send for a focus, change the focus, cancel); each keeps the row and the save in step and then redraws the panel. */
  const trips = (id: string, rowOf: () => ProspectRow | undefined, redraw: () => Promise<void>) => {
    const run = (ask: () => Promise<{ sent: boolean }>) => async (): Promise<void> => {
      try {
        const r = await ask();
        const row = rowOf();
        if (app.summary !== null) void autosave(app.summary);
        await redraw();
        if (row !== undefined) { row.sent = r.sent; if (!r.sent) row.sentFor = null; markRow(row); }
      } catch (e) { app.status(`Not changed: ${(e as Error).message}`); }
    };
    const withFocus = (ask: (f: Focus) => Promise<{ sent: boolean }>) => (f: Focus) => run(async () => { const r = await ask(f); const row = rowOf(); if (row !== undefined) row.sentFor = f; return r; })();
    return {
      onSend: withFocus((f) => app.client.sendScout(id, f)),
      onFocus: withFocus((f) => app.client.setSendFocus(id, f)),
      onCancel: run(() => app.client.cancelSend(id)),
    };
  };
  /** Fills the panel with a prospect: a row chosen (kept while the game is open), or the first row shown on a wide page. */
  async function choose(id: string, keep = true): Promise<void> {
    const mine = ++asked;
    if (keep || state.sel === null) state.sel = id;
    if (keep) turn('player');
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
        startInterview: opts.startInterview,
        ...interviewActions(app, id, fresh => {
          if (row) { Object.assign(row, fresh); markRow(row); }
        }),
        onSaid: async (k, text) => { await app.client.saidAi(id, k, text); if (app.summary !== null) void autosave(app.summary); },
        onAsk: askAbout(app, id),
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
        ...trips(id, () => row, async () => { const fresh = await app.client.get({ kind: 'prospectPanel', id }); if (mine === asked) paint(fresh); }),
        ...(opts.onDraft !== undefined && row !== undefined ? { onDraft: () => opts.onDraft!(row) } : {}),
        onClose: () => {
          close();
          if (opts.startInterview) {
            const tr = [...out.querySelectorAll<HTMLElement>('tr[data-id]')].find(t => t.dataset.id === id);
            (tr?.querySelector<HTMLElement>('a.plink') ?? search).focus();
          }
        },
      }));
      side.classList.add('open');
    };
    paint(v);
    if (opts.startInterview && keep) {
      side.querySelector<HTMLElement>('[data-tab="interview"]')?.focus({ preventScroll: true });
    }
    if (keep && !wide()) { try { side.scrollIntoView({ block: 'nearest' }); } catch { /* no layout */ } }
  }

  opts.expose?.((id) => { void choose(id); });
  const switchTo = (view: BoardState['view']): void => { state.view = view; for (const b of views.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.getAttribute('data-view') === view)); draw(); };
  const vbtn = (view: BoardState['view'], label: string) => h('button', { type: 'button', class: 'tb', 'data-view': view, 'aria-pressed': String(state.view === view), onclick: () => switchTo(view) }, label);
  views.append(vbtn('scouting', 'Scouting'), vbtn('stats', 'Stats'));
  search.addEventListener('input', draw);
  pos.addEventListener('change', () => { state.pos = pos.value as BoardState['pos']; draw(); });
  league.addEventListener('change', () => { state.league = league.value; draw(); });
  show.addEventListener('change', () => { state.show = show.value as Show; draw(); });
  if (state.sel !== null && !rows.some((r) => r.id === state.sel)) state.sel = null;
  draw();
  if (state.sel !== null && asked === 0) void choose(state.sel, state.tab === undefined);
  const extra = opts.beside ?? [];
  if (extra.length > 0) {
    // One column, one thing in it at a time. Narrow: the table is a tab of its own.
    const tabs = h('div', { class: 'pb-tabs', role: 'group', 'aria-label': 'Beside the table' });
    const board = h('div', { class: 'board pboard has-tabs' });
    const col = h('div', { class: 'pb-col' }, tabs, ...extra.map((x) => { x.el.dataset.part = x.key; return x.el; }), side);
    side.dataset.part = 'player';
    const names: [string, string][] = [['board', 'Prospects'], ...extra.map((x) => [x.key, x.label] as [string, string]), ['player', 'Player']];
    turn = (wanted) => {
      const tab = names.some(([key]) => key === wanted) ? wanted : 'board';
      state.tab = tab;
      board.dataset.tab = tab;
      // Wide, the table always shows: with no part chosen the column holds the first one.
      board.dataset.beside = tab === 'board' ? extra[0]!.key : tab;
      for (const b of tabs.querySelectorAll('button')) { b.setAttribute('aria-pressed', String(b.dataset.tab === tab)); b.classList.toggle('here', b.dataset.tab === board.dataset.beside); }
      for (const part of col.querySelectorAll<HTMLElement>(':scope > [data-part]')) (part as HTMLElement).classList.toggle('on', (part as HTMLElement).dataset.part === board.dataset.beside);
    };
    tabs.append(...names.map(([key, label]) => h('button', { type: 'button', class: 'tb', 'data-tab': key, onclick: () => turn(key) }, label)));
    board.append(h('div', { class: 'pb-controls' }, views, h('div', { class: 'pb-search' }, search, count), h('div', { class: 'filters' }, pos, league, show)), col, h('div', { class: 'pb-table' }, out));
    turn(state.tab ?? 'board');
    return board;
  }
  return h('div', { class: 'board pboard' },
    h('div', { class: 'pb-controls' }, views, h('div', { class: 'pb-search' }, search, count), h('div', { class: 'filters' }, pos, league, show)),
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
  const [prev, next] = teamArrows(v.club, (id) => `#/prospects/${encodeURIComponent(id)}`);
  const leagues = [...new Set(v.rows.map((r) => r.league))].sort((a, b) => a.localeCompare(b));
  root.append(
    h('div', { class: 'page-head' }, h('h1', null, 'Prospects'), h('div', { class: 'filters head-picker' }, logoMark(v.club, 'm'), prev ?? null, picker, next ?? null)),
    prospectBoard(app, v.rows, state, { mode: 'pick', leagues }));
}
