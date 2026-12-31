/**
 * The Inbox (#/inbox, #/inbox/<row>, #/talk/<who>): one list of everything that reached the GM, newest first, beside whatever he opened. A person's row opens the
 * conversation, an injury what is known about it, a line about the team the page it is about. On a phone the list and what he opened are two screens.
 */
import type { InboxItem } from '../protocol';
import { autosave } from '../store';
import type { App } from './app';
import { h, playerHref } from './dom';
import { boxHref } from './games';
import { icon } from './icons';
import { logoMark } from './logos';
import { playerThumbnail } from './portrait';
import { peoplePane } from './people';
import { portrait, threadPage } from './talk';

type Filter = 'All' | 'People' | 'Trades' | 'Injuries' | 'Team';
const FILTERS: Filter[] = ['All', 'People', 'Trades', 'Injuries', 'Team'];
const KINDS: Record<Exclude<Filter, 'All'>, InboxItem['kind'][]> = { People: ['person'], Trades: ['gm'], Injuries: ['injury', 'back'], Team: ['team'] };
// The filter is kept for the visit, never part of the save.
const filters = new WeakMap<App, Filter>();

const hrefOf = (i: InboxItem): string => (i.who !== undefined ? `#/talk/${encodeURIComponent(i.who)}` : i.href ?? `#/inbox/${encodeURIComponent(i.id)}`);

function face(i: InboxItem): HTMLElement {
  if (i.kind === 'team') return h('span', { class: 'in-face in-icon' }, icon('team'));
  if (i.player !== undefined) {
    const el = playerThumbnail(i.team ?? '', i.player.nhlId, 'in-face');
    if (el.childElementCount === 0 || i.player.nhlId === undefined) el.replaceChildren(i.player.name.split(' ').map((x) => x[0]).slice(0, 2).join(''));
    if (i.kind !== 'person') el.append(h('span', { class: `in-mark ${i.kind}` }, icon(i.kind === 'injury' ? 'hurt' : 'back')));
    return el;
  }
  const el = portrait(i.who ?? '', i.title);
  el.className = 'in-face';
  return el;
}

/** One row of the Inbox: who or what, the start of it, and the day. Home's panel shows the same rows. */
export function inboxRow(i: InboxItem, current = false): HTMLElement {
  return h('a', {
    class: `in-row${i.unread ? ' unread' : ''}${i.waiting ? ' waiting' : ''}`, href: hrefOf(i), 'data-id': i.id, ...(i.who === undefined ? {} : { 'data-who': i.who }), 'aria-current': current ? 'page' : null,
    ...(i.waiting ? { 'aria-description': 'Awaiting reply' } : {}),
  }, face(i),
    h('span', { class: 'in-title' }, i.title), h('time', { class: 'in-day' }, i.day),
    h('span', { class: 'in-sub' }, i.sub), i.unread ? h('span', { class: 'in-new', 'aria-label': i.count && i.count > 1 ? `${i.count} new` : 'New' }, i.count && i.count > 1 ? String(i.count) : '') : null);
}

/** An injury or a return: the man, what is known, and where to deal with it. */
function medicalPane(app: App, i: InboxItem): HTMLElement {
  const p = i.player!, m = i.injury!;
  const facts: [string, string][] = [['Injury', m.what], m.over ? ['Playing again', 'No'] : [m.out ? 'Out until' : 'Back', m.out ? m.until ?? 'Not known yet' : m.until ?? ''], ['Games missed', String(m.missed)]];
  return h('article', { class: 'in-pane-body' },
    h('p', { class: 'back in-back' }, h('a', { href: '#/inbox' }, '‹ ', 'Inbox')),
    h('header', { class: 'in-man' }, playerThumbnail(app.summary?.userClub ?? '', p.nhlId, 'in-photo'),
      h('div', null, h('h1', null, h('a', { class: 'plink', href: playerHref(p.id) }, p.name)), h('p', { class: `in-state ${m.out ? 'out' : 'in'}` }, m.over ? 'His career is over' : m.out ? 'Out' : 'Back in the lineup'))),
    h('dl', { class: 'in-facts' }, ...facts.filter(([, x]) => x !== '').map(([k, x]) => h('div', null, h('dt', null, k), h('dd', null, x)))),
    h('div', { class: 'in-acts' }, h('a', { class: 'btn primary', href: '#/lines' }, 'Lineup'), h('a', { class: 'btn', href: '#/lines/injuries' }, 'All injuries'),
      i.game === undefined ? null : h('a', { class: 'btn', href: boxHref(i.game) }, 'The game')));
}

