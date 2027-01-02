/**
 * A trade as it was said, drawn once for the Talk threads and the Trades page: two columns, each headed by a team's logo and short name with a line for each piece that team gives; for an offer a
 * mark of where it stands (open: the days it still waits; done; declined; lapsed); the buttons the caller gives it. The words are the pieces' own and the marks; the only sentences are the caller's.
 * Also the small hand-off between Talk and the Trades page: a deal to put on the page, kept in memory for the one visit (a reload opens the page without it).
 */
import type { Asset, Deal } from '@hockey/league';
import type { CardView } from '../protocol';
import { chip, h, isPlainClick, playerLink, shortName } from './dom';
import { logoMark } from './logos';
import { kidRow } from './look';
import { prospectHref } from './prospects';

export type CardActs = { accept?: () => void; decline?: () => void; work?: () => void; load?: () => void; again?: () => void; team?: (id: string) => void; look?: (id: string) => void };

/** How long an open offer still waits, as a person reads it. */
export const leftWord = (left: number): string => (left <= 0 ? 'Today' : left === 1 ? '1 day' : `${left} days`);

const STATE_WORD: Record<NonNullable<CardView['state']>, string> = { open: 'Open', done: 'Done', declined: 'Declined', lapsed: 'Lapsed' };

/** The rule's words that say an offer can never be taken now: the man or the offer is no longer there. */
export const isGone = (words: string): boolean => /^(Not his|Gone|No such offer|His contract is ending)$/.test(words);

/** The pick stays selectable. Only its original team's code opens the roster. */
export function pickTeam(id: string, open: (id: string) => void): HTMLElement {
  const button = h('button', { type: 'button', class: 'tr-pick-team', 'aria-label': shortName(id) + ' roster' }, id);
  button.addEventListener('click', e => { if (isPlainClick(e)) open(id); });
  return button;
}

export function assetName(a: Asset | undefined, name: string, open?: (id: string) => void): Node | string {
  if (a?.kind === 'pick' && open && name.endsWith('(' + a.original + ')')) {
    return h('span', null, name.slice(0, -a.original.length - 2),
      h('span', { class: 'tr-pick-origin' }, '(', pickTeam(a.original, open), ')'));
  }
  if (a === undefined || name === '' || a.kind === 'pick') return name;
  return a.kind === 'player' ? playerLink(a.id, name) : h('a', { href: prospectHref(a.id), class: 'plink' }, name);
}

/** The list of an offer or a block of Find a trade, in its own view. */
export function offerLines(card: CardView, key: 'gives' | 'gets'): string[] {
  const pieces = card.deal[key];
  if (pieces.length !== card[key].length) return card[key];
  return card[key].map((name, i) => {
    const a = pieces[i];
    return a?.kind === 'player' && a.keep ? name + ' · ' + Math.round(a.keep * 100) + '% retained' : name;
  });
}

/** A team's heading: its logo (or its coloured code) and its short name. */
export function teamHead(id: string, cls = 'tc-team'): HTMLElement {
  return h('span', { class: cls }, logoMark(id) ?? chip(id), h('span', { class: 'tc-name' }, shortName(id)));
}

/** The state mark of an offer's card; `left` is the days an open one waits. */
export function stateMark(state: NonNullable<CardView['state']>, left?: number): HTMLElement {
  return h('span', { class: `badge tc-state tc-${state}`, 'data-state': state }, state === 'open' && left !== undefined ? leftWord(left) : STATE_WORD[state]);
}

/** The prospects in an offer, a row each. */
export const kidRows = (card: CardView, send: (id: string) => void, busy = false): HTMLElement | null =>
  ((card.kids ?? []).length === 0 ? null : h('div', { class: 'lk-list' }, ...card.kids!.map((k) => kidRow(k, send, { named: true, busy }))));

/**
 * One card. `state` overrides the card's own (a page that learned an offer is gone says so before the next view); the buttons show for an open offer (`accept`, `decline`, `work`), for a card of
 * packages or a counter (`load`) and for an offer that ran out or was declined (`again`: the same deal on the Trades page). A button is a real button; `busy` turns them off while a command is out.
 */
