/**
 * The Trades page. Each tab is its own address, so Back walks through them: the deal (`#/trades`, `#/trades/<team>`, `#/trades/offer/<id>`), `#/trades/offers`,
 * `#/trades/blocks`, `#/trades/find`, `#/trades/history`. `+ Add` opens a full page of one team's players (`#/trades/add/mine`, `#/trades/add/theirs`, `#/trades/add/block`),
 * ticked rows go in with one button. The deal is kept (in memory, for this game) while he looks at a tab, a player or the Add page.
 */
import { medicalText } from './medical-list';
import { keepCardTaps } from './profile-taps';
import { positionsOf } from '../positions';
import './trade-block.css';
import './trades.css';
import { playerThumbnail } from './portrait';
import type { Asset, Deal } from '@hockey/league';
import { capM, money, signed } from '../format';
import type { AssetRow, CardView, DealCheck, OfferRow, SaidLine, TradeReply, TradesView, TradeTeam } from '../protocol';
import { autosave } from '../store';
import { forgetTradeDraft, readTradeDraft, saveTradeDraft } from '../trade-draft';
import type { App } from './app';
import { logoMark } from './logos';
import { bannerColour, clubHref, h, isPlainClick, markOn, playerLink, potStars, shortName, teamHeading } from './dom';
import { askLines, playerTalkHref, wordsOf } from './talk';
import { waitMark } from './voice-wait';
import { goalieStat, shown as stat } from '../stat-keys';
import { kidRow, sendLook } from './look';
import { assetName, kidRows, offerLines, isGone, stateMark, takeCarried, teamHead, tradeCard } from './trade-card';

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
  { key: 'gp', label: 'GP', of: (r) => r.player?.gp ?? 0 },
  { key: 'g', label: 'G', of: (r) => r.player?.g ?? 0 },
  { key: 'a', label: 'A', of: (r) => r.player?.a ?? 0 },
  { key: 'p', label: 'P', of: (r) => r.player?.pts ?? 0 },
];
const isGoalie = (r: AssetRow): boolean => r.player?.net !== undefined;
/** A goalie's columns: the same facts, then his own season. */
const netCols: typeof cols = [
  ...cols.filter((c) => !['g', 'a', 'p'].includes(c.key)),
  { key: 'w', label: 'W', of: (r) => r.player?.net?.w ?? 0 },
  { key: 'savePct', label: 'SV%', of: (r) => r.player?.net?.svPct ?? -1 },
  { key: 'gaa', label: 'GAA', of: (r) => r.player?.net?.gaa ?? 99 },
];
/** His season in the four places after the contract: games, then goals, assists and points, or a goalie's wins, save percentage and goals against. */
function seasonCells(p: NonNullable<AssetRow['player']>): [label: string, value: string][] {
  const n = p.net;
  return n === undefined ? [['GP', String(p.gp)], ['G', String(p.g)], ['A', String(p.a)], ['P', String(p.pts)]]
    : [['GP', String(p.gp)], ['W', String(n.w)], ['SV%', stat(goalieStat('savePct'), n.svPct)], ['GAA', stat(goalieStat('gaa'), n.gaa)]];
}

// Keep native keyboard selection and profile links independent of the rest of the card.
function selectAsset(event: Event): void {
  const el = event.target;
  if (!(el instanceof Element) || el.closest('a, button, input, label, select, [role="button"]')) return;
  const box = el.closest('.tr-add-row')?.querySelector<HTMLInputElement>('input[type="checkbox"]');
  if (box && !box.disabled) box.click();
}

