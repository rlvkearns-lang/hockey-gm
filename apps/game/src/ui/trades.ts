/**
 * The Trades page (#/trades, #/trades/<team>, #/trades/offer/<id>): three columns wide, one column on a phone (the deal first). The left has the offers to the GM, his block and the other teams' blocks;
 * the middle is the deal: a team picker, the other team's box and its GM, the two boxes of assets (a value, a remove and a kept-salary choice on each), the clause box, the cap lines, the balance,
 * the buttons and the other GM's answer, then Find a trade; the right has what each team needs and the league's last ten trades. Every change of the deal asks the worker for what it comes to; a command
 * is one request and its buttons are off until the reply comes. The words are the GMs' and the rules' own; the rest is marks, labels and numbers.
 * A deal from Talk comes in by a small hand-off (`trade-card.ts`), an offer by the address.
 */
import type { Asset, Deal } from '@hockey/league';
import { swipeOf, type Touch } from './swipe';
import { capM, signed } from '../format';
import type { AssetRow, CardView, DealCheck, OfferRow, SaidLine, TradeReply, TradesView, TradeTeam } from '../protocol';
import { autosave } from '../store';
import { forgetTradeDraft, readTradeDraft, saveTradeDraft } from '../trade-draft';
import type { App } from './app';
import { h, shortName } from './dom';
import { askLines, wordsOf } from './talk';
import { assetName, isGone, stateMark, takeCarried, teamHead, tradeCard } from './trade-card';

/** A key that tells one asset from another. */
export const keyOf = (a: Asset): string => (a.kind === 'pick' ? `k:${a.year}:${a.round}:${a.original}` : `${a.kind === 'player' ? 'p' : 'r'}:${a.id}`);
const withKeep = (a: Asset, keep: number): Asset => (a.kind !== 'player' ? a : keep === 0 ? { kind: 'player', id: a.id } : { kind: 'player', id: a.id, keep: keep as 0.25 | 0.5 });
const rowsOf = (t: TradeTeam | null): AssetRow[] => (t === null ? [] : [...t.players, ...t.prospects, ...t.picks]);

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
const SCROLLERS = ['.tr-offers .tr-scroll', '.tr-others .tr-scroll', '.tr-block .tr-pick', '.tr-box.mine .tr-pick', '.tr-box.theirs .tr-pick'];
/** The scroll of every list that matches each selector, put back (in order) after a redraw. */
export function keepScrolls(root: ParentNode, selectors: readonly string[]): () => void {
  const saved = selectors.map((sel) => [sel, [...root.querySelectorAll<HTMLElement>(sel)].map((el) => el.scrollTop)] as const);
  return () => { for (const [sel, tops] of saved) root.querySelectorAll<HTMLElement>(sel).forEach((el, i) => { const top = tops[i] ?? 0; if (top > 0) el.scrollTop = top; }); };
}
/** Which control this is: its hook, what it acts on and where it sits, so a redraw can put the focus back on it. */
const focusKey = (e: HTMLElement): string => [e.dataset.act ?? (e.hasAttribute('data-filter') ? 'filter' : e.hasAttribute('data-find') ? 'find-man' : ''), e.dataset.id ?? e.dataset.offer ?? e.dataset.block ?? '', e.dataset.side ?? '', e.closest<HTMLElement>('.tr-box')?.className ?? '', e.closest<HTMLElement>('[data-key]')?.dataset.key ?? '', e.closest('.tr-block') ? 'block' : ''].join('|');

