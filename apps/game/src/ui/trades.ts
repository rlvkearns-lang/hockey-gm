/**
 * The Trades page. Each tab is its own address, so Back walks through them: the deal (`#/trades`, `#/trades/<team>`, `#/trades/offer/<id>`), `#/trades/offers`,
 * `#/trades/blocks`, `#/trades/find`, `#/trades/history`. `+ Add` opens a full page of one team's players (`#/trades/add/mine`, `#/trades/add/theirs`, `#/trades/add/block`),
 * ticked rows go in with one button. The deal is kept (in memory, for this game) while he looks at a tab, a player or the Add page.
 */
import { keepCardTaps } from './profile-taps';
import { positionsOf } from '../positions';
import './trade-block.css';
import { playerThumbnail } from './portrait';
import type { Asset, Deal } from '@hockey/league';
import { capM, money, signed } from '../format';
import type { AssetRow, CardView, DealCheck, OfferRow, SaidLine, TradeReply, TradesView, TradeTeam } from '../protocol';
import { autosave } from '../store';
import { forgetTradeDraft, readTradeDraft, saveTradeDraft } from '../trade-draft';
import type { App } from './app';
import { logoMark } from './logos';
import { clubHref, h, isPlainClick, potStars, shortName, teamHeading } from './dom';
import { askLines, wordsOf } from './talk';
import { assetName, offerLines, pickTeam, isGone, stateMark, takeCarried, teamHead, tradeCard } from './trade-card';

function playerPositions(row: AssetRow): readonly string[] {
  return row.asset.kind === 'player' && row.player ? positionsOf(row.asset.id, row.player.pos) : [];
}

// A small deficit must not read as −$0.0M after salary retention.
export function capRoom(dollars: number, places = 1): string {
  if (dollars === 0 || Math.abs(dollars) >= 50_000) return capM(dollars, places);
  return (dollars < 0 ? '−' : '') + '$' + Math.abs(dollars).toLocaleString('en-US', { maximumFractionDigits: 2 });
}

const order = ['LW', 'C', 'RW', 'LD', 'RD', 'D', 'G'];
const cols: { key: string; label: string; of: (r: AssetRow) => number | string }[] = [
  { key: 'name', label: 'Player', of: (r) => r.text },
  { key: 'value', label: 'Trade value', of: (r) => r.value },
  { key: 'pos', label: 'Pos', of: (r) => order.indexOf(r.player?.pos ?? '') },
  { key: 'age', label: 'Age', of: (r) => r.player?.age ?? 0 },
  { key: 'ovr', label: 'Ovr', of: (r) => r.player?.ovr ?? 0 },
  { key: 'pot', label: 'Pot', of: (r) => r.player?.potential?.stars ?? 0 },
  { key: 'cap', label: 'Cap hit', of: (r) => r.player?.salary ?? 0 },
  { key: 'until', label: 'Term', of: (r) => r.player?.years ?? 0 },
  { key: 'g', label: 'G', of: (r) => r.player?.g ?? 0 },
  { key: 'a', label: 'A', of: (r) => r.player?.a ?? 0 },
  { key: 'p', label: 'PTS', of: (r) => r.player?.pts ?? 0 },
];

// Keep native keyboard selection and profile links independent of the rest of the card.
function selectAsset(event: Event): void {
  const el = event.target;
  if (!(el instanceof Element) || el.closest('a, button, input, label, select, [role="button"]')) return;
  const box = el.closest('.tr-add-row')?.querySelector<HTMLInputElement>('input[type="checkbox"]');
  if (box && !box.disabled) box.click();
}

/** A key that tells one asset from another. */
export const keyOf = (a: Asset): string => (a.kind === 'pick' ? `k:${a.year}:${a.round}:${a.original}` : `${a.kind === 'player' ? 'p' : 'r'}:${a.id}`);
const withKeep = (a: Asset, keep: number): Asset => (a.kind !== 'player' ? a : keep === 0 ? { kind: 'player', id: a.id } : { kind: 'player', id: a.id, keep: keep as 0.25 | 0.5 });
const rowsOf = (t: TradeTeam | null): AssetRow[] => (t === null ? [] : [...t.players, ...t.prospects, ...t.picks]);
/** The tabs besides the deal, by their address. */
const TABS = ['offers', 'blocks', 'find', 'history'] as const;
type Section = 'build' | (typeof TABS)[number];
type AddTo = 'mine' | 'theirs' | 'block';
type TableView = { chip: string; sort: { key: string; up: boolean } };
const normalize = (x: string) => x.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const ORD = ['th', 'st', 'nd', 'rd'];
/** 1st, 2nd, 3rd, 4th, 11th, 21st. */
const ordinal = (n: number): string => `${n}${(n % 100 >= 11 && n % 100 <= 13) ? 'th' : ORD[n % 10] ?? 'th'}`;
const isTab = (x: string | undefined): x is (typeof TABS)[number] => (TABS as readonly (string | undefined)[]).includes(x);
/**
 * A row of a list that does something when pressed: the man's name, the line under it and the side column, with the name a link to his page. The row's button is an empty cover under the content (its words are
 * in its label), so a tap anywhere but the name presses the row; a pick has no link and the row is the button as it was.
 */
function pressRow(a: Asset | undefined, name: string, sub: string, side: Node, button: HTMLElement): HTMLElement {
  const link = assetName(a, name);
  const main = (nm: Node | string): HTMLElement => h('span', { class: 'tr-row-main' }, h('b', null, nm), h('span', { class: 'muted num' }, sub));
  if (typeof link === 'string') { button.append(main(name), side); return h('li', { class: 'tr-item' }, button); }
  (link as HTMLElement).classList.add('tr-name');
  button.setAttribute('aria-label', [name, sub, side.textContent ?? ''].filter((x) => x !== '').join(', '));
  return h('li', { class: 'tr-item has-name' }, h('div', { class: 'tr-content' }, main(link), side), button);
}

/** The lists that scroll inside the page: their scroll stays across a redraw. */
const SCROLLERS = ['.tr-offers .tr-scroll', '.tr-others .tr-scroll', '.tr-block .tr-scroll', '.tr-box.mine .tr-pick', '.tr-box.theirs .tr-pick'];
/** The scroll of every list that matches each selector, put back (in order) after a redraw. */
export function keepScrolls(root: ParentNode, selectors: readonly string[]): () => void {
  const saved = selectors.map((sel) => [sel, [...root.querySelectorAll<HTMLElement>(sel)].map((el) => el.scrollTop)] as const);
  return () => { for (const [sel, tops] of saved) root.querySelectorAll<HTMLElement>(sel).forEach((el, i) => { const top = tops[i] ?? 0; if (top > 0) el.scrollTop = top; }); };
}
/** Which control this is: its hook, what it acts on and where it sits, so a redraw can put the focus back on it. */
const focusKey = (e: HTMLElement): string => [e.dataset.act ?? (e.hasAttribute('data-filter') ? 'filter' : ''), e.dataset.id ?? e.dataset.offer ?? e.dataset.block ?? '', e.dataset.side ?? '', e.closest<HTMLElement>('.tr-box')?.className ?? '', e.closest<HTMLElement>('[data-key]')?.dataset.key ?? '', e.closest('.tr-block') ? 'block' : ''].join('|');

/** What the other GM said (or the rule that stopped the deal) and what came with it. */
type Answer = { kind: 'propose' | 'ask' | 'moving' | 'accept' | 'rule'; yes?: boolean; said?: SaidLine; refused?: string; counter?: AssetRow; packages?: CardView[]; men?: { id: string; name: string; wants: string }[] };
/** The small red mark of a contract that weighs on him. */
const overMark = (over: boolean | undefined): HTMLElement | null => (over === true ? h('span', { class: 'tr-over', role: 'img', 'aria-label': 'Contract' }, '$') : null);
type Found = { draft?: boolean; team: string; teamName: string; card: CardView; detailsTop?: number }[];
// A profile or builder detour only. Replacing the summary (sim, trade, load, new game)
// invalidates the preview without writing anything to the save.
type BlockView = { query: string; sort: string; ascending: boolean };
type AssetSelection = { keys: string[]; view: TableView; query: string; stripLeft: number; focusedRow: string | undefined };
// Only return to the row when a keyboard user opened it directly. Results
// and Compare all manage their own focus outside the picker.
function inspectedRow(event: MouseEvent): string | undefined {
  if (event.detail !== 0 || !(event.target instanceof Element)) return;
  const link = event.target.closest('a.plink, .tr-pick-team');
  if (link === document.activeElement) return link?.closest<HTMLElement>('.tr-add-row')?.dataset.key;
}
const profileReturns = new WeakMap<App, { summary: App['summary']; pageTop: number } & (
  | { page: 'build'; draft: string; answer: Answer }
  | { page: 'blocks'; team: string; mine: BlockView; others: BlockView; mineTop: number; scroll: number }
  | { page: 'compare' }
  | (AssetSelection & { page: 'find'; loaded: boolean; other: TradeTeam | null; offers: Found | null; index: number; retention: Map<string, number>; compare: boolean; top: number })
  | (AssetSelection & { page: AddTo; partner: string | null })
)>();

/** A GM's line made to be asked of the AI: the page's `SaidLine` is the one that is kept up to date. */
const live = (s: SaidLine) => ({
  id: s.id,
  get text() { return s.text; }, set text(t: string) { s.text = t; },
  get ai() { return s.ask; }, set ai(a: SaidLine['ask']) { s.ask = a; },
});