export function tradeCard(card: CardView, acts: CardActs = {}, opts: { compare?: boolean; state?: CardView['state']; busy?: boolean; status?: HTMLElement | null } = {}): HTMLElement {
  const state = opts.state === undefined ? card.state : opts.state;
  // A line is the words of the piece at the same place in the deal; a card whose lines and pieces do not match names nobody.
  const worth = (key: 'gives' | 'gets', i: number): HTMLElement | null => {
    const n = state === 'open' && card.values?.[key].length === card.deal[key].length ? card.values[key][i] : undefined;
    return n === undefined ? null : h('span', { class: `tc-worth num${n < 0 ? ' loss' : ''}`, 'aria-label': `Value ${n}` }, String(n));
  };
  const side = (team: string, key: 'gives' | 'gets', lines: string[], pieces: Asset[]): HTMLElement => h('div', { class: 'tc-col' }, teamHead(team),
    h('div', { class: 'tc-sends' }, opts.compare ? `Sends · ${lines.length}` : 'Sends'),
    h('ul', { class: 'tc-lines', 'aria-label': shortName(team) + ' sends' }, ...(lines.length === 0 ? [h('li', { class: 'faint' }, 'Future considerations')] : lines.map((l, i) => h('li', null, assetName(pieces.length === lines.length ? pieces[i] : undefined, l, acts.team), worth(key, i))))));
  const open = state === 'open';
  const btn = (act: string, label: string, run: (() => void) | undefined, primary = false): HTMLElement | null => (run === undefined ? null
    : h('button', { type: 'button', class: primary ? 'primary' : '', 'data-act': act, disabled: opts.busy === true || (act === 'accept' && card.shut === true), onclick: run }, label));
  const buttons = open
    ? [btn('accept', 'Accept', acts.accept, true), btn('decline', 'Decline', acts.decline), btn('offer-open', 'Work on it', acts.work)]
    : state === null && card.stale !== true ? [btn('load', 'Load', acts.load)]
      : (state === 'lapsed' || state === 'declined') && card.again !== undefined ? [btn('again', 'Propose it again', acts.again)] : [];
  const live = buttons.filter((b) => b !== null);
  return h('div', { class: `tc${state === null ? '' : ` tc-${state}`}`, ...(state === null ? {} : { 'data-state': state }), ...(card.offer === undefined ? {} : { 'data-offer': card.offer }) },
    state === null ? null : h('div', { class: 'tc-top' }, stateMark(state, card.left)),
    h('div', { class: 'tc-cols', ...(opts.compare ? { tabindex: '0', role: 'group', 'aria-label': 'Trade packages' } : {}) },
      side(card.deal.from, 'gives', offerLines(card, 'gives'), card.deal.gives), side(card.deal.to, 'gets', offerLines(card, 'gets'), card.deal.gets)),
    open && acts.look !== undefined ? kidRows(card, acts.look, opts.busy) : null,
    live.length === 0 && (opts.status ?? null) === null ? null : h('div', { class: 'tc-foot' }, ...live, open && card.shut === true ? h('span', { class: 'tc-shut faint' }, 'Window closed') : null, opts.status ?? null));
}

// ---------------------------------------------------------------------------------------------------------------------
// The hand-off to the Trades page
// ---------------------------------------------------------------------------------------------------------------------

/** The deal as the GM puts it: he is `from`. An offer's deal (the other team is `from`) is turned round. */
export function userDeal(deal: Deal, user: string): Deal {
  return deal.from === user ? deal : { from: user, to: deal.from, gives: deal.gets.map((a) => ({ ...a })), gets: deal.gives.map((a) => ({ ...a })) };
}

/** What the Trades page opens with: a team (null: none yet), what the GM gives and gets, and the words of the pieces. */
export type Carried = { team: string | null; gives: Asset[]; gets: Asset[]; lines?: { gives: string[]; gets: string[] } };
let carried: Carried | null = null;
/** Keeps a card's deal for the Trades page's next draw (one visit); returns the other team. */
export function carryDeal(card: CardView, user: string): string {
  const mine = card.deal.from === user;
  const d = userDeal(card.deal, user);
  carried = { team: d.to, gives: d.gives, gets: d.gets, lines: mine ? { gives: card.gives, gets: card.gets } : { gives: card.gets, gets: card.gives } };
  return d.to;
}
/** Keeps one man (the GM's own: he goes in the GM's box; another team's: his team is chosen and he is in its box). */
export function carryMan(team: string | null, id: string): void {
  carried = team === null ? { team: null, gives: [{ kind: 'player', id }], gets: [] } : { team, gives: [], gets: [{ kind: 'player', id }] };
}
/** The carried deal, once. */
export function takeCarried(): Carried | null {
  const c = carried;
  carried = null;
  return c;
}
