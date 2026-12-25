/** Shared bits for game lines: a matchup with chips, the score, the user club's result letter. */
import { dateShort } from '../format';
import type { GameLine } from '../protocol';
import { chip, clubHref, clubName, h, type Child } from './dom';

export const suffix = (g: Pick<GameLine, 'decidedIn'>) => (g.decidedIn === 'overtime' ? ' OT' : g.decidedIn === 'shootout' ? ' SO' : '');

/** W, L or OTL for `club` in a played game (playoff overtime losses are losses). */
export function resultFor(g: GameLine, club: string): 'W' | 'L' | 'OTL' | null {
  if (g.score === undefined) return null;
  const home = g.home === club;
  const mine = home ? g.score.home : g.score.away, theirs = home ? g.score.away : g.score.home;
  if (mine > theirs) return 'W';
  return g.decidedIn !== 'regulation' && g.label === undefined ? 'OTL' : 'L';
}

/** The user club's result of a played game: its letter and the class that colours it (win green, loss and overtime loss red). */
export type Outcome = { letter: 'W' | 'L' | 'OTL'; cls: 'rl-w' | 'rl-l' | 'rl-otl' };
export function outcomeOf(g: GameLine, club: string): Outcome | null {
  const r = resultFor(g, club);
  return r === null ? null : { letter: r, cls: r === 'W' ? 'rl-w' : r === 'L' ? 'rl-l' : 'rl-otl' };
}
/** The coloured letter itself (the letter is always there: colour is never the only signal). `big`: the headline-sized one. */
export function resultLetter(o: Outcome, big = false): HTMLElement {
  return h('b', { class: `rl ${o.cls}${big ? ' rl-big' : ''}` }, o.letter);
}

export const boxHref = (id: string) => `#/game/${encodeURIComponent(id)}`;

/** "@ CGY Calgary Flames" or "vs CGY Calgary Flames" from `club`'s side. */
export function opponent(g: GameLine, club: string, short = false): HTMLElement {
  const home = g.home === club;
  const opp = home ? g.away : g.home;
  return h('span', { class: 'opp' }, h('span', { class: 'vs' }, home ? 'vs' : '@'),
    h('a', { href: clubHref(opp), class: 'club clink', title: clubName(opp) }, chip(opp), short ? null : h('span', { class: 'club-name' }, clubName(opp))));
}

/** The user's result as "W 4-2 OT" (his score first) with a class for colour. */
export function resultCell(g: GameLine, club: string): Child {
  const o = outcomeOf(g, club);
  if (o === null || g.score === undefined) return '';
  const home = g.home === club;
  const a = home ? g.score.home : g.score.away, b = home ? g.score.away : g.score.home;
  const decision = suffix(g);
  return h('span', { class: 'res' }, resultLetter(o), h('span', { class: 'score' }, ` ${a}-${b}`),
    decision ? h('span', { class: 'decision' }, decision) : null);
}

/** A scoreboard line: away and home with chips, scores, final note and box score link. */
export function scoreboard(g: GameLine, highlight?: string): HTMLElement {
  const played = g.score !== undefined;
  const side = (id: string, score: number | undefined, won: boolean) =>
    h('div', { class: `sb-team${won ? ' won' : ''}${id === highlight ? ' mine' : ''}` }, h('a', { href: clubHref(id), class: 'club clink sb-club' }, chip(id), h('span', { class: 'club-name' }, clubName(id))), h('span', { class: 'sb-score num' }, score ?? ''));
  const awayWon = played && g.score!.away > g.score!.home, homeWon = played && g.score!.home > g.score!.away;
  const status = played ? `Final${suffix(g)} · ${dateShort(g.date)}` : dateShort(g.date);
  return h('div', { class: 'scoreboard' },
    side(g.away, g.score?.away, awayWon),
    side(g.home, g.score?.home, homeWon),
    h('div', { class: 'sb-foot' },
      h('span', { class: 'muted' }, g.label ? `${g.label} · ${status}` : status),
      played ? h('a', { href: boxHref(g.id) }, g.full ? 'Box score' : 'Summary') : null));
}
