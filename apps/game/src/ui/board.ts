/**
 * People (#/people, #/people/staff, #/people/promises): where the GM stands with everybody who works for him. A row a man: how he has seemed, where he stands with the GM, the last thing he said; the ones
 * who need him come first. Then what he has given his word on, how each is going, and how the old ones ended. Marks only; the sentences are theirs. A row opens his talk.
 */
import type { BoardPromise, BoardView } from '../protocol';
import type { App } from './app';
import { h } from './dom';
import { knownItem, manFace, portrait, promiseClass, promiseMark } from './talk';

type Tab = 'team' | 'staff' | 'promises';
const LABEL: Record<Tab, string> = { team: 'Players', staff: 'Staff', promises: 'Promises' };
const MOOD = ['Very unhappy', 'Unhappy', 'All right', 'Happy', 'Very happy'], TRUST = ['No trust', 'Shaky', 'Fine', 'Good', 'Very good'];
const MOUTH = ['M8 16.500c2-3.200 6-3.200 8 0', 'M8.500 16c1.800-1.700 5.200-1.700 7 0', 'M8.500 15h7', 'M8.500 14.300c1.800 1.700 5.200 1.700 7 0', 'M8 13.500c2 3.400 6 3.400 8 0'];
const talkHref = (who: string): string => `#/talk/${encodeURIComponent(who)}`;

/** How he has seemed: a face, five of them. */
export function moodMark(level: number | null): HTMLElement {
  if (level === null) return h('span', { class: 'pb-mood pb-none', role: 'img', 'aria-label': 'Mood not known', title: 'Not known yet' }, '?');
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), i = level + 2;
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of ['M12 2.500a9.500 9.500 0 1 0 0 19 9.500 9.500 0 0 0 0-19z', 'M9 9.500v.6M15 9.500v.6', MOUTH[i]!]) { const p = document.createElementNS(ns, 'path'); p.setAttribute('d', d); svg.append(p); }
  return h('span', { class: `pb-mood pb-${i}`, role: 'img', 'aria-label': `Mood: ${MOOD[i]}`, title: MOOD[i]! }, svg);
}
/** Where the GM stands with him: five bars, filled as far as it goes. */
export function trustMark(level: number): HTMLElement {
  const i = level + 2;
  return h('span', { class: `pb-trust pb-${i}`, role: 'img', 'aria-label': `With you: ${TRUST[i]}`, title: TRUST[i]! }, ...[0, 1, 2, 3, 4].map((n) => h('i', { class: n <= i ? 'on' : '' })));
}

export async function peopleBoard(app: App, root: HTMLElement, args: string[]): Promise<void> {
  const v: BoardView = await app.client.get({ kind: 'board' }), team = app.summary?.userClub ?? '';
  const tab: Tab = args[0] === 'staff' || args[0] === 'promises' ? args[0] : 'team';
  const open = v.promises.filter((p) => p.state === 'open'), past = v.promises.filter((p) => p.state !== 'open');
  const words = (w: { text: string; date: string } | undefined): HTMLElement | null => (w === undefined ? null : h('q', { class: 'pb-words' }, w.text));
  const fresh = (x?: true): HTMLElement | null => (x ? h('i', { class: 'in-new', 'aria-label': 'New' }) : null);
  const head = h('div', { class: 'pb-cols', 'aria-hidden': 'true' }, h('span', null, 'Mood'), h('span', null, 'With you'));
  const row = (href: string, face: HTMLElement, name: string, sub: string, m: { trust: number; mood?: number | null; words?: { text: string; date: string }; new?: true; asked?: true; promises?: number }, instead: HTMLElement | null): HTMLElement => {
    face.className = 'in-face';
    return h('li', null, h('a', { class: `pb-row${m.new ? ' unread' : ''}`, href }, h('span', { class: 'pb-face' }, face, fresh(m.new)),
      h('span', { class: 'pb-name' }, h('b', null, name), h('span', { class: 'pb-pos' }, sub), m.asked ? h('span', { class: 'badge pb-out' }, 'Wants out') : null, m.promises ? h('span', { class: 'pr-open pb-pr', role: 'img', 'aria-label': m.promises === 1 ? 'A promise open' : `${m.promises} promises open`, title: 'You gave him your word' }, h('i', { class: 'pr-mark' })) : null),
      words(m.words) ?? instead ?? h('span', { class: 'pb-words' }), m.mood === undefined ? h('span', { class: 'pb-mood' }) : moodMark(m.mood), trustMark(m.trust)));
  };
  const promise = (p: BoardPromise): HTMLElement => h('li', { class: `pb-promise ${promiseClass(p)}` },
    h('a', { class: 'pb-who', href: talkHref(p.who) }, manFace(team, p.face, 'in-face'), h('span', null, h('b', null, p.face.name), h('span', { class: 'pb-label' }, promiseMark(p), p.label))),
    h('span', { class: 'pb-note' }, p.bar === undefined ? null : h('span', { class: 'pb-bar', role: 'img', 'aria-label': `${p.bar.done} of ${p.bar.of} games` }, h('i', { style: `width:${(100 * p.bar.done) / p.bar.of}%` })), h('span', null, p.note ?? ''), h('small', null, p.date)),
    p.act === undefined ? null : h('a', { class: 'btn', href: p.act.href }, p.act.label));
  const list = tab === 'team' ? h('ul', { class: 'pb-list' }, ...v.men.map((m) => row(talkHref(m.who), manFace(team, m.face, 'in-face'), m.face.name, m.face.position, m, m.known[0] === undefined ? null : knownItem(m.known[0], true))))
    : tab === 'staff' ? h('ul', { class: 'pb-list' }, ...v.staff.map((s) => row(talkHref(s.who), portrait(s.who, s.name), s.name, s.job, s, null)))
      : v.promises.length === 0 ? h('p', { class: 'empty' }, 'You have not promised anyone anything') : h('div', null,
        open.length === 0 ? null : h('ul', { class: 'pb-promises' }, ...open.map(promise)),
        past.length === 0 ? null : h('section', { class: 'pb-past' }, h('h2', null, 'Before'), h('ul', { class: 'pb-promises' }, ...past.map(promise))));
  root.append(h('div', { class: 'page-head' }, h('h1', { class: 'sr-only' }, 'People'),
    h('nav', { class: 'in-filters pb-tabs', 'aria-label': 'People' }, ...(['team', 'staff', 'promises'] as const).map((t) => h('a', { class: 'pill', href: t === 'team' ? '#/people' : `#/people/${t}`, 'aria-current': t === tab ? 'page' : null }, LABEL[t], t === 'promises' && open.length > 0 ? h('span', { class: 'pill-n' }, String(open.length)) : null)))),
  h('section', { class: 'panel pb' }, tab === 'promises' ? null : head, list));
}