/** What the other GM said (or the rule that stopped the deal) and what came with it. */
type Answer = { kind: 'propose' | 'ask' | 'moving' | 'accept' | 'rule'; yes?: boolean; said?: SaidLine; refused?: string; counter?: AssetRow; packages?: CardView[]; men?: { id: string; name: string; wants: string }[] };
/** The small red mark of a contract that weighs on him. */
const overMark = (over: boolean | undefined): HTMLElement | null => (over === true ? h('span', { class: 'tr-over', role: 'img', 'aria-label': 'Contract' }, '$') : null);
type Found = NonNullable<TradeReply['found']>;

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
  let adding: 'mine' | 'theirs' | null = null;
  let blockOpen = false;
  let blockTeam = '';
  let findMan = '';
  let findKeep: number | null = null;
  let includeExtras = false;
  let acquire = false;
  let searchReason = '';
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
  /** The address names the team shown (or the offer worked on), so Back from a player's page opens the deal again (boot writes it only for this page while it is on screen). */
  const say = (): void => { app.replaceAddress?.(origin !== null ? `#/trades/offer/${origin}` : team === null ? '#/trades' : `#/trades/${team}`, root); };
  const keep = (): void => {
    saveTradeDraft(app, gameKey, { team, gives, gets, loaded, origin, labels: [...labels] });
    say();
  };
  /** The deal is done with (cleared, made or declined): no draft, and no offer in the address. */
  const drop = (): void => { origin = null; forgetTradeDraft(); say(); };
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

  const reset = (): void => { gives = []; gets = []; labels.clear(); loaded = null; chk = null; ans = null; found = null; adding = null; };

  /** Puts a deal (the GM's side first) on the page, with the other team's view. */
  async function loadDeal(t: string, deal: { gives: Asset[]; gets: Asset[] }, lines?: { gives: string[]; gets: string[] }, offer: number | null = null): Promise<void> {
    reset();
    team = t;
    gives = deal.gives.map((a) => ({ ...a }));
    gets = deal.gets.map((a) => ({ ...a }));
    deal.gives.forEach((a, i) => { const l = lines?.gives[i]; if (l !== undefined) labels.set(keyOf(a), l); });
    deal.gets.forEach((a, i) => { const l = lines?.gets[i]; if (l !== undefined) labels.set(keyOf(a), l); });
    loaded = offer; origin = offer;
    await refetch(t);
    await recheck();
    keep();
  }
  const loadOffer = (o: OfferRow): Promise<void> => loadDeal(o.from, { gives: o.card.deal.gets, gets: o.card.deal.gives }, { gives: o.card.gets, gets: o.card.gives }, o.id);

  // Where the page opens: a deal carried from Talk or the Player page, an offer by its address, a team by its address.
  const carried = takeCarried();
  if (carried !== null) {
    if (carried.team === null) { gives = carried.gives; await recheck(); } else await loadDeal(carried.team, carried, carried.lines);
  } else {
    // His draft comes back at the plain address, at the address of its own team and at the address of the offer it was worked from; any other address starts fresh.
    const d = readTradeDraft(app, gameKey);
    const mine = d !== null && (args[0] === undefined || (args[0] === 'offer' ? d.origin === Number(args[1]) : d.team === args[0]));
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
  function blockRow(b: { id: string; name: string; line: string; wants: string }, t: string): HTMLElement {
    return pressRow({ kind: 'player', id: b.id }, b.name, b.line, h('span', { class: 'tr-row-side' }, teamHead(t, 'tr-code'), h('span', { class: 'badge' }, b.wants)), h('button', {
      type: 'button', class: 'tr-row', 'data-act': 'load', 'data-block': b.id, 'data-team': t,
      onclick: () => { if (!busy) void loadDeal(t, { gives: [], gets: [{ kind: 'player', id: b.id }] }, { gives: [], gets: [b.name] }).then(paint); },
    }));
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
      const keep = a.kind === 'player' ? (a.keep ?? 0) : null;
      return h('li', { class: 'tr-asset', 'data-key': keyOf(a) },
        h('b', null, assetName(a, text, t?.id)),
        h('em', { class: 'num' }, overMark(mark?.over ?? row?.over), row === undefined && mark === undefined ? '' : String(mark?.value ?? row!.value)),
        h('button', { type: 'button', class: 'mini', 'data-act': 'remove', 'data-side': side, 'aria-label': `Remove ${text}`, disabled: busy, onclick: () => { void change(() => set(assets.filter((x) => keyOf(x) !== keyOf(a)))); } }, '×'),
        row === undefined || row.sub === '' ? null : h('span', { class: 'muted num tr-sub' }, row.sub),
        keep === null ? null : h('select', {
          'data-act': 'keep', 'aria-label': `Salary kept on ${text}`, disabled: busy,
          onchange: (e: Event) => { const k = Number((e.currentTarget as HTMLSelectElement).value) / 100; void change(() => set(assets.map((x) => (keyOf(x) === keyOf(a) ? withKeep(x, k) : x)))); },
        }, ...([['0', 'None'], ['25', '25%'], ['50', '50%']] as const).map(([val, label]) => h('option', { value: val, selected: Number(val) === Math.round(keep * 100) }, label))));
    }));
    const choose = adding !== side || t === null ? null : h('ul', { class: 'tr-pick' }, ...rowsOf(t).filter((r) => !assets.some((a) => keyOf(a) === keyOf(r.asset))).map((r) => pressRow(r.asset, r.text, r.sub,
      h('span', { class: 'tr-row-side' }, r.blocked === undefined ? h('em', { class: 'num' }, overMark(r.over), String(r.value)) : h('span', { class: 'badge tr-blocked' }, r.blocked)),
      h('button', {
        type: 'button', class: 'tr-row', 'data-act': mine ? 'add-mine' : 'add-theirs', 'data-id': keyOf(r.asset), disabled: r.blocked !== undefined || busy,
        onclick: () => { adding = null; void change(() => { set([...assets, r.asset]); labels.set(keyOf(r.asset), r.text); }); },
      }))));
    const name = mine ? shortName(user) : team === null ? 'Their team' : shortName(team);
    return h('div', { class: `tr-box ${mine ? 'mine' : 'theirs'}` },
      h('h2', null, h('span', null, `${name} gives`), h('span', { class: 'num tr-val' }, String(value))),
      list,
      team === null ? null : h('button', { type: 'button', class: 'tr-add', 'data-act': mine ? 'add-mine' : 'add-theirs', 'aria-expanded': String(adding === side), disabled: busy, onclick: () => { adding = adding === side ? null : side; paint(); } }, '+ Add a player, prospect or pick'),
      choose);
  }

  /** Cap space before and after for one team: "Cap space $2.1M → $4.0M". */
  function capLine(id: string, t: TradeTeam | null, used: [number, number] | null): HTMLElement | null {
    if (t === null) return null;
    const after = used === null ? t.capSpace : t.capSpace - (used[1] - used[0]);
    return h('div', { class: 'tr-cap', 'data-team': id }, teamHead(id, 'tr-code'), h('span', { class: 'tr-cap-k' }, 'Cap space'),
      h('span', { class: 'num' }, `${capM(t.capSpace, 1)} → `, h('span', { class: after < 0 ? 'loss' : 'win' }, capM(after, 1))));
  }

  /** The balance band: what you give, what you get, the difference and the bar. */
  function balance(): HTMLElement {
    const give = chk?.give ?? 0, get = chk?.get ?? 0, diff = get - give;
    const total = give + get;
    const mark = h('div', { class: `tr-diff ${diff > 0 ? 'win' : diff < 0 ? 'loss' : ''}`, 'data-diff': String(diff) }, diff > 0 ? `${signed(diff)} FOR YOU` : signed(diff));
    const bar = h('div', { class: 'tr-bar', 'aria-hidden': 'true' }, h('u', { class: 'give' }), h('u', { class: 'get' }));
    (bar.firstChild as HTMLElement).style.width = total === 0 ? '50%' : `${Math.round((100 * give) / total)}%`;
    (bar.lastChild as HTMLElement).style.width = total === 0 ? '50%' : `${100 - Math.round((100 * give) / total)}%`;
    return h('div', { class: 'tr-balance' },
      h('div', { class: 'tr-balance-row' },
        h('div', null, h('span', { class: 'mono-line' }, 'You give'), h('b', { class: 'num tr-big', 'data-give': '' }, String(give))),
        mark,
        h('div', { class: 'tr-right' }, h('span', { class: 'mono-line' }, 'You get'), h('b', { class: 'num tr-big', 'data-get': '' }, String(get)))),
      bar);
  }

  /** His answer under the buttons: his line with its mark, the counter with "Add it", the packages as cards with "Load", the men he is moving. */
  function answerBox(a: Answer): HTMLElement {
    const t = v.other;
    return h('div', { class: 'tr-answer', 'data-kind': a.kind },
      said(a),
      a.counter === undefined ? null : h('div', { class: 'tr-counter' }, h('span', null, assetName(a.counter.asset, a.counter.text)), h('em', { class: 'num' }, String(a.counter.value)),
        h('button', { type: 'button', 'data-act': 'take-counter', disabled: busy, onclick: () => { const c = a.counter!; void change(() => { gives = [...gives, c.asset]; labels.set(keyOf(c.asset), c.text); }); } }, 'Add it')),
      a.packages === undefined || a.packages.length === 0 ? null : h('ul', { class: 'tr-packages' }, ...a.packages.map((c) => h('li', null, tradeCard(c, {
        load: () => { if (!busy && team !== null) void loadDeal(team, c.deal, { gives: c.gives, gets: c.gets }).then(paint); },
      }, { busy })))),
      a.kind === 'moving' && t !== null && a.men !== undefined && a.men.length > 0
        ? h('ul', { class: 'tr-men' }, ...a.men.map((m) => blockRow({ ...m, line: t.block.find((b) => b.id === m.id)?.line ?? rowOf({ kind: 'player', id: m.id }, t)?.sub ?? '' }, t.id))) : null);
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
    const picker = h('select', {
      'data-act': 'team', 'aria-label': 'Team', disabled: busy,
      onchange: (e: Event) => {
        const id = (e.currentTarget as HTMLSelectElement).value;
        // His side of the deal stays (with its kept-salary choices); the other team's goes, and so does the link to a loaded offer.
        const n = ++pickSeq;
        const next = id === '' ? null : id;
        const sel = e.currentTarget as HTMLSelectElement;
        void (async () => {
          let fresh: TradesView;
          try { fresh = await app.client.get({ kind: 'trades', with: next }); } catch (err) {
            if (n === pickSeq) { sel.value = team ?? ''; app.status(`Not done: ${(err as Error).message}`); }
            return;
          }
          if (n !== pickSeq) return;
          v = fresh; team = next;
          for (const a of gets) labels.delete(keyOf(a));
          gets = []; loaded = null; origin = null; chk = null; ans = null; found = null; adding = null;
          keep();
          await recheck();
          if (n === pickSeq) paint();
        })().catch((err: unknown) => { sel.value = team ?? ''; app.status(`Not done: ${(err as Error).message}`); });
      },
    }, h('option', { value: '' }, 'Choose a team'), ...v.teams.map((x) => h('option', { value: x.id, selected: x.id === team }, x.name)));
    const buttons = [
      offer !== null && !gone.has(offer.id)
        ? h('button', { type: 'button', class: 'primary', 'data-act': 'accept', disabled: busy || !v.open || problem !== null, onclick: () => acceptOffer(offer) }, 'Accept')
        : h('button', { type: 'button', class: 'primary', 'data-act': 'propose', disabled: !canPropose, onclick: () => { if (canPropose) void propose(); } }, 'Propose'),
      onlyHis ? h('button', { type: 'button', 'data-act': 'ask', disabled: busy, onclick: () => ask() }, 'What would it take?') : null,
      team === null ? null : h('button', { type: 'button', 'data-act': 'moving', disabled: busy, onclick: () => moving() }, 'Who are you moving?'),
      offer === null ? null : h('button', { type: 'button', 'data-act': 'decline', disabled: busy, onclick: () => declineOffer(offer) }, 'Decline'),
      h('button', { type: 'button', 'data-act': 'clear', disabled: busy, onclick: () => { void change(() => { gives = []; gets = []; labels.clear(); }, true); } }, 'Clear'),
    ];
    return h('section', { class: 'tr-deal panel' },
      h('div', { class: 'tr-pick-team' }, h('h2', null, 'Trade with'), picker),
      t === null ? null : h('div', { class: 'tr-other' },
        teamHead(t.id, 'tr-team-big'),
        t.gm === null ? null : h('span', { class: 'tr-gm' }, h('span', { class: 'mono-line' }, 'GM'), h('a', { href: `#/talk/${encodeURIComponent(t.gm.id)}`, 'data-act': 'gm-thread' }, t.gm.name))),
      h('div', { class: 'tr-boxes' }, dealBox('mine'), dealBox('theirs')),
      chk === null || chk.clause.length === 0 ? null : h('div', { class: 'tr-clauses' }, ...chk.clause.map((c) => h('div', { class: `tr-clause${blocksClause ? ' blocks' : ''}`, 'data-clause': '' }, h('b', null, c.name), h('span', null, c.text)))),
      h('div', { class: 'tr-caps' }, capLine(user, v.mine, chk?.cap.mine ?? null), capLine(team ?? '', t, chk?.cap.other ?? null),
        h('div', { class: 'tr-cap', 'data-kept': '' }, h('span', { class: 'tr-cap-k' }, 'Kept contracts'), h('span', { class: 'num' }, `${v.kept.used} of ${v.kept.max}`))),
      balance(),
      problem === null ? null : h('p', { class: 'trade-rule tr-problem', 'data-problem': '' }, problem),
      h('div', { class: 'tr-buttons' }, ...buttons),
      ans === null ? null : answerBox(ans));
  }

  /** The list of an offer or a block of Find a trade, in the left column. */
  function offersSection(): HTMLElement {
    return h('section', { class: 'tr-offers panel' }, h('h2', null, `Offers to you · ${v.offers.length}`),
      v.offers.length === 0 ? null : h('ul', { class: 'tr-list tr-scroll' }, ...v.offers.map((o) => {
        const state = gone.has(o.id) ? 'lapsed' : 'open';
        return h('li', null, h('button', {
          type: 'button', class: `tr-offer${loaded === o.id ? ' on' : ''}`, 'data-act': 'offer-open', 'data-offer': o.id, 'data-msg': o.said === null ? null : o.said.id, 'aria-pressed': String(loaded === o.id), disabled: busy,
          onclick: () => { void loadOffer(o).then(paint); },
        }, h('span', { class: 'tr-offer-head' }, teamHead(o.from), state === 'open' ? stateMark('open', o.card.left) : stateMark('lapsed')),
        h('span', { class: 'muted tr-gm-name' }, o.gm),
        h('span', { class: 'tr-line voice-text' }, o.said === null ? '' : wordsOf(live(o.said)))));
      })));
  }

  function blockSection(): HTMLElement {
    const mineRows = v.mine.players.filter((p) => v.myBlock.includes((p.asset as { id: string }).id));
    const addable = v.mine.players.filter((p) => !v.myBlock.includes((p.asset as { id: string }).id));
    const toggle = (man: AssetRow, on: boolean): void => {
      void run(() => app.client.tradeBlock((man.asset as { id: string }).id, on), (r) => { if (r.refused !== undefined) app.status(r.refused); }, true);
    };
    return h('section', { class: 'tr-block panel' },
      h('div', { class: 'panel-head' }, h('h2', null, 'Your trade block'),
        h('button', { type: 'button', class: 'link', 'data-act': 'block-add', 'aria-expanded': String(blockOpen), onclick: () => { blockOpen = !blockOpen; paint(); } }, '+ Add')),
      mineRows.length === 0 ? null : h('ul', { class: 'tr-list' }, ...mineRows.map((p) => h('li', { class: 'tr-block-row' },
        h('span', { class: 'tr-row-main' }, h('b', null, assetName(p.asset, p.text)), h('span', { class: 'muted num' }, p.sub)),
        h('button', { type: 'button', class: 'mini', 'data-act': 'block-remove', 'data-id': (p.asset as { id: string }).id, 'aria-label': `Take ${p.text} off the block`, disabled: busy, onclick: () => toggle(p, false) }, '×')))),
      !blockOpen ? null : h('ul', { class: 'tr-pick' }, ...addable.map((p) => pressRow(p.asset, p.text, p.sub, h('span', { class: 'tr-row-side' }), h('button', {
        type: 'button', class: 'tr-row', 'data-act': 'block-add', 'data-id': (p.asset as { id: string }).id, disabled: busy, onclick: () => toggle(p, true),
      })))));
  }

  function othersSection(): HTMLElement {
    const teams = [...new Set(v.blocks.map((b) => b.team))];
    const shown = v.blocks.filter((b) => blockTeam === '' || b.team === blockTeam);
    return h('section', { class: 'tr-others panel' },
      h('div', { class: 'panel-head' }, h('h2', null, 'On other blocks'),
        h('select', { 'aria-label': 'Filter by team', 'data-filter': '', onchange: (e: Event) => { blockTeam = (e.currentTarget as HTMLSelectElement).value; paint(); } },
          h('option', { value: '' }, 'All'), ...teams.map((id) => h('option', { value: id, selected: id === blockTeam }, shortName(id))))),
      shown.length === 0 ? null : h('ul', { class: 'tr-list tr-scroll', tabindex: '0', 'aria-label': 'Other blocks' }, ...shown.map((b) => blockRow(b, b.team))));
  }

  function offerBrowser(items: Found): HTMLElement {
    if (!items.length) return h('p', { class: 'empty' }, searchReason || 'No offers');
    let at = 0;
    let all = false;
    const count = h('span', { class: 'num', 'aria-live': 'polite' });
    const list = h('ul', { class: 'tr-found' }, ...items.map(f => {
      const check = f.check;
      const space = check ? v.mine.capSpace + check.cap.mine[0] - check.cap.mine[1] : 0;
      return h('li', { 'data-team': f.team },
        h('div', { class: 'tr-found-head' }, h('b', null, f.teamName)),
        check ? h('div', { class: 'tr-comparison num' },
          h('span', null, 'Give ', check.give), h('span', null, 'Get ', check.get),
          h('span', { class: space < 0 ? 'loss' : '' }, 'Cap space ', capM(space))) : null,
        tradeCard(f.card, { load: () => {
          if (!busy) void loadDeal(f.team, f.card.deal, { gives: f.card.gives, gets: f.card.gets }).then(paint);
        } }, { busy }));
    }));
    const flip = (step: number) => {
      at = (at + step + items.length) % items.length;
      for (const [i, child] of [...list.children].entries()) (child as HTMLElement).hidden = !all && i !== at;
      count.textContent = all ? items.length + ' offers' : (at + 1) + ' / ' + items.length;
    };
    const prev = h('button', { type: 'button', 'aria-label': 'Previous offer', onclick: () => flip(-1) }, '←');
    const next = h('button', { type: 'button', 'aria-label': 'Next offer', onclick: () => flip(1) }, '→');
    const toggle = h('button', { type: 'button', onclick: () => {
      all = !all;
      toggle.textContent = all ? 'One at a time' : 'Compare all';
      prev.disabled = next.disabled = all;
      flip(0);
    } }, 'Compare all');
    let touch: Touch | undefined;
    list.addEventListener('touchstart', e => {
      const t = e.touches[0];
      touch = t && e.touches.length === 1 ? { x: t.clientX, y: t.clientY, t: e.timeStamp } : undefined;
    }, { passive: true });
    list.addEventListener('touchend', e => {
      const t = e.changedTouches[0];
      const dir = touch && t && !all && swipeOf(touch, { x: t.clientX, y: t.clientY, t: e.timeStamp });
      touch = undefined;
      if (dir) { if (e.cancelable) e.preventDefault(); flip(dir === 'left' ? 1 : -1); }
    }, { passive: false });
    flip(0);
    return h('div', null, items.length > 1 ? h('div', { class: 'tr-flip' }, prev, count, next, toggle) : null, list);
  }

  function findSection(): HTMLElement {
    if (!v.other) acquire = false;
    const men = acquire && v.other ? v.other.players : v.mine.players;
    const lead = men.find(m => m.asset.kind === 'player' && m.asset.id === findMan) ?? men[0];
    if (!lead || lead.asset.kind !== 'player') return h('section', { class: 'tr-find panel' }, 'No players');
    if (lead.asset.id !== findMan) { findMan = lead.asset.id; findKeep = null; }
    if (!gives.some(a => a.kind === 'player')) includeExtras = false;
    const packageMode = !acquire && includeExtras;
    const search = packageMode ? gives : [withKeep(lead.asset, findKeep ?? 0)];
    const auto = !packageMode && findKeep === null;
    const slots = v.kept.max - v.kept.used;
    const used = search.filter(a => a.kind === 'player' && a.keep).length;
    const invalid = !acquire && (used > slots || search.some(a => {
      const row = rowOf(a, v.mine);
      return !row || row.blocked || (a.kind === 'player' && a.keep && v.retention?.[a.id]?.values === null);
    }));
    const update = (): void => { found = null; paint(); };
    const submit = (): void => {
      const first = search.find(a => a.kind === 'player');
      if (!first || invalid) return;
      void run(() => app.client.findTrade(first.id, auto || acquire ? undefined : search, acquire), r => {
        found = r.found ?? [];
        searchReason = r.refused ?? '';
      }, true);
    };
    return h('section', { class: 'tr-find panel' },
      h('div', { class: 'panel-head' }, h('h2', null, 'Find a trade'),
        h('button', { type: 'button', 'data-act': 'find', disabled: busy || invalid, onclick: submit }, 'Find')),
      h('div', { class: 'tr-find-ctl tr-mode' }, ...[false, true].map(mode =>
        h('button', { type: 'button', disabled: busy || (mode && !v.other), 'aria-pressed': String(acquire === mode),
          onclick: () => { acquire = mode; findMan = ''; findKeep = null; update(); } },
          mode ? (v.other ? 'Acquire from ' + v.other.id : 'Acquire · select team above') : 'Shop'))),
      !acquire && gives.some(a => a.kind === 'player') ? h('label', { class: 'tr-shop-package' },
        h('input', { type: 'checkbox', checked: packageMode, disabled: busy, onchange: () => { includeExtras = !packageMode; update(); } }),
        'Shop my side of the deal') : null,
      packageMode ? null : h('div', { class: 'tr-find-ctl' },
        h('select', { 'aria-label': acquire ? 'Player to acquire' : 'Player to shop', 'data-find': '', disabled: busy, onchange: (e: Event) => {
          findMan = (e.currentTarget as HTMLSelectElement).value; findKeep = null; update();
        } }, ...men.map(p => h('option', { value: (p.asset as { id: string }).id, selected: keyOf(p.asset) === keyOf(lead.asset) }, p.text))),
        acquire ? null : h('label', null, 'Retain ', h('select', { 'aria-label': 'Find trade retention', disabled: busy, onchange: (e: Event) => {
          const val = (e.currentTarget as HTMLSelectElement).value;
          findKeep = val === 'auto' ? null : Number(val); update();
        } }, ...[null, 0, 0.25, 0.5].map(k => h('option', {
          value: k === null ? 'auto' : String(k), selected: k === findKeep,
          disabled: !!k && (slots <= 0 || v.retention?.[findMan]?.values === null),
        }, k === null ? 'Auto' : String(k * 100) + '%'))))),
      acquire ? h('div', { class: 'tr-shop-summary' }, assetName(lead.asset, lead.text, v.other?.id), ' · ', lead.sub) : h('div', { class: 'tr-shop-summary' },
        ...search.map(a => {
          const row = rowOf(a, v.mine);
          const retention = a.kind === 'player' ? v.retention?.[a.id] : undefined;
          const hit = retention?.hit;
          const theirs = Math.round((hit ?? 0) * (1 - (a.kind === 'player' ? a.keep ?? 0 : 0)));
          const value = a.kind === 'player' && a.keep ? retention?.values?.[a.keep === 0.25 ? 0 : 1] : row?.value;
          return h('div', null, row?.text ?? labels.get(keyOf(a)) ?? '', value === undefined ? '' : ' · Value ' + value,
            hit === undefined ? '' : auto ? ' · ' + capM(hit) : ' · Retain ' + capM(hit - theirs) + ' · Buyer ' + capM(theirs));
        }),
        h('span', { class: 'muted' }, 'Retention slots available · ' + Math.max(0, slots - used)),
        invalid ? h('div', { class: 'loss' }, 'Check contracts and retention') : null),
      found === null ? null : offerBrowser(found));
  }

  function needsSection(t: TradeTeam, title: string, cls: string): HTMLElement {
    return h('section', { class: `tr-needs panel ${cls}` }, h('h2', null, title),
      h('ul', { class: 'tr-need-list' }, ...t.needs.map((n) => h('li', null, n))),
      t.direction === '' ? null : h('span', { class: 'badge tr-direction' }, t.direction));
  }

  function aroundSection(): HTMLElement {
    return h('section', { class: 'tr-around panel' }, h('h2', null, 'Around the league'),
      h('ul', { class: 'tr-recent' }, ...v.recent.map((r) => h('li', null, h('span', { class: 'tr-date mono-line' }, r.date), h('span', null, r.text)))));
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
    const man = gets[0] as { id: string };
    await run(() => app.client.whatItTakes(man.id), (r) => {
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
    let y = 0;
    try { y = window.scrollY; } catch { /* no window */ }
    // What the redraw keeps: the inner scroll of each scrolling list and the control that has the focus.
    const restoreScrolls = keepScrolls(root, SCROLLERS);
    const active = document.activeElement instanceof HTMLElement && root.contains(document.activeElement) ? focusKey(document.activeElement) : null;
    const t = v.other;
    root.replaceChildren(
      h('div', { class: 'page-head' }, h('div', { class: 'head-title' }, h('h1', null, 'Trades'))),
      h('div', { class: 'trades-grid' },
        h('div', { class: 'tr-left' }, offersSection(), blockSection(), othersSection()),
        h('div', { class: 'tr-mid' }, dealSection(), findSection()),
        h('div', { class: 'tr-rightcol' }, t === null ? null : needsSection(t, `What ${shortName(t.id)} needs`, 'them'), needsSection(v.mine, 'What you need', 'me'), aroundSection())));
    if (y > 0) { try { window.scrollTo(0, y); } catch { /* not every host scrolls */ } }
    restoreScrolls();
    if (active !== null) { const el = [...root.querySelectorAll<HTMLElement>('[data-act], [data-filter], [data-find]')].find((e) => focusKey(e) === active); try { el?.focus({ preventScroll: true }); } catch { /* ignore */ } }
    // The AI is asked for each GM's line on the page that has not had it, once; the writing mark stays until it comes (the built-in words if it does not).
    const lines = [...v.offers.map((o) => o.said), ans?.said ?? null].filter((s): s is SaidLine => s !== null && s.ask !== null).map(live);
    if (lines.length > 0) void askLines(app, root, lines);
  }

  await recheck();
  paint();
}
