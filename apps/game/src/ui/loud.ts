/**
 * The big alerts (`Summary.loud`): one at a time over the page, a face, what happened, and the one thing to do about it. "Later" or Escape goes on to the next.
 * Following one closes it; the ones he has not seen come up again when he leaves that page. A new advance replaces them all.
 */
import type { LoudAlert } from '../protocol';
import { h, isPlainClick, shortName } from './dom';
import { icon } from './icons';
import { logoMark } from './logos';
import { kidStars } from './look';
import { medicalText } from './medical-list';
import { playerThumbnail } from './portrait';
import { showsAlert } from './settings';

const WHAT: Record<LoudAlert['kind'], string> = { over: 'Injury', hurt: 'Injury', star: 'Around the league', talk: 'At your door', scout: 'Scouting', trade: 'Blockbuster', mark: 'Milestone', clinch: 'Playoffs', eliminated: 'Playoffs' };
const ICON: Record<LoudAlert['kind'], Parameters<typeof icon>[0]> = { over: 'hurt', hurt: 'hurt', star: 'hurt', talk: 'people', scout: 'prospects', trade: 'trades', mark: 'history', clinch: 'playoffs', eliminated: 'playoffs' };
/** The ones that are always about another team. */
const AWAY = new Set<LoudAlert['kind']>(['trade', 'star']);
/** What of them he wants to see on this device. */
export const wanted = (list: readonly LoudAlert[], mine: string): LoudAlert[] =>
  list.filter((a) => showsAlert(a.kind === 'trade' ? 'trades' : a.kind === 'star' || a.team !== mine ? 'injuries' : 'mine'));

export function loudBox() {
  const el = h('div', { class: 'loud', hidden: true });
  let list: LoudAlert[] = [], at = 0, back: HTMLElement | null = null, resume = '';

  const close = () => { list = []; at = 0; resume = ''; el.hidden = true; el.replaceChildren(); if (back?.isConnected) back.focus({ preventScroll: true }); back = null; };
  const next = () => { if (++at >= list.length) close(); else paint(); };

  function paint() {
    const a = list[at];
    if (a === undefined) return close();
    const more = list.length - at - 1, title = h('h2', { id: 'loud-title' }, a.title);
    const go = h('a', { class: 'btn primary', href: a.go.href, onclick: (e: Event) => {
      if (!isPlainClick(e as MouseEvent)) return;
      // He is off to deal with this one: the rest wait until he leaves that page.
      const rest = list.slice(at + 1);
      queueMicrotask(() => { close(); if (rest.length > 0) { list = rest; resume = a.go.href; } });
    } }, a.go.label);
    const box = h('div', { class: `loud-box panel is-${a.kind}`, role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'loud-title' },
      h('p', { class: 'loud-what' }, icon(ICON[a.kind]), WHAT[a.kind], list.length > 1 ? h('span', { class: 'loud-at' }, `${at + 1} of ${list.length}`) : null),
      a.face === undefined ? h('span', { class: 'loud-face' }, logoMark(a.team, 'm')) : playerThumbnail(a.team, a.face.nhlId, 'loud-face'),
      title,
      a.kind === 'trade' || (a.face === undefined) ? null : h('p', { class: 'loud-sub' }, ...(AWAY.has(a.kind) || a.kind === 'over' ? [logoMark(a.team), ' ', shortName(a.team), ' · '] : []), a.sub ?? a.face.position),
      a.kid === undefined ? null : h('p', { class: 'loud-kid' }, kidStars(a.kid), a.value === undefined ? null : h('span', { class: 'num' }, h('b', null, String(a.value)), h('small', { class: 'muted' }, ' Value'))),
      a.medical === undefined ? null : h('p', { class: 'loud-medical' }, medicalText(a.medical)),
      a.quote === undefined ? null : h('blockquote', { class: 'loud-quote' }, a.quote),
      a.trade === undefined ? null : h('div', { class: 'loud-trade' }, ...a.trade.map((s) => h('div', null, h('h3', null, logoMark(s.team), shortName(s.team), ' get'), h('ul', null, ...s.gets.map((x) => h('li', null, x)))))),
      h('div', { class: 'loud-foot' }, h('button', { type: 'button', 'data-act': 'later', onclick: next }, more > 0 ? 'Next' : a.kind === 'talk' ? 'Later' : 'Close'), go));
    el.replaceChildren(box);
    el.hidden = false;
    go.focus({ preventScroll: true });
  }

  el.addEventListener('click', (e) => { if (e.target === el) next(); });
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); next(); return; }
    if (e.key !== 'Tab') return;
    const stops = [...el.querySelectorAll<HTMLElement>('button, a[href]')], i = stops.indexOf(document.activeElement as HTMLElement);
    e.preventDefault();
    stops[(i + (e.shiftKey ? -1 : 1) + stops.length) % stops.length]?.focus();
  });

  return {
    el, close,
    show(alerts: LoudAlert[]) {
      if (alerts.length === 0) return close();
      if (el.hidden) back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      list = alerts; at = 0; resume = '';
      paint();
    },
    /** The page has changed: what was left waiting comes up once he is somewhere else. */
    moved(hash: string) { if (resume !== '' && hash !== resume && el.hidden) { resume = ''; at = 0; paint(); } },
  };
}