export async function inboxPage(app: App, root: HTMLElement, args: string[], who = '', offering = false): Promise<void> {
  const open = decodeURIComponent(args[0] ?? '');
  const list = h('aside', { class: 'in-side', 'aria-label': 'Inbox' });
  const pane = h('section', { class: 'in-pane' });
  root.append(h('div', { class: `in-layout${who !== '' || open !== '' ? ' reading' : ''}` }, list, pane));

  let v = await app.client.get({ kind: 'inbox' });
  const draw = (): void => {
    const filter = filters.get(app) ?? 'All';
    const items = filter === 'All' ? v.items : v.items.filter((i) => KINDS[filter].includes(i.kind));
    const buttons = FILTERS.map((f) => h('button', { type: 'button', 'aria-pressed': String(f === filter), onclick: () => { filters.set(app, f); draw(); list.querySelector<HTMLElement>('.in-filters [aria-pressed="true"]')?.focus(); } }, f));
    const all = h('button', { type: 'button', class: 'in-all', disabled: v.unread === 0, onclick: async () => {
      const r = await app.client.inboxRead([], true);
      app.setSummary(r.summary);
      if (app.summary !== null) void autosave(app.summary);
      v = await app.client.get({ kind: 'inbox' });
      draw();
    } }, 'Mark all read');
    const start = h('a', { class: 'btn primary in-start', href: '#/talk/new', 'aria-current': who === 'new' ? 'page' : null }, 'New talk');
    const top = list.querySelector('.in-list')?.scrollTop ?? 0;
    const rows = h('ul', { class: 'in-list' }, ...items.map((i) => h('li', null, inboxRow(i, who !== '' ? i.who === who : i.id === open))));
    list.replaceChildren(
      h('div', { class: 'in-head' }, who === '' && open === '' ? h('h1', null, 'Inbox') : h('h2', null, 'Inbox'), all, start),
      h('div', { class: 'in-filters', role: 'group', 'aria-label': 'Show' }, buttons),
      items.length === 0 ? h('p', { class: 'empty' }, 'Nothing here') : rows);
    rows.scrollTop = top;
  };
  draw();
  const refresh = async (): Promise<void> => { const next = await app.client.get({ kind: 'inbox' }); if (list.isConnected || !root.isConnected) { v = next; draw(); } };

  if (who === 'new') await peoplePane(app, pane);
  else if (who !== '') { await threadPage(app, pane, who, () => { void refresh(); }, offering); await refresh(); }
  else {
    const item = v.items.find((i) => i.id === open);
    if (item?.injury !== undefined) {
      pane.append(medicalPane(app, item));
      if (item.unread) {
        const r = await app.client.inboxRead([item.id]);
        app.setSummary(r.summary);
        if (app.summary !== null) void autosave(app.summary);
        await refresh();
      }
    } else pane.append(h('p', { class: 'in-none' }, logoMark(app.summary?.userClub ?? '', 'l') ?? ''));
  }
  // The row he opened is in view in a long list.
  window.requestAnimationFrame?.(() => {
    const rows = list.querySelector<HTMLElement>('.in-list'), at = rows?.querySelector<HTMLElement>('[aria-current]');
    if (rows && at?.offsetHeight && at.offsetTop + at.offsetHeight > rows.clientHeight + rows.scrollTop) rows.scrollTop = at.offsetTop - rows.clientHeight / 2;
  });
}

/** #/talk/<who>: a conversation, in the Inbox. */
export async function talkPage(app: App, root: HTMLElement, args: string[]): Promise<void> {
  return inboxPage(app, root, [], decodeURIComponent(args[0] ?? ''), args[1] === 'offer');
}