/** A key that tells one asset from another. */
export const keyOf = (a: Asset): string => (a.kind === 'pick' ? `k:${a.year}:${a.round}:${a.original}` : `${a.kind === 'player' ? 'p' : 'r'}:${a.id}`);
const withKeep = (a: Asset, keep: number): Asset => (a.kind !== 'player' ? a : keep === 0 ? { kind: 'player', id: a.id } : { kind: 'player', id: a.id, keep });
const pct = (keep: number): string => `${Math.round(keep * 100)}%`;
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
type Answer = { kind: 'propose' | 'ask' | 'moving' | 'accept' | 'rule'; yes?: boolean; said?: SaidLine; refused?: string; counter?: AssetRow; packages?: CardView[]; men?: { id: string; name: string; wants: string }[]; /** An offer answered on the Offers tab: shown there. */ at?: 'offers' };
/** The small red mark of a contract that weighs on him. */
const overMark = (over: boolean | undefined): HTMLElement | null => (over === true ? h('span', { class: 'tr-over', role: 'img', 'aria-label': 'Contract' }, '$') : null);
type Found = { team: string; teamName: string; card: CardView; detailsTop?: number }[];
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
  | { page: 'offers' }
  | { page: 'blocks'; team: string; mine: BlockView; others: BlockView; mineTop: number; scroll: number }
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
  /** The men whose "retain" row is open, by key; what each man asked to waive said on this visit, and the one being asked. */
  const keepOpen = new Set<string>();
  const answers = new Map<string, { yes: boolean; text: string }>();
  let asking: string | null = null;
  /** An answer just came: it is brought into view. */
  let reveal = false;
  /** History: the league's trades or his own, and how many are drawn. */
  let historyMine = false;
  let historyShown = 30;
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
  if (section === 'offers' && returning?.page === 'offers' && returning.summary === app.summary) pageReturn = returning;
  const selection = () => root.querySelector<HTMLElement>('.tr-tray .tr-package');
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
    const plain = (a: Asset): Asset => withKeep({ ...a }, a.kind === 'player' ? a.keep ?? 0 : 0);
    gives = deal.gives.map(plain);
    gets = deal.gets.map(plain);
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
  /** Sends a scout to see a man in the deal; the page is drawn again with what is known then. */
  async function look(id: string): Promise<void> {
    if (busy) return;
    busy = true;
    await sendLook(app, id);
    try { await refetch(team); } finally { busy = false; paint(); }
  }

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
    if (reveal) { reveal = false; root.querySelector<HTMLElement>('.tr-answer')?.scrollIntoView?.({ block: 'center' }); }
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

  /**
   * How much of a man's cap hit his old team keeps, any whole percent up to half: the slider for the jump, − and + for the last percent. `share` undefined: not set (Find a trade: only if they need it).
   */
  function keepRow(o: { key: string; name: string; hit: number; share: number | undefined; commit: (share: number | undefined) => void; auto?: boolean; note?: Node | null }): HTMLElement {
    const words = (share: number | undefined): string => (share === undefined ? 'If needed' : `${pct(share)} \u00b7 ${money(Math.round(o.hit * share))}`);
    const out = h('output', { class: 'num' }, words(o.share));
    const range = h('input', {
      type: 'range', min: '0', max: '50', step: '1', value: String(Math.round((o.share ?? 0) * 100)), 'data-act': 'keep', 'data-id': o.key, 'aria-label': `Salary retained on ${o.name}`, disabled: busy,
      oninput: () => { out.textContent = words(Number(range.value) / 100); },
      onchange: () => o.commit(Number(range.value) / 100),
    }) as HTMLInputElement;
    const step = (by: number, act: string, label: string): HTMLElement => h('button', {
      type: 'button', class: 'dl-sq', 'data-act': act, 'data-id': o.key, 'aria-label': label, disabled: busy || (by < 0 ? !o.share : o.share === 0.5),
      onclick: () => o.commit(Math.max(0, Math.min(50, Math.round((o.share ?? 0) * 100) + by)) / 100),
    }, by < 0 ? '\u2212' : '+');
    return h('div', { class: 'dl-keep', 'data-keep': o.key },
      h('span', { class: 'dl-keep-k' }, 'Retain', out),
      step(-1, 'keep-less', `Retain less on ${o.name}`), range, step(1, 'keep-more', `Retain more on ${o.name}`),
      o.auto ? h('button', { type: 'button', class: 'mini', 'data-act': 'keep-auto', 'data-id': o.key, 'aria-pressed': String(o.share === undefined), disabled: busy, onclick: () => o.commit(undefined) }, 'If needed') : null,
      o.note ?? null);
  }

  /** The two square arrows and the team's name between them, which opens the list of teams. */
  function teamPicker(o: { at: () => string | null; ids: (string | null)[]; pick: (id: string | null) => void; none: string; act: string; body?: Node }): HTMLElement {
    const step = (by: 1 | -1): void => {
      if (o.ids.length === 0) return;
      const i = o.ids.indexOf(o.at());
      o.pick(o.ids[i === -1 ? (by === 1 ? 0 : o.ids.length - 1) : (i + by + o.ids.length) % o.ids.length]!);
    };
    const id = o.at();
    return h('div', { class: 'dl-picker' },
      h('button', { type: 'button', class: 'dl-sq', 'data-act': `${o.act}-prev`, 'aria-label': 'Previous team', disabled: busy, onclick: () => step(-1) }, '\u2039'),
      h('button', { type: 'button', class: 'dl-team', 'data-act': o.act, 'aria-haspopup': 'dialog', 'data-now': id ?? '', 'aria-label': `${id === null ? o.none : shortName(id)}, change team`, disabled: busy, onclick: () => openTeams(o) },
        o.body ?? h('span', { class: 'dl-who' }, id === null ? null : logoMark(id, 'm'), h('strong', { class: 'tc-name' }, id === null ? o.none : shortName(id)))),
      h('button', { type: 'button', class: 'dl-sq', 'data-act': `${o.act}-next`, 'aria-label': 'Next team', disabled: busy, onclick: () => step(1) }, '\u203a'));
  }

  /** Every team to choose from: logo, name, record and place, cap room, where it is going. */
  function teamGrid(o: { ids: (string | null)[]; none: string; pick: (id: string | null) => void; now: string | null }): HTMLElement {
    const facts = new Map(v.teams.map((t) => [t.id, t]));
    const name = (id: string | null): string => (id === null ? '' : shortName(id));
    const ids = o.ids.slice().sort((a, b) => Number(b === null || b === user) - Number(a === null || a === user) || name(a).localeCompare(name(b)));
    return h('ul', { class: 'dl-teams' }, ...ids.map((id) => {
      const t = id === null ? undefined : id === user ? { space: v.mine.capSpace, direction: v.mine.direction } : facts.get(id);
      return h('li', null, h('button', { type: 'button', 'data-team': id ?? '', 'aria-pressed': String(id === o.now), onclick: () => o.pick(id) },
        id === null ? h('span', { class: 'dl-none' }) : logoMark(id, 'm'),
        h('span', null, h('strong', null, id === null ? o.none : shortName(id)),
          id === null ? null : h('small', { class: 'num' }, standingOf(id))),
        t?.space === undefined ? null : h('span', { class: 'dl-teams-side' }, h('b', { class: `num${t.space < 0 ? ' loss' : ''}` }, capRoom(t.space)), h('small', null, t.direction ?? ''))));
    }));
  }

  /** The list of teams over the page. */
  function openTeams(o: { at: () => string | null; ids: (string | null)[]; pick: (id: string | null) => void; none: string; act: string }): void {
    const close = (): void => { box.remove(); root.querySelector<HTMLElement>(`[data-act="${o.act}"]`)?.focus({ preventScroll: true }); };
    const box = h('div', { class: 'tr-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Teams' },
      h('div', { class: 'tr-sheet-box panel' },
        h('div', { class: 'tr-sheet-head' }, h('h2', null, 'Teams'), h('button', { type: 'button', class: 'mini', 'data-act': 'teams-close', 'aria-label': 'Close', onclick: close }, '\u00d7')),
        teamGrid({ ids: o.ids, none: o.none, now: o.at(), pick: (id) => { close(); if (id !== o.at()) o.pick(id); } })));
    box.addEventListener('click', (e) => { if (e.target === box) close(); });
    box.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); close(); return; }
      if (e.key !== 'Tab') return;
      const stops = [...box.querySelectorAll<HTMLElement>('button')], at = stops.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey ? at <= 0 : at === stops.length - 1) { e.preventDefault(); stops[e.shiftKey ? stops.length - 1 : 0]?.focus(); }
    });
    root.append(box);
    (box.querySelector<HTMLElement>('[aria-pressed="true"]') ?? box.querySelector<HTMLElement>('.dl-teams button'))?.focus();
  }

  /** One piece of the deal: a big row with what a GM reads first. */
  function pieceRow(side: 'mine' | 'theirs', a: Asset, t: TradeTeam | null, mark: { value: number; over?: true } | undefined, edit: (next: Asset | null) => void): HTMLElement {
    const row = rowOf(a, t), key = keyOf(a);
    const text = row?.text ?? labels.get(key) ?? '';
    const p = row?.player, hit = p?.salary ?? 0;
    const worth = mark?.value ?? row?.value, over = mark?.over ?? row?.over;
    const keep = a.kind === 'player' ? a.keep ?? 0 : 0;
    const canKeep = a.kind === 'player' && hit > 0;
    const open = canKeep && (keep > 0 || keepOpen.has(key));
    const lead = a.kind === 'pick' ? ordinal(a.round) : p ? String(p.ovr) : (row?.sub.split(' \u00b7 ')[0] ?? '');
    const sub = a.kind === 'pick' ? [String(a.year), shortName(a.original)].join(' \u00b7 ')
      : p ? [playerPositions(row!).join('/'), String(p.age), ...(hit > 0 ? [money(hit), `${p.years} YR`] : [])].join(' \u00b7 ') : row?.sub ?? '';
    const name = a.kind === 'pick' ? `${ordinal(a.round)}-round pick` : assetName(a, text);
    return h('li', { class: 'dl-piece tr-asset', 'data-key': key },
      h('div', { class: 'dl-row' },
        h('span', { class: `dl-lead num${a.kind === 'player' ? '' : ' small'}` }, lead),
        a.kind === 'pick' ? logoMark(a.original, 'm') : playerThumbnail(t?.id ?? user, p?.photo, 'tr-portrait'),
        h('div', { class: 'dl-main' }, h('b', null, name),
          h('span', { class: 'muted num' }, sub),
          row?.medical ? h('strong', { class: 'loss' }, medicalText(row.medical)) : null),
        p?.clause ? h('span', { class: 'badge tr-clause-badge' }, p.clause) : null,
        worth === undefined ? null : h('span', { class: `dl-worth num${worth < 0 ? ' loss' : ''}` }, h('b', null, overMark(over), String(worth)), h('small', null, 'Value')),
        h('button', { type: 'button', class: 'dl-sq quiet', 'data-act': 'remove', 'data-side': side, 'data-id': key, 'aria-label': `Remove ${text || sub}`, disabled: busy, onclick: () => { keepOpen.delete(key); edit(null); } }, '\u00d7')),
      row?.kid === undefined ? null : kidRow(row.kid, (id) => { void look(id); }, { busy }),
      !canKeep ? null : open
        ? keepRow({ key, name: text, hit, share: keep, commit: (share) => { keepOpen.add(key); edit(withKeep(a, share ?? 0)); },
          note: side === 'mine' ? h('span', { class: 'dl-kept muted num', 'data-kept': '' }, `${v.kept.used} of ${v.kept.max} used`) : null })
        : h('button', { type: 'button', class: 'dl-retain', 'data-act': 'retention', 'data-id': key, 'aria-expanded': 'false', disabled: busy,
          onclick: () => { keepOpen.add(key); paint(); root.querySelector<HTMLElement>(`[data-act="keep"][data-id="${key}"]`)?.focus({ preventScroll: true }); } }, 'Retain salary'));
  }

  /** One team's side of the deal: its colours, its pieces, one button to add, its cap room and what it needs. */
  function dealBox(side: 'mine' | 'theirs'): HTMLElement {
    const mine = side === 'mine';
    const assets = mine ? gives : gets;
    const t = mine ? v.mine : v.other;
    const set = (next: Asset[]): void => { if (mine) gives = next; else gets = next; };
    const marks = chk === null ? null : mine ? chk.rows.gives : chk.rows.gets;
    const used = mine ? chk?.cap.mine : chk?.cap.other;
    const who = (id: string): HTMLElement => h('span', { class: 'dl-who' }, logoMark(id, 'l', markOn(id)),
      h('span', null, h('small', null, mine ? 'You send' : 'You get'), h('strong', { class: 'tc-name' }, shortName(id)), h('span', { class: 'num tr-standing' }, [standingOf(id), id === user ? v.mine.direction : v.teams.find((x) => x.id === id)?.direction ?? ''].filter((x) => x !== '').join(' \u00b7 '))));
    const shownId = wanted !== undefined ? wanted : team;
    const head = h('header', { class: 'dl-head' }, mine ? who(user)
      : teamPicker({ act: 'team', at: () => (wanted !== undefined ? wanted : team), ids: v.teams.map((x) => x.id), none: 'Choose a team', pick: switchTeam, ...(shownId === null ? {} : { body: who(shownId) }) }));
    const colour = mine ? user : shownId;
    if (colour !== null) bannerColour(head, colour);
    const box = h('section', { class: `dl-side tr-box ${side}`, 'aria-label': mine ? 'You send' : 'You get' }, head);
    if (t === null || (!mine && team === null)) {
      if (!mine) box.append(teamGrid({ ids: v.teams.map((x) => x.id), none: '', now: null, pick: switchTeam }));
      return box;
    }
    box.append(...[
      assets.length === 0 ? null : h('ul', { class: 'dl-pieces tr-assets' }, ...assets.map((a, i) =>
        pieceRow(side, a, t, marks !== null && marks.length === assets.length ? marks[i] : undefined,
          (next) => { void change(() => set(next === null ? assets.filter((x) => keyOf(x) !== keyOf(a)) : assets.map((x) => (keyOf(x) === keyOf(a) ? next : x)))); }))),
      h('a', { href: `#/trades/add/${side}`, class: 'dl-add', 'data-act': mine ? 'add-mine' : 'add-theirs', onclick: (e: Event) => { e.preventDefault(); if (!busy) go({ add: side }); } }, '+ Add'),
      h('footer', { class: 'dl-foot' }, capLine(t, used ?? null),
        t.needs.length === 0 ? null : h('div', { class: 'dl-needs' }, h('span', { class: 'muted' }, 'Needs'), h('span', null, t.needs.join(' \u00b7 ')))),
    ].filter((x): x is HTMLElement => x !== null));
    return box;
  }

  /** The room under the cap, now and after the deal (with any money held for his offers). */
  function capLine(t: TradeTeam, used: [number, number] | null): HTMLElement {
    const after = t.capSpace - (used === null ? 0 : used[1] - used[0]);
    return h('div', { class: 'tr-cap', 'data-team': t.id }, h('span', { class: 'muted' }, 'Cap space'),
      h('span', { class: 'num' }, after === t.capSpace ? null : `${capRoom(t.capSpace)} \u2192 `, h('b', { class: after < 0 ? 'loss' : '' }, capRoom(after))));
  }

  /** The scale: what goes out, what comes back and the difference, as his own staff see it. */
  function balance(): HTMLElement {
    const give = chk?.give ?? 0, get = chk?.get ?? 0, diff = get - give;
    // A smaller liability is the stronger side when both packages have negative value.
    const total = Math.abs(give) + Math.abs(get);
    const share = total === 0 ? 50 : Math.round(50 * (1 - diff / total));
    const bar = h('div', { class: 'tr-bar', 'aria-hidden': 'true' }, h('u', { class: 'give' }), h('u', { class: 'get' }));
    (bar.firstChild as HTMLElement).style.width = `${share}%`;
    (bar.lastChild as HTMLElement).style.width = `${100 - share}%`;
    return h('div', { class: 'dl-scale' },
      h('div', null, h('small', null, 'You send'), h('b', { class: 'num', 'data-give': '' }, String(give))),
      h('div', { class: 'dl-scale-mid' }, h('strong', { class: `num tr-diff ${diff > 0 ? 'win' : diff < 0 ? 'loss' : ''}`, 'data-diff': String(diff) }, signed(diff)), bar),
      h('div', null, h('small', null, 'You get'), h('b', { class: 'num', 'data-get': '' }, String(get))));
  }

  /** The men in the deal with a clause: whether each would go, and his own man to be asked. */
  function clauses(): HTMLElement | null {
    if (chk === null || chk.clause.length === 0) return null;
    return h('ul', { class: 'dl-clauses' }, ...chk.clause.map((c) => {
      const said = answers.get(`${c.id}|${team}`);
      const first = c.name.slice(c.name.lastIndexOf(' ') + 1);
      return h('li', { class: c.yes === false ? 'blocks' : '', 'data-clause': c.id },
        h('span', { class: 'dl-clause-who' }, playerLink(c.id, c.name), h('small', { class: 'muted' }, c.text), c.would === undefined ? null : h('span', { class: 'dl-would', role: 'img', 'aria-label': `Would go to ${c.would.join(', ')}` }, h('span', { class: 'tr-mark yes', 'aria-hidden': 'true' }, '\u2713'), ...c.would.map((id) => logoMark(id, 's')))),
        asking === c.id ? waitMark()
          : c.ask ? h('button', { type: 'button', class: 'dl-ask', 'data-act': 'ask-waive', 'data-id': c.id, disabled: busy || !v.open, onclick: () => { void askHim(c.id); } }, `Ask ${first} to waive`)
          : h('span', { class: `tr-mark ${c.yes ? 'yes' : 'no'}`, role: 'img', 'aria-label': c.yes ? 'Will go' : 'Will not go' }, c.yes ? '\u2713' : '\u2715'),
        said === undefined ? null : h('a', { class: 'dl-his voice-text', href: playerTalkHref(c.id) }, said.text));
    }));
  }

  /** What came back: his line with its mark, the counter with "Add it", the packages with "Load", the men he is moving. */
  function answerBox(a: Answer): HTMLElement {
    const t = v.other, gm = t?.gm ?? null;
    return h('section', { class: 'dl-answer tr-answer', 'data-kind': a.kind, 'aria-live': 'polite' },
      a.said === undefined ? null : h('div', { class: 'dl-gm' }, t === null ? null : logoMark(t.id, 'm'), h('b', null, a.said.who), t === null || gm === null ? null : h('span', { class: 'muted' }, t.name)),
      said(a),
      a.counter === undefined ? null : h('div', { class: 'tr-counter' }, h('span', null, assetName(a.counter.asset, a.counter.text, openTeam)), h('em', { class: 'num' }, String(a.counter.value)),
        h('button', { type: 'button', class: 'primary', 'data-act': 'take-counter', disabled: busy, onclick: () => { const c = a.counter!; void change(() => { gives = [...gives, c.asset]; labels.set(keyOf(c.asset), c.text); }); } }, 'Add it')),
      a.packages === undefined || a.packages.length === 0 ? null : h('ul', { class: 'tr-packages' }, ...a.packages.map((c) => h('li', null, tradeCard(c, { team: openTeam,
        load: () => { if (!busy && team !== null) void loadDeal(team, c.deal, { gives: c.gives, gets: c.gets }).then(paint); },
      }, { busy })))),
      a.kind === 'moving' && t !== null && a.men !== undefined && a.men.length > 0
        ? h('ul', { class: 'tr-men' }, ...a.men.map((m) => blockRow({ ...m, line: t.block.find((b) => b.id === m.id)?.line ?? rowOf({ kind: 'player', id: m.id }, t)?.sub ?? '' }, t.id))) : null,
      a.yes === true && (a.kind === 'propose' || a.kind === 'accept') ? h('a', { class: 'link', href: '#/trades/history' }, 'Trade history \u203a') : null);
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
      if (addTo === 'theirs') { ticked.clear(); addQuery = stillFinds(addQuery, v.other); }
      keep();
      await recheck();
      if (n === pickSeq) paint();
    })().catch((err: unknown) => { wanted = undefined; app.status(`Not done: ${(err as Error).message}`); paint(); });
  }
  /** The deal: one card a team, the scale and the one button under them. */
  function dealSection(): HTMLElement {
    const t = v.other;
    const offer = loaded === null ? null : v.offers.find((o) => o.id === loaded) ?? null;
    const empty = gives.length === 0 && gets.length === 0;
    const onlyHis = gets.length === 1 && gets[0]!.kind === 'player' && gives.length === 0;
    const problem = !v.open ? 'Window closed' : chk?.problem ?? null;
    const mustAsk = chk?.clause.some((c) => c.ask) === true;
    const ready = team !== null && !empty && problem === null && !mustAsk && !busy;
    const main = offer !== null && !gone.has(offer.id)
      ? h('button', { type: 'button', class: 'primary', 'data-act': 'accept', disabled: !ready, onclick: () => { void acceptOffer(offer); } }, 'Accept trade')
      : h('button', { type: 'button', class: 'primary', 'data-act': 'propose', disabled: !ready, onclick: () => { if (ready) void propose(); } }, 'Propose trade');
    const more = [
      onlyHis ? h('button', { type: 'button', 'data-act': 'ask', disabled: busy, onclick: () => ask() }, 'What would it take?') : null,
      team === null ? null : h('button', { type: 'button', 'data-act': 'moving', disabled: busy, onclick: () => moving() }, 'Who are you moving?'),
      t?.gm ? h('a', { class: 'btn', href: `#/talk/${encodeURIComponent(t.gm.id)}`, 'data-act': 'gm-thread' }, `Talk to ${t.gm.name}`) : null,
      offer === null ? null : h('button', { type: 'button', 'data-act': 'decline', disabled: busy, onclick: () => declineOffer(offer) }, 'Decline'),
      empty && team === null ? null : h('button', { type: 'button', 'data-act': 'clear', disabled: busy || empty, onclick: () => { void change(() => { gives = []; gets = []; labels.clear(); keepOpen.clear(); }, true); } }, 'Clear'),
    ];
    const panel = h('section', { class: 'dl tr-deal' },
      ans === null || ans.at === 'offers' ? null : answerBox(ans),
      h('div', { class: 'dl-sides', id: 'trade-sides' }, dealBox('mine'), dealBox('theirs')),
      clauses(),
      team === null ? null : h('div', { class: 'dl-bar' }, balance(),
        problem === null ? null : h('p', { class: 'trade-rule tr-problem', 'data-problem': '' }, problem), main),
      more.every((x) => x === null) ? null : h('div', { class: 'dl-more' }, ...more));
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

  /** Every offer found, one under the other. */
  function compareOffers(list: Found): HTMLElement {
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
      ...list.map(({ team: partner, card }, i) => {
        const mine = card.deal.from === user;
        const out = mine ? 'gives' : 'gets';
        const back = mine ? 'gets' : 'gives';
        const complete = (key: 'gives' | 'gets') => {
          const prices = card.values?.[key];
          return prices && prices.length === card.deal[key].length && prices.length === card[key].length &&
            prices.every(Number.isFinite);
        };
        const values = !card.stale && complete('gives') && complete('gets') ? card.values : undefined;
        const receive = sum(values?.[back]), send = sum(values?.[out]);
        const diff = receive === undefined || send === undefined ? undefined : receive - send;
        return h('li', { 'data-return': i, 'data-team': partner },
          h('div', { class: 'tr-source' }, teamHead(partner),
            card.stale ? h('small', null, 'Unavailable') : null,
            diff === undefined ? null : h('span', { class: 'tr-compare-net num' + (diff > 0 ? ' win' : diff < 0 ? ' loss' : '') }, 'Net ', signed(diff))),
          side('You receive', card.deal[back], offerLines(card, back), values?.[back]),
          side('You send', card.deal[out], offerLines(card, out), values?.[out]),
          h('button', { type: 'button', class: 'mini', 'data-act': 'load', disabled: busy || card.stale,
            'aria-label': 'Load offer ' + (i + 1) + ' · ' + shortName(partner),
            onclick: () => {
              if (busy) return;
              void loadDeal(partner, card.deal, card).then(paint);
            } }, 'Load'));
      }));
  }

  /** The offers on his desk, each a card he can answer where it is. */
  function offersSection(): HTMLElement {
    const sum = (x: number[] | undefined): number | undefined => x?.reduce((a, b) => a + b, 0);
    /** Every piece still there and priced: only then is there a sum to show. */
    const whole = (card: CardView): boolean => card.stale !== true && (['gives', 'gets'] as const).every((k) => card.values?.[k].length === card.deal[k].length);
    const side = (title: string, id: string, card: CardView, key: 'gives' | 'gets'): HTMLElement => {
      const lines = offerLines(card, key), pieces = card.deal[key], values = whole(card) ? card.values?.[key] : undefined, total = sum(values);
      return h('div', { class: 'of-side' }, h('div', { class: 'of-side-head' }, logoMark(id, 'm'), h('span', null, title), total === undefined ? null : h('b', { class: `num${total < 0 ? ' loss' : ''}` }, String(total))),
        h('ul', null, ...(lines.length === 0 ? [h('li', { class: 'faint' }, 'Future considerations')] : lines.map((l, i) => h('li', null,
          h('span', null, assetName(pieces.length === lines.length ? pieces[i] : undefined, l, openTeam)),
          values?.[i] === undefined ? null : h('span', { class: `num${values[i]! < 0 ? ' loss' : ' muted'}` }, String(values[i])))))));
    };
    const card = (o: OfferRow): HTMLElement => {
      const lapsed = gone.has(o.id), dead = lapsed || o.card.stale === true;
      const priced = whole(o.card) ? o.card.values : undefined, get = sum(priced?.gives), send = sum(priced?.gets), diff = get === undefined || send === undefined ? undefined : get - send;
      return h('li', { class: 'of-card', 'data-offer': o.id, 'data-msg': o.said === null ? null : o.said.id },
        h('header', null, logoMark(o.from, 'l'), h('div', { class: 'of-who' }, h('strong', null, o.gm), h('span', { class: 'muted num' }, `${o.fromName} \u00b7 ${standingOf(o.from)}`)), offerStatus(o.card, lapsed)),
        o.said === null ? null : h('p', { class: 'tr-line voice-text' }, wordsOf(live(o.said))),
        h('div', { class: 'of-sides' }, side('You get', o.from, o.card, 'gives'), side('You send', user, o.card, 'gets')),
        dead ? null : kidRows(o.card, (id) => { void look(id); }, busy),
        diff === undefined ? null : h('div', { class: 'of-net' }, h('span', { class: 'muted' }, 'Difference'), h('b', { class: `num ${diff > 0 ? 'win' : diff < 0 ? 'loss' : ''}` }, signed(diff))),
        h('div', { class: 'of-acts' },
          h('button', { type: 'button', class: 'primary', 'data-act': 'accept', 'data-offer': o.id, disabled: busy || dead || !v.open,
            // A man of his with a clause has to be asked first: the deal page does that.
            onclick: () => { if (o.ask) void loadOffer(o).then(paint); else void acceptOffer(o); } }, 'Accept'),
          h('button', { type: 'button', 'data-act': 'offer-open', 'data-offer': o.id, disabled: busy || dead, onclick: () => { void loadOffer(o).then(paint); } }, 'Work on it'),
          o.said === null ? null : h('a', { class: 'btn', 'data-act': 'talk', href: `#/talk/${encodeURIComponent(`gm:${o.from}`)}`, 'aria-label': `Talk to ${o.gm}` }, 'Talk'),
          h('button', { type: 'button', 'data-act': 'decline', 'data-offer': o.id, disabled: busy, onclick: () => { void declineOffer(o); } }, 'Decline')));
    };
    const desk = h('section', { class: 'tr-offers' },
      ans?.at === 'offers' ? answerBox(ans) : null,
      v.offers.length === 0 ? h('p', { class: 'empty' }, 'No offers') : h('ul', { class: 'of-list' }, ...v.offers.map(card)));
    desk.addEventListener('click', (e) => {
      if (busy || !isPlainClick(e) || !(e.target instanceof Element) || !e.target.closest('a.plink, .tr-pick-team')) return;
      profileReturns.set(app, { page: 'offers', summary: app.summary, pageTop: window.scrollY });
    }, true);
    return desk;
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
  function blockHead(mine: boolean, sortBy?: (key: string) => void, own: typeof cols = cols): HTMLElement {
    const heading = (key: string, label: string) => {
      if (!sortBy) return h('span', null, label);
      return h('button', { type: 'button', 'data-metric': key, onclick: () => sortBy(key) }, label);
    };
    return h('div', { class: 'tr-market-head' },
      ...own.map(c => heading(c.key, own === netCols && c.key === 'name' ? 'Goalie' : c.label)), mine ? null : heading('wants', 'Asking price'), mine || !sortBy ? null : heading('team', 'Team'));
  }

  function blockPlayer(row: AssetRow, team: string, scale: ReturnType<typeof valueScale>): HTMLElement {
    const p = row.player;
    const name = assetName(row.asset, row.text);
    if (name instanceof HTMLElement) name.classList.add('tr-name');
    return h('div', { class: 'tr-market-player' },
      playerThumbnail(team, row.player?.photo, 'tr-portrait'),
      h('div', { class: 'tr-row-main' }, h('b', null, name), row.medical ? h('small', { class: 'loss' }, medicalText(row.medical)) : null, teamHead(team, 'tr-code')),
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
          ...seasonCells(p).map(([label, value]) => h('span', null, value, h('small', null, ' ' + label))))) :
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
      header.append(h('a', { href: '#/trades/add/block', class: 'btn', 'data-act': 'block-add',
        onclick: (e: Event) => { e.preventDefault(); if (!busy) go({ add: 'block' }); } }, '+ Add'));
      if (!v.myBlock.length) return panel;
    } else {
      const teams = [...new Set(v.blocks.map(b => b.team))].sort((a, b) => shortName(a).localeCompare(shortName(b)));
      header.append(teamPicker({ act: 'block-team', at: () => blockTeam || null, ids: [null, ...teams], none: 'All teams', pick: (id) => { blockTeam = id ?? ''; paint(); } }));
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
    // The goalies stand under the skaters with columns of their own.
    const list = h('ul', { class: 'tr-list' }), nets = h('ul', { class: 'tr-list' });
    const sortBy = !controls ? undefined : (key: string) => changeOrder(key, key === view.sort ? !view.ascending : ascendingByDefault(key));
    const head = blockHead(mine, sortBy), netHead = blockHead(mine, sortBy, netCols);
    const scroll = h('div', { class: 'tr-scroll tr-market-table', tabindex: '0', role: 'region', 'aria-label': mine ? title : 'Other blocks' }, head, list, netHead, nets);
    const empty = h('div', { role: 'status' });
    const filter = (): void => {
      const terms = normalize(view.query).trim().split(/\s+/);
      const matches = shown.filter((b) => {
        const label = normalize([b.name, b.team, shortName(b.team), b.line, b.wants, ...playerPositions(b.row)].join(' '));
        return terms.every((term) => label.includes(term));
      });
      const skaters = matches.filter((b) => !isGoalie(b.row)), goalies = matches.filter((b) => isGoalie(b.row));
      const order = (rows: typeof matches, own: typeof cols): void => {
        const metric = own.find(c => c.key === view.sort);
        const key = (b: typeof matches[number]) => view.sort === 'team' ? shortName(b.team) : view.sort === 'wants' ? b.wants : metric?.of(b.row) ?? 0;
        rows.sort((a, b) => {
          const x = key(a), y = key(b);
          const diff = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
          return (view.ascending ? diff : -diff) || a.name.localeCompare(b.name);
        });
      };
      order(skaters, cols);
      order(goalies, netCols);
      list.replaceChildren(...skaters.map(render));
      nets.replaceChildren(...goalies.map(render));
      list.hidden = head.hidden = skaters.length === 0;
      nets.hidden = netHead.hidden = goalies.length === 0;
      scroll.hidden = matches.length === 0;
      empty.textContent = matches.length ? '' : shown.length ? 'No matches' : 'No listings';
    };
    filter();
    if (!controls) { panel.append(scroll); return panel; }
    const ascendingByDefault = (key: string) => ['team', 'name', 'wants', 'pos', 'gaa'].includes(key);
    function updateSort() {
      const direction = view.ascending ? 'Ascending' : 'Descending';
      for (const button of [...head.querySelectorAll('button'), ...netHead.querySelectorAll('button')]) {
        button.setAttribute('aria-pressed', String(button.dataset.metric === view.sort));
        button.dataset.way = button.dataset.metric === view.sort ? (view.ascending ? 'up' : 'down') : '';
        button.title = button.dataset.metric === view.sort ? direction : 'Sort by ' + button.textContent;
        button.setAttribute('aria-label', button.textContent + (button.dataset.metric === view.sort ? ', ' + direction : ''));
      }
    }
    function changeOrder(key: string, ascending: boolean) {
      view.sort = key;
      view.ascending = ascending;
      updateSort();
      filter();
      scroll.scrollTop = 0;
    }
    updateSort();
    panel.append(h('div', { class: 'tr-block-tools' }, h('input', {
      type: 'search', placeholder: mine ? 'Player or position' : 'Player, team or asking price',
      'aria-label': mine ? 'Search your block' : 'Search other blocks',
      style: 'width:100%;min-width:0;box-sizing:border-box', value: view.query,
      oninput: (e: Event) => { view.query = (e.currentTarget as HTMLInputElement).value; filter(); scroll.scrollTop = 0; },
    })), empty, scroll);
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
            const buttons = selection()?.querySelectorAll<HTMLButtonElement>('button:not(.tr-tray-keep)');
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

  const searchText = (r: AssetRow): string => normalize([r.text, r.sub, r.player?.pos].join(' '));
  /** What he typed, kept for the next team when it finds something there (a position, a round); a name from the last team is cleared. */
  function stillFinds(typed: string, t: TradeTeam | null): string {
    const terms = normalize(typed).trim().split(/\s+/);
    return rowsOf(t).some((r) => terms.every((x) => searchText(r).includes(x))) ? typed : '';
  }

  /** Whose men are on the page: his own team first, then the others, by the arrows or the list. */
  function findTeam(): HTMLElement {
    return teamPicker({ act: 'find-team', at: () => findOther?.id ?? user, ids: [user, ...v.teams.map((t) => t.id)], none: '', pick: (id) => {
      void preview(async () => {
        findOther = id === null || id === user ? null : (await app.client.get({ kind: 'trades', with: id })).other;
        findTicked.clear();
        findKeep.clear();
        findQuery = stillFinds(findQuery, findOther ?? v.mine);
        found = null;
        findRule = null;
        foundAt = 0;
      });
    } });
  }

  function findSection(): HTMLElement {
    const t = findOther ?? v.mine;
    const done = h('button', { type: 'button', class: 'primary', 'data-act': 'find' });
    const rule = findRule === null ? null : h('p', { class: 'trade-rule', 'data-rule': '' }, findRule);
    const clearRule = () => { findRule = null; rule?.remove(); };
    const buying = t.id !== user;
    const selected = selectionStrip(t, findTicked, row => {
      const key = keyOf(row.asset);
      if (!row.player?.salary) return null;
      const share = findKeep.get(key);
      return h('button', { type: 'button', class: 'tr-tray-keep', 'data-act': 'retention', 'data-id': key, 'aria-expanded': String(keepOpen.has(key)), disabled: busy,
        onclick: () => { if (!keepOpen.delete(key)) keepOpen.add(key); paint(); } }, share === undefined ? 'Retain' : `Retain ${pct(share)}`);
    }, clearRule);
    // The slider of each man whose share is open, under the strip.
    const keeps = h('div', { class: 'tr-tray-keeps' }, ...rowsOf(t).filter(r => findTicked.has(keyOf(r.asset)) && keepOpen.has(keyOf(r.asset)) && r.player?.salary).map(r => {
      const key = keyOf(r.asset);
      return h('div', null, h('b', null, r.text), keepRow({ key, name: r.text, hit: r.player!.salary, share: findKeep.get(key) ?? (buying ? 0 : undefined), auto: !buying,
        commit: (share) => { clearRule(); if (share === undefined) findKeep.delete(key); else findKeep.set(key, share); paint(); } }));
    }));
    const count = (): void => {
      done.textContent = findTicked.size ? 'Find a trade · ' + findTicked.size : 'Find a trade';
      (done as HTMLButtonElement).disabled = !findTicked.size || busy;
      for (const key of findKeep.keys()) if (!findTicked.has(key)) findKeep.delete(key);
      tray.hidden = findTicked.size === 0;
      selected.refresh();
    };
    const tray = h('div', { class: 'tr-tray' }, h('div', { class: 'tr-tray-row' }, selected.node, done), keeps);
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
      // A share he set goes with the question; a man with none set may come back with what the other team needs.
      const asked = assets.map(a => { const share = findKeep.get(keyOf(a)); return share === undefined || a.kind !== 'player' ? a : { ...a, keep: share }; });
      void run(() => app.client.findTrade(asked), (r) => {
        found = r.refused !== undefined ? null : r.found ?? [];
        findRule = r.refused ?? null;
        foundAt = 0;
      }, true);
    });
    const empty = h('div', { role: 'status', class: 'muted' });
    const search = h('input', { type: 'search', placeholder: 'Player, prospect or pick',
      'aria-label': 'Search trade assets', value: findQuery });
    const panel = h('section', { class: 'tr-find panel' },
      h('h2', { class: 'sr-only' }, 'Find a trade'),
      h('div', { class: 'tr-selection' }, findTeam(), h('span', { class: 'muted num tr-standing' }, standingOf(t.id)), search), empty,
      ...assetTable({ act: 'find-pick', t, players: t.players, prospects: t.prospects, picks: t.picks, taken: new Set(), onBlock: new Set(t.block.map(b => b.id)), sel: findTicked, view: findView, onCount: () => { clearRule(); count(); } }), rule, tray);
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
    const labels = new Map(rowsOf(t).map(r => [keyOf(r.asset), searchText(r)]));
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
          st === undefined ? null : h('span', { class: 'mono-line tr-standing' }, `${st.record} \u00b7 ${ordinal(st.rank)}`)),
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
    const title = findOther ? 'Trade options' : 'Offers';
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

  /** The league's trades, newest first, or only his own. */
  function aroundSection(): HTMLElement {
    const list = v.recent.filter((r) => !historyMine || r.sides?.some((s) => s.team === user) === true);
    const tab = (label: string, mine: boolean): HTMLElement => h('button', { type: 'button', class: 'tr-chip', 'data-act': 'history-who', 'data-id': label, 'aria-pressed': String(historyMine === mine), onclick: () => { historyMine = mine; historyShown = 30; paint(); } }, label);
    return h('section', { class: 'tr-around' }, h('h2', { class: 'sr-only' }, 'Trades around the league'),
      h('div', { class: 'tr-chips', role: 'group', 'aria-label': 'Show' }, tab('League', false), tab(shortName(user), true)),
      list.length ? null : h('p', { class: 'empty' }, 'No trades yet'),
      h('ul', { class: 'hi-list tr-recent' }, ...list.slice(0, historyShown).map((r) => h('li', { class: r.sides?.some((s) => s.team === user) ? 'mine' : '' },
        h('span', { class: 'hi-date num' }, r.date),
        ...(r.sides?.map(side => h('div', { class: 'hi-side' }, logoMark(side.team, 'm'),
          h('div', null, h('strong', null, shortName(side.team)), h('ul', null, ...(side.pieces.length === 0 ? [h('li', { class: 'muted' }, 'Future considerations')]
            : side.pieces.map((p) => h('li', null, p.id === undefined ? p.text : assetName({ kind: p.kind, id: p.id } as Asset, p.text)))))))) ?? [h('span', null, r.text)])))),
      list.length > historyShown ? h('button', { type: 'button', class: 'hi-more', 'data-act': 'history-more', onclick: () => { historyShown += 30; paint(); } }, 'More') : null);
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
    // What he is looking at stays when the team changes; a team with none of it shows everything, and the next one goes back to it.
    const chip = chips.includes(view.chip) ? view.chip : 'All';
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
        r.medical ? h('small', { class: 'loss' }, h('br'), medicalText(r.medical)) : null),
      o.onBlock.has(idOf(r)) ? h('span', { class: 'tr-dot block', role: 'img', 'aria-label': 'On the block', title: 'On the block' }) : null,
      r.player?.clause ? h('span', { class: 'badge tr-clause-badge' }, r.player.clause) : null,
      r.blocked === undefined ? null : h('span', { class: 'tr-lock', role: 'img', 'aria-label': r.blocked, title: r.blocked }, '\u{1F512}'));
    const rowClass = (r: AssetRow): string => `tr-add-row${r.blocked !== undefined ? ' locked' : ''}${o.taken.has(keyOf(r.asset)) ? ' taken' : ''}`;
    const by = cols.find((c) => c.key === view.sort.key) ?? cols[1]!;
    /** In the order he chose; a list without that column stands by trade value. */
    const ranked = (rows: AssetRow[], own: typeof cols): AssetRow[] => {
      const col = own.find((c) => c.key === view.sort.key), up = col !== undefined && view.sort.up;
      return rows.slice().sort((a, b) => {
        const x = (col ?? own[1]!).of(a), y = (col ?? own[1]!).of(b);
        const d = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
        return (up ? d : -d) || b.value - a.value;
      });
    };
    const sorted = (rows: AssetRow[]): AssetRow[] => ranked(rows, cols);
    const shown = players.filter((r) => chip === 'All' || playerPositions(r).includes(chip));
    const skaters = sorted(shown.filter((r) => !isGoalie(r))), goalies = ranked(shown.filter(isGoalie), netCols);
    // Player-only columns have no meaning for picks or unsigned prospects.
    const plainRows = (rows: AssetRow[]): AssetRow[] =>
      by.key === 'name' || by.key === 'value' ? sorted(rows) : rows.slice().sort((a, b) => b.value - a.value);
    // Narrow screens disclose the same position buttons and sortable column headings as desktop.
    // Picks and prospects use value order when a skater-only metric is selected.
    const plainSort = by.key === 'name' || by.key === 'value' ? view.sort : { key: 'value', up: false };
    const current = chip === 'Picks' || chip === 'Prospects' ? plainSort : view.sort;
    const metric = (chip === 'G' ? netCols : cols).find(c => c.key === current.key) ?? netCols.find(c => c.key === current.key) ?? by;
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
    tools.append(toggle('asset-filter', 'Show', chip),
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
      const player = label === 'Player' || label === 'Goalie';
      const own = label === 'Goalie' ? netCols : cols;
      const sort = !player ? plainSort : own.some((c) => c.key === view.sort.key) ? view.sort : { key: 'value', up: false };
      return h('div', { class: 'tr-add-row tr-add-headrow' + (player ? '' : ' tr-add-plain'), role: 'row' },
        h('span', { class: 'tr-tick-head' }),
        ...(player ? own : cols.slice(0, 2)).map(c => h('button', {
          type: 'button', class: `tr-col tr-col-${c.key}`, 'data-sort': c.key,
          'aria-sort': c.key === sort.key ? (sort.up ? 'ascending' : 'descending') : null,
          onclick: (event: Event) => {
            view.sort = { key: c.key, up: c.key === sort.key ? !sort.up : c.key === 'name' || c.key === 'gaa' };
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
        ...['gp', 'g', 'a', 'p'].map((slot, i) => h('span', { class: `tr-col-${slot} num`, 'data-k': d === undefined ? null : seasonCells(d)[i]![0] }, d === undefined ? '' : seasonCells(d)[i]![1]))));
    };
    const plainRow = (r: AssetRow): HTMLElement => h('li', { class: `${rowClass(r)} tr-add-plain`, 'data-key': keyOf(r.asset) }, tick(r), name(r), assetValue(r, scale), h('span', { class: 'muted num tr-add-sub' }, r.sub));
    const group = (title: string, rows: AssetRow[], row: (r: AssetRow) => HTMLElement, top: HTMLElement | null = null): HTMLElement | null =>
      rows.length === 0 ? null : h('section', { class: 'tr-add-group' }, h('h2', null, title), h('div', { class: 'tr-add-scroll' }, top, h('ul', { class: 'tr-add-list', onclick: selectAsset }, ...rows.map(row))));
    return [
      tools,
      h('div', { class: 'tr-chips', role: 'group', 'aria-label': 'Show' }, ...chips.map((c) => h('button', {
        type: 'button', class: 'tr-chip', 'data-chip': c, 'aria-pressed': String(chip === c), onclick: (event: Event) => { view.chip = c; redraw(event); },
      }, c))),
      group('Players', skaters, playerRow, head('Player')),
      group('Goalies', goalies, playerRow, head('Goalie')),
      chip === 'All' || chip === 'Prospects' ? group('Prospects', plainRows(prospects), plainRow, head('Prospect')) : null,
      chip === 'All' || chip === 'Picks' ? group('Picks', plainRows(picks), plainRow, head('Pick')) : null,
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
      done.textContent = side === 'block' ? `Add to block \u00b7 ${ticked.size}` : `Add to deal \u00b7 ${ticked.size}`;
      (done as HTMLButtonElement).disabled = ticked.size === 0 || busy;
      tray.hidden = ticked.size === 0;
    };
    const tray = h('div', { class: 'tr-tray' }, h('div', { class: 'tr-tray-row' }, selected.node, done));
    count();
    const back = side === 'block' ? { label: '\u2039 Trade block', to: { section: 'blocks' as Section }, href: '#/trades/blocks' } : { label: '\u2039 Deal', to: { section: 'build' as Section }, href: dealAddress() };
    const search = h('input', { type: 'search', placeholder: side === 'block' ? 'Player or position' : 'Player, prospect or pick',
      'aria-label': 'Search available assets', value: addQuery });
    const empty = h('div', { role: 'status', class: 'muted' });
    const panel = h('section', { class: `tr-addpage panel ${side}` },
      h('a', { href: back.href, class: 'back-link', 'data-act': 'add-back', onclick: (e: Event) => { e.preventDefault(); leaveAdd(back.to.section, true); } }, back.label),
      h('div', { class: 'tr-selection' },
        side === 'theirs' ? teamPicker({ act: 'team', at: () => (wanted !== undefined ? wanted : team), ids: v.teams.map((x) => x.id), none: 'Choose a team', pick: switchTeam }) : teamHead(t.id, 'tr-team-big'),
        h('span', { class: 'muted num tr-standing' }, [standingOf(t.id), capRoom(t.capSpace), t.direction].filter((x) => x !== '').join(' \u00b7 ')), search), empty,
      ...assetTable({ act: `add-${side}`, t, players, prospects: side === 'block' ? [] : t.prospects, picks: side === 'block' ? [] : t.picks, taken: inDeal, onBlock, sel: ticked, view: addView, onCount: count }), tray);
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
      reveal = true;
      if (r.refused !== undefined) { ans = { kind: 'rule', refused: r.refused }; return; }
      ans = { kind: 'propose', ...(r.yes === undefined ? {} : { yes: r.yes }), ...(r.said === undefined ? {} : { said: r.said }), ...(r.counter === undefined ? {} : { counter: r.counter }) };
      if (r.yes === true) { gives = []; gets = []; labels.clear(); loaded = null; drop(); }
    });
  }
  async function ask(): Promise<void> {
    const man = gets[0];
    if (man?.kind !== 'player') return;
    await run(() => app.client.whatItTakes(man.id, man.keep), (r) => {
      reveal = true;
      ans = r.refused !== undefined ? { kind: 'rule', refused: r.refused }
        : { kind: 'ask', ...(r.yes === undefined ? {} : { yes: r.yes }), ...(r.said === undefined ? {} : { said: r.said }), ...(r.packages === undefined ? {} : { packages: r.packages }) };
    });
  }
  async function moving(): Promise<void> {
    const t = team!;
    await run(() => app.client.whoMoving(t), (r) => { reveal = true; ans = r.refused !== undefined ? { kind: 'rule', refused: r.refused } : { kind: 'moving', ...(r.said === undefined ? {} : { said: r.said }), ...(r.men === undefined ? {} : { men: r.men }) }; });
  }
  /** Asks one of his own men to waive for this team. His words come from his own thread, the AI's when it writes them in time. */
  async function askHim(id: string): Promise<void> {
    const to = team!, who = `player:${id}`;
    if (busy) return;
    asking = id;
    await run(() => app.client.askWaive(id, to), async (r) => {
      if (r.waive === undefined) { ans = { kind: 'rule', refused: r.refused ?? 'Not done' }; return; }
      let text = r.waive.text;
      try {
        const thread = await app.client.get({ kind: 'talkThread', who });
        text = thread.lines.filter((l) => !l.mine).pop()?.text ?? text;
        const read = await app.client.talkRead(who);
        app.setSummary(read.summary);
        void autosave(read.summary);
      } catch { /* his built-in words stand */ }
      answers.set(`${id}|${to}`, { yes: r.waive.yes, text });
    });
    asking = null;
    paint();
  }
  /** The deal on the page was this offer: it is done with. An offer answered from its own card leaves the deal he is building alone. */
  const wasLoaded = (o: OfferRow): void => { if (loaded === o.id) { gives = []; gets = []; labels.clear(); loaded = null; drop(); } };
  /** The answer belongs to the tab it was asked on. */
  const onTab = (): { at?: 'offers' } => (section === 'offers' ? { at: 'offers' } : {});
  async function acceptOffer(o: OfferRow): Promise<void> {
    await run(() => app.client.answerOffer(o.id, true), async (r) => {
      reveal = true;
      if (r.refused !== undefined) { ans = { kind: 'rule', refused: r.refused, ...onTab() }; if (isGone(r.refused)) gone.add(o.id); return; }
      ans = { kind: 'accept', yes: true, ...onTab(), ...(r.said === undefined ? {} : { said: r.said }) };
      wasLoaded(o);
    });
  }
  async function declineOffer(o: OfferRow): Promise<void> {
    await run(() => app.client.answerOffer(o.id, false), (r) => {
      reveal = true;
      if (r.refused !== undefined) { ans = { kind: 'rule', refused: r.refused, ...onTab() }; return; }
      ans = null;
      wasLoaded(o);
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
      { id: 'build', label: 'Deal', href: dealAddress() },
      { id: 'offers', label: v.offers.length === 0 ? 'Offers' : `Offers · ${v.offers.length}`, href: '#/trades/offers' },
      { id: 'find', label: 'Find', href: '#/trades/find' },
      { id: 'blocks', label: 'Block', href: '#/trades/blocks' },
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
    const toolbar = tabs && h('div', { class: 'tr-toolbar' }, tabs);
    // The heading stays the one the frame has seen (it keeps a title the bar already says for screen readers).
    root.replaceChildren(
      root.querySelector(':scope > .page-head') ?? teamHeading('Trades', app.summary),
      h('div', { class: 'trades-grid' }, toolbar, ...panels),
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

  // The arrow keys swap the other team, as the square arrows do.
  // Heard on the document: a redraw leaves the focus on the page's body.
  let shown = false;
  const swapKey = (e: KeyboardEvent): void => {
    if (root.isConnected) shown = true;
    else { if (shown) document.removeEventListener('keydown', swapKey); return; }
    if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !(e.target instanceof Element)) return;
    if (e.target !== document.body && !root.contains(e.target)) return;
    if (e.target.closest('input, textarea, select, [role="dialog"], [role="region"]') || root.querySelector('.tr-sheet')) return;
    const act = addTo === 'theirs' || (addTo === null && section === 'build') ? 'team' : addTo === null && section === 'find' ? 'find-team' : null;
    const button = act === null ? null : root.querySelector<HTMLButtonElement>(`[data-act="${act}-${e.key === 'ArrowLeft' ? 'prev' : 'next'}"]`);
    if (button && !button.disabled) { e.preventDefault(); button.click(); }
  };
  document.addEventListener('keydown', swapKey);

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
