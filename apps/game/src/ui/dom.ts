/** A small DOM helper: h(tag, attrs, ...children). No framework. */
import { dateShort, inkOn, splitClub } from '../format';
import type { ClubTag, Summary } from '../protocol';
import { logoMark } from './logos';

/** Ordinary mouse, keyboard or touch activation handled by the in-game router. */
export function isPlainClick(e: MouseEvent): boolean {
  return !e.defaultPrevented && e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
}

export function teamDate(date: string, title?: string): HTMLElement {
  return h('time', { datetime: date, title }, dateShort(date));
}

export function teamHeading(title: string, summary: Summary | null): HTMLElement {
  return h('div', { class: 'page-head page-team-heading' }, h('h1', null, title),
    summary?.date ? h('div', { class: 'page-team-date' }, logoMark(summary.userClub, 'm'),
      teamDate(summary.date)) : null);
}

export type Child = Node | string | number | null | undefined | false;
type Attrs = Record<string, string | number | boolean | null | undefined | EventListener>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs | null = null, ...children: (Child | Child[])[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (attrs !== null) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (typeof v === 'function') el.addEventListener(k.replace(/^on/, '').toLowerCase(), v);
      else if (k === 'class') el.className = String(v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, String(v));
    }
  }
  append(el, children);
  return el;
}

export function append(el: Node, children: (Child | Child[])[]): void {
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
}

export function clear(el: Element): void {
  while (el.firstChild) el.removeChild(el.firstChild);
}

/** Club tags by id, set once the club list arrives. */
const tags = new Map<string, ClubTag>();
export function setClubTags(list: ClubTag[]): void {
  tags.clear();
  for (const c of list) tags.set(c.id, c);
}
export const clubTag = (id: string): ClubTag | undefined => tags.get(id);
export const clubName = (id: string): string => tags.get(id)?.name ?? id;

/** ‹ and › to the next team by name, the page otherwise as it is (its tab, its sort and how far down he had read). */
export function teamArrows(at: string, href: (id: string) => string): [HTMLElement, HTMLElement] | [] {
  const ids = [...tags.values()].sort((a, b) => a.name.localeCompare(b.name)).map((t) => t.id), i = ids.indexOf(at);
  if (i < 0 || ids.length < 2) return [];
  const arrow = (by: 1 | -1): HTMLElement => {
    const id = ids[(i + by + ids.length) % ids.length]!;
    return h('a', { class: 'dl-sq team-step', href: href(id), 'data-keep-scroll': '', 'data-step': by === 1 ? 'next' : 'prev', 'aria-label': `${by === 1 ? 'Next' : 'Previous'} team, ${clubName(id)}` }, by === 1 ? '\u203a' : '\u2039');
  };
  return [arrow(-1), arrow(1)];
}

// Keep historical names intact. Only an exact team name gets a current crest.
export function teamMarkByName(name: string): HTMLElement {
  const team = [...tags.values()].find(t => t.name === name);
  return h('span', { class: 'history-team' }, team ? logoMark(team.id, 'm') : null, name);
}

/**
 * The club as a headline or a table row names it: its city ("Edmonton"), or its nickname ("Oilers") with `nick`; the
 * two New York clubs, which share a city, always go by nickname ("NY Rangers" as a city form).
 */
export function shortName(id: string, nick = false): string {
  const name = clubName(id);
  const { city, nick: n } = splitClub(name);
  if (nick) return n;
  return city === 'New York' ? `NY ${n}` : city;
}

/** The three-letter code in the club's colour (ink chosen for contrast). */
export function chip(id: string): HTMLElement {
  const c = tags.get(id);
  const logo = logoMark(id);
  if (logo !== null) return h('span', { class: 'chip has-logo', title: c?.name ?? id }, logo, id);
  const colour = c?.colour ?? '#777777';
  const el = h('span', { class: 'chip', title: c?.name ?? id }, id);
  el.style.background = colour;
  el.style.color = inkOn(colour);
  return el;
}

/** Chip and name; `short` gives the chip and the code only. */
export function club(id: string, opts: { short?: boolean; link?: boolean } = {}): HTMLElement {
  const name = opts.short ? null : h('span', { class: 'club-name' }, clubName(id));
  return h('span', { class: 'club' }, chip(id), name);
}

export function link(href: string, ...children: Child[]): HTMLAnchorElement {
  return h('a', { href }, ...children);
}

/** The set of marks that reads on a team's own colour, whatever the page's theme. */
export const markOn = (team: string): 'light' | 'dark' => (inkOn(clubTag(team)?.colour ?? '#000000') === '#111' ? 'light' : 'dark');

export function bannerColour(banner: HTMLElement, team: string): void {
  const colour = clubTag(team)?.colour;
  if (colour) {
    banner.dataset.bannerTeam = team;
    banner.style.setProperty('--club', colour);
    if (inkOn(colour) === '#111') banner.style.setProperty('--club-weight', '40%');
  }
}

export function section(title: string, ...children: (Child | Child[])[]): HTMLElement {
  return h('section', { class: 'panel' }, h('h2', null, title), ...children);
}

/** A key and value row ("Record", "8-9-2"): the side panels' list. */
export function kv(key: Child, value: Child, cls?: string): HTMLElement {
  return h('div', { class: `kv${cls ? ` ${cls}` : ''}` }, h('span', null, key), h('b', null, value));
}

export const playerHref = (id: string) => `#/player/${encodeURIComponent(id)}`;
export const clubHref = (id: string) => `#/club/${encodeURIComponent(id)}`;

/** A player's name linking to his page; `pos` adds his position (two men can share a name). */
export function playerLink(id: string, name: string, pos?: string): HTMLElement {
  const a = h('a', { href: playerHref(id), class: 'plink' }, name);
  return pos === undefined ? a : h('span', { class: 'pname' }, a, h('span', { class: 'pos' }, pos));
}