export async function tradesPage(app: App, root: HTMLElement, args: string[]): Promise<void> {
  let team: string | null = null;
  let gives: Asset[] = [];
  let gets: Asset[] = [];
  /** The words of a piece when its row is not in the lists (a loaded offer whose man has gone). */
  const labels = new Map<string, string>();
  let loaded: number | null = null;
  /** The offer the deal came from, still named after he has changed it (the draft keeps it for the offer's address). */
  let origin: number | null = null;
  let chk: DealCheck | null = null;
  let ans: Answer | null = null;
  let found: Found | null = null;
  // Where the page is: a tab, or the Add page for one side (the deal under it is kept).
  let section: Section = isTab(args[0]) ? args[0] : 'build';
  let addTo: AddTo | null = args[0] === 'add' && (args[1] === 'mine' || args[1] === 'theirs' || args[1] === 'block') ? args[1] : null;
  /** The rows ticked on the Add page, by key. */
  const ticked = new Set<string>();
  /** The chip and the sorted column of the Add page and of Find a trade. */
  const addView: TableView = { chip: 'All', sort: { key: 'value', up: false } };
  const findView: TableView = { chip: 'All', sort: { key: 'value', up: false } };
  /** The rows ticked on Find a trade, by key, and the offer the window shows. */
  const findTicked = new Set<string>();
  let foundAt = 0;
  const findKeep = new Map<string, number>();
  const openTeam = (id: string) => { if (!busy) { save(); app.go(clubHref(id)); } };
  let compare = false;
  let compareTop = 0;
  let findRule: string | null = null;
  let needsOpen = false;
  let retentionOpen = false;
  let blockTeam = '';
  const myBlock: BlockView = { query: '', sort: 'ovr', ascending: false };
  const otherBlocks: BlockView = { query: '', sort: 'team', ascending: true };
  let busy = false;
  const gone = new Set<number>();
  let seq = 0;
  let pickSeq = 0;

  let v: TradesView;
  try {
    v = await app.client.get({ kind: 'trades', with: null });
  } catch (e) {
    takeCarried();
    root.append(h('h1', null, 'Trades'), h('p', { class: 'trade-rule' }, (e as Error).message));
    return;
  }
  const user = v.mine.id;
  // The deal is kept for this game (this team, seed and season) while the GM looks at a player; a new game or a load drops it (the client does).
  const gameKey = `${user}|${app.summary?.seed ?? ''}|${app.summary?.season ?? ''}`;
  let findOther: TradeTeam | null = null;
  let findQuery = '';
  let addQuery = '';
  let returning = profileReturns.get(app);
  if (returning?.page === 'find' && returning.loaded && !readTradeDraft(app, gameKey)) returning = undefined;
  let pageReturn: typeof returning;
  let releaseSource: (() => void) | undefined;
  // Concurrent route draws can finish out of order. Consume the snapshot
  // on interaction with the mounted page, not in a discarded render.
  if (returning) {
    const snapshot = returning;
    const release = () => { if (profileReturns.get(app) === snapshot) profileReturns.delete(app); };
    // Tabbing through a loaded deal or using Alt+Left leaves the source list intact.
    const loadedDeal = section === 'build' && !addTo && (snapshot.page === 'blocks' || snapshot.page === 'find');
    // Looking at players, expanding team needs or clicking Find again should
    // keep the comparison. Invalidate it when the builder changes the draft.
    if (loadedDeal && snapshot.page === 'find' && snapshot.loaded) releaseSource = release;
    else {
      root.addEventListener('click', release, { capture: true, once: true });
      root.addEventListener('input', release, { capture: true, once: true });
    }
    if (!loadedDeal) root.addEventListener('keydown', release, { capture: true, once: true });
  }
  if (section === 'blocks' && returning?.page === 'blocks' && returning.summary === app.summary) {
    blockTeam = returning.team;
    Object.assign(myBlock, returning.mine);
    Object.assign(otherBlocks, returning.others);
  }
  if (section === 'find' && returning?.page === 'find' && returning.summary === app.summary) {
    pageReturn = returning;
    findOther = returning.other;
    const available = new Set(rowsOf(findOther ?? v.mine).filter(r => r.blocked === undefined).map(r => keyOf(r.asset)));
    for (const key of returning.keys) if (available.has(key)) findTicked.add(key);
    Object.assign(findView, returning.view);
    findQuery = returning.query;
    if (findTicked.size === returning.keys.length) {
      found = returning.offers;
      foundAt = returning.index;
      for (const [id, amount] of returning.retention) findKeep.set(id, amount);
      compare = returning.compare;
      compareTop = returning.top;
    }
  }
  const selection = () => root.querySelector<HTMLElement>('.tr-selection .tr-package');
  const rememberFind = (e: MouseEvent): void => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || !(e.target instanceof Element)) return;
    const link = e.target.closest('a.plink, .tr-pick-team, button[data-act="load"]');
    if (!link || busy) return;
    const slide = link.closest('.tr-found > li');
    const index = slide?.parentElement ? Array.from(slide.parentElement.children).indexOf(slide)
      : Number(link.closest<HTMLElement>('[data-return]')?.dataset.return ?? foundAt);
    profileReturns.set(app, { page: 'find', loaded: link.matches('button[data-act="load"]'), other: findOther, summary: app.summary, pageTop: window.scrollY, keys: [...findTicked], view: { ...findView },
      query: findQuery, stripLeft: selection()?.scrollLeft ?? 0, focusedRow: inspectedRow(e),
      offers: found, index, retention: new Map(findKeep), compare, top: link.closest('.tr-compare')?.scrollTop ?? compareTop });
  };
  /** The deal's own address: its offer, its team, or the plain one. */
  const dealAddress = (): string => (origin !== null ? `#/trades/offer/${origin}` : team === null ? '#/trades' : `#/trades/${team}`);
  /** The address of what is on screen. */
  const here = (): string => (addTo !== null ? `#/trades/add/${addTo}` : section === 'build' ? dealAddress() : `#/trades/${section}`);
  /** The address names what is shown (the deal names its team or offer), so Back from a player's page opens it again (boot writes it only for this page while it is on screen). */
  const say = (): void => { app.replaceAddress?.(here(), root); };
  const save = (): void => { saveTradeDraft(app, gameKey, { team, gives, gets, loaded, origin, labels: [...labels] }); };
  // The same players at different retained salaries are a different proposal.
  const answerDraft = (): string => JSON.stringify([team, origin, loaded, gives, gets]);
  const keep = (): void => { releaseSource?.(); save(); say(); };
  let leaving = false;
  // Never expose a temporary, interactive copy of a tab before the router
  // replaces it. A quick first tap on that copy would lose the new selection.
  function go(to: { section?: Section; add?: AddTo | null }): void {
    save();
    const from = here();
    if (to.section !== undefined) section = to.section;
    addTo = to.add ?? null;
    if (addTo !== null) { ticked.clear(); addQuery = ''; addView.chip = 'All'; addView.sort = { key: 'value', up: false }; }
    const next = here();
    if (next !== from && app.go(next) === true) {
      // Only this browser entry has a deal or block immediately behind it.
      // The in-game Back link from a profile can create a fresh picker entry.
      if (addTo !== null) {
        try {
          if (location.hash === next) history.replaceState({ ...history.state, pickerFrom: from }, '', next);
        } catch { /* restricted history: replace the picker on exit */ }
      }
      leaving = true;
      root.inert = true;
      return;
    }
    paint();
    try { if (window.scrollY > 0) window.scrollTo(0, 0); } catch { /* not every host scrolls */ }
  }
  /** The deal is done with (cleared, made or declined): no draft, and no offer in the address. */
  const drop = (): void => { releaseSource?.(); origin = null; forgetTradeDraft(); say(); };
  const dealOf = (): Deal => ({ from: user, to: team!, gives, gets });
  const refetch = async (t: string | null): Promise<void> => { v = await app.client.get({ kind: 'trades', with: t }); };

  const recheck = async (): Promise<void> => {
    const n = ++seq;
    if (team === null || (gives.length === 0 && gets.length === 0)) { chk = null; return; }
    try {
      const c = await app.client.get({ kind: 'dealCheck', deal: dealOf() });
      if (n === seq) chk = c;
    } catch (e) { if (n === seq) { chk = null; app.status(`Not shown: ${(e as Error).message}`); } }
  };

  const reset = (): void => { gives = []; gets = []; labels.clear(); loaded = null; chk = null; ans = null; found = null; };

  /** Puts a deal (the GM's side first) on the page, with the other team's view. */
  async function loadDeal(t: string, deal: { gives: Asset[]; gets: Asset[] }, lines?: { gives: string[]; gets: string[] }, offer: number | null = null): Promise<void> {
    const away = section !== 'build' || addTo !== null;
    reset();
    team = t;
    gives = deal.gives.map((a) => ({ ...a }));
    gets = deal.gets.map((a) => ({ ...a }));
    deal.gives.forEach((a, i) => { const l = lines?.gives[i]; if (l !== undefined) labels.set(keyOf(a), l); });
    deal.gets.forEach((a, i) => { const l = lines?.gets[i]; if (l !== undefined) labels.set(keyOf(a), l); });
    loaded = offer; origin = offer;
    await refetch(t);
    await recheck();
    // From a tab the deal is a new address (Back returns to the tab); on the deal itself it only renames the address.
    if (away) go({ section: 'build' }); else keep();
  }
  const loadOffer = (o: OfferRow): Promise<void> => loadDeal(o.from, { gives: o.card.deal.gets, gets: o.card.deal.gives }, { gives: o.card.gets, gets: o.card.gives }, o.id);

  // Where the page opens: a deal carried from Talk or the Player page, an offer by its address, a team by its address.
  const carried = takeCarried();
  if (carried !== null) {
    if (returning?.page === 'build') profileReturns.delete(app);
    if (carried.team === null) { gives = carried.gives; await recheck(); } else await loadDeal(carried.team, carried, carried.lines);
  } else {
    // His draft comes back at the plain address, at the address of its own team and at the address of the offer it was worked from; any other address starts fresh.
    const d = readTradeDraft(app, gameKey);
    // The tabs and the Add page never start a fresh deal: the kept one comes back with them.
    const mine = d !== null && (args[0] === undefined || isTab(args[0]) || args[0] === 'add' || (args[0] === 'offer' ? d.origin === Number(args[1]) : d.team === args[0]));
    if (mine) {
      gives = d.gives; gets = d.gets;
      for (const [k, l] of d.labels) labels.set(k, l);
      loaded = d.loaded !== null && v.offers.some((o) => o.id === d.loaded) ? d.loaded : null;
      origin = d.origin;
      if (d.team !== null && v.teams.some((t) => t.id === d.team)) { team = d.team; await refetch(team); }
    } else if (args[0] === 'offer') {
      const o = v.offers.find((x) => x.id === Number(args[1]));
      if (o !== undefined) await loadOffer(o);
    } else if (args[0] !== undefined && v.teams.some((t) => t.id === args[0])) {
      team = args[0]!;
      await refetch(team);
    }
  }
  // The Add page of the other side needs a team: without one it is the deal.
  if (addTo === 'theirs' && team === null) { addTo = null; say(); }

  /** A change to the deal: the deal as it stands is no longer an offer, nor his answer. */
  async function change(edit: () => void, forget = false): Promise<void> {
    edit();
    loaded = null; ans = null; found = null;
    if (forget) drop(); else keep();
    await recheck();
    paint();
  }

  /** One command: its button is off until the reply; the view of the reply is the page's new state. */
  async function run(ask: () => Promise<TradeReply>, after: (r: TradeReply) => void | Promise<void>, keepOther = false): Promise<void> {
    if (busy) return;
    busy = true;
    paint();
    try {
      const r = await ask();
      app.setSummary(r.summary);
      void autosave(r.summary);
      v = keepOther || (team !== null && r.trades.other === null) ? { ...r.trades, other: v.other } : r.trades;
      await after(r);
    } catch (e) {
      app.status(`Not done: ${(e as Error).message}`);
    } finally {
      busy = false;
    }
    await recheck();
    paint();
  }

  // -------------------------------------------------------------------------------------------------------------------
  // Pieces
  // -------------------------------------------------------------------------------------------------------------------

  /** A GM's line with its mark: a yes or no beside it; no mark and no speaker for a rule's words. */
  function said(a: Answer): HTMLElement {
    if (a.said === undefined) return h('p', { class: 'trade-rule', 'data-rule': '' }, a.refused ?? '');
    const s = a.said;
    return h('div', { class: 'tr-said', 'data-msg': s.id },
      a.yes === undefined ? null : h('span', { class: `tr-mark ${a.yes ? 'yes' : 'no'}`, role: 'img', 'aria-label': a.yes ? 'Yes' : 'No' }, a.yes ? '✓' : '✕'),
      h('p', { class: 'tr-line voice-text' }, wordsOf(live(s))));
  }

  const rowOf = (a: Asset, t: TradeTeam | null): AssetRow | undefined => rowsOf(t).find((r) => keyOf(r.asset) === keyOf(a));

  /** A man on a block, as a row that loads him. */
  function blockRow(b: { id: string; name: string; line: string; wants: string }, t: string, player?: HTMLElement): HTMLElement {
    const button = h('button', {
      type: 'button', class: 'tr-row', 'data-act': 'load', 'data-block': b.id, 'data-team': t,
      onclick: () => { if (!busy) void loadDeal(t, { gives: [], gets: [{ kind: 'player', id: b.id }] }, { gives: [], gets: [b.name] }).then(paint); },
    });
    const wants = h('span', { class: 'badge' }, b.wants);
    if (!player) return pressRow({ kind: 'player', id: b.id }, b.name, b.line, h('span', { class: 'tr-row-side' }, teamHead(t, 'tr-code'), wants), button);
    button.setAttribute('aria-label', [b.name, shortName(t), b.line, b.wants].join(', '));
    return h('li', { class: 'tr-item has-name' }, h('div', { class: 'tr-content' }, player, wants), button);
  }

  /** One side of the deal: its assets with values, the removes, the kept-salary choice, the list to add from. */
  function dealBox(side: 'mine' | 'theirs'): HTMLElement {
    const mine = side === 'mine';
    const assets = mine ? gives : gets;
    const t = mine ? v.mine : v.other;
    const value = chk === null ? 0 : mine ? chk.give : chk.get;
    const set = (a: Asset[]): void => { if (mine) gives = a; else gets = a; };
    const marks = chk === null ? null : mine ? chk.rows.gives : chk.rows.gets;
    const list = h('ul', { class: 'tr-assets' }, ...assets.map((a, i) => {
      const row = rowOf(a, t);
      const mark = marks !== null && marks.length === assets.length ? marks[i] : undefined;
      const text = row?.text ?? labels.get(keyOf(a)) ?? '';
      const bio = a.kind === 'pick' ? null : row?.player ? [playerPositions(row).join('/'), row.player.age, row.player.ovr + ' OVR'].join(' · ') : row?.sub;
      const keep = a.kind === 'player' ? (a.keep ?? 0) : null;
      const worth = mark?.value ?? row?.value;
      const term = a.kind === 'pick' ? a.original : row?.player?.years ? row.player.years + (row.player.years === 1 ? ' yr' : ' yrs') : '—';
      return h('li', { class: 'tr-asset', 'data-key': keyOf(a) },
        h('div', { class: 'tr-piece' },
          h('b', null, a.kind === 'pick' ? `${a.year} ${ordinal(a.round)} round` : assetName(a, text)),
          h('span', { class: 'muted num tr-sub' },
            bio ? h('span', null, bio) : null,
            row?.medical ? h('strong', { class: 'loss' }, row.medical) : null,
            worth === undefined ? null : h('span', { class: 'tr-worth' }, 'Value ',
              h('em', { class: 'num' }, overMark(mark?.over ?? row?.over), String(worth))),
            keep ? h('strong', { class: 'tr-kept' }, `${Math.round(keep * 100)}% retained`) : null)),
        h('span', { class: 'tr-term', title: a.kind === 'pick' ? 'Original team' : 'Term' }, a.kind === 'pick' ? pickTeam(a.original, openTeam) : term),
        h('span', { class: 'tr-hit', title: 'Cap hit' }, row?.player?.salary ? capM(row.player.salary) : '—'),
        h('button', { type: 'button', class: 'mini', 'data-act': 'remove', 'data-side': side, 'aria-label': `Remove ${text}`, disabled: busy, onclick: () => { void change(() => set(assets.filter((x) => keyOf(x) !== keyOf(a)))); } }, '×'),
        keep === null ? null : h('label', { class: 'tr-retain' },
          'Retain salary',
          h('select', {
            'data-act': 'keep', 'aria-label': `Salary kept on ${text}`, disabled: busy,
            onchange: (e: Event) => { const k = Number((e.currentTarget as HTMLSelectElement).value) / 100; void change(() => set(assets.map((x) => (keyOf(x) === keyOf(a) ? withKeep(x, k) : x)))); },
          }, ...([['0', 'None'], ['25', '25%'], ['50', '50%']] as const).map(([val, label]) => h('option', { value: val, selected: Number(val) === Math.round(keep * 100) }, label)))));
    }));
    const used = mine ? chk?.cap.mine : chk?.cap.other;
    return h('div', { class: `tr-box ${mine ? 'mine' : 'theirs'}` },
      h('div', { class: mine ? 'tr-side-head' : 'tr-side-head tr-other' },
        t ? logoMark(t.id, 'l') : null,
        h('div', { class: 'tr-identity' },
          h('h2', null, mine ? 'You give' : 'You get'),
          mine ? h('strong', { class: 'tc-name' }, shortName(user)) : teamStepper(true),
          t ? h('span', { class: 'mono-line tr-standing' }, standingOf(t.id)) : null),
        team === null ? null : h('a', { href: `#/trades/add/${side}`, class: 'tr-add', 'data-act': mine ? 'add-mine' : 'add-theirs', onclick: (e: Event) => { e.preventDefault(); if (!busy) go({ add: side }); } }, '+ Add')),
      h('div', { class: 'tr-asset-labels' }, h('span', null, 'Player / pick'), h('span', null, 'Term'), h('span', null, 'Cap hit')),
      list,
      h('div', { class: 'tr-package-total sr-only' }, 'Value ', h('span', { class: 'tr-val' }, String(value))),
      t === null ? null : capLine(t, used ?? null));
  }

  /** The marker is today's commitment. The fill includes the trade and any money held for offers. */
  function capLine(t: TradeTeam, used: [number, number] | null): HTMLElement {
    const after = t.capSpace - (used === null ? 0 : used[1] - used[0]);
    const limit = t.capLimit;
    const position = (room: number): string => `${Math.min(100, Math.max(0, 100 * (limit - room) / limit))}%`;
    const fill = h('span', { class: 'tr-payroll' });
    const marker = h('span', { class: 'tr-current' });
    fill.style.width = position(after);
    marker.style.left = position(t.capSpace);
    return h('div', { class: 'tr-budget' },
      h('div', { class: 'tr-cap', 'data-team': t.id }, teamHead(t.id, 'tr-code'), h('span', { class: 'tr-cap-k' }, 'Cap space after'),
        h('span', { class: 'num' }, `${capRoom(t.capSpace)} → `, h('span', { class: after < 0 ? 'loss' : 'win' }, capRoom(after)))),
      h('div', { class: `tr-meter${after < 0 ? ' over' : ''}`, 'aria-hidden': 'true' }, fill, marker),
      h('div', { class: 'tr-cap' }, h('span', { class: 'tr-cap-k' }, 'Committed'),
        h('span', { class: 'num' }, `${capM(limit - after, 1)} / ${capM(limit, 1)}`),
        after < 0 ? h('strong', { class: 'loss' }, `${capRoom(-after, 3)} over`) : null));
  }

  /** The balance band: what you give, what you get, the difference and the bar. */
  function balance(): HTMLElement {
    const give = chk?.give ?? 0, get = chk?.get ?? 0, diff = get - give;
    // A smaller liability is the stronger side when both packages have negative value.
    const total = Math.abs(give) + Math.abs(get);
    const share = total === 0 ? 50 : Math.round(50 * (1 - diff / total));
    const mark = h('div', { class: `tr-diff ${diff > 0 ? 'win' : diff < 0 ? 'loss' : ''}`, 'data-diff': String(diff) }, diff > 0 ? `${signed(diff)} FOR YOU` : signed(diff));
    const bar = h('div', { class: 'tr-bar', 'aria-hidden': 'true' }, h('u', { class: 'give' }), h('u', { class: 'get' }));
    (bar.firstChild as HTMLElement).style.width = `${share}%`;
    (bar.lastChild as HTMLElement).style.width = `${100 - share}%`;
    return h('div', { class: 'tr-balance' },
      h('span', { class: 'tr-balance-label' }, 'Value'),
      h('div', { class: 'tr-balance-row' },
        h('div', null, h('span', { class: 'mono-line' }, v.mine.id), h('b', { class: 'num tr-big', 'data-give': '' }, String(give))),
        mark,
        h('div', { class: 'tr-right' }, h('span', { class: 'mono-line' }, v.other?.id ?? 'You get'), h('b', { class: 'num tr-big', 'data-get': '' }, String(get)))),
      bar);
  }

  /** His answer under the buttons: his line with its mark, the counter with "Add it", the packages as cards with "Load", the men he is moving. */
  function answerBox(a: Answer): HTMLElement {
    const t = v.other;
    return h('div', { class: 'tr-answer', 'data-kind': a.kind },
      said(a),
      a.counter === undefined ? null : h('div', { class: 'tr-counter' }, h('span', null, assetName(a.counter.asset, a.counter.text, openTeam)), h('em', { class: 'num' }, String(a.counter.value)),
        h('button', { type: 'button', 'data-act': 'take-counter', disabled: busy, onclick: () => { const c = a.counter!; void change(() => { gives = [...gives, c.asset]; labels.set(keyOf(c.asset), c.text); }); } }, 'Add it')),
      a.packages === undefined || a.packages.length === 0 ? null : h('ul', { class: 'tr-packages' }, ...a.packages.map((c) => h('li', null, tradeCard(c, { team: openTeam,
        load: () => { if (!busy && team !== null) void loadDeal(team, c.deal, { gives: c.gives, gets: c.gets }).then(paint); },
      }, { busy })))),
      a.kind === 'moving' && t !== null && a.men !== undefined && a.men.length > 0
        ? h('ul', { class: 'tr-men' }, ...a.men.map((m) => blockRow({ ...m, line: t.block.find((b) => b.id === m.id)?.line ?? rowOf({ kind: 'player', id: m.id }, t)?.sub ?? '' }, t.id))) : null);
  }

  /** The team he is going to, while its view is on the way (so the arrows step on from it). */
  let wanted: string | null | undefined;
  /**
   * To another team: his side of the deal stays (with its kept-salary choices); the other team's goes, and so does the link to a loaded offer.
   * On the Add page of their side it shows the new team's players (and leaving it no longer steps back to the old team's deal).
   */
  function switchTeam(next: string | null): void {
    const n = ++pickSeq;
    wanted = next;
    void (async () => {
      let fresh: TradesView;
      try { fresh = await app.client.get({ kind: 'trades', with: next }); } catch (err) {
        if (n === pickSeq) { wanted = undefined; app.status(`Not done: ${(err as Error).message}`); paint(); }
        return;
      }
      if (n !== pickSeq) return;
      v = fresh; team = next; wanted = undefined;
      for (const a of gets) labels.delete(keyOf(a));
      gets = []; loaded = null; origin = null; chk = null; ans = null; found = null;
      if (addTo === 'theirs') { ticked.clear(); addQuery = ''; addView.chip = 'All'; addView.sort = { key: 'value', up: false }; }
      keep();
      await recheck();
      if (n === pickSeq) paint();
    })().catch((err: unknown) => { wanted = undefined; app.status(`Not done: ${(err as Error).message}`); paint(); });
  }
  /** Step through the list in either direction. Keep the two buttons together on the team card. */
  function teamStepper(inCard = false): HTMLElement {
    const ids = v.teams.map((x) => x.id);
    const at = (): string | null => (wanted !== undefined ? wanted : team);
    const sel = h('select', {
      'data-act': 'team', 'aria-label': 'Team', disabled: busy,
      onchange: (e: Event) => { const id = (e.currentTarget as HTMLSelectElement).value; switchTeam(id === '' ? null : id); },
    }, h('option', { value: '' }, 'Choose a team'), ...v.teams.map((x) => h('option', { value: x.id, selected: x.id === at() }, x.name))) as HTMLSelectElement;
    const step = (by: 1 | -1): void => {
      if (ids.length === 0) return;
      const i = ids.indexOf(at() ?? '');
      const next = ids[i === -1 ? (by === 1 ? 0 : ids.length - 1) : (i + by + ids.length) % ids.length]!;
      sel.value = next;
      switchTeam(next);
    };
    const prev = h('button', { type: 'button', class: 'tr-step', 'data-act': 'team-prev', 'aria-label': 'Previous team', disabled: busy, onclick: () => step(-1) }, '\u2039');
    const next = h('button', { type: 'button', class: 'tr-step', 'data-act': 'team-next', 'aria-label': 'Next team', disabled: busy, onclick: () => step(1) }, '\u203a');
    if (!inCard) return h('div', { class: 'tr-team-step' }, prev, sel, next);
    return h('div', { class: 'tr-team-step' },
      h('span', { class: 'tr-team-choice' },
        h('strong', { class: 'tc-name', 'aria-hidden': 'true' }, v.other ? shortName(v.other.id) : 'Choose team'), sel),
      prev, next);
  }

  /** The deal as the middle column draws it. */
  function dealSection(): HTMLElement {
    const t = v.other;
    const offer = loaded === null ? null : v.offers.find((o) => o.id === loaded) ?? null;
    const empty = gives.length === 0 && gets.length === 0;
    const onlyHis = gets.length === 1 && gets[0]!.kind === 'player' && gives.length === 0;
    const problem = !v.open ? 'Window closed' : chk?.problem ?? null;
    const blocksClause = chk?.problem === 'He will not waive';
    const canPropose = team !== null && !empty && problem === null && !busy;
    const buttons = [
      offer !== null && !gone.has(offer.id)
        ? h('button', { type: 'button', class: 'primary', 'data-act': 'accept', disabled: busy || !v.open || problem !== null, onclick: () => acceptOffer(offer) }, 'Accept')
        : h('button', { type: 'button', class: 'primary', 'data-act': 'propose', disabled: !canPropose, onclick: () => { if (canPropose) void propose(); } }, 'Propose trade'),
      onlyHis ? h('button', { type: 'button', 'data-act': 'ask', disabled: busy, onclick: () => ask() }, 'What would it take?') : null,
      team === null ? null : h('button', { type: 'button', 'data-act': 'moving', disabled: busy, onclick: () => moving() }, 'Who are you moving?'),
      offer === null ? null : h('button', { type: 'button', 'data-act': 'decline', disabled: busy, onclick: () => declineOffer(offer) }, 'Decline'),
      h('button', { type: 'button', 'data-act': 'clear', disabled: busy, onclick: () => { void change(() => { gives = []; gets = []; labels.clear(); }, true); } }, 'Clear'),
    ];
    const boxes = h('div', { class: 'tr-boxes', id: 'trade-sides' }, dealBox('mine'), dealBox('theirs'));
    const kept = h('div', { class: 'tr-cap', 'data-kept': '' }, h('span', { class: 'tr-cap-k' }, 'Kept contracts'), h('span', { class: 'num' }, `${v.kept.used} of ${v.kept.max}`));
    const retention = h('button', {
      type: 'button', 'data-act': 'retention', 'aria-controls': boxes.id,
      onclick: () => {
        retentionOpen = !retentionOpen;
        showRetention();
        if (retentionOpen) boxes.querySelector<HTMLSelectElement>('[data-act=keep]')?.focus();
      },
    }, 'Salary retention');
    function showRetention(): void {
      retention.setAttribute('aria-expanded', String(retentionOpen));
      kept.hidden = !retentionOpen;
      for (const label of boxes.querySelectorAll<HTMLElement>('.tr-retain')) label.hidden = !retentionOpen;
    }
    showRetention();
    const panel = h('section', { class: 'tr-deal panel' },
      boxes,
      chk === null || chk.clause.length === 0 ? null : h('div', { class: 'tr-clauses' }, ...chk.clause.map((c) => h('div', { class: `tr-clause${blocksClause ? ' blocks' : ''}`, 'data-clause': '' }, h('b', null, c.name), h('span', null, c.text)))),
      h('div', { class: 'tr-caps' }, retention,
        kept,
        h('details', { open: needsOpen, ontoggle: (e: Event) => { needsOpen = (e.currentTarget as HTMLDetailsElement).open; } },
          h('summary', null, 'Team needs'),
          h('div', { class: 'tr-columns' }, needsSection(v.mine, 'What you need', 'me'),
            t === null ? null : needsSection(t, `What ${shortName(t.id)} needs`, 'them'))),
        balance()),
      problem === null ? null : h('p', { class: 'trade-rule tr-problem', 'data-problem': '' }, problem),
      h('div', { class: 'tr-buttons' }, ...buttons),
      ans === null ? null : answerBox(ans));
    const answer = ans;
    if (answer && (answer.kind === 'ask' || answer.kind === 'moving' || (answer.kind === 'propose' && !answer.yes))) {
      const summary = app.summary;
      panel.addEventListener('click', e => {
        if (busy || ans !== answer || summary !== app.summary || !isPlainClick(e) ||
            !(e.target instanceof Element) || !e.target.closest('a.plink, .tr-pick-team')) return;
        profileReturns.set(app, { page: 'build', summary, pageTop: window.scrollY, draft: answerDraft(), answer });
      }, true);
    }
    return panel;
  }

  function offerStatus(card: CardView, lapsed: boolean) {
    if (lapsed) return stateMark('lapsed');
    return card.stale ? h('small', null, 'Unavailable') : stateMark('open', card.left);
  }

  function offerSide(label: string, lines: string[]): HTMLElement {
    return h('span', { class: 'tr-offer-side' },
      h('span', { class: 'tr-offer-label' }, label),
      ...(lines.length ? lines : ['—']).map(line => h('span', { class: 'tr-offer-piece' }, line)));
  }

  // Incoming offers are written from the other GM's perspective. Find
  // packages are written from ours. Keep the return on the same side.
  function compareOffers(list: Found, incoming?: OfferRow[]): HTMLElement {
    const sum = (values: number[] | undefined) => values?.reduce((total, value) => total + value, 0);
    const number = (value: number | undefined, cls: string) =>
      h('span', { class: cls + ' num' + (value !== undefined && value < 0 ? ' loss' : '') }, value === undefined ? '—' : String(value));
    const side = (title: string, assets: Asset[], names: string[], values: number[] | undefined) =>
      h('div', { class: 'tr-compare-side' }, h('b', null, title + ' · ' + names.length),
        h('ul', null, names.length ? null : h('li', { class: 'faint' }, 'Future considerations'), ...names.map((name, i) => h('li', null,
          h('span', { class: 'tr-compare-name' }, assetName(assets.length === names.length ? assets[i] : undefined, name, openTeam)),
          number(values?.[i], 'tr-compare-value')))),
        h('div', { class: 'tr-compare-total' }, h('b', null, 'Total value'), number(sum(values), 'tr-compare-sum')));
    return h('ol', { class: 'tr-compare', 'aria-label': 'All offers', tabindex: '0' },
      ...list.map(({ team: partner, card, draft }, i) => {
        const offer = incoming?.[i];
        const mine = card.deal.from === user;
        const out = mine ? 'gives' : 'gets';
        const back = mine ? 'gets' : 'gives';
        const lapsed = offer && gone.has(offer.id);
        const complete = (key: 'gives' | 'gets') => {
          const prices = card.values?.[key];
          return prices && prices.length === card.deal[key].length && prices.length === card[key].length &&
            prices.every(Number.isFinite);
        };
        const values = !lapsed && !card.stale && complete('gives') && complete('gets') ? card.values : undefined;
        const receive = sum(values?.[back]), send = sum(values?.[out]);
        const diff = receive === undefined || send === undefined ? undefined : receive - send;
        return h('li', { 'data-return': i, 'data-team': partner },
          h('div', { class: 'tr-source' }, teamHead(partner),
            offer ? offerStatus(card, !!lapsed) : card.stale ? h('small', null, 'Unavailable') : draft ? h('small', null, 'Draft') : null,
            diff === undefined ? null : h('span', { class: 'tr-compare-net num' + (diff > 0 ? ' win' : diff < 0 ? ' loss' : '') }, 'Net ', signed(diff))),
          side('You receive', card.deal[back], offerLines(card, back), values?.[back]),
          side('You send', card.deal[out], offerLines(card, out), values?.[out]),
          h('button', { type: 'button', class: 'mini', 'data-act': 'load', disabled: busy || lapsed || card.stale,
            'aria-label': 'Load offer ' + (i + 1) + ' · ' + shortName(partner),
            onclick: () => {
              if (busy) return;
              void (offer ? loadOffer(offer) : loadDeal(partner, card.deal, card)).then(paint);
            } }, 'Load'));
      }));
  }

  function offersSection(): HTMLElement {
    const comparing = args[0] === 'offers' && args[1] === 'compare' && v.offers.length > 0;
    if (comparing) {
      const list = compareOffers(v.offers.map(o => ({ team: o.from, teamName: o.fromName, card: o.card })), v.offers);
      if (section === 'offers' && returning?.page === 'compare' && returning.summary === app.summary) {
        pageReturn = returning;
        returning = undefined;
      }
      list.addEventListener('click', e => {
        if (busy || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey ||
            !(e.target instanceof Element) || !e.target.closest('a.plink, .tr-pick-team')) return;
        profileReturns.set(app, { page: 'compare', summary: app.summary, pageTop: window.scrollY });
      }, true);
      return h('section', { class: 'tr-offers panel' },
        h('div', { class: 'tr-compare-head' }, h('h2', null, `Offers to you · ${v.offers.length}`),
          h('a', { href: '#/trades/offers' }, 'Details')), list);
    }
    return h('section', { class: 'tr-offers panel' }, h('h2', null, `Offers to you · ${v.offers.length}`),
      v.offers.length > 1 ? h('a', { class: 'tr-compare-link', href: '#/trades/offers/compare' }, 'Compare all') : null,
      v.offers.length === 0 ? h('p', { class: 'muted' }, 'No active offers') : h('ul', { class: 'tr-list' }, ...v.offers.map((o) => {
        return h('li', null, h('button', {
          type: 'button', class: `tr-offer${loaded === o.id ? ' on' : ''}`, 'data-act': 'offer-open', 'data-offer': o.id, 'data-msg': o.said === null ? null : o.said.id, 'aria-pressed': String(loaded === o.id), disabled: busy,
          onclick: () => { void loadOffer(o).then(paint); },
        }, h('span', { class: 'tr-offer-head' }, teamHead(o.from), offerStatus(o.card, gone.has(o.id))),
        h('span', { class: 'tr-offer-sides' },
          offerSide('You receive', offerLines(o.card, 'gives')), offerSide('You send', offerLines(o.card, 'gets'))),
        h('span', { class: 'muted tr-gm-name' }, o.gm),
        h('span', { class: 'tr-line voice-text' }, o.said === null ? '' : wordsOf(live(o.said)))));
      })));
  }

  // Keep the same zero point when filtering, sorting or adding to the block.
  function valueScale(t: TradeTeam | AssetRow[]) {
    const values = (Array.isArray(t) ? t : rowsOf(t)).map(r => r.value);
    const low = Math.min(0, ...values);
    const span = Math.max(1, Math.max(0, ...values) - low);
    return { zero: -100 * low / span, span };
  }

  function assetValue(r: AssetRow, scale: { zero: number; span: number }): HTMLElement {
    const bar = h('i');
    const rail = h('span', { class: 'tr-vbar', 'aria-hidden': 'true' }, bar);
    const width = 100 * Math.abs(r.value) / scale.span;
    rail.style.setProperty('--zero', scale.zero + '%');
    bar.style.width = width + '%';
    bar.style.marginLeft = (r.value < 0 ? scale.zero - width : scale.zero) + '%';
    return h('span', { class: 'tr-add-value num' + (r.value < 0 ? ' negative' : '') }, rail, overMark(r.over), String(r.value));
  }

  // Both lists use the same column widths. Small screens put labels next to the numbers.
  function blockHead(mine: boolean, sortBy?: (key: string) => void): HTMLElement {
    const heading = (key: string, label: string) => {
      if (!sortBy) return h('span', null, label);
      return h('button', { type: 'button', 'data-metric': key, onclick: () => sortBy(key) }, label);
    };
    return h('div', { class: 'tr-market-head' },
      ...cols.map(c => heading(c.key, c.label)), mine ? null : heading('wants', 'Asking price'));
  }

  function blockPlayer(row: AssetRow, team: string, scale: ReturnType<typeof valueScale>): HTMLElement {
    const p = row.player;
    const name = assetName(row.asset, row.text);
    if (name instanceof HTMLElement) name.classList.add('tr-name');
    return h('div', { class: 'tr-market-player' },
      playerThumbnail(team, row.player?.photo, 'tr-portrait'),
      h('div', { class: 'tr-row-main' }, h('b', null, name), row.medical ? h('small', { class: 'loss' }, row.medical) : null, teamHead(team, 'tr-code')),
      assetValue(row, scale),
      p ? h('div', { class: 'tr-market-stats num' },
        h('span', null, playerPositions(row).join('/')),
        h('span', null, h('small', null, 'Age '), String(p.age)),
        h('strong', null, h('small', null, 'OVR '), String(p.ovr)),
        h('span', null, p.potential ? potStars(p.potential.stars, p.potential) : '—'),
        h('span', { class: 'tr-market-contract' },
          h('span', null, p.salary ? money(p.salary) : '—'),
          h('span', null, p.years ? p.years + ' yr' : '—')),
        h('span', { class: 'tr-market-points' },
          ...([['G', p.g], ['A', p.a], ['PTS', p.pts]] as const).map(([label, stat]) =>
            h('span', null, p.pos === 'G' ? '—' : String(stat), h('small', null, ' ' + label))))) :
        h('span', { class: 'tr-market-sub' }, row.sub));
  }

  function tradeBlock(): HTMLElement {
    // Use all eligible roster values so removing or filtering a listing never moves zero.
    const scale = valueScale([...v.mine.players, ...v.blocks.map(b => b.row)]);
    return h('div', { class: 'tr-columns' }, blockSection(scale, true), blockSection(scale, false));
  }

  function blockSection(scale: ReturnType<typeof valueScale>, mine: boolean): HTMLElement {
    const view = mine ? myBlock : otherBlocks;
    const title = mine ? 'Your trade block' : 'On other blocks';
    const header = h('div', { class: 'panel-head' }, h('h2', null, title));
    const panel = h('section', { class: mine ? 'tr-block panel' : 'tr-others panel' }, header);
    if (mine) {
      header.append(h('a', { href: '#/trades/add/block', class: 'link', 'data-act': 'block-add',
        onclick: (e: Event) => { e.preventDefault(); if (!busy) go({ add: 'block' }); } }, '+ Add'));
      if (!v.myBlock.length) return panel;
    } else {
      const teams = [...new Set(v.blocks.map(b => b.team))].sort((a, b) => shortName(a).localeCompare(shortName(b)));
      header.append(h('select', { 'aria-label': 'Filter by team', 'data-filter': '',
        onchange: (e: Event) => { blockTeam = (e.currentTarget as HTMLSelectElement).value; paint(); } },
        h('option', { value: '' }, 'All'), ...teams.map(id => h('option', { value: id, selected: id === blockTeam }, shortName(id)))));
    }
    const shown = mine ? v.mine.players.flatMap(row => row.asset.kind === 'player' && v.myBlock.includes(row.asset.id)
      ? [{ team: v.mine.id, row, id: row.asset.id, name: row.text, line: row.sub, wants: '' }] : [])
      : v.blocks.filter(b => !blockTeam || b.team === blockTeam);
    const controls = !mine || shown.length > 1 || !!view.query;
    const render = (b: TradesView['blocks'][number]) => {
      const player = blockPlayer(b.row, b.team, scale);
      if (!mine) return blockRow(b, b.team, player);
      return h('li', { class: 'tr-block-row' }, player,
        h('button', { type: 'button', class: 'mini', 'data-act': 'block-remove', 'data-id': b.id,
          'aria-label': `Take ${b.name} off the block`, disabled: busy,
          onclick: () => void run(() => app.client.tradeBlock(b.id, false), r => { if (r.refused !== undefined) app.status(r.refused); }, true) }, '×'));
    };
    const list = h('ul', { class: 'tr-list' });
    const head = blockHead(mine, !controls ? undefined : key => changeOrder(key, key === view.sort ? !view.ascending : ascendingByDefault(key)));
    const scroll = h('div', { class: 'tr-scroll tr-market-table', tabindex: '0', role: 'region', 'aria-label': mine ? title : 'Other blocks' }, head, list);
    const empty = h('div', { role: 'status' });
    const filter = (): void => {
      const terms = normalize(view.query).trim().split(/\s+/);
      const matches = shown.filter((b) => {
        const label = normalize([b.name, b.team, shortName(b.team), b.line, b.wants, ...playerPositions(b.row)].join(' '));
        return terms.every((term) => label.includes(term));
      });
      const metric = cols.find(c => c.key === view.sort);
      const key = (b: typeof matches[number]) => view.sort === 'team' ? shortName(b.team) : view.sort === 'wants' ? b.wants : metric?.of(b.row) ?? b.name;
      matches.sort((a, b) => {
        const x = key(a), y = key(b);
        const diff = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
        return (view.ascending ? diff : -diff) || a.name.localeCompare(b.name);
      });
      list.replaceChildren(...matches.map(render));
      scroll.hidden = matches.length === 0;
      empty.textContent = matches.length ? '' : shown.length ? 'No matches' : 'No listings';
    };
    filter();
    if (!controls) { panel.append(scroll); return panel; }
    const direction = h('button', { type: 'button', 'aria-label': mine ? 'Reverse your block order' : 'Reverse block order' });
    const ascendingByDefault = (key: string) => ['team', 'name', 'wants', 'pos'].includes(key);
    function updateSort() {
      sort.value = view.sort;
      direction.textContent = view.ascending ? '↑' : '↓';
      direction.title = view.ascending ? 'Ascending' : 'Descending';
      for (const button of head.querySelectorAll('button')) {
        button.setAttribute('aria-pressed', String(button.dataset.metric === view.sort));
        button.title = button.dataset.metric === view.sort ? direction.title : 'Sort by ' + button.textContent;
        button.setAttribute('aria-label', button.textContent + (button.dataset.metric === view.sort ? ', ' + direction.title : ''));
      }
    }
    function changeOrder(key: string, ascending: boolean) {
      view.sort = key;
      view.ascending = ascending;
      updateSort();
      filter();
      scroll.scrollTop = 0;
    }
    direction.onclick = () => changeOrder(view.sort, !view.ascending);
    const metrics = mine ? cols : [{ key: 'team', label: 'Team' }, ...cols, { key: 'wants', label: 'Asking price' }];
    const sort = h('select', {
      'aria-label': mine ? 'Sort your block' : 'Sort other blocks',
      onchange: () => changeOrder(sort.value, ascendingByDefault(sort.value)),
    }, ...metrics
      .map(({ key, label }) => h('option', { value: key, selected: view.sort === key }, label)));
    updateSort();
    panel.append(h('div', { class: 'tr-block-tools' }, h('input', {
      type: 'search', placeholder: mine ? 'Player or position' : 'Player, team or asking price',
      'aria-label': mine ? 'Search your block' : 'Search other blocks',
      style: 'width:100%;min-width:0;box-sizing:border-box', value: view.query,
      oninput: (e: Event) => { view.query = (e.currentTarget as HTMLInputElement).value; filter(); scroll.scrollTop = 0; },
    }), sort, direction), empty, scroll);
    return panel;
  }

  // Keep checked assets visible and removable even when filtered out of the list.
  function selectionStrip(t: TradeTeam, keys: Set<string>, controls?: (row: AssetRow) => HTMLElement | null, onRemove?: () => void) {
    const node = h('div', { class: 'tr-package', role: 'group', 'aria-label': 'Selected assets' });
    const refresh = (): void => {
      node.replaceChildren(...rowsOf(t).filter(r => keys.has(keyOf(r.asset))).map((r, index) => {
        const remove = h('button', { type: 'button', class: 'mini', disabled: busy, 'aria-label': 'Remove ' + r.text,
          onclick: (event: Event) => {
            // A tap on the last asset must not open the phone keyboard.
            const keyboard = event instanceof MouseEvent && event.detail === 0 && document.activeElement === remove;
            keys.delete(keyOf(r.asset));
            onRemove?.();
            paint();
            if (!keyboard) return;
            // Keep keyboard editing in the strip, even when the row is filtered out.
            const buttons = selection()?.querySelectorAll('button');
            const next = buttons?.[index] ?? buttons?.[index - 1] ?? root.querySelector<HTMLInputElement>('.tr-selection input[type=search]');
            next?.focus({ preventScroll: true });
            next?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
          } }, r.text, ' ×');
        const extra = controls?.(r);
        return extra ? h('div', { class: 'tr-find-retain' }, remove, extra) : remove;
      }));
    };
    return { node, refresh };
  }

  /** Find a trade: his players, prospects and picks to tick, one button, and the teams' offers in a window that steps through them. */
  // Searching another roster is independent of the builder until Load.
  async function preview(request: () => Promise<void>): Promise<void> {
    if (busy) return;
    busy = true;
    paint();
    try { await request(); }
    catch (e) { app.status(String((e as Error).message)); }
    finally { busy = false; paint(); }
  }

  function findTeam(): HTMLElement {
    const current = findOther?.id ?? '';
    const teams = v.teams.slice().sort((a, b) => a.name.localeCompare(b.name));
    return h('label', { class: 'tr-find-team' }, logoMark(current || user, 'm'), h('span', null, 'Browse'),
      h('select', { 'aria-label': 'Find assets from', 'data-act': 'find-team', disabled: busy,
        onchange: (e: Event) => {
          const next = (e.currentTarget as HTMLSelectElement).value;
          if (next === current) return;
          void preview(async () => {
            findOther = next ? (await app.client.get({ kind: 'trades', with: next })).other : null;
            findTicked.clear();
            findKeep.clear();
            findView.chip = 'All';
            findQuery = '';
            found = null;
            findRule = null;
            foundAt = 0;
          });
        },
      }, h('option', { value: '', selected: !current }, 'My team · ' + user),
      ...teams.map(c => h('option', { value: c.id, selected: c.id === current }, shortName(c.id)))));
  }

  function findSection(): HTMLElement {
    const t = findOther ?? v.mine;
    const done = h('button', { type: 'button', class: 'primary', 'data-act': 'find' });
    const rule = findRule === null ? null : h('p', { class: 'trade-rule', 'data-rule': '' }, findRule);
    const clearRule = () => { findRule = null; rule?.remove(); };
    const selected = selectionStrip(t, findTicked, row => {
      const buying = t.id !== user;
      if (!row.player?.salary) return null;
      const key = keyOf(row.asset);
      const cost = h('span', { class: 'num' });
      const menu = h('select', { 'aria-label': 'Retain on ' + row.text, disabled: busy },
        ...(buying ? ['0%', '25%', '50%'] : ['Auto', '0%', '25%', '50%']).map(label => h('option', { value: label }, label)));
      const update = () => {
        const pct = findKeep.get(key);
        cost.textContent = pct ? capM(row.player!.salary * pct) : '';
      };
      menu.value = findKeep.has(key) ? findKeep.get(key)! * 100 + '%' : buying ? '0%' : 'Auto';
      menu.onchange = () => {
        clearRule();
        if (menu.value === 'Auto') findKeep.delete(key);
        else findKeep.set(key, parseInt(menu.value, 10) / 100);
        update();
      };
      update();
      return h('label', null, h('span', null, buying ? t.id + ' keeps' : 'Retain', cost), menu);
    }, clearRule);
    const count = (): void => {
      done.textContent = findTicked.size ? 'Find · ' + findTicked.size : 'Find';
      (done as HTMLButtonElement).disabled = !findTicked.size || busy;
      for (const key of findKeep.keys()) if (!findTicked.has(key)) findKeep.delete(key);
      selected.refresh();
    };
    count();
    done.addEventListener('click', () => {
      const assets = rowsOf(t).filter((r) => findTicked.has(keyOf(r.asset))).map((r) => r.asset);
      if (assets.length === 0) return;
      if (t.id !== user) {
        const targets = assets.map(a => withKeep(a, findKeep.get(keyOf(a)) ?? 0));
        void preview(async () => {
          const result = await app.client.get({ kind: 'tradeTargets', team: t.id, assets: targets });
          findRule = result.refused ?? null;
          const cards = result.compensated ? [result.compensated, ...result.cards] : result.cards;
          found = findRule ? null : cards.map(card => ({ team: t.id, teamName: t.name, card }));
          foundAt = 0;
        });
        return;
      }
      // Until the league prices fixed retention, its quotes stay intact.
      // A different percentage prepares a user draft, never an accepted bid.
      void run(() => app.client.findTrade(assets), async (r) => {
        // Offers with the same outgoing package share our staff's valuation.
        const prices = new Map<string, Promise<number[] | undefined>>();
        found = r.refused !== undefined ? null : await Promise.all((r.found ?? []).map(async f => {
          let draft = false;
          const outgoing = f.card.deal.gives.map(a => {
            const rate = findKeep.get(keyOf(a));
            if (a.kind !== 'player' || rate === undefined || rate === (a.keep ?? 0)) return a;
            draft = true;
            return withKeep(a, rate);
          });
          const deal = { ...f.card.deal, gives: outgoing };
          let values = f.card.values;
          if (draft) {
            const key = JSON.stringify(outgoing);
            if (!prices.has(key)) {
              prices.set(key, app.client.get({ kind: 'dealCheck', deal })
                .then(check => check.rows.gives.map(row => row.value)).catch(() => undefined));
            }
            const gives = await prices.get(key);
            values = gives && values ? { gives, gets: values.gets } : undefined;
          }
          return { ...f, draft, card: { ...f.card, deal, values } };
        }));
        findRule = r.refused ?? null;
        foundAt = 0;
      }, true);
    });
    const empty = h('div', { role: 'status', class: 'muted' });
    const search = h('input', { type: 'search', placeholder: 'Player, prospect or pick',
      'aria-label': 'Search trade assets', value: findQuery });
    const panel = h('section', { class: 'tr-find panel' },
      h('div', { class: 'panel-head' }, h('h2', { class: 'sr-only' }, 'Find a trade'), done),
      rule,
      h('div', { class: 'tr-selection' }, search, selected.node), empty,
      ...assetTable({ act: 'find-pick', t, players: t.players, prospects: t.prospects, picks: t.picks, taken: new Set(), onBlock: new Set(t.block.map(b => b.id)), sel: findTicked, view: findView, onCount: () => { clearRule(); count(); } }));
    keepCardTaps(panel, '.tr-add-row', 'a.plink');
    panel.addEventListener('click', rememberFind, true);
    filterAssets(panel, t, search, empty, value => { findQuery = value; });
    return panel;
  }

  function filterAssets(panel: HTMLElement, t: TradeTeam, search: HTMLInputElement, empty: HTMLElement, update: (value: string) => void): void {
    const reset = h('button', { type: 'button', class: 'tr-reset', onclick: () => {
      search.value = '';
      update('');
      const all = panel.querySelector<HTMLButtonElement>('[data-chip="All"]');
      if (all && all.getAttribute('aria-pressed') !== 'true') all.click();
      else filter();
      root.querySelector<HTMLInputElement>('.tr-addpage input[type=search], .tr-find input[type=search]')?.focus();
    } }, 'Clear filters');
    empty.after(reset);
    const labels = new Map(rowsOf(t).map(r => [keyOf(r.asset), normalize([r.text, r.sub, r.player?.pos].join(' '))]));
    const filter = (): void => {
      const terms = normalize(search.value).trim().split(/\s+/);
      let total = 0;
      for (const group of panel.querySelectorAll<HTMLElement>('.tr-add-group')) {
        let shown = 0;
        for (const row of group.querySelectorAll<HTMLElement>('li[data-key]')) {
          const label = labels.get(row.dataset.key!) ?? '';
          row.hidden = !terms.every(term => label.includes(term));
          if (!row.hidden) shown++;
        }
        group.hidden = !shown;
        group.querySelector('h2')!.dataset.count = String(shown);
        total += shown;
      }
      reset.hidden = total > 0 || !search.value.trim();
      empty.textContent = total || !search.value.trim() ? '' : 'No matches';
    };
    search.addEventListener('input', () => { update(search.value); filter(); });
    filter();
  }

  /** The window of offers from Find a trade: one at a time, the arrows (or a swipe) to the next. */
  function foundWindow(list: Found): HTMLElement {
    const track = h('ul', { class: 'tr-found', tabindex: '0', 'aria-label': 'Offers' }, ...list.map((f) => {
      const st = v.standing[f.team];
      return h('li', { 'data-team': f.team },
        h('div', { class: 'tr-found-top' }, h('span', { class: 'tr-team-big tr-found-head' }, logoMark(f.team), h('b', { class: 'tc-name' }, f.teamName)),
          f.draft ? h('span', { class: 'tr-standing' }, 'Draft') : st === undefined ? null : h('span', { class: 'mono-line tr-standing' }, `${st.record} \u00b7 ${ordinal(st.rank)}`)),
        tradeCard(f.card, { team: openTeam, load: () => { if (!busy) void loadDeal(f.team, f.card.deal, { gives: f.card.gives, gets: f.card.gets }).then(paint); } }, { busy, compare: true }));
    }));
    const at = h('span', { class: 'num tr-found-at', 'aria-live': 'polite', 'aria-atomic': 'true' });
    const markOffer = (i: number): void => {
      foundAt = Math.max(0, Math.min(list.length - 1, i));
      at.textContent = list.length === 0 ? '' : `${foundAt + 1} / ${list.length}`;
      prev.disabled = foundAt === 0; next.disabled = foundAt >= list.length - 1;
    };
    // Move immediately on a button or key press. Intermediate positions in
    // a smooth scroll would undo the selection before the next press.
    const show = (i: number): void => {
      markOffer(i);
      track.scrollLeft = foundAt * track.clientWidth;
    };
    const prev = h('button', { type: 'button', class: 'tr-step', 'data-act': 'found-prev', 'aria-label': 'Previous offer', onclick: () => show(foundAt - 1) }, '\u2039') as HTMLButtonElement;
    const next = h('button', { type: 'button', class: 'tr-step', 'data-act': 'found-next', 'aria-label': 'Next offer', onclick: () => show(foundAt + 1) }, '\u203a') as HTMLButtonElement;
    track.addEventListener('scroll', () => {
      const w = track.clientWidth;
      if (!w) return;
      const index = Math.round(track.scrollLeft / w);
      if (index !== foundAt) markOffer(index);
    });
    const close = (): void => {
      found = null;
      compare = false;
      compareTop = 0;
      paint();
      root.querySelector<HTMLElement>('[data-act="find"]')?.focus({ preventScroll: true });
    };
    const title = findOther ? 'Trade options' : list.some(f => f.draft) ? 'Trade drafts' : 'Offers';
    const results = compare ? compareOffers(list) : track;
    const toggle = list.length > 1 ? h('button', {
      type: 'button', 'data-act': 'compare', 'aria-pressed': String(compare),
      onclick: () => {
        if (compare) compareTop = results.scrollTop;
        compare = !compare;
        paint();
      },
    }, compare ? 'Details' : 'Compare all') : null;
    const box = h('div', { class: 'tr-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title,
      onkeydown: (e: Event) => { if ((e as KeyboardEvent).key === 'Escape') close(); } },
      h('div', { class: 'tr-sheet-box panel' },
        h('div', { class: 'tr-sheet-head' }, h('h2', null, compare ? title + ' · ' + list.length : title), toggle,
          list.length === 0 || compare ? null : h('div', { class: 'tr-sheet-nav' }, prev, at, next),
          h('button', { type: 'button', class: 'mini', 'data-act': 'found-close', 'aria-label': 'Close', onclick: close }, '\u00d7')),
        list.length === 0 ? h('p', { class: 'empty' }, 'No offers') : results));
    // Tab through the visible offer only. Offscreen cards also contain links and Load buttons.
    box.addEventListener('keydown', (e: KeyboardEvent) => {
      // The player preview handles Tab first when its link is available.
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      if (!compare && list.length && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
        e.preventDefault();
        track.focus({ preventScroll: true });
        show(foundAt + (e.key === 'ArrowRight' ? 1 : -1));
      } else if (e.key === 'Tab') {
        const stops = [...box.querySelectorAll<HTMLElement>('button:enabled, a[href], [tabindex="0"]')]
          .filter(el => !track.contains(el) || el === track || track.children[foundAt]?.contains(el))
          // A long list of picks can scroll even when it has no player links.
          .filter(el => !el.matches('.tc-cols') || el.scrollHeight > el.clientHeight);
        if (!stops.length) return;
        e.preventDefault();
        const current = stops.indexOf(document.activeElement as HTMLElement);
        const nextIndex = current < 0 ? (e.shiftKey ? stops.length - 1 : 0)
          : (current + (e.shiftKey ? -1 : 1) + stops.length) % stops.length;
        stops[nextIndex]?.focus();
      }
    });
    box.addEventListener('click', (e) => {
      // Details can scroll inside each offer. Keep each offset with its quote
      // before switching views, loading a deal or opening a roster or profile.
      if (!compare && e.target instanceof Element && e.target.closest('[data-act="compare"], [data-act="load"], a.plink, .tr-pick-team')) {
        track.querySelectorAll<HTMLElement>('.tc-cols').forEach((cols, i) => { list[i]!.detailsTop = cols.scrollTop; });
      }
      rememberFind(e);
    }, true);
    box.addEventListener('click', (e) => { if (e.target === box) close(); });
    // Back from a profile draws into a detached page. Wait for its real width
    // before positioning the slide, or the counter and visible team disagree.
    const position = () => {
      if (!box.isConnected) return;
      if (compare) results.scrollTop = compareTop;
      else {
        show(foundAt);
        track.querySelectorAll<HTMLElement>('.tc-cols').forEach((cols, i) => { cols.scrollTop = list[i]!.detailsTop ?? 0; });
      }
      const target = list.length === 0 ? box.querySelector<HTMLElement>('[data-act="found-close"]') : results;
      target?.focus({ preventScroll: true });
    };
    queueMicrotask(() => {
      if (box.isConnected) position();
      else requestAnimationFrame(position);
    });
    return box;
  }

  function needsSection(t: TradeTeam, title: string, cls: string): HTMLElement {
    return h('section', { class: `tr-needs panel ${cls}` }, h('h2', null, title),
      h('ul', { class: 'tr-need-list' }, ...t.needs.map((n) => h('li', null, n))),
      t.direction === '' ? null : h('span', { class: 'badge tr-direction' }, t.direction));
  }

  function aroundSection(): HTMLElement {
    return h('section', { class: 'tr-around panel' }, h('h2', null, 'Around the league'),
      v.recent.length ? null : h('p', { class: 'muted' }, 'No trades yet'),
      h('ul', { class: 'tr-recent' }, ...v.recent.map((r) => h('li', null,
        h('span', { class: 'tr-date mono-line' }, r.date),
        ...(r.sides?.map(side => h('div', { class: 'tr-receipt' },
          h('div', { class: 'tr-recipient' }, logoMark(side.team), h('strong', null, side.name), h('small', { class: 'muted' }, 'receives')),
          h('span', null, side.receives))) ?? [h('span', null, r.text)])))));
  }

  /**
   * A team's players as a sortable table (a column head again turns it round), then its prospects and picks by trade value, each row with a tick: the chips above show one position, the prospects
   * or the picks. `taken` rows are ticked and off; a row that cannot go is off with the rule as its label.
   */
  function assetTable(o: { act: string; t: TradeTeam; players: AssetRow[]; prospects: AssetRow[]; picks: AssetRow[]; taken: Set<string>; onBlock: Set<string>; sel: Set<string>; view: TableView; onCount: () => void }): HTMLElement[] {
    const { players, view } = o;
    const idOf = (r: AssetRow): string => (r.asset as { id?: string }).id ?? '';
    const { prospects, picks } = o;
    const positions = [...new Set(players.flatMap(playerPositions))].sort((a, b) => order.indexOf(a) - order.indexOf(b));
    const chips = ['All', ...positions, ...(prospects.length > 0 ? ['Prospects'] : []), ...(picks.length > 0 ? ['Picks'] : [])];
    if (!chips.includes(view.chip)) view.chip = 'All';
    const scale = valueScale(o.t);
    const tick = (r: AssetRow): HTMLElement => {
      const key = keyOf(r.asset), taken = o.taken.has(key);
      return h('input', {
        type: 'checkbox', 'data-act': o.act, 'data-id': key, checked: taken || o.sel.has(key), disabled: taken || r.blocked !== undefined || busy, 'aria-label': `Add ${r.text}`,
        onchange: (e: Event) => {
          const box = e.currentTarget as HTMLInputElement;
          // Keep the tapped row steady even with custom font sizes or browser scrolling.
          const top = box.getBoundingClientRect().top;
          if (box.checked) o.sel.add(key); else o.sel.delete(key);
          o.onCount();
          const shift = box.getBoundingClientRect().top - top;
          if (shift) window.scrollBy(0, shift);
        },
      });
    };
    const name = (r: AssetRow): HTMLElement => h('span', { class: 'tr-add-name' },
      r.player ? playerThumbnail(o.t.id, r.player.photo, 'tr-portrait') : null,
      h('span', { class: 'tr-add-title' }, assetName(r.asset, r.text, openTeam),
        r.medical ? h('small', { class: 'loss' }, h('br'), r.medical) : null),
      o.onBlock.has(idOf(r)) ? h('span', { class: 'tr-dot block', role: 'img', 'aria-label': 'On the block', title: 'On the block' }) : null,
      r.player?.clause ? h('span', { class: 'badge tr-clause-badge' }, r.player.clause) : null,
      r.blocked === undefined ? null : h('span', { class: 'tr-lock', role: 'img', 'aria-label': r.blocked, title: r.blocked }, '\u{1F512}'));
    const rowClass = (r: AssetRow): string => `tr-add-row${r.blocked !== undefined ? ' locked' : ''}${o.taken.has(keyOf(r.asset)) ? ' taken' : ''}`;
    const by = cols.find((c) => c.key === view.sort.key) ?? cols[1]!;
    const sorted = (rows: AssetRow[]): AssetRow[] => rows.slice().sort((a, b) => {
      const x = by.of(a), y = by.of(b);
      const d = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
      return (view.sort.up ? d : -d) || b.value - a.value;
    });
    const shown = sorted(players.filter((r) => view.chip === 'All' || playerPositions(r).includes(view.chip)));
    // Player-only columns have no meaning for picks or unsigned prospects.
    const plainRows = (rows: AssetRow[]): AssetRow[] =>
      by.key === 'name' || by.key === 'value' ? sorted(rows) : rows.slice().sort((a, b) => b.value - a.value);
    // Narrow screens disclose the same position buttons and sortable column headings as desktop.
    // Picks and prospects use value order when a skater-only metric is selected.
    const plainSort = by.key === 'name' || by.key === 'value' ? view.sort : { key: 'value', up: false };
    const current = view.chip === 'Picks' || view.chip === 'Prospects' ? plainSort : view.sort;
    const metric = cols.find(c => c.key === current.key) ?? by;
    const tools = h('div', { class: 'tr-asset-tools' });
    const toggle = (key: string, label: string, value: string) => {
      const button = h('button', { type: 'button', 'data-act': key, 'aria-expanded': 'false' },
        h('span', null, label), value);
      button.onclick = () => {
        const open = button.getAttribute('aria-expanded') === 'true';
        for (const other of tools.children) other.setAttribute('aria-expanded', 'false');
        button.setAttribute('aria-expanded', String(!open));
      };
      return button;
    };
    tools.append(toggle('asset-filter', 'Show', view.chip),
      toggle('asset-sort', 'Sort', (metric.key === 'name' ? 'Name' : metric.label) + (current.up ? ' ↑' : ' ↓')));
    const redraw = (event: Event) => {
      const button = event.currentTarget as HTMLElement;
      const picker = o.act === 'find-pick' ? '#trade-find:not([hidden]) .tr-find' : '#trade-add .tr-addpage';
      const panel = root.querySelector(picker);
      // The same column occurs in several groups. Sorting preserves heading
      // order, and filtering preserves chip order even when groups disappear.
      const options = button.hasAttribute('data-chip') ? '[data-chip]' : '[data-sort]';
      const index = panel && button === document.activeElement ? [...panel.querySelectorAll(options)].indexOf(button) : -1;
      const disclosure = tools.querySelector('[aria-expanded=true]')?.getAttribute('data-act');
      const collapsed = disclosure && getComputedStyle(tools).display !== 'none';
      paint();
      const next = root.querySelector(picker);
      if (!next) return;
      if (index < 0) return;
      const target = collapsed ? next.querySelector<HTMLElement>(`[data-act="${disclosure}"]`) : next.querySelectorAll<HTMLElement>(options)[index];
      target?.focus();
    };
    const head = (label: string) => {
      const player = label === 'Player';
      const sort = player ? view.sort : plainSort;
      return h('div', { class: 'tr-add-row tr-add-headrow' + (player ? '' : ' tr-add-plain'), role: 'row' },
        h('span', { class: 'tr-tick-head' }),
        ...(player ? cols : cols.slice(0, 2)).map(c => h('button', {
          type: 'button', class: `tr-col tr-col-${c.key}`, 'data-sort': c.key,
          'aria-sort': c.key === sort.key ? (sort.up ? 'ascending' : 'descending') : null,
          onclick: (event: Event) => {
            view.sort = { key: c.key, up: c.key === sort.key ? !sort.up : c.key === 'name' };
            redraw(event);
          },
        }, c.key === 'name' ? label : c.label)));
    };
    const playerRow = (r: AssetRow): HTMLElement => {
      const d = r.player;
      return h('li', { class: rowClass(r), 'data-key': keyOf(r.asset) }, tick(r), name(r), assetValue(r, scale), h('span', { class: 'tr-add-meta' },
        h('span', { class: 'tr-col-pos' }, playerPositions(r).join('/')), h('span', { class: 'tr-col-age num' }, d === undefined ? '' : String(d.age)),
        h('span', { class: 'tr-col-ovr num' }, d === undefined ? '' : String(d.ovr)),
        h('span', { class: 'tr-col-pot' }, d?.potential ? potStars(d.potential.stars, d.potential) : ''),
        h('span', { class: 'tr-col-cap num' }, d === undefined || d.salary === 0 ? '' : capM(d.salary, 1)),
        h('span', { class: 'tr-col-until num' },
          d?.years ? d.years + (d.years === 1 ? ' yr' : ' yrs') : '',
          d?.until ? h('small', { class: 'muted' }, d.until) : null),
        h('span', { class: 'tr-col-g num' }, d === undefined ? '' : d.pos === 'G' ? '\u2014' : String(d.g)),
        h('span', { class: 'tr-col-a num' }, d === undefined ? '' : d.pos === 'G' ? '\u2014' : String(d.a)),
        h('span', { class: 'tr-col-p num' }, d === undefined ? '' : d.pos === 'G' ? '\u2014' : String(d.pts))));
    };
    const plainRow = (r: AssetRow): HTMLElement => h('li', { class: `${rowClass(r)} tr-add-plain`, 'data-key': keyOf(r.asset) }, tick(r), name(r), assetValue(r, scale), h('span', { class: 'muted num tr-add-sub' }, r.sub));
    const group = (title: string, rows: AssetRow[], row: (r: AssetRow) => HTMLElement, top: HTMLElement | null = null): HTMLElement | null =>
      rows.length === 0 ? null : h('section', { class: 'tr-add-group' }, h('h2', null, title), h('div', { class: 'tr-add-scroll' }, top, h('ul', { class: 'tr-add-list', onclick: selectAsset }, ...rows.map(row))));
    return [
      tools,
      h('div', { class: 'tr-chips', role: 'group', 'aria-label': 'Show' }, ...chips.map((c) => h('button', {
        type: 'button', class: 'tr-chip', 'data-chip': c, 'aria-pressed': String(view.chip === c), onclick: (event: Event) => { view.chip = c; redraw(event); },
      }, c))),
      view.chip === 'Prospects' || view.chip === 'Picks' ? null : group('Players', shown, playerRow, head('Player')),
      view.chip === 'All' || view.chip === 'Prospects' ? group('Prospects', plainRows(prospects), plainRow, head('Prospect')) : null,
      view.chip === 'All' || view.chip === 'Picks' ? group('Picks', plainRows(picks), plainRow, head('Pick')) : null,
    ].filter((x): x is HTMLElement => x !== null);
  }

  /** The record and place of a team, as one short line. */
  const standingOf = (id: string): string => { const x = v.standing[id]; return x === undefined ? '' : `${x.record} \u00b7 ${ordinal(x.rank)}`; };

  /** The Add page: a full page of one team's players (then its prospects and picks), sorted by trade value; ticked rows go in with one button. */
  function addPage(side: AddTo): HTMLElement {
    const t = side === 'theirs' ? v.other! : v.mine;
    const idOf = (r: AssetRow): string => (r.asset as { id?: string }).id ?? '';
    const inDeal = new Set((side === 'mine' ? gives : side === 'theirs' ? gets : []).map(keyOf));
    const onBlock = new Set(side === 'theirs' ? t.block.map((b) => b.id) : side === 'block' ? [] : v.myBlock);
    const players = side === 'block' ? t.players.filter((r) => !v.myBlock.includes(idOf(r))) : t.players;
    if (returning && returning.page === side && returning.summary === app.summary &&
        (side !== 'theirs' || returning.partner === team)) {
      const rows = side === 'block' ? players : rowsOf(t);
      const available = new Set(rows.filter(r => r.blocked === undefined).map(r => keyOf(r.asset)));
      for (const key of returning.keys) if (available.has(key) && !inDeal.has(key)) ticked.add(key);
      Object.assign(addView, returning.view);
      addQuery = returning.query;
      pageReturn = returning;
      returning = undefined;
    }
    const done = h('button', { type: 'button', class: 'primary tr-add-done', 'data-act': 'add-done', onclick: () => { void addTicked(side); } });
    const selected = selectionStrip(t, ticked);
    const count = (): void => {
      selected.refresh();
      done.textContent = side === 'block' ? `Add ${ticked.size} to block` : `Add ${ticked.size}`;
      (done as HTMLButtonElement).disabled = ticked.size === 0 || busy;
    };
    count();
    const back = side === 'block' ? { label: '\u2039 Trade block', to: { section: 'blocks' as Section }, href: '#/trades/blocks' } : { label: '\u2039 Deal', to: { section: 'build' as Section }, href: dealAddress() };
    const search = h('input', { type: 'search', placeholder: side === 'block' ? 'Player or position' : 'Player, prospect or pick',
      'aria-label': 'Search available assets', value: addQuery });
    const empty = h('div', { role: 'status', class: 'muted' });
    const panel = h('section', { class: `tr-addpage panel ${side}` },
      h('a', { href: back.href, class: 'back-link', 'data-act': 'add-back', onclick: (e: Event) => { e.preventDefault(); leaveAdd(back.to.section, true); } }, back.label),
      h('div', { class: 'tr-add-top' },
        side === 'theirs' ? teamStepper() : null,
        h('div', { class: 'tr-add-team' }, teamHead(t.id, 'tr-team-big'),
          h('span', { class: 'mono-line tr-standing' }, standingOf(t.id)),
          h('span', { class: 'mono-line' }, [capRoom(t.capSpace), t.direction].filter((x) => x !== '').join(' \u00b7 '))),
        done), h('div', { class: 'tr-selection' }, search, selected.node), empty,
      ...assetTable({ act: `add-${side}`, t, players, prospects: side === 'block' ? [] : t.prospects, picks: side === 'block' ? [] : t.picks, taken: inDeal, onBlock, sel: ticked, view: addView, onCount: count }));
    keepCardTaps(panel, '.tr-add-row', 'a.plink');
    panel.addEventListener('click', (e) => {
      if (busy || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey ||
          !(e.target instanceof Element) || !e.target.closest('a.plink, .tr-pick-team')) return;
      profileReturns.set(app, { page: side, partner: team, summary: app.summary, pageTop: window.scrollY,
        keys: [...ticked], view: { ...addView }, query: addQuery, stripLeft: selected.node.scrollLeft, focusedRow: inspectedRow(e) });
    }, true);
    filterAssets(panel, t, search, empty, value => { addQuery = value; });
    return panel;
  }

  /** Off the Add page to the deal or the block: a step back when it was opened from there on this visit, else the address is renamed (or, for the link, a new step). */
  function leaveAdd(to: Section, link: boolean): void {
    let back = false;
    const target = to === 'blocks' ? '#/trades/blocks' : dealAddress();
    try { back = location.hash === here() && history.state?.pickerFrom === target; } catch { /* no address */ }
    if (back) {
      addTo = null;
      section = to;
      // Rename the picker in the in-game trail before making the deal clickable.
      // Browser Back is asynchronous and a profile can open before it completes.
      keep();
      try { history.back(); } catch { /* the host keeps its address */ }
      paint();
      return;
    }
    if (link) { go({ section: to }); return; }
    addTo = null; section = to; keep(); paint();
  }

  /** The ticked rows go in: into his side of the deal or theirs (then the deal), or onto his block (then the block). */
  async function addTicked(side: AddTo): Promise<void> {
    if (busy) return;
    const t = side === 'theirs' ? v.other : v.mine;
    const rows = rowsOf(t).filter((r) => ticked.has(keyOf(r.asset)));
    if (rows.length === 0) return;
    ticked.clear();
    if (side === 'block') {
      for (const r of rows) await run(() => app.client.tradeBlock((r.asset as { id: string }).id, true), (x) => { if (x.refused !== undefined) app.status(x.refused); }, true);
      leaveAdd('blocks', false);
      return;
    }
    const add = rows.map((r) => r.asset);
    if (side === 'mine') gives = [...gives, ...add]; else gets = [...gets, ...add];
    for (const r of rows) labels.set(keyOf(r.asset), r.text);
    loaded = null; ans = null; found = null;
    leaveAdd('build', false);
    await recheck();
    paint();
  }

  // -------------------------------------------------------------------------------------------------------------------
  // Commands
  // -------------------------------------------------------------------------------------------------------------------

  async function propose(): Promise<void> {
    const deal = dealOf();
    await run(() => app.client.proposeTrade(deal), (r) => {
      if (r.refused !== undefined) { ans = { kind: 'rule', refused: r.refused }; return; }
      ans = { kind: 'propose', ...(r.yes === undefined ? {} : { yes: r.yes }), ...(r.said === undefined ? {} : { said: r.said }), ...(r.counter === undefined ? {} : { counter: r.counter }) };
      if (r.yes === true) { gives = []; gets = []; labels.clear(); loaded = null; drop(); }
    });
  }
  async function ask(): Promise<void> {
    const man = gets[0];
    if (man?.kind !== 'player') return;
    await run(() => app.client.whatItTakes(man.id, man.keep), (r) => {
      ans = r.refused !== undefined ? { kind: 'rule', refused: r.refused }
        : { kind: 'ask', ...(r.yes === undefined ? {} : { yes: r.yes }), ...(r.said === undefined ? {} : { said: r.said }), ...(r.packages === undefined ? {} : { packages: r.packages }) };
    });
  }
  async function moving(): Promise<void> {
    const t = team!;
    await run(() => app.client.whoMoving(t), (r) => { ans = r.refused !== undefined ? { kind: 'rule', refused: r.refused } : { kind: 'moving', ...(r.said === undefined ? {} : { said: r.said }), ...(r.men === undefined ? {} : { men: r.men }) }; });
  }
  async function acceptOffer(o: OfferRow): Promise<void> {
    await run(() => app.client.answerOffer(o.id, true), (r) => {
      if (r.refused !== undefined) { ans = { kind: 'rule', refused: r.refused }; if (isGone(r.refused)) gone.add(o.id); return; }
      ans = { kind: 'accept', yes: true, ...(r.said === undefined ? {} : { said: r.said }) };
      gives = []; gets = []; labels.clear(); loaded = null; drop();
    });
  }
  async function declineOffer(o: OfferRow): Promise<void> {
    await run(() => app.client.answerOffer(o.id, false), (r) => {
      if (r.refused !== undefined) { ans = { kind: 'rule', refused: r.refused }; return; }
      gives = []; gets = []; labels.clear(); loaded = null; ans = null; drop();
    });
  }

  // -------------------------------------------------------------------------------------------------------------------
  // The page
  // -------------------------------------------------------------------------------------------------------------------

  function paint(): void {
    if (leaving) return;
    let y = 0;
    try { y = window.scrollY; } catch { /* no window */ }
    // What the redraw keeps: the inner scroll of each scrolling list and the control that has the focus.
    const restoreScrolls = keepScrolls(root, SCROLLERS);
    const stripLeft = selection()?.scrollLeft ?? 0;
    const active = document.activeElement instanceof HTMLElement && root.contains(document.activeElement) ? focusKey(document.activeElement) : null;
    const pages: { id: Section; label: string; href: string }[] = [
      { id: 'build', label: 'Build trade', href: dealAddress() },
      { id: 'offers', label: v.offers.length === 0 ? 'Offers' : `Offers · ${v.offers.length}`, href: '#/trades/offers' },
      { id: 'blocks', label: 'Trade block', href: '#/trades/blocks' },
      { id: 'find', label: 'Find a trade', href: '#/trades/find' },
      { id: 'history', label: 'History', href: '#/trades/history' },
    ];
    // Every tab is drawn, the one at the address shown; the Add page stands alone.
    const bodies: Record<Section, () => HTMLElement> = {
      build: dealSection, offers: offersSection, blocks: tradeBlock, find: findSection, history: aroundSection,
    };
    const panels = addTo !== null ? [h('div', { id: 'trade-add' }, addPage(addTo))]
      : pages.map((p) => h('div', { id: `trade-${p.id}`, hidden: section !== p.id }, bodies[p.id]()));
    const tabs = addTo !== null ? null : h('nav', { class: 'tr-tabs', 'aria-label': 'Trades' }, ...pages.map((p) => h('a', {
      href: p.href, 'data-tab': p.id, 'aria-current': section === p.id ? 'page' : null,
      onclick: (e: Event) => { e.preventDefault(); if (!busy && section !== p.id) go({ section: p.id }); },
    }, p.label)));
    const gm = section === 'build' ? v.other?.gm : null;
    const toolbar = tabs && h('div', { class: 'tr-toolbar' }, tabs,
      gm ? h('div', { class: 'tr-partner tr-other' },
        h('a', { href: `#/talk/${encodeURIComponent(gm.id)}`, 'data-act': 'gm-thread', 'aria-label': `Talk to ${gm.name}`, title: gm.name },
          h('span', { class: 'tr-gm-name' }, gm.name))) : null);
    root.replaceChildren(
      teamHeading('Trades', app.summary),
      h('div', { class: 'trades-grid' }, toolbar, tabs && section === 'find' ? findTeam() : null, ...panels),
      ...(addTo === null && section === 'find' && found !== null ? [foundWindow(found)] : []));
    // Restore once after the router mounts this draw and resets the document scroll.
    if (pageReturn) {
      const snapshot = pageReturn;
      pageReturn = undefined;
      const panel = panels.find(p => !p.hidden);
      const left = 'stripLeft' in snapshot ? snapshot.stripLeft : 0;
      const key = 'focusedRow' in snapshot ? snapshot.focusedRow : undefined;
      if (snapshot.pageTop || left || key) requestAnimationFrame(() => {
        if (!panel?.isConnected || snapshot.summary !== app.summary || profileReturns.get(app) !== snapshot) return;
        const strip = selection();
        if (left && strip) strip.scrollLeft = left;
        if (snapshot.pageTop) window.scrollTo(0, snapshot.pageTop);
        // The router focuses the page title on mount. Leave any subsequent
        // focus change (including a header menu) alone.
        if (key && (document.activeElement === document.body || document.activeElement === root.querySelector('h1'))) {
          const row = [...panel.querySelectorAll<HTMLElement>('.tr-add-row')].find(r => r.dataset.key === key);
          if (row && !row.closest('[hidden]')) row.querySelector<HTMLElement>('a.plink, .tr-pick-team')?.focus({ preventScroll: true });
        }
      });
    }
    if (section === 'blocks' && !addTo) {
      const own = root.querySelector<HTMLElement>('.tr-block .tr-scroll');
      const scroll = root.querySelector<HTMLElement>('.tr-others .tr-scroll')!;
      if (returning?.page === 'blocks' && returning.summary === app.summary) {
        const { scroll: top, mineTop, pageTop } = returning;
        // The router attaches the rendered page after paint.
        if (top || mineTop || pageTop) requestAnimationFrame(() => {
          if (!scroll.isConnected) return;
          scroll.scrollTop = top;
          if (own) own.scrollTop = mineTop;
          if (pageTop) window.scrollTo(0, pageTop);
        });
        returning = undefined;
      }
      root.querySelector('#trade-blocks')!.addEventListener('click', e => {
        if (!(e instanceof MouseEvent) || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || busy) return;
        if (e.target instanceof Element && e.target.closest('a.plink, .tr-others button[data-block]')) {
          profileReturns.set(app, { page: 'blocks', summary: app.summary, team: blockTeam,
            mine: { ...myBlock }, others: { ...otherBlocks }, mineTop: own?.scrollTop ?? 0, scroll: scroll.scrollTop, pageTop: window.scrollY });
        }
      }, true);
    }
    if (y > 0) { try { window.scrollTo(0, y); } catch { /* not every host scrolls */ } }
    restoreScrolls();
    const strip = selection();
    if (strip && stripLeft) strip.scrollLeft = stripLeft;
    if (active !== null) { const el = [...root.querySelectorAll<HTMLElement>('[data-act], [data-filter]')].find((e) => focusKey(e) === active); try { el?.focus({ preventScroll: true }); } catch { /* ignore */ } }
    // The AI is asked for each GM's line on the page that has not had it, once; the writing mark stays until it comes (the built-in words if it does not).
    const lines = [...v.offers.map((o) => o.said), ans?.said ?? null].filter((s): s is SaidLine => s !== null && s.ask !== null).map(live);
    if (lines.length > 0) void askLines(app, root, lines);
  }

  await recheck();
  if (carried === null && section === 'build' && !addTo && returning?.page === 'build' &&
      returning.summary === app.summary && returning.draft === answerDraft()) {
    pageReturn = returning;
    // Use the latest words available. A pending writer belongs to the previous page.
    const { answer } = returning;
    ans = answer.said ? { ...answer, said: { ...answer.said, ask: null } } : answer;
  }
  paint();
}