/** The club's chip (and name) linking to its club page. */
export function clubLink(id: string, withName = false, size: 's' | 'm' | 'l' = 's'): HTMLElement {
  // With the name beside it a logo needs no code; a team without a logo keeps its coloured chip.
  const mark = withName ? logoMark(id, size) : null;
  return h('a', { href: clubHref(id), class: 'club clink', title: clubName(id) }, mark ?? chip(id), withName ? h('span', { class: 'club-name' }, clubName(id)) : null);
}

/** The Team / Lines / Tactics tabs for the user club's pages. */
export function teamTabs(current: 'roster' | 'lines' | 'tactics'): HTMLElement {
  const tab = (r: string, label: string) => h('a', { href: `#/${r}`, 'aria-current': r === current ? 'page' : null }, label);
  return h('nav', { class: 'tabs team-tabs', 'aria-label': 'Team pages' }, tab('roster', 'Roster'), tab('lines', 'Lineup'), tab('tactics', 'Tactics'));
}

/** A star count in words: "3½", "½", "1". */
const starsWord = (n: number): string => (n < 1 ? '½' : `${Math.floor(n)}${n % 1 >= 0.5 ? '½' : ''}`);
/** "3½ stars, up half a star": the count, then how far it moved. */
function changeLabel(from: number, to: number): string {
  const a = Math.abs(to - from), whole = Math.floor(a), half = a - whole >= 0.5;
  const size = whole === 0 ? 'half a star' : half ? `${whole}½ stars` : whole === 1 ? '1 star' : `${whole} stars`;
  return `${to === 1 ? '1 star' : `${starsWord(to)} stars`}, ${to > from ? 'up' : 'down'} ${size}`;
}

/**
 * Five star places for a count in halves (0.5..5). Every place is a dim star; a full or half star lays an accent star over it, the half one clipped to half the glyph box by CSS. Text only.
 * `change` draws a move from `from` to `to` in the stars: the half units between the two counts are green (`gain`) or red (`loss`, still drawn where they were), the rest as without it.
 */
export function stars(count: number, opts: { label?: string; cls?: string; locked?: boolean; change?: { from: number; to: number } } = {}): HTMLElement {
  const ch = opts.change !== undefined && opts.change.from !== opts.change.to ? opts.change : null;
  const lo = ch === null ? count : Math.min(ch.from, ch.to), hi = ch === null ? count : Math.max(ch.from, ch.to);
  const tone = ch === null ? '' : ch.to > ch.from ? ' gain' : ' loss';
  const places: HTMLElement[] = [];
  for (let i = 0; i < 5; i++) {
    // The state of this place's left and right half: 0 empty, 1 normal, 2 changed.
    const unit = (k: number) => (hi >= k / 2 ? (lo >= k / 2 ? 1 : 2) : 0);
    const l = unit(2 * i + 1), r = unit(2 * i + 2);
    const on: HTMLElement[] = [];
    if (l === r && l !== 0) on.push(h('span', { class: `on full${l === 2 ? tone : ''}` }, '\u2605'));
    else {
      if (l !== 0) on.push(h('span', { class: `on half${l === 2 ? tone : ''}` }, '\u2605'));
      if (r !== 0) on.push(h('span', { class: `on half right${tone}` }, h('span', { class: 'g' }, '\u2605')));
    }
    places.push(h('span', { class: 'st', 'aria-hidden': 'true' }, '\u2605', ...on));
  }
  const label = opts.label ?? (ch !== null ? changeLabel(ch.from, ch.to) : count === 1 ? '1 star' : `${count} stars`);
  return h('span', { class: `stars${opts.cls ? ` ${opts.cls}` : ''}${opts.locked ? ' locked' : ''}`, role: 'img', 'aria-label': label }, ...places);
}

export type Sure = 'high' | 'medium' | 'low' | null;
/** The certainty a potential's stars are drawn with: null (grey) when he has stopped growing or the estimate is not given. */

/**
 * A potential in stars (smaller than a heading's, `cls` sets where it sits), coloured by how sure the estimate is: low red,
 * medium yellow, high green, grey (`locked`) when he has stopped growing; plain yellow, with no certainty word, if an open estimate has none. Labelled "3.5 stars, medium"; the colour is never the only signal.
 */
export function potStars(count: number, p: { locked: boolean; sure: Sure }, cls = 'pot'): HTMLElement {
  const word = p.locked ? 'locked' : p.sure;
  const label = `${count === 1 ? '1 star' : `${count} stars`}${word === null ? '' : `, ${word}`}`;
  const el = stars(count, { label, cls: p.locked || p.sure === null ? cls : `${cls} pot-${p.sure}`, locked: p.locked });
  el.setAttribute('title', label);
  return el;
}

/** The trend mark beside an overall: a green ▲ or a red ▼; nothing when there is none. */
/** The hand mark: "L" or "R" with its words as title and label ("Shoots left", a goalie's "Catches right"). */
export const handWords = (position: string, hand: 'L' | 'R'): string => `${position === 'G' ? 'Catches' : 'Shoots'} ${hand === 'L' ? 'left' : 'right'}`;
export function handMark(position: string, hand: 'L' | 'R'): HTMLElement {
  const words = handWords(position, hand);
  return h('span', { class: 'hand', title: words, 'aria-label': words }, hand);
}

export function trendMark(t: 'up' | 'down' | null): HTMLElement | null {
  return t === null ? null : h('span', { class: `trend ${t}`, role: 'img', 'aria-label': t === 'up' ? 'Rising' : 'Falling' }, t === 'up' ? '\u25B2' : '\u25BC');
}
